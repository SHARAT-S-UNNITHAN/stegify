import { describe, expect, it } from "vitest";
import {
  HEADER_BYTES,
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

const encoder = new TextEncoder();
const decoder = new TextDecoder();

describe("stego capacity", () => {
  it("uses three RGB channels per pixel", () => {
    expect(capacityBytes(100, 100)).toBe(Math.floor((100 * 100 * 3) / 8));
    expect(maxPayloadBytes(100, 100)).toBe(capacityBytes(100, 100) - HEADER_BYTES);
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

  it("marks encrypted payloads in the header", () => {
    const pixels = makePixels(160, 120);
    const embedded = embedPayload(pixels, new Uint8Array([1, 2, 3, 4]), {
      encrypted: true,
    });
    const result = extractPayload({ ...pixels, data: embedded.data });
    expect(result.found).toBe(true);
    if (!result.found) return;
    expect(result.header.encrypted).toBe(true);
    expect(result.header.flags).toBe(1);
    expect(result.crcValid).toBe(true);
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
    // Flip the first payload bit (MSB of the first payload channel).
    const bitIndex = HEADER_BYTES * 8;
    const channel = bitIndex >>> 3;
    const shift = 7 - (bitIndex & 7);
    const index = Math.floor(channel / 3) * 4 + (channel % 3);
    corrupted[index] ^= 1 << shift;

    const result = extractPayload({ ...pixels, data: corrupted });
    expect(result.found).toBe(true);
    if (!result.found) return;
    expect(result.crcValid).toBe(false);
  });

  it("treats an enormous declared length as invalid", () => {
    const pixels = makePixels(64, 64);
    const header = parseHeaderBytes(
      new Uint8Array([
        0x53, 0x54, 0x47, 0x59, 1, 0, 0x7f, 0xff, 0xff, 0xff, 0, 0, 0, 0,
      ]),
    )!;
    expect(header.payloadLength).toBe(0x7fffffff);

    const payload = new Uint8Array(8);
    const embedded = embedPayload(pixels, payload);
    for (let bit = 0; bit < 32; bit += 1) {
      const value = (0x7fffffff >> (31 - bit)) & 1;
      const globalBit = 6 * 8 + bit;
      const channel = globalBit >>> 3;
      const shift = 7 - (globalBit & 7);
      const index = Math.floor(channel / 3) * 4 + (channel % 3);
      embedded.data[index] =
        (embedded.data[index] & ~(1 << shift)) | (value << shift);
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
      version: 1,
      encrypted: false,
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
});
