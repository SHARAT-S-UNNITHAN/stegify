/**
 * Interoperability layer for foreign LSB steganography formats.
 *
 * Stegify stores a signed STGY container. Other tools do not, so this module
 * implements the most common "4-byte length + raw LSB payload" family, plus the
 * exact StegoToolkit layout (sequential / seeded scatter / adaptive edge,
 * AES-256-GCM with PBKDF2-SHA256 at 100k iterations, and Reed-Solomon).
 *
 * The format was reconstructed from the published StegoToolkit page and its
 * client bundle. Everything runs locally in the browser; no data leaves the tab.
 */
import type { PixelBuffer } from "./stego";

export type InteropAlgorithm = "sequential" | "scatter" | "adaptive";
export type InteropChannel = "all" | "r" | "g" | "b";
export type ReedSolomonLevel = "none" | "rs-10" | "rs-20" | "rs-30";

export interface InteropConfig {
  algorithm: InteropAlgorithm;
  channel: InteropChannel;
  /** Bits per channel value for sequential/scatter. Adaptive uses 1 or 2. */
  bitDepth: number;
  /** Scatter seed. Ignored for sequential. Default 42. */
  seed: number | null;
  /** Optional AES-256-GCM passphrase. */
  password: string | null;
  /** Reed-Solomon level. Auto-detects the container when present. */
  rsLevel?: ReedSolomonLevel;
  /** Older adaptive edge map (uses the full byte instead of the top six bits). */
  legacyEdge?: boolean;
}

export interface InteropAnalysis {
  kind: "text" | "binary" | "encrypted" | "noise" | "empty";
  text: string | null;
  entropy: number;
  printableRatio: number;
  flags: string[];
  hint: string;
}

export interface InteropResult {
  found: boolean;
  data: Uint8Array | null;
  format: string;
  label: string;
  config: InteropConfig | null;
  encrypted: boolean;
  decrypted: boolean;
  passwordFailed: boolean;
  rsApplied: boolean;
  rsRecovered: boolean;
  rsDamaged: boolean;
  analysis: InteropAnalysis;
}

export interface InteropCandidate extends InteropResult {
  score: number;
}

export interface InteropEncodeConfig {
  algorithm: InteropAlgorithm;
  channel: InteropChannel;
  bitDepth: number;
  seed: number | null;
  password: string | null;
  rsLevel: ReedSolomonLevel;
}

export interface InteropEncodeResult {
  data: Uint8ClampedArray;
  format: string;
  payloadBytes: number;
  wireBytes: number;
  capacityBytes: number;
  usedPercent: number;
}

const CHANNEL_INDICES: Record<InteropChannel, number[]> = {
  all: [0, 1, 2],
  r: [0],
  g: [1],
  b: [2],
};

const RS_MAGIC_NEW = [82, 83, 67, 50]; // "RSC2"
const RS_MAGIC_OLD = [82, 83, 69, 67]; // "RSEC"
const RS_INDEX: Record<ReedSolomonLevel, number> = {
  none: 0,
  "rs-10": 1,
  "rs-20": 2,
  "rs-30": 3,
};
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const looseDecoder = new TextDecoder("utf-8");

const CTF_PATTERNS = [
  /FLAG\{[A-Za-z0-9_!@#$%^&*()-]{1,80}\}/g,
  /HTB\{[A-Za-z0-9_!@#$%^&*()-]{1,80}\}/g,
  /picoCTF\{[A-Za-z0-9_!@#$%^&*()-]{1,80}\}/g,
  /CHTB\{[A-Za-z0-9_!@#$%^&*()-]{1,80}\}/g,
  /CTF\{[A-Za-z0-9_!@#$%^&*()-]{1,80}\}/g,
  /[A-Z]{2,8}\{[A-Za-z0-9_!@#$%^&*()]{4,60}\}/g,
];

/* -------------------------------------------------------------------------- */
/* GF(256) + Reed-Solomon (matches the StegoToolkit container)                 */
/* -------------------------------------------------------------------------- */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let value = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = value;
    GF_LOG[value] = i;
    value <<= 1;
    if (value & 0x100) value ^= 0x11d;
    value &= 0xff;
  }
  for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255];
}

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function gfDiv(a: number, b: number): number {
  if (b === 0) throw new Error("Reed-Solomon division by zero.");
  if (a === 0) return 0;
  return GF_EXP[(GF_LOG[a] + 255 - GF_LOG[b]) % 255];
}

function gfPow(a: number, power: number): number {
  return GF_EXP[(GF_LOG[a] * power) % 255];
}

function polyMul(left: number[], right: number[]): number[] {
  const result = new Array<number>(left.length + right.length - 1).fill(0);
  for (let i = 0; i < left.length; i += 1) {
    for (let j = 0; j < right.length; j += 1) {
      result[i + j] ^= gfMul(left[i], right[j]);
    }
  }
  return result;
}

function rsGenerator(parity: number): number[] {
  let generator: number[] = [1];
  for (let i = 0; i < parity; i += 1) {
    generator = polyMul(generator, [1, gfPow(2, i)]);
  }
  return generator;
}

function rsEncodeChunk(data: Uint8Array, generator: number[]): Uint8Array {
  const parity = generator.length - 1;
  const work = new Array<number>(data.length + parity).fill(0);
  for (let i = 0; i < data.length; i += 1) work[i] = data[i];
  for (let i = 0; i < data.length; i += 1) {
    const coefficient = work[i];
    if (coefficient === 0) continue;
    for (let j = 1; j < generator.length; j += 1) {
      work[i + j] ^= gfMul(generator[j], coefficient);
    }
  }
  const output = new Uint8Array(data.length + parity);
  output.set(data, 0);
  for (let i = 0; i < parity; i += 1) output[data.length + i] = work[data.length + i];
  return output;
}

function rsSyndromes(block: Uint8Array, parity: number): number[] {
  const result = new Array<number>(parity).fill(0);
  for (let i = 0; i < parity; i += 1) {
    const root = gfPow(2, i);
    let value = 0;
    for (let j = 0; j < block.length; j += 1) value = gfMul(value, root) ^ block[j];
    result[i] = value;
  }
  return result;
}

function berlekampMassey(syndromes: number[]): number[] {
  let locator: number[] = [1];
  let previous: number[] = [1];
  let length = 0;
  let shift = 1;
  let lastDiscrepancy = 1;

  for (let n = 0; n < syndromes.length; n += 1) {
    let discrepancy = syndromes[n];
    for (let i = 1; i <= length; i += 1) {
      discrepancy ^= gfMul(locator[i] ?? 0, syndromes[n - i]);
    }
    if (discrepancy === 0) {
      shift += 1;
      continue;
    }
    const snapshot = locator.slice();
    const scale = gfDiv(discrepancy, lastDiscrepancy);
    while (locator.length < previous.length + shift) locator.push(0);
    for (let i = 0; i < previous.length; i += 1) {
      locator[i + shift] ^= gfMul(scale, previous[i]);
    }
    if (2 * length <= n) {
      length = n + 1 - length;
      previous = snapshot;
      lastDiscrepancy = discrepancy;
      shift = 1;
    } else {
      shift += 1;
    }
  }
  while (locator.length > length + 1) locator.pop();
  return locator;
}

function chienSearch(locator: number[], blockLength: number): number[] {
  const positions: number[] = [];
  for (let i = 0; i < blockLength; i += 1) {
    const root = GF_EXP[(255 - (i % 255)) % 255];
    let value = 0;
    let power = 1;
    for (let j = 0; j < locator.length; j += 1) {
      value ^= gfMul(locator[j], power);
      power = gfMul(power, root);
    }
    if (value === 0) positions.push(blockLength - 1 - i);
  }
  return positions;
}

function forneyMagnitudes(
  syndromes: number[],
  locator: number[],
  positions: number[],
  blockLength: number,
): number[] {
  const omega = new Array<number>(syndromes.length).fill(0);
  for (let i = 0; i < syndromes.length; i += 1) {
    for (let j = 0; j < locator.length && i + j < omega.length; j += 1) {
      omega[i + j] ^= gfMul(locator[j], syndromes[i]);
    }
  }

  return positions.map((position) => {
    const exponent = blockLength - 1 - position;
    const alpha = GF_EXP[exponent % 255];
    const inverse = GF_EXP[(255 - (exponent % 255)) % 255];
    let numerator = 0;
    let power = 1;
    for (let i = 0; i < omega.length; i += 1) {
      numerator ^= gfMul(omega[i], power);
      power = gfMul(power, inverse);
    }
    let denominator = 0;
    power = 1;
    const squared = gfMul(inverse, inverse);
    for (let i = 1; i < locator.length; i += 2) {
      denominator ^= gfMul(locator[i], power);
      power = gfMul(power, squared);
    }
    return denominator === 0 ? 0 : gfMul(alpha, gfDiv(numerator, denominator));
  });
}

function rsCorrectBlock(block: Uint8Array, parity: number): Uint8Array | null {
  const syndromes = rsSyndromes(block, parity);
  if (syndromes.every((value) => value === 0)) return block.slice(0, block.length - parity);

  const locator = berlekampMassey(syndromes);
  const errorCount = locator.length - 1;
  if (errorCount < 1 || 2 * errorCount > block.length) return null;

  const positions = chienSearch(locator, block.length);
  if (positions.length !== errorCount) return null;

  const magnitudes = forneyMagnitudes(syndromes, locator, positions, block.length);
  const fixed = new Uint8Array(block);
  for (let i = 0; i < positions.length; i += 1) fixed[positions[i]] ^= magnitudes[i];

  const check = rsSyndromes(fixed, parity);
  if (!check.every((value) => value === 0)) return null;
  return fixed.slice(0, fixed.length - parity);
}

function hasMagic(bytes: Uint8Array, magic: number[]): boolean {
  return bytes.length >= 16 && magic.every((value, index) => bytes[index] === value);
}

function rsEncode(payload: Uint8Array, level: ReedSolomonLevel): Uint8Array {
  const parity = level === "none" ? 0 : Number(level.slice(3));
  if (!parity) return payload;

  const shardLength = Math.min(255 - parity, 223);
  const generator = rsGenerator(parity);
  const shardCount = Math.ceil(payload.length / shardLength);
  const output = new Uint8Array(16 + payload.length + shardCount * parity);
  output.set(RS_MAGIC_NEW, 0);
  output[4] = 1;
  output[5] = RS_INDEX[level];
  const view = new DataView(output.buffer);
  view.setUint32(6, payload.length, true);
  view.setUint32(10, payload.length, true);
  output[14] = parity;

  let offset = 16;
  for (let start = 0; start < payload.length; start += shardLength) {
    const chunk = payload.subarray(start, Math.min(start + shardLength, payload.length));
    const encoded = rsEncodeChunk(chunk, generator);
    output.set(encoded, offset);
    offset += encoded.length;
  }
  return output;
}

interface RsDecodeResult {
  decoded: Uint8Array;
  recovered: boolean;
  damaged: boolean;
}

function rsDecode(raw: Uint8Array): RsDecodeResult | null {
  if (!hasMagic(raw, RS_MAGIC_NEW)) return null;
  if (raw[4] !== 1) throw new Error(`Unsupported Reed-Solomon version ${raw[4]}.`);

  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const parity = raw[14];
  const shardLength = Math.min(255 - parity, 223);
  const blockLength = shardLength + parity;
  const total = raw.length - 16;
  const declared = [view.getUint32(6, true), view.getUint32(10, true)];
  const originalLength =
    declared.find(
      (value) => 16 + value + Math.ceil(value / shardLength) * parity === raw.length,
    ) ?? Math.min(declared[0], total);

  const output = new Uint8Array(originalLength);
  let written = 0;
  let shards = 0;
  let correctedShards = 0;
  let uncorrectable = 0;

  for (let offset = 16; offset < raw.length && written < originalLength; offset += blockLength) {
    const block = raw.subarray(offset, Math.min(offset + blockLength, raw.length));
    const usable = Math.min(block.length - parity, originalLength - written);
    if (usable <= 0) break;
    shards += 1;
    const corrected = rsCorrectBlock(block, parity);
    if (corrected) {
      correctedShards += 1;
      output.set(corrected.subarray(0, usable), written);
    } else {
      uncorrectable += 1;
      output.set(block.subarray(0, usable), written);
    }
    written += usable;
  }

  return {
    decoded: output,
    recovered: correctedShards > 0 && uncorrectable === 0,
    damaged: uncorrectable > 0,
  };
}

/* -------------------------------------------------------------------------- */
/* AES-256-GCM (StegoToolkit envelope: len | salt | iv | ciphertext+tag)       */
/* -------------------------------------------------------------------------- */

const AES_ITERATIONS = 100_000;

function webCrypto(): Crypto {
  if (!globalThis.crypto?.subtle) throw new Error("Web Crypto is unavailable in this browser.");
  return globalThis.crypto;
}

async function deriveAesKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await webCrypto().subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return webCrypto().subtle.deriveKey(
    { name: "PBKDF2", salt: salt as unknown as BufferSource, iterations: AES_ITERATIONS, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function aesEncrypt(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  if (!password) throw new Error("A passphrase is required for encryption.");
  const salt = webCrypto().getRandomValues(new Uint8Array(16));
  const iv = webCrypto().getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(password, salt);
  const ciphertext = new Uint8Array(
    await webCrypto().subtle.encrypt({ name: "AES-GCM", iv }, key, bytes as unknown as BufferSource),
  );
  const output = new Uint8Array(32 + ciphertext.length);
  new DataView(output.buffer).setUint32(0, ciphertext.length, false);
  output.set(salt, 4);
  output.set(iv, 20);
  output.set(ciphertext, 32);
  return output;
}

async function aesDecrypt(envelope: Uint8Array, password: string): Promise<Uint8Array> {
  if (envelope.length < 32) throw new Error("Invalid encrypted payload.");
  const salt = envelope.slice(4, 20);
  const iv = envelope.slice(20, 32);
  const ciphertext = envelope.slice(32);
  const key = await deriveAesKey(password, salt);
  try {
    const plaintext = await webCrypto().subtle.decrypt(
      { name: "AES-GCM", iv },
      key,
      ciphertext as unknown as BufferSource,
    );
    return new Uint8Array(plaintext);
  } catch {
    throw new Error("Decryption failed — wrong passphrase or damaged payload.");
  }
}

/** The StegoToolkit AES envelope is a 4-byte ciphertext length plus 32 bytes. */
export function looksEncrypted(bytes: Uint8Array): boolean {
  if (bytes.length < 48) return false;
  const declared = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, false);
  return declared >= 16 && declared === bytes.length - 32;
}

/* -------------------------------------------------------------------------- */
/* Bit streams                                                                */
/* -------------------------------------------------------------------------- */

class Lcg {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  next(): number {
    this.state = (Math.imul(1664525, this.state) + 1013904223) >>> 0;
    return this.state / 0x100000000;
  }

  nextInt(bound: number): number {
    return Math.floor(this.next() * bound);
  }
}

/** Fisher-Yates pixel permutation, identical to StegoToolkit's seeded scatter. */
function shuffleOrder(size: number, seed: number): Uint32Array {
  const order = new Uint32Array(size);
  for (let i = 0; i < size; i += 1) order[i] = i;
  const random = new Lcg(seed);
  for (let i = size - 1; i > 0; i -= 1) {
    const j = random.nextInt(i + 1);
    const temp = order[i];
    order[i] = order[j];
    order[j] = temp;
  }
  return order;
}

function sobel(
  pixels: PixelBuffer,
  x: number,
  y: number,
  legacy: boolean,
): number {
  const { width, height, data } = pixels;
  const mask = legacy ? 255 : 252;
  const at = (px: number, py: number): number => {
    if (px < 0 || py < 0 || px >= width || py >= height) return 0;
    const index = (py * width + px) * 4;
    return ((data[index] & mask) + (data[index + 1] & mask) + (data[index + 2] & mask)) / 3;
  };
  const gx =
    -at(x - 1, y - 1) + at(x + 1, y - 1) - 2 * at(x - 1, y) + 2 * at(x + 1, y) - at(x - 1, y + 1) + at(x + 1, y + 1);
  const gy =
    -at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1) + at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1);
  return Math.sqrt(gx * gx + gy * gy);
}

interface StreamOptions {
  algorithm: InteropAlgorithm;
  channels: number[];
  bitDepth: number;
  seed: number | null;
  legacyEdge?: boolean;
}

/** Yields payload bits in the same order the foreign encoder wrote them. */
function* bitStream(pixels: PixelBuffer, options: StreamOptions): Generator<number> {
  const { width, height, data } = pixels;
  const total = width * height;
  const order =
    options.algorithm === "scatter" || (options.algorithm === "adaptive" && options.seed !== null)
      ? shuffleOrder(total, options.seed ?? 42)
      : null;

  for (let i = 0; i < total; i += 1) {
    const pixel = order ? order[i] : i;
    const bits =
      options.algorithm === "adaptive"
        ? sobel(pixels, pixel % width, Math.floor(pixel / width), Boolean(options.legacyEdge)) > 30
          ? 2
          : 1
        : Math.max(1, Math.min(3, options.bitDepth || 1));
    const mask = (1 << bits) - 1;
    for (const channel of options.channels) {
      const value = data[pixel * 4 + channel] & mask;
      for (let bit = bits - 1; bit >= 0; bit -= 1) yield (value >> bit) & 1;
    }
  }
}

function takeBits(stream: Generator<number>, count: number): number[] {
  const bits: number[] = [];
  while (bits.length < count) {
    const next = stream.next();
    if (next.done) break;
    bits.push(next.value);
  }
  return bits;
}

function bitsToUint(bits: number[]): number {
  let value = 0;
  for (const bit of bits) value = (value << 1) | bit;
  return value >>> 0;
}

function bitsToBytes(bits: number[]): Uint8Array {
  const bytes = new Uint8Array(Math.floor(bits.length / 8));
  for (let i = 0; i < bytes.length; i += 1) {
    let value = 0;
    for (let bit = 0; bit < 8; bit += 1) value = (value << 1) | (bits[i * 8 + bit] ?? 0);
    bytes[i] = value;
  }
  return bytes;
}

/**
 * Reads a length-prefixed payload from a bit stream.
 * `lengthWidth` is 2 or 4 bytes; `lengthLittleEndian` selects the byte order.
 */
function readPrefixedPayload(
  stream: Generator<number>,
  maxPayload: number,
  lengthWidth: 2 | 4,
  lengthLittleEndian: boolean,
): Uint8Array | null {
  const lengthBits = takeBits(stream, lengthWidth * 8);
  if (lengthBits.length < lengthWidth * 8) return null;

  let declared = 0;
  if (lengthLittleEndian) {
    for (let byte = lengthWidth - 1; byte >= 0; byte -= 1) {
      let value = 0;
      for (let bit = 0; bit < 8; bit += 1) value = (value << 1) | lengthBits[byte * 8 + bit];
      declared = declared * 256 + value;
    }
  } else {
    declared = bitsToUint(lengthBits);
  }

  if (declared < 0 || declared > maxPayload || declared > 5_000_000) return null;
  if (declared === 0) return new Uint8Array(0);

  const payloadBits = takeBits(stream, declared * 8);
  if (payloadBits.length < declared * 8) return null;
  return bitsToBytes(payloadBits);
}

function channelCount(channel: InteropChannel): number {
  return CHANNEL_INDICES[channel].length;
}

export function interopCapacity(pixels: PixelBuffer, config: InteropConfig): number {
  const total = pixels.width * pixels.height;
  const channels = channelCount(config.channel);
  if (config.algorithm === "adaptive") {
    return Math.max(0, Math.floor((total * channels * 2) / 8) - 4);
  }
  const bits = Math.max(1, Math.min(3, config.bitDepth || 1));
  return Math.max(0, Math.floor((total * channels * bits) / 8) - 4);
}

/* -------------------------------------------------------------------------- */
/* Extraction                                                                 */
/* -------------------------------------------------------------------------- */

function analyzeBytes(bytes: Uint8Array): InteropAnalysis {
  if (bytes.length === 0) {
    return {
      kind: "empty",
      text: null,
      entropy: 0,
      printableRatio: 0,
      flags: [],
      hint: "No payload was found.",
    };
  }

  const counts = new Array<number>(256).fill(0);
  for (const value of bytes) counts[value] += 1;
  let entropy = 0;
  for (const count of counts) {
    if (!count) continue;
    const probability = count / bytes.length;
    entropy -= probability * Math.log2(probability);
  }

  const flags: string[] = [];
  if (looksEncrypted(bytes)) {
    return {
      kind: "encrypted",
      text: null,
      entropy,
      printableRatio: 0,
      flags,
      hint: "AES-256-GCM envelope detected. Enter the passphrase and scan again.",
    };
  }
  if (hasMagic(bytes, RS_MAGIC_NEW) || hasMagic(bytes, RS_MAGIC_OLD)) {
    return {
      kind: "binary",
      text: null,
      entropy,
      printableRatio: 0,
      flags,
      hint: "A Reed-Solomon container is present but could not be decoded.",
    };
  }

  let printable = 0;
  for (const value of bytes) {
    if ((value >= 32 && value < 127) || value === 9 || value === 10 || value === 13) printable += 1;
  }
  const printableRatio = printable / bytes.length;

  for (const pattern of CTF_PATTERNS) {
    for (const match of looseDecoder.decode(bytes).matchAll(pattern)) {
      if (!flags.includes(match[0])) flags.push(match[0]);
    }
  }

  const decodeUtf8 = (): string | null => {
    try {
      const text = decoder.decode(bytes);
      let valid = 0;
      let codePoints = 0;
      for (const character of text) {
        codePoints += 1;
        const code = character.codePointAt(0) ?? 0;
        if (code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 127 && !(code >= 128 && code < 160))) {
          valid += 1;
        }
      }
      return codePoints > 0 && valid / codePoints >= 0.9 ? text : null;
    } catch {
      return null;
    }
  };

  const utf8 = decodeUtf8();
  if (utf8 !== null) {
    return {
      kind: "text",
      text: utf8,
      entropy,
      printableRatio,
      flags,
      hint: flags.length ? `CTF flag detected: ${flags[0]}` : "Plain text recovered.",
    };
  }

  if (printableRatio > 0.7 && entropy < 6.5) {
    try {
      const text = decoder.decode(bytes);
      return {
        kind: "text",
        text,
        entropy,
        printableRatio,
        flags,
        hint: flags.length ? `CTF flag detected: ${flags[0]}` : "Plain text recovered.",
      };
    } catch {
      return {
        kind: "binary",
        text: null,
        entropy,
        printableRatio,
        flags,
        hint: "Binary data recovered.",
      };
    }
  }

  if (entropy > 7.5) {
    return {
      kind: "encrypted",
      text: null,
      entropy,
      printableRatio,
      flags,
      hint: "High entropy — encrypted or compressed data, or random noise.",
    };
  }
  if (printableRatio > 0.4) {
    return {
      kind: "binary",
      text: null,
      entropy,
      printableRatio,
      flags,
      hint: "Mixed binary/text data recovered.",
    };
  }
  return {
    kind: "noise",
    text: null,
    entropy,
    printableRatio,
    flags,
    hint: "Output looks random at this configuration.",
  };
}

function describe(config: InteropConfig, format: string): string {
  const channel = config.channel === "all" ? "RGB" : config.channel.toUpperCase();
  const placement =
    config.algorithm === "adaptive"
      ? "adaptive edge"
      : config.algorithm === "scatter"
        ? `scatter seed ${config.seed ?? 42}`
        : "sequential";
  return `${format} · ${placement} · ${channel} · ${config.bitDepth}-bit`;
}

function emptyResult(label: string, config: InteropConfig | null): InteropResult {
  return {
    found: false,
    data: null,
    format: "none",
    label,
    config,
    encrypted: false,
    decrypted: false,
    passwordFailed: false,
    rsApplied: false,
    rsRecovered: false,
    rsDamaged: false,
    analysis: analyzeBytes(new Uint8Array()),
  };
}

/** Debug/readout helper: returns the declared 4-byte length, if any. */
export function peekForeignLength(pixels: PixelBuffer, config: InteropConfig): number | null {
  const channels = CHANNEL_INDICES[config.channel];
  const stream = bitStream(pixels, {
    algorithm: config.algorithm,
    channels,
    bitDepth: config.bitDepth,
    seed: config.algorithm === "scatter" ? (config.seed ?? 42) : config.algorithm === "adaptive" ? config.seed : null,
    legacyEdge: config.legacyEdge,
  });
  const bits = takeBits(stream, 32);
  if (bits.length < 32) return null;
  return bitsToUint(bits);
}

function rawStegoToolkit(pixels: PixelBuffer, config: InteropConfig): Uint8Array | null {
  const channels = CHANNEL_INDICES[config.channel];
  const capacity = interopCapacity(pixels, config);
  if (capacity <= 0) return null;
  const stream = bitStream(pixels, {
    algorithm: config.algorithm,
    channels,
    bitDepth: config.bitDepth,
    seed: config.algorithm === "scatter" ? (config.seed ?? 42) : config.algorithm === "adaptive" ? config.seed : null,
    legacyEdge: config.legacyEdge,
  });
  return readPrefixedPayload(stream, capacity, 4, false);
}

function rawGeneric(
  pixels: PixelBuffer,
  config: InteropConfig,
  lengthWidth: 2 | 4,
  lengthLittleEndian: boolean,
): Uint8Array | null {
  const channels = CHANNEL_INDICES[config.channel];
  const total = pixels.width * pixels.height;
  const bits = Math.max(1, Math.min(3, config.bitDepth || 1));
  const capacity = Math.floor((total * channels.length * bits) / 8);
  if (capacity <= lengthWidth) return null;
  const stream = bitStream(pixels, {
    algorithm: "sequential",
    channels,
    bitDepth: bits,
    seed: null,
  });
  return readPrefixedPayload(stream, capacity - lengthWidth, lengthWidth, lengthLittleEndian);
}

async function postProcess(
  raw: Uint8Array,
  config: InteropConfig,
): Promise<Omit<InteropResult, "format" | "label" | "config">> {
  let data = raw;
  let rsApplied = false;
  let rsRecovered = false;
  let rsDamaged = false;
  let decrypted = false;
  let passwordFailed = false;
  let encrypted = looksEncrypted(data);

  if (hasMagic(data, RS_MAGIC_NEW)) {
    try {
      const decoded = rsDecode(data);
      if (decoded) {
        data = decoded.decoded;
        rsApplied = true;
        rsRecovered = decoded.recovered;
        rsDamaged = decoded.damaged;
        encrypted = looksEncrypted(data);
      }
    } catch {
      // Leave the container as-is; the analysis will explain it.
    }
  }

  if (config.password) {
    if (encrypted) {
      try {
        data = await aesDecrypt(data, config.password);
        decrypted = true;
        encrypted = false;
      } catch {
        passwordFailed = true;
      }
    }
  }

  return {
    found: true,
    data,
    encrypted,
    decrypted,
    passwordFailed,
    rsApplied,
    rsRecovered,
    rsDamaged,
    analysis: analyzeBytes(data),
  };
}

export async function extractForeign(
  pixels: PixelBuffer,
  config: InteropConfig,
): Promise<InteropResult> {
  const raw = rawStegoToolkit(pixels, config);
  if (!raw) {
    return emptyResult(describe(config, "StegoToolkit"), config);
  }
  const processed = await postProcess(raw, config);
  return {
    ...processed,
    format: "stegotoolkit",
    label: describe(config, "StegoToolkit"),
    config,
  };
}

/** Tries the generic BE/LE 16/32-bit length prefixes at one configuration. */
export async function extractGenericFormat(
  pixels: PixelBuffer,
  config: InteropConfig,
): Promise<InteropResult | null> {
  return extractGeneric(pixels, { ...config, algorithm: "sequential" });
}

/** Performs a small set of endianness/length-width probes around the generic format. */
async function extractGeneric(
  pixels: PixelBuffer,
  config: InteropConfig,
): Promise<InteropResult | null> {
  const variants: Array<{ width: 2 | 4; little: boolean; name: string }> = [
    { width: 4, little: false, name: "generic LSB · BE32" },
    { width: 4, little: true, name: "generic LSB · LE32" },
    { width: 2, little: false, name: "generic LSB · BE16" },
    { width: 2, little: true, name: "generic LSB · LE16" },
  ];
  for (const variant of variants) {
    const raw = rawGeneric(pixels, config, variant.width, variant.little);
    if (!raw) continue;
    const processed = await postProcess(raw, config);
    if (processed.analysis.kind === "text" || processed.analysis.kind === "encrypted" || processed.decrypted) {
      return {
        ...processed,
        format: "generic",
        label: describe(config, variant.name),
        config,
      };
    }
  }
  return null;
}

function score(result: InteropResult): number {
  if (!result.found) return 0;
  let value = 0;
  if (result.analysis.kind === "text") value += 100;
  else if (result.decrypted) value += 95;
  else if (result.analysis.kind === "encrypted") value += 70;
  else if (result.analysis.kind === "binary") value += 40;
  else if (result.analysis.kind === "noise") value += 5;
  if (result.analysis.flags.length) value += 15;
  if (result.rsApplied) value += 8;
  if (result.analysis.text && result.analysis.text.length > 12) value += 4;
  return value;
}

const CHANNELS: InteropChannel[] = ["all", "r", "g", "b"];
const BIT_DEPTHS = [1, 2, 3];

/** The 28 configurations StegoToolkit's own Auto-Detect scans. */
export function stegoToolkitConfigs(): InteropConfig[] {
  const configs: InteropConfig[] = [];
  for (const bitDepth of BIT_DEPTHS) {
    for (const channel of CHANNELS) {
      configs.push({
        algorithm: "sequential",
        channel,
        bitDepth,
        seed: null,
        password: null,
        rsLevel: "none",
      });
    }
  }
  for (const channel of CHANNELS) {
    configs.push({
      algorithm: "adaptive",
      channel,
      bitDepth: 1,
      seed: null,
      password: null,
      rsLevel: "none",
    });
  }
  for (const bitDepth of BIT_DEPTHS) {
    for (const channel of CHANNELS) {
      configs.push({
        algorithm: "scatter",
        channel,
        bitDepth,
        seed: 42,
        password: null,
        rsLevel: "none",
      });
    }
  }
  return configs;
}

export interface AutoDetectOptions {
  password?: string | null;
  includeGeneric?: boolean;
  includeLegacyEdge?: boolean;
  signal?: AbortSignal;
}

/**
 * Tries the StegoToolkit matrix and (optionally) generic length-prefix variants.
 * Results are scored and returned best-first.
 */
export async function autoDetectForeign(
  pixels: PixelBuffer,
  options: AutoDetectOptions = {},
): Promise<InteropCandidate[]> {
  const password = options.password?.length ? options.password : null;
  const candidates: InteropCandidate[] = [];

  const attempt = async (config: InteropConfig) => {
    if (options.signal?.aborted) return;
    const result = await extractForeign(pixels, config);
    if (!result.found) return;
    if (result.analysis.kind === "empty" || result.analysis.kind === "noise") return;
    candidates.push({ ...result, score: score(result) });
  };

  for (const base of stegoToolkitConfigs()) {
    await attempt({ ...base, password });
    if (options.includeLegacyEdge && base.algorithm === "adaptive") {
      await attempt({ ...base, password, legacyEdge: true });
    }
  }

  if (options.includeGeneric) {
    for (const bitDepth of BIT_DEPTHS) {
      for (const channel of CHANNELS) {
        const config: InteropConfig = {
          algorithm: "sequential",
          channel,
          bitDepth,
          seed: null,
          password,
          rsLevel: "none",
        };
        const result = await extractGeneric(pixels, config);
        if (result) candidates.push({ ...result, score: score(result) });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score || (a.data?.length ?? 0) - (b.data?.length ?? 0));
  return candidates;
}

/* -------------------------------------------------------------------------- */
/* Encoding                                                                   */
/* -------------------------------------------------------------------------- */

export async function encodeForeign(
  pixels: PixelBuffer,
  payload: Uint8Array,
  config: InteropEncodeConfig,
): Promise<InteropEncodeResult> {
  const channels = CHANNEL_INDICES[config.channel];
  const total = pixels.width * pixels.height;
  const bitDepth = Math.max(1, Math.min(3, config.bitDepth || 1));

  let wire = payload;
  if (config.password) wire = await aesEncrypt(wire, config.password);
  if (config.rsLevel !== "none") wire = rsEncode(wire, config.rsLevel);

  const wrapper = new Uint8Array(4 + wire.length);
  new DataView(wrapper.buffer).setUint32(0, wire.length, false);
  wrapper.set(wire, 4);

  const capacity =
    config.algorithm === "adaptive"
      ? Math.max(0, Math.floor((total * channels.length * 2) / 8) - 4)
      : Math.max(0, Math.floor((total * channels.length * bitDepth) / 8) - 4);

  if (wrapper.length > capacity + 4) {
    throw new Error(
      `Payload is ${wrapper.length} bytes but this configuration holds ${capacity} bytes.`,
    );
  }

  const output = new Uint8ClampedArray(pixels.data);
  const order =
    config.algorithm === "scatter" ? shuffleOrder(total, config.seed ?? 42) : null;
  const totalBits = wrapper.length * 8;
  let written = 0;

  outer: for (let i = 0; i < total; i += 1) {
    const pixel = order ? order[i] : i;
    const bits =
      config.algorithm === "adaptive"
        ? sobel(pixels, pixel % pixels.width, Math.floor(pixel / pixels.width), false) > 30
          ? 2
          : 1
        : bitDepth;
    const mask = (1 << bits) - 1;
    for (const channel of channels) {
      if (written >= totalBits) break outer;
      let value = 0;
      let used = 0;
      for (let bit = 0; bit < bits && written < totalBits; bit += 1, written += 1) {
        value = (value << 1) | ((wrapper[written >> 3] >> (7 - (written & 7))) & 1);
        used += 1;
      }
      // A short final group must be left-aligned so the decoder reads the same
      // MSB-first bit positions the stream generator exposes.
      value <<= bits - used;
      output[pixel * 4 + channel] = (output[pixel * 4 + channel] & ~mask) | value;
    }
  }

  const format =
    config.algorithm === "adaptive"
      ? "StegoToolkit-compatible · adaptive edge"
      : config.algorithm === "scatter"
        ? `StegoToolkit-compatible · scatter seed ${config.seed ?? 42}`
        : "StegoToolkit-compatible · sequential";

  return {
    data: output,
    format,
    payloadBytes: payload.length,
    wireBytes: wrapper.length,
    capacityBytes: capacity,
    usedPercent: capacity > 0 ? ((wrapper.length - 4) / capacity) * 100 : 0,
  };
}

/** Bytes the encoder will actually hide, for a live capacity readout. */
export function encodedWireSize(payloadBytes: number, config: InteropEncodeConfig): number {
  let size = payloadBytes;
  if (config.password) size += 32;
  if (config.rsLevel !== "none") {
    const parity = Number(config.rsLevel.slice(3));
    size = 16 + size + Math.ceil(size / Math.min(255 - parity, 223)) * parity;
  }
  return size + 4;
}
