import { crc32 } from "./bytes";

export interface PixelBuffer {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export const MAGIC = "STGY";
export const STEGO_VERSION = 2;
export const FLAG_ENCRYPTED = 1;
export const FLAG_SCATTERED = 1 << 1;
export const FLAG_MATCHING = 1 << 2;
export const HEADER_BYTES = 14;
export const ENCRYPTION_OVERHEAD = 16 + 12 + 16; // salt + IV + GCM tag

export interface StegoHeader {
  magic: string;
  version: number;
  flags: number;
  encrypted: boolean;
  scattered: boolean;
  matching: boolean;
  payloadLength: number;
  crc: number;
}

export interface EmbedOptions {
  encrypted?: boolean;
  /** Keyed Feistel permutation over RGB channels. Presence enables scattered placement. */
  scatterKey?: Uint8Array | null;
  /** Use LSB matching (±1 adjustment) instead of direct LSB replacement. */
  matching?: boolean;
}

export interface EmbedResult {
  data: Uint8ClampedArray;
  header: StegoHeader;
  changedBits: number;
  capacity: number;
}

export type ExtractionResult =
  | {
      found: false;
      reason: string;
    }
  | {
      found: true;
      header: StegoHeader;
      payload: Uint8Array | null;
      crcValid: boolean;
      error?: string;
    };

/** One usable bit per RGB channel. */
export function totalChannels(width: number, height: number): number {
  return width * height * 3;
}

export function capacityBytes(width: number, height: number): number {
  return Math.floor(totalChannels(width, height) / 8);
}

export function maxPayloadBytes(width: number, height: number): number {
  return Math.max(
    0,
    Math.floor((totalChannels(width, height) - HEADER_BYTES * 8) / 8),
  );
}

export function payloadSizeForText(textBytes: number, encrypted: boolean): number {
  return textBytes + (encrypted ? ENCRYPTION_OVERHEAD : 0);
}

/** A permutation over [0, size), or the identity when no key is supplied. */
interface ScatterMap {
  at(index: number): number;
  keyed: boolean;
}

const IDENTITY_MAP: ScatterMap = { at: (index) => index, keyed: false };

function seedWords(key: Uint8Array): Uint32Array {
  const words = new Uint32Array(8);
  const view = new DataView(key.buffer, key.byteOffset, key.byteLength);
  for (let i = 0; i < words.length; i += 1) {
    if (key.byteLength >= 4) {
      const offset = (i * 4) % (key.byteLength - 3);
      words[i] = view.getUint32(offset, false);
    }
    // Mix so repeated short keys still produce independent round constants.
    words[i] =
      Math.imul(words[i] ^ (i + 1) * 0x9e3779b9, 0x85ebca6b) >>> 0;
  }
  return words;
}

function mix32(value: number): number {
  let x = value >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

/**
 * Builds a keyed pseudo-random permutation using a 6-round Feistel network with
 * cycle walking. This gives a bijection over an arbitrary domain without
 * allocating a multi-megabyte shuffle table.
 */
function createScatterMap(size: number, key?: Uint8Array | null): ScatterMap {
  if (!key || key.byteLength < 4 || size <= 1) return IDENTITY_MAP;

  let half = 1;
  while (2 ** (2 * half) < size) half += 1;
  if (half > 15) return IDENTITY_MAP; // Images this large are impractical in a browser.

  const mask = 2 ** half - 1;
  const domainHalf = 2 ** half;
  const words = seedWords(key);
  const ROUNDS = 6;

  function feistel(input: number): number {
    let left = Math.floor(input / domainHalf) & mask;
    let right = input & mask;
    for (let round = 0; round < ROUNDS; round += 1) {
      const f =
        mix32(right ^ words[round & 7] ^ Math.imul(round + 1, 0x9e3779b9)) &
        mask;
      const nextRight = (left ^ f) & mask;
      left = right;
      right = nextRight;
    }
    return (left * domainHalf + right) >>> 0;
  }

  return {
    keyed: true,
    at(index: number): number {
      let value = feistel(index);
      let guard = 0;
      // Cycle-walk through the power-of-two domain until we land in [0, size).
      while (value >= size && guard < 64) {
        value = feistel(value);
        guard += 1;
      }
      return value >= size ? index : value;
    },
  };
}

function channelByteIndex(channel: number): number {
  return Math.floor(channel / 3) * 4 + (channel % 3);
}

function readChannelBit(data: Uint8ClampedArray, channel: number): number {
  return data[channelByteIndex(channel)] & 1;
}

function writeChannelBit(
  data: Uint8ClampedArray,
  channel: number,
  bit: number,
  matching: boolean,
  random: () => number,
): number {
  const index = channelByteIndex(channel);
  const value = data[index];
  if ((value & 1) === bit) return 0;

  if (!matching) {
    data[index] = (value & 0xfe) | bit;
    return 1;
  }

  // LSB matching: nudge by ±1 instead of overwriting the LSB. This keeps the
  // histogram closer to the cover image and weakens chi-square pair detectors.
  let direction: number;
  if (value === 0) direction = 1;
  else if (value === 255) direction = -1;
  else direction = random() < 0.5 ? -1 : 1;
  data[index] = value + direction;
  return 1;
}

function readStreamBytes(
  data: Uint8ClampedArray,
  byteCount: number,
  map: ScatterMap,
  startByte = 0,
): Uint8Array {
  const result = new Uint8Array(byteCount);
  const startBit = startByte * 8;
  for (let byte = 0; byte < byteCount; byte += 1) {
    let value = 0;
    for (let bit = 0; bit < 8; bit += 1) {
      const logicalBit = startBit + byte * 8 + bit;
      value = (value << 1) | readChannelBit(data, map.at(logicalBit));
    }
    result[byte] = value;
  }
  return result;
}

function writeStreamBytes(
  data: Uint8ClampedArray,
  bytes: Uint8Array,
  map: ScatterMap,
  matching: boolean,
  random: () => number,
): number {
  let changed = 0;
  for (let byte = 0; byte < bytes.length; byte += 1) {
    const value = bytes[byte];
    for (let bit = 0; bit < 8; bit += 1) {
      const logicalBit = byte * 8 + bit;
      const next = (value >> (7 - bit)) & 1;
      changed += writeChannelBit(
        data,
        map.at(logicalBit),
        next,
        matching,
        random,
      );
    }
  }
  return changed;
}

function makeRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x9e3779b9) >>> 0;
    return mix32(state) / 0x100000000;
  };
}

function buildHeader(payloadLength: number, flags: number, crc: number): Uint8Array {
  const bytes = new Uint8Array(HEADER_BYTES);
  for (let i = 0; i < 4; i += 1) bytes[i] = MAGIC.charCodeAt(i);
  bytes[4] = STEGO_VERSION;
  bytes[5] = flags;
  const view = new DataView(bytes.buffer);
  view.setUint32(6, payloadLength, false);
  view.setUint32(10, crc, false);
  return bytes;
}

export function parseHeaderBytes(bytes: Uint8Array): StegoHeader | null {
  if (bytes.length < HEADER_BYTES) return null;
  const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (magic !== MAGIC) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const flags = bytes[5];
  return {
    magic,
    version: bytes[4],
    flags,
    encrypted: (flags & FLAG_ENCRYPTED) !== 0,
    scattered: (flags & FLAG_SCATTERED) !== 0,
    matching: (flags & FLAG_MATCHING) !== 0,
    payloadLength: view.getUint32(6, false),
    crc: view.getUint32(10, false),
  };
}

export function readHeader(
  pixels: PixelBuffer,
  options: { scatterKey?: Uint8Array | null } = {},
): StegoHeader | null {
  const channels = totalChannels(pixels.width, pixels.height);
  if (channels < HEADER_BYTES * 8) return null;
  const map = createScatterMap(channels, options.scatterKey);
  return parseHeaderBytes(readStreamBytes(pixels.data, HEADER_BYTES, map));
}

export function readLsbBytes(
  pixels: PixelBuffer,
  byteCount: number,
  startByte = 0,
  options: { scatterKey?: Uint8Array | null } = {},
): Uint8Array {
  const capacity = capacityBytes(pixels.width, pixels.height);
  const available = capacity - startByte;
  const count = Math.max(0, Math.min(byteCount, available));
  const map = createScatterMap(
    totalChannels(pixels.width, pixels.height),
    options.scatterKey,
  );
  return readStreamBytes(pixels.data, count, map, startByte);
}

export function embedPayload(
  pixels: PixelBuffer,
  payload: Uint8Array,
  options: EmbedOptions = {},
): EmbedResult {
  const channels = totalChannels(pixels.width, pixels.height);
  const capacity = Math.floor(channels / 8);
  const maxPayload = Math.floor((channels - HEADER_BYTES * 8) / 8);
  if (capacity < HEADER_BYTES) {
    throw new Error("Image is too small to carry a Stegify payload.");
  }
  if (payload.length > maxPayload) {
    throw new Error(
      `Payload is ${payload.length} bytes, but this image only holds ${maxPayload} bytes.`,
    );
  }

  const encrypted = Boolean(options.encrypted);
  const scattered = Boolean(options.scatterKey && options.scatterKey.byteLength >= 4);
  const matching = Boolean(options.matching);
  let flags = 0;
  if (encrypted) flags |= FLAG_ENCRYPTED;
  if (scattered) flags |= FLAG_SCATTERED;
  if (matching) flags |= FLAG_MATCHING;

  const checksum = crc32(payload);
  const headerBytes = buildHeader(payload.length, flags, checksum);
  const map = createScatterMap(channels, options.scatterKey);
  const random = makeRandom(
    scattered ? crc32(options.scatterKey!) ^ payload.length : 0x51ed270b,
  );

  // Header + payload form one logical bit stream, so the scatter index stays aligned.
  const stream = new Uint8Array(HEADER_BYTES + payload.length);
  stream.set(headerBytes, 0);
  stream.set(payload, HEADER_BYTES);

  const combined = new Uint8ClampedArray(pixels.data);
  const changedBits = writeStreamBytes(combined, stream, map, matching, random);

  return {
    data: combined,
    header: {
      magic: MAGIC,
      version: STEGO_VERSION,
      flags,
      encrypted,
      scattered,
      matching,
      payloadLength: payload.length,
      crc: checksum,
    },
    changedBits,
    capacity,
  };
}

export function extractPayload(
  pixels: PixelBuffer,
  options: { scatterKey?: Uint8Array | null } = {},
): ExtractionResult {
  const channels = totalChannels(pixels.width, pixels.height);
  const capacity = Math.floor(channels / 8);
  if (capacity < HEADER_BYTES) {
    return { found: false, reason: "Image is too small to contain a Stegify header." };
  }

  const map = createScatterMap(channels, options.scatterKey);
  const header = parseHeaderBytes(readStreamBytes(pixels.data, HEADER_BYTES, map));
  if (!header) {
    return {
      found: false,
      reason: options.scatterKey
        ? "No keyed STGY signature found with that passphrase."
        : "No STGY signature in the sequential RGB least-significant bits.",
    };
  }
  if (header.version !== STEGO_VERSION) {
    return {
      found: true,
      header,
      payload: null,
      crcValid: false,
      error: `Unsupported payload version ${header.version}. This build reads v${STEGO_VERSION}.`,
    };
  }
  if (header.scattered && !options.scatterKey) {
    return {
      found: true,
      header,
      payload: null,
      crcValid: false,
      error: "This payload is keyed. Enter its passphrase to unlock the scatter map.",
    };
  }
  const maxPayload = Math.floor((channels - HEADER_BYTES * 8) / 8);
  if (header.payloadLength > maxPayload) {
    return {
      found: true,
      header,
      payload: null,
      crcValid: false,
      error: "The declared payload length exceeds this image's capacity.",
    };
  }

  const payload = readStreamBytes(
    pixels.data,
    header.payloadLength,
    map,
    HEADER_BYTES,
  );
  const crcValid = crc32(payload) === header.crc;
  return { found: true, header, payload, crcValid };
}
