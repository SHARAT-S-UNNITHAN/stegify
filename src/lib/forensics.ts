import {
  capacityBytes,
  extractPayload,
  headerStreamBytes,
  readLsbBytes,
  readPayloadBytes,
  type PixelBuffer,
  type StegoHeader,
} from "./stego";

export type ForensicVerdict = "signature" | "corrupt" | "anomaly" | "inconclusive" | "clear";

export interface ChannelStats {
  channel: "R" | "G" | "B";
  lsbOnes: number;
  total: number;
  ratio: number;
  byteEntropy: number;
  chiSquare: number;
  chiSquareP: number;
  pairDeviation: number;
  /** RS estimate of the fraction of LSB-replaced samples, 0-1. */
  rsRate: number;
  /** Sample-pair estimate of the fraction of LSB-replaced samples, 0-1. */
  spaRate: number;
}

export interface ForensicReport {
  width: number;
  height: number;
  pixels: number;
  capacity: number;
  channels: ChannelStats[];
  lsbRatio: number;
  lsbEntropy: number;
  rsRate: number;
  spaRate: number;
  header: StegoHeader | null;
  payloadBytes: number | null;
  crcValid: boolean | null;
  anomalyScore: number;
  verdict: ForensicVerdict;
  probeMode: "none" | "sequential" | "keyed";
  preview: Uint8Array;
  notes: string[];
}

const CHANNEL_NAMES = ["R", "G", "B"] as const;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function shannonEntropy(histogram: ArrayLike<number>, total: number): number {
  if (total <= 0) return 0;
  let entropy = 0;
  for (let i = 0; i < histogram.length; i += 1) {
    const p = histogram[i] / total;
    if (p > 0) entropy -= p * Math.log2(p);
  }
  return entropy;
}

function binaryEntropy(ratio: number): number {
  if (ratio <= 0 || ratio >= 1) return 0;
  return -ratio * Math.log2(ratio) - (1 - ratio) * Math.log2(1 - ratio);
}

function flipParity(value: number, positive: boolean): number {
  if (positive) return value % 2 === 0 ? value + 1 : value - 1;
  return value % 2 === 0 ? value - 1 : value + 1;
}

function discrimination(values: number[]): number {
  let total = 0;
  for (let i = 1; i < values.length; i += 1) {
    total += Math.abs(values[i] - values[i - 1]);
  }
  return total;
}

function classifyGroup(cover: number[], flipped: number[]): -1 | 0 | 1 {
  const base = discrimination(cover);
  const next = discrimination(flipped);
  if (next > base) return 1;
  if (next < base) return -1;
  return 0;
}

/**
 * RS analysis (Fridrich et al.). Non-overlapping groups of four adjacent
 * channel samples are tested with positive and negative parity flips. The
 * quadratic estimate recovers the approximate fraction of LSB-replaced
 * samples, which is a useful signal for sequential replacement and degrades
 * gracefully for LSB matching.
 */
function rsEstimate(
  data: Uint8ClampedArray,
  channel: number,
  width: number,
  pixels: number,
): number {
  const mask = [true, false, true, false];
  let rm = 0;
  let sm = 0;
  let rNeg = 0;
  let sNeg = 0;
  let rm1 = 0;
  let sm1 = 0;
  let rNeg1 = 0;
  let sNeg1 = 0;
  let groups = 0;

  for (let pixel = 0; pixel + 3 < pixels; pixel += 4) {
    if ((pixel % width) + 3 >= width) continue;
    const cover = [
      data[pixel * 4 + channel],
      data[(pixel + 1) * 4 + channel],
      data[(pixel + 2) * 4 + channel],
      data[(pixel + 3) * 4 + channel],
    ];

    const positive = cover.map((value, index) =>
      mask[index] ? flipParity(value, true) : value,
    );
    const negative = cover.map((value, index) =>
      mask[index] ? flipParity(value, false) : value,
    );
    const positiveFirst = cover.map((value, index) =>
      index === 0 ? flipParity(value, true) : value,
    );
    const negativeFirst = cover.map((value, index) =>
      index === 0 ? flipParity(value, false) : value,
    );

    const p = classifyGroup(cover, positive);
    if (p === 1) rm += 1;
    else if (p === -1) sm += 1;
    const n = classifyGroup(cover, negative);
    if (n === 1) rNeg += 1;
    else if (n === -1) sNeg += 1;
    const p1 = classifyGroup(cover, positiveFirst);
    if (p1 === 1) rm1 += 1;
    else if (p1 === -1) sm1 += 1;
    const n1 = classifyGroup(cover, negativeFirst);
    if (n1 === 1) rNeg1 += 1;
    else if (n1 === -1) sNeg1 += 1;
    groups += 1;
  }

  if (groups === 0) return 0;
  const d0 = (rm - sm) / groups;
  const dNeg0 = (rNeg - sNeg) / groups;
  const d1 = (rm1 - sm1) / groups;
  const dNeg1 = (rNeg1 - sNeg1) / groups;

  const a = 2 * (d1 + d0);
  const b = dNeg0 - dNeg1 - d1 - 3 * d0;
  const c = d0 - dNeg0;

  let root = Number.NaN;
  if (Math.abs(a) < 1e-9) {
    if (Math.abs(b) > 1e-9) root = -c / b;
  } else {
    const discriminant = b * b - 4 * a * c;
    if (discriminant >= 0) {
      const sqrt = Math.sqrt(discriminant);
      const first = (-b + sqrt) / (2 * a);
      const second = (-b - sqrt) / (2 * a);
      root = Math.abs(first) <= Math.abs(second) ? first : second;
    }
  }

  if (!Number.isFinite(root) || Math.abs(root - 0.5) < 1e-6) return 0;
  return clamp01(root / (root - 0.5));
}

/**
 * Sample-pair analysis (Dumitrescu et al.). Counts adjacent sample pairs in
 * the X/Y/W/Z sets and solves the standard SPA quadratic for the estimated
 * replacement rate. SPA targets LSB replacement, not LSB matching.
 */
function spaEstimate(
  data: Uint8ClampedArray,
  channel: number,
  width: number,
  pixels: number,
): number {
  let x = 0;
  let y = 0;
  let w = 0;
  let z = 0;
  let pairCount = 0;

  for (let pixel = 0; pixel + 1 < pixels; pixel += 1) {
    if ((pixel % width) + 1 >= width) continue;
    const first = data[pixel * 4 + channel];
    const second = data[(pixel + 1) * 4 + channel];
    pairCount += 1;
    if (first === second) {
      z += 1;
      continue;
    }
    const secondEven = (second & 1) === 0;
    const inX = secondEven ? second > first : second < first;
    if (inX) {
      x += 1;
    } else {
      y += 1;
      if ((first >> 1) === (second >> 1)) w += 1;
    }
  }

  if (pairCount === 0) return 0;
  const a = 0.5 * (w + z);
  const b = 2 * x - pairCount;
  const c = y - x;

  let root = Number.NaN;
  if (Math.abs(a) < 1e-9) {
    if (Math.abs(b) > 1e-9) root = -c / b;
  } else {
    const discriminant = b * b - 4 * a * c;
    if (discriminant >= 0) {
      const sqrt = Math.sqrt(discriminant);
      root = (-b - sqrt) / (2 * a);
    }
  }

  if (!Number.isFinite(root)) return 0;
  return clamp01(root);
}

function analyzeChannel(
  data: Uint8ClampedArray,
  channel: number,
  pixels: number,
  width: number,
): ChannelStats {
  const histogram = new Uint32Array(256);
  const pairs = new Uint32Array(256);
  let lsbOnes = 0;

  for (let pixel = 0; pixel < pixels; pixel += 1) {
    const value = data[pixel * 4 + channel];
    histogram[value] += 1;
    pairs[value] += 1;
    lsbOnes += value & 1;
  }

  let chiSquare = 0;
  let deviation = 0;
  for (let pair = 0; pair < 128; pair += 1) {
    const even = pairs[pair * 2];
    const odd = pairs[pair * 2 + 1];
    const average = (even + odd) / 2;
    if (average > 0) {
      chiSquare += ((even - average) ** 2 + (odd - average) ** 2) / average;
    }
    deviation += Math.abs(even - odd);
  }

  return {
    channel: CHANNEL_NAMES[channel],
    lsbOnes,
    total: pixels,
    ratio: pixels > 0 ? lsbOnes / pixels : 0,
    byteEntropy: shannonEntropy(histogram, pixels),
    chiSquare,
    chiSquareP: chiSquareSurvival(chiSquare, 127),
    pairDeviation: pixels > 0 ? deviation / (pixels * 2) : 0,
    rsRate: rsEstimate(data, channel, width, pixels),
    spaRate: spaEstimate(data, channel, width, pixels),
  };
}

export function analyzePixels(
  pixels: PixelBuffer,
  options: { scatterKey?: Uint8Array | null } = {},
): ForensicReport {
  const pixelCount = pixels.width * pixels.height;
  const channels = [0, 1, 2].map((channel) =>
    analyzeChannel(pixels.data, channel, pixelCount, pixels.width),
  );
  const lsbOnes = channels.reduce((sum, channel) => sum + channel.lsbOnes, 0);
  const total = Math.max(1, pixelCount * 3);
  const lsbRatio = lsbOnes / total;

  let extraction = extractPayload(pixels);
  let probeMode: ForensicReport["probeMode"] = extraction.found
    ? "sequential"
    : "none";
  if ((!extraction.found || extraction.header.scattered) && options.scatterKey) {
    const keyed = extractPayload(pixels, { scatterKey: options.scatterKey });
    if (keyed.found) {
      extraction = keyed;
      probeMode = "keyed";
    }
  }

  const header = extraction.found ? extraction.header : null;
  const crcValid = extraction.found ? extraction.crcValid : null;
  const payloadBytes = header ? header.payloadLength : null;

  const averageP =
    channels.reduce((sum, channel) => sum + channel.chiSquareP, 0) / channels.length;
  const averageDeviation =
    channels.reduce((sum, channel) => sum + channel.pairDeviation, 0) / channels.length;
  const balance = 1 - Math.abs(lsbRatio - 0.5) * 2;
  const rsRate =
    channels.reduce((sum, channel) => sum + channel.rsRate, 0) / channels.length;
  const spaRate =
    channels.reduce((sum, channel) => sum + channel.spaRate, 0) / channels.length;

  let anomalyScore = Math.round(
    100 *
      clamp01(
        0.45 * averageP +
          0.2 * (1 - Math.min(1, averageDeviation * 5)) +
          0.15 * balance +
          0.1 * clamp01(rsRate * 4) +
          0.1 * clamp01(spaRate * 4),
      ),
  );

  let verdict: ForensicVerdict;
  if (header && crcValid) {
    anomalyScore = 100;
    verdict = "signature";
  } else if (header) {
    anomalyScore = Math.max(anomalyScore, 88);
    verdict = "corrupt";
  } else if (anomalyScore >= 76) {
    verdict = "anomaly";
  } else if (anomalyScore >= 56) {
    verdict = "inconclusive";
  } else {
    verdict = "clear";
  }

  const previewLength = Math.max(
    0,
    Math.min(
      64,
      capacityBytes(pixels.width, pixels.height) -
        (header ? headerStreamBytes(header) : 0),
    ),
  );
  const preview = header
    ? readPayloadBytes(pixels, header, previewLength, {
        scatterKey: probeMode === "keyed" ? options.scatterKey : undefined,
      })
    : readLsbBytes(pixels, Math.min(64, capacityBytes(pixels.width, pixels.height)));

  const notes: string[] = [];
  if (header && crcValid) {
    const placement =
      probeMode === "keyed"
        ? `Keyed v${header.version} placement recovered with the supplied passphrase.`
        : `Sequential v${header.version} placement.`;
    notes.push(
      `STGY v${header.version} header verified. ${header.encrypted ? "Payload is AES-256-GCM encrypted." : "Payload is plaintext (not encrypted)."} ${placement}`,
    );
    if (header.scattered || header.matching) {
      notes.push(
        `Embedding hardening: ${header.scattered ? "keyed scatter" : "sequential"}${header.matching ? " + LSB matching" : ""}. Chi-square and pair-deviation tests lose their usual target.`,
      );
    }
  } else if (header) {
    notes.push("STGY header found, but the declared payload failed validation.");
  } else if (options.scatterKey) {
    notes.push(
      "No sequential or keyed STGY signature matched this passphrase. A different passphrase or carrier may have been used.",
    );
  } else {
    notes.push(
      "No sequential STGY signature. If the image was sealed in keyed mode, enter its passphrase to unscramble the channel map.",
    );
  }
  if (probeMode !== "keyed") {
    if (averageP > 0.35) {
      notes.push(
        "Chi-square pair equalisation is consistent with sequential LSB replacement.",
      );
    } else {
      notes.push("Chi-square pairing does not show strong sequential LSB replacement.");
    }
    notes.push(
      `RS estimates ${Math.round(rsRate * 100)}% and SPA estimates ${Math.round(spaRate * 100)}% LSB replacement. Both target overwrite placement; LSB matching weakens these estimates.`,
    );
  } else {
    notes.push(
      "Keyed LSB matching avoids the pair-equalisation fingerprint that sequential replacement leaves.",
    );
  }
  notes.push("Heuristic score only. Recompression, resizing, or editing destroys LSB payloads.");

  return {
    width: pixels.width,
    height: pixels.height,
    pixels: pixelCount,
    capacity: capacityBytes(pixels.width, pixels.height),
    channels,
    lsbRatio,
    lsbEntropy: binaryEntropy(lsbRatio),
    rsRate,
    spaRate,
    header,
    payloadBytes,
    crcValid,
    anomalyScore,
    verdict,
    probeMode,
    preview,
    notes,
  };
}

export function bitPlane(pixels: PixelBuffer, channel: number): Uint8Array {
  const plane = new Uint8Array(pixels.width * pixels.height);
  for (let i = 0; i < plane.length; i += 1) {
    plane[i] = (pixels.data[i * 4 + channel] & 1) === 1 ? 255 : 0;
  }
  return plane;
}

// --- Chi-square upper-tail probability -------------------------------------
// Q(df/2, x/2) using the regularized incomplete gamma function.

function logGamma(value: number): number {
  const coefficients = [
    76.18009172947146, -86.50532032941677, 24.01409824083091,
    -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5,
  ];
  let x = value;
  let y = value;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let series = 1.000000000190015;
  for (let j = 0; j < 6; j += 1) {
    y += 1;
    series += coefficients[j] / y;
  }
  return -tmp + Math.log((2.5066282746310005 * series) / x);
}

function gammaSeries(a: number, x: number): number {
  let ap = a;
  let sum = 1 / a;
  let del = sum;
  for (let n = 0; n < 1000; n += 1) {
    ap += 1;
    del *= x / ap;
    sum += del;
    if (Math.abs(del) < Math.abs(sum) * 1e-12) break;
  }
  return sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
}

function gammaContinuedFraction(a: number, x: number): number {
  const tiny = 1e-300;
  let b = x + 1 - a;
  let c = 1 / tiny;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 1000; i += 1) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < tiny) d = tiny;
    c = b + an / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < 1e-12) break;
  }
  return Math.exp(-x + a * Math.log(x) - logGamma(a)) * h;
}

export function chiSquareSurvival(statistic: number, degrees: number): number {
  if (!Number.isFinite(statistic) || statistic <= 0) return 1;
  if (!Number.isFinite(degrees) || degrees <= 0) return 0;
  const a = degrees / 2;
  const x = statistic / 2;
  const lower = x < a + 1 ? gammaSeries(a, x) : 1 - gammaContinuedFraction(a, x);
  return clamp01(1 - lower);
}

export const verdictLabels: Record<ForensicVerdict, string> = {
  signature: "Signature verified",
  corrupt: "Corrupted signature",
  anomaly: "LSB anomaly",
  inconclusive: "Inconclusive",
  clear: "No obvious payload",
};
