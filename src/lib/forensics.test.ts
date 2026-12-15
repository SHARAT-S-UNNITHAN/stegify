import { describe, expect, it } from "vitest";
import { analyzePixels, bitPlane, chiSquareSurvival, verdictLabels } from "./forensics";
import { embedPayload, type PixelBuffer } from "./stego";

function makeNoise(width: number, height: number): PixelBuffer {
  const data = new Uint8ClampedArray(width * height * 4);
  let state = 123456789;
  for (let i = 0; i < data.length; i += 1) {
    state = (state * 1103515245 + 12345) >>> 0;
    data[i] = i % 4 === 3 ? 255 : (state >>> 16) & 0xff;
  }
  return { width, height, data };
}

describe("forensic analysis", () => {
  it("detects and verifies an embedded STGY payload", () => {
    const pixels = makeNoise(240, 180);
    const payload = new TextEncoder().encode("The eagle has landed.");
    const embedded = embedPayload(pixels, payload);
    const report = analyzePixels({ ...pixels, data: embedded.data });

    expect(report.header?.magic).toBe("STGY");
    expect(report.crcValid).toBe(true);
    expect(report.payloadBytes).toBe(payload.length);
    expect(report.verdict).toBe("signature");
    expect(report.anomalyScore).toBe(100);
    expect(Array.from(report.preview.slice(0, 4))).toEqual([...payload.slice(0, 4)]);
    expect(report.channels).toHaveLength(3);
    expect(report.capacity).toBeGreaterThan(payload.length);
    expect(report.probeMode).toBe("sequential");
  });

  it("detects a keyed payload only with the right scatter key", () => {
    const pixels = makeNoise(240, 180);
    const key = new Uint8Array(32).map((_, index) => (index * 11 + 5) & 0xff);
    const payload = new TextEncoder().encode("Scattered evidence.");
    const embedded = embedPayload(pixels, payload, {
      encrypted: true,
      scatterKey: key,
      matching: true,
    });

    const blind = analyzePixels({ ...pixels, data: embedded.data });
    expect(blind.header).toBeNull();
    expect(blind.probeMode).toBe("none");

    const keyed = analyzePixels(
      { ...pixels, data: embedded.data },
      { scatterKey: key },
    );
    expect(keyed.header?.scattered).toBe(true);
    expect(keyed.crcValid).toBe(true);
    expect(keyed.probeMode).toBe("keyed");
    expect(keyed.verdict).toBe("signature");
    expect(Array.from(keyed.preview.slice(0, 4))).toEqual([...payload.slice(0, 4)]);
  });

  it("reports no signature on a clean image", () => {
    const report = analyzePixels(makeNoise(220, 160));
    expect(report.header).toBeNull();
    expect(report.crcValid).toBeNull();
    expect(report.payloadBytes).toBeNull();
    expect(report.verdict).not.toBe("signature");
    expect(report.anomalyScore).toBeGreaterThanOrEqual(0);
    expect(report.anomalyScore).toBeLessThanOrEqual(100);
    expect(verdictLabels[report.verdict]).toBeTruthy();
  });

  it("creates a binary bit plane", () => {
    const pixels: PixelBuffer = {
      width: 2,
      height: 1,
      data: new Uint8ClampedArray([0, 1, 2, 255, 3, 4, 5, 255]),
    };
    expect(Array.from(bitPlane(pixels, 0))).toEqual([0, 255]);
    expect(Array.from(bitPlane(pixels, 1))).toEqual([255, 0]);
  });

  it("computes chi-square survival probabilities", () => {
    expect(chiSquareSurvival(0, 127)).toBe(1);
    expect(chiSquareSurvival(127, 127)).toBeGreaterThan(0.4);
    expect(chiSquareSurvival(127, 127)).toBeLessThan(0.6);
    expect(chiSquareSurvival(2000, 127)).toBeLessThan(0.001);
  });

  it("raises RS and SPA replacement estimates after sequential embedding", () => {
    const width = 180;
    const height = 140;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const index = (y * width + x) * 4;
        data[index] = Math.round((x / width) * 120 + 40);
        data[index + 1] = Math.round((y / height) * 110 + 60);
        data[index + 2] = Math.round(((x + y) / (width + height)) * 140 + 30);
        data[index + 3] = 255;
      }
    }
    const pixels: PixelBuffer = { width, height, data };
    const clean = analyzePixels(pixels);
    const payload = new Uint8Array(6000).fill(0xa5);
    const embedded = embedPayload(pixels, payload);
    const report = analyzePixels({ ...pixels, data: embedded.data });

    expect(report.spaRate).toBeGreaterThan(clean.spaRate + 0.15);
    expect(report.rsRate).toBeGreaterThan(clean.rsRate);
    expect(report.channels[0].rsRate).toBeGreaterThanOrEqual(0);
    expect(report.channels[0].spaRate).toBeLessThanOrEqual(1);
  });
});
