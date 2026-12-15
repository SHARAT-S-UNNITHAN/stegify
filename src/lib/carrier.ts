import type { PixelBuffer } from "./stego";

export interface CarrierScore {
  score: number;
  texture: number;
  entropy: number;
  label: "flat" | "moderate" | "textured";
  note: string;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * Heuristic cover-image suitability. Smooth synthetic images make LSB changes
 * easier to model; textured photographs give the payload more natural noise to
 * hide inside. This is guidance, not a formal detectability proof.
 */
export function scoreCarrier(pixels: PixelBuffer): CarrierScore {
  const total = pixels.width * pixels.height;
  if (total === 0) {
    return {
      score: 0,
      texture: 0,
      entropy: 0,
      label: "flat",
      note: "The image has no pixels to analyze.",
    };
  }

  const histogram = new Uint32Array(256);
  const step = Math.max(1, Math.floor(total / 24_000));
  let samples = 0;
  let gradient = 0;
  let gradientSamples = 0;

  const lumaAt = (x: number, y: number): number => {
    const index = (y * pixels.width + x) * 4;
    return (
      0.299 * pixels.data[index] +
      0.587 * pixels.data[index + 1] +
      0.114 * pixels.data[index + 2]
    );
  };

  for (let pixel = 0; pixel < total; pixel += step) {
    const x = pixel % pixels.width;
    const y = Math.floor(pixel / pixels.width);
    const value = Math.round(lumaAt(x, y));
    histogram[value] += 1;
    samples += 1;

    if (x + 1 < pixels.width) {
      gradient += Math.abs(lumaAt(x + 1, y) - value);
      gradientSamples += 1;
    }
    if (y + 1 < pixels.height) {
      gradient += Math.abs(lumaAt(x, y + 1) - value);
      gradientSamples += 1;
    }
  }

  let entropy = 0;
  for (let i = 0; i < histogram.length; i += 1) {
    const p = histogram[i] / samples;
    if (p > 0) entropy -= p * Math.log2(p);
  }

  const texture = gradientSamples > 0 ? gradient / gradientSamples : 0;
  const score = Math.round(
    100 * clamp01(0.55 * clamp01(entropy / 8) + 0.45 * clamp01(texture / 18)),
  );

  let label: CarrierScore["label"] = "moderate";
  let note = "Usable carrier. Texture is in a normal photographic range.";
  if (score < 35 || texture < 2.5) {
    label = "flat";
    note =
      "Flat or synthetic cover. LSB changes are easier to model here; prefer a textured photograph or a larger payload margin.";
  } else if (score >= 62) {
    label = "textured";
    note =
      "Textured carrier. Natural noise gives the payload more cover than a flat graphic would.";
  }

  return { score, texture, entropy, label, note };
}
