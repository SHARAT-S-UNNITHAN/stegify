import { describe, expect, it } from "vitest";
import {
  autoDetectForeign,
  encodeForeign,
  encodedWireSize,
  extractForeign,
  interopCapacity,
  looksEncrypted,
  stegoToolkitConfigs,
  type InteropConfig,
  type InteropEncodeConfig,
} from "./interop";
import type { PixelBuffer } from "./stego";

function makePixels(width: number, height: number, seed = 11): PixelBuffer {
  const data = new Uint8ClampedArray(width * height * 4);
  let state = seed >>> 0;
  for (let i = 0; i < data.length; i += 1) {
    state = (state * 1664525 + 1013904223) >>> 0;
    data[i] = i % 4 === 3 ? 255 : (state >>> 24) & 0xff;
  }
  return { width, height, data };
}

const message = "Meet at the pier at 21:00. Bring the ledger, not the key.";

function decodeConfig(overrides: Partial<InteropConfig> = {}): InteropConfig {
  return {
    algorithm: "sequential",
    channel: "all",
    bitDepth: 1,
    seed: null,
    password: null,
    rsLevel: "none",
    ...overrides,
  };
}

function encodeConfig(overrides: Partial<InteropEncodeConfig> = {}): InteropEncodeConfig {
  return {
    algorithm: "sequential",
    channel: "all",
    bitDepth: 1,
    seed: null,
    password: null,
    rsLevel: "none",
    ...overrides,
  };
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

describe("StegoToolkit-compatible encoding", () => {
  it("round-trips plain text sequentially", async () => {
    const pixels = makePixels(220, 160);
    const encoded = await encodeForeign(pixels, encoder.encode(message), encodeConfig());
    const extracted = await extractForeign(
      { ...pixels, data: encoded.data },
      decodeConfig(),
    );
    expect(extracted.found).toBe(true);
    expect(extracted.analysis.kind).toBe("text");
    expect(extracted.analysis.text).toBe(message);
    expect(extracted.encrypted).toBe(false);
  });

  it("round-trips seeded scatter", async () => {
    const pixels = makePixels(200, 140, 3);
    const config = { algorithm: "scatter" as const, seed: 1337 };
    const encoded = await encodeForeign(pixels, encoder.encode(message), encodeConfig(config));
    const extracted = await extractForeign(
      { ...pixels, data: encoded.data },
      decodeConfig(config),
    );
    expect(extracted.analysis.text).toBe(message);
  });

  it("round-trips adaptive edge with 1-2 bits", async () => {
    const pixels = makePixels(240, 180, 5);
    const encoded = await encodeForeign(
      pixels,
      encoder.encode(message),
      encodeConfig({ algorithm: "adaptive" }),
    );
    expect(encoded.data).not.toEqual(pixels.data);
    const extracted = await extractForeign(
      { ...pixels, data: encoded.data },
      decodeConfig({ algorithm: "adaptive" }),
    );
    expect(extracted.found).toBe(true);
    expect(extracted.analysis.text).toBe(message);
  });

  it("supports 2-bit and 3-bit channels", async () => {
    const pixels = makePixels(180, 120, 9);
    for (const bitDepth of [2, 3]) {
      for (const channel of ["all", "r", "g", "b"] as const) {
        const encoded = await encodeForeign(
          pixels,
          encoder.encode(`bit depth ${bitDepth} ${channel}`),
          encodeConfig({ bitDepth, channel }),
        );
        const extracted = await extractForeign(
          { ...pixels, data: encoded.data },
          decodeConfig({ bitDepth, channel }),
        );
        expect(extracted.analysis.text).toBe(`bit depth ${bitDepth} ${channel}`);
      }
    }
  });

  it("encrypts with the foreign AES envelope", async () => {
    const pixels = makePixels(220, 160, 2);
    const config = { password: "toolkit-passphrase" };
    const encoded = await encodeForeign(
      pixels,
      encoder.encode(message),
      encodeConfig(config),
    );
    const locked = await extractForeign(
      { ...pixels, data: encoded.data },
      decodeConfig(),
    );
    expect(locked.encrypted).toBe(true);
    expect(locked.analysis.kind).toBe("encrypted");
    expect(looksEncrypted(locked.data!)).toBe(true);

    const opened = await extractForeign(
      { ...pixels, data: encoded.data },
      decodeConfig(config),
    );
    expect(opened.decrypted).toBe(true);
    expect(opened.analysis.text).toBe(message);

    const wrong = await extractForeign(
      { ...pixels, data: encoded.data },
      decodeConfig({ password: "wrong" }),
    );
    expect(wrong.passwordFailed).toBe(true);
    expect(wrong.analysis.text).not.toBe(message);
  });

  it("wraps in Reed-Solomon and repairs a few damaged bytes", async () => {
    const pixels = makePixels(260, 200, 4);
    const encoded = await encodeForeign(
      pixels,
      encoder.encode(message),
      encodeConfig({ rsLevel: "rs-10" }),
    );

    // Flip three payload channel bits (sequential RGB, 1-bit) after the 4-byte
    // length prefix. They land in the first RS block and are correctable.
    const damaged = new Uint8ClampedArray(encoded.data);
    // Stream bits 168, 176 and 184: three different data bytes inside the RS
    // block (the first 32 bits are the length prefix and the next 128 the RS
    // header). They are correctable at RS-10.
    for (const bitIndex of [168, 176, 184]) {
      const pixel = Math.floor(bitIndex / 3);
      const channel = bitIndex % 3;
      damaged[pixel * 4 + channel] ^= 1;
    }

    const extracted = await extractForeign(
      { ...pixels, data: damaged },
      decodeConfig(),
    );
    expect(extracted.rsApplied).toBe(true);
    expect(extracted.rsRecovered).toBe(true);
    expect(extracted.analysis.text).toBe(message);
  });

  it("reports the encoded wire size", () => {
    expect(encodedWireSize(100, encodeConfig())).toBe(104);
    expect(encodedWireSize(100, encodeConfig({ password: "x" }))).toBe(136);
    expect(encodedWireSize(100, encodeConfig({ rsLevel: "rs-10" }))).toBe(
      104 + 16 + Math.ceil(100 / 223) * 10,
    );
  });
});

describe("foreign detection", () => {
  it("lists the 28 StegoToolkit auto-detect configurations", () => {
    expect(stegoToolkitConfigs()).toHaveLength(28);
  });

  it("auto-detects a sequential payload and ranks it first", async () => {
    const pixels = makePixels(220, 160, 6);
    const encoded = await encodeForeign(pixels, encoder.encode(message), encodeConfig());
    const candidates = await autoDetectForeign({
      ...pixels,
      data: encoded.data,
    });
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates[0].analysis.text).toBe(message);
  });

  it("auto-detects scatter with the default seed", async () => {
    const pixels = makePixels(220, 160, 8);
    const encoded = await encodeForeign(
      pixels,
      encoder.encode(message),
      encodeConfig({ algorithm: "scatter", seed: 42 }),
    );
    const candidates = await autoDetectForeign({ ...pixels, data: encoded.data });
    expect(candidates[0].analysis.text).toBe(message);
  });

  it("returns nothing for a clean carrier at high confidence", async () => {
    const pixels = makePixels(120, 90, 12);
    const result = await extractForeign(pixels, decodeConfig());
    // A random image can theoretically produce a plausible length; the analysis
    // must never report readable text for a clean carrier.
    expect(result.found === false || result.analysis.kind !== "text").toBe(true);
  });

  it("computes payload capacity like the foreign tool", () => {
    expect(interopCapacity({ width: 200, height: 150, data: new Uint8ClampedArray(200 * 150 * 4) }, decodeConfig())).toBe(
      Math.floor((200 * 150 * 3) / 8) - 4,
    );
    expect(
      interopCapacity(
        { width: 200, height: 150, data: new Uint8ClampedArray(200 * 150 * 4) },
        decodeConfig({ algorithm: "adaptive" }),
      ),
    ).toBe(Math.floor((200 * 150 * 3 * 2) / 8) - 4);
  });
});

describe("foreign analysis", () => {
  it("does not mistake an empty message for text", async () => {
    const pixels = makePixels(160, 120, 1);
    const encoded = await encodeForeign(pixels, new Uint8Array(), encodeConfig());
    const extracted = await extractForeign({ ...pixels, data: encoded.data }, decodeConfig());
    expect(decoder.decode(extracted.data ?? new Uint8Array())).toBe("");
    expect(extracted.analysis.kind).toBe("empty");
  });
});
