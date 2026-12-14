import { describe, expect, it } from "vitest";
import {
  FLAG_ENCRYPTED,
  FLAG_MATCHING,
  FLAG_SCATTERED,
  HEADER_BYTES,
  STEGO_VERSION,
  capacityBytes,
  embedPayload,
  extractPayload,
  maxPayloadBytes,
  parseHeaderBytes,
  payloadSizeForText,
  readHeader,
  readLsbBytes,
  type PixelBuffer,
} from "./stego";

function makePixels(width: number, height: number, seed = 7): PixelBuffer {
  const data = new Uint8ClampedArray(width * height * 4);
  let state = seed >>> 0;
  for (let i = 0; i < data.length; i += 1) {
    state = (state * 1664525 + 1013904223) >>> 0;
    data[i] = i % 4 === 3 ? 255 : state >>> 24;
  }
  return { width, height, data };
}

function channelOffset(channel: number): number {
  return Math.floor(channel / 3) * 4 + (channel % 3);
}

function setHeaderByte(
  data: Uint8ClampedArray,
  byteIndex: number,
  value: number,
): void {
  for (let bit = 0; bit < 8; bit += 1) {
    const channel = byteIndex * 8 + bit;
    const index = channelOffset(channel);
    const next = (value >> (7 - bit)) & 1;
    data[index] = (data[index] & 0xfe) | next;
  }
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const scatterKey = new Uint8Array(32).map((_, index) => (index * 17 + 3) & 0xff);

describe("stego capacity", () => {
  it("uses one bit per RGB channel", () => {
    expect(capacityBytes(100, 100)).toBe(Math.floor((100 * 100 * 3) / 8));
    expect(maxPayloadBytes(100, 100)).toBe(
      Math.floor((100 * 100 * 3 - HEADER_BYTES * 8) / 8),
    );
  });

  it("accounts for AES envelope overhead", () => {
    expect(payloadSizeForText(10, false)).toBe(10);
    expect(payloadSizeForText(10, true)).toBe(54);
  });
});

describe("embed / extract", () => {
  it("round-trips UTF-8 text", () => {
    const pixels = makePixels(320, 240);
    const message = "Meet at the lighthouse — 23:40. Bring the negatives. こんにちは 🔐";
    const payload = encoder.encode(message);
    const embedded = embedPayload(pixels, payload);

    expect(embedded.header.payloadLength).toBe(payload.length);
    expect(embedded.header.encrypted).toBe(false);
    expect(embedded.changedBits).toBeGreaterThan(0);

    const result = extractPayload({ ...pixels, data: embedded.data });
    expect(result.found).toBe(true);
    if (!result.found) return;
    expect(result.crcValid).toBe(true);
    expect(result.error).toBeUndefined();
    expect(decoder.decode(result.payload!)).toBe(message);
  });

  it("leaves the original pixel buffer untouched", () => {
    const pixels = makePixels(120, 90);
    const before = pixels.data.slice();
    embedPayload(pixels, encoder.encode("immutable"));
    expect(Array.from(pixels.data)).toEqual(Array.from(before));
  });

  it("changes only the least-significant bit in sequential mode", () => {
    const pixels = makePixels(160, 120, 42);
    const embedded = embedPayload(pixels, encoder.encode("fidelity check"));
    for (let i = 0; i < pixels.data.length; i += 1) {
      if (i % 4 === 3) {
        expect(embedded.data[i]).toBe(pixels.data[i]);
      } else {
        expect(Math.abs(embedded.data[i] - pixels.data[i])).toBeLessThanOrEqual(1);
        expect(embedded.data[i] & 0xfe).toBe(pixels.data[i] & 0xfe);
      }
    }
  });

  it("marks encrypted payloads in the header", () => {
    const pixels = makePixels(160, 120);
    const embedded = embedPayload(pixels, new Uint8Array([1, 2, 3, 4]), {
      encrypted: true,
    });
    const result = extractPayload({ ...pixels, data: embedded.data });
    expect(result.found).toBe(true);
    if (!result.found) return;
    expect(result.header.encrypted).toBe(true);
    expect(result.header.flags).toBe(FLAG_ENCRYPTED);
    expect(result.crcValid).toBe(true);
  });

  it("scatters and matches when a key is supplied", () => {
    const pixels = makePixels(240, 180, 99);
    const payload = encoder.encode("keyed placement, no sequential signature");
    const embedded = embedPayload(pixels, payload, {
      encrypted: true,
      scatterKey,
      matching: true,
    });

    expect(embedded.header.flags).toBe(
      FLAG_ENCRYPTED | FLAG_SCATTERED | FLAG_MATCHING,
    );
    for (let i = 0; i < pixels.data.length; i += 1) {
      if (i % 4 !== 3) {
        expect(Math.abs(embedded.data[i] - pixels.data[i])).toBeLessThanOrEqual(1);
      }
    }

    expect(extractPayload({ ...pixels, data: embedded.data }).found).toBe(false);
    expect(
      extractPayload(
        { ...pixels, data: embedded.data },
        { scatterKey: new Uint8Array(32).fill(9) },
      ).found,
    ).toBe(false);

    const result = extractPayload({ ...pixels, data: embedded.data }, { scatterKey });
    expect(result.found).toBe(true);
    if (!result.found) return;
    expect(result.header.scattered).toBe(true);
    expect(result.header.matching).toBe(true);
    expect(result.crcValid).toBe(true);
    expect(decoder.decode(result.payload!)).toBe(
      "keyed placement, no sequential signature",
    );
  });

  it("refuses payloads larger than capacity", () => {
    const pixels = makePixels(32, 32);
    const payload = new Uint8Array(maxPayloadBytes(32, 32) + 1);
    expect(() => embedPayload(pixels, payload)).toThrow(/only holds/i);
  });

  it("does not find a signature in an untouched image", () => {
    const result = extractPayload(makePixels(100, 100));
    expect(result.found).toBe(false);
  });

  it("detects a corrupted payload with CRC", () => {
    const pixels = makePixels(200, 150);
    const embedded = embedPayload(pixels, encoder.encode("integrity matters"));
    const corrupted = embedded.data.slice();
    const index = channelOffset(HEADER_BYTES * 8);
    corrupted[index] ^= 1;

    const result = extractPayload({ ...pixels, data: corrupted });
    expect(result.found).toBe(true);
    if (!result.found) return;
    expect(result.crcValid).toBe(false);
  });

  it("treats an enormous declared length as invalid", () => {
    const pixels = makePixels(64, 64);
    const header = parseHeaderBytes(
      new Uint8Array([
        0x53, 0x54, 0x47, 0x59, STEGO_VERSION, 0, 0x7f, 0xff, 0xff, 0xff, 0, 0, 0, 0,
      ]),
    )!;
    expect(header.payloadLength).toBe(0x7fffffff);

    const embedded = embedPayload(pixels, new Uint8Array(8));
    for (let offset = 0; offset < 4; offset += 1) {
      setHeaderByte(embedded.data, 6 + offset, (0x7fffffff >>> (24 - offset * 8)) & 0xff);
    }

    const result = extractPayload({ ...pixels, data: embedded.data });
    expect(result.found).toBe(true);
    if (!result.found) return;
    expect(result.payload).toBeNull();
    expect(result.error).toMatch(/exceeds/i);
  });
});

describe("header helpers", () => {
  it("parses a valid header", () => {
    const pixels = makePixels(80, 80);
    const embedded = embedPayload(pixels, new Uint8Array([9, 8, 7]));
    const header = readHeader({ ...pixels, data: embedded.data });
    expect(header).toMatchObject({
      magic: "STGY",
      version: STEGO_VERSION,
      encrypted: false,
      scattered: false,
      payloadLength: 3,
    });
  });

  it("reads raw LSB bytes", () => {
    const pixels = makePixels(80, 80);
    const payload = new Uint8Array([0xde, 0xad, 0xbe, 0xef]);
    const embedded = embedPayload(pixels, payload);
    expect(
      Array.from(readLsbBytes({ ...pixels, data: embedded.data }, 4, HEADER_BYTES)),
    ).toEqual([0xde, 0xad, 0xbe, 0xef]);
  });

  it("reads raw LSB bytes through the scatter map", () => {
    const pixels = makePixels(120, 90);
    const payload = new Uint8Array([0xca, 0xfe, 0xba, 0xbe]);
    const embedded = embedPayload(pixels, payload, { scatterKey });
    expect(
      Array.from(
        readLsbBytes({ ...pixels, data: embedded.data }, 4, HEADER_BYTES, {
          scatterKey,
        }),
      ),
    ).toEqual([0xca, 0xfe, 0xba, 0xbe]);
    expect(
      Array.from(
        readLsbBytes({ ...pixels, data: embedded.data }, 4, HEADER_BYTES),
      ),
    ).not.toEqual([0xca, 0xfe, 0xba, 0xbe]);
  });
});
