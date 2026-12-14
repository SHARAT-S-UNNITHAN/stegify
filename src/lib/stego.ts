import { crc32 } from "./bytes";

export interface PixelBuffer {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export const MAGIC = "STGY";
export const STEGO_VERSION = 1;
export const FLAG_ENCRYPTED = 1;
export const HEADER_BYTES = 14;
export const ENCRYPTION_OVERHEAD = 16 + 12 + 16; // salt + IV + GCM tag

export interface StegoHeader {
  magic: string;
  version: number;
  flags: number;
  encrypted: boolean;
  payloadLength: number;
  crc: number;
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

export function capacityBytes(width: number, height: number): number {
  return Math.floor((width * height * 3) / 8);
}

export function maxPayloadBytes(width: number, height: number): number {
  return Math.max(0, capacityBytes(width, height) - HEADER_BYTES);
}

export function payloadSizeForText(textBytes: number, encrypted: boolean): number {
  return textBytes + (encrypted ? ENCRYPTION_OVERHEAD : 0);
}

function buildHeader(payloadLength: number, encrypted: boolean): Uint8Array {
  const bytes = new Uint8Array(HEADER_BYTES);
  for (let i = 0; i < 4; i += 1) bytes[i] = MAGIC.charCodeAt(i);
  bytes[4] = STEGO_VERSION;
  bytes[5] = encrypted ? FLAG_ENCRYPTED : 0;
  const view = new DataView(bytes.buffer);
  view.setUint32(6, payloadLength, false);
  view.setUint32(10, crc32(new Uint8Array(0)), false);
  return bytes;
}

export function parseHeaderBytes(bytes: Uint8Array): StegoHeader | null {
  if (bytes.length < HEADER_BYTES) return null;
  const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (magic !== MAGIC) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    magic,
    version: bytes[4],
    flags: bytes[5],
    encrypted: (bytes[5] & FLAG_ENCRYPTED) !== 0,
    payloadLength: view.getUint32(6, false),
    crc: view.getUint32(10, false),
  };
}

function channelIndex(channel: number): number {
  return Math.floor(channel / 3) * 4 + (channel % 3);
}

function getBit(data: Uint8ClampedArray, bitIndex: number): number {
  const channel = bitIndex >>> 3;
  const shift = 7 - (bitIndex & 7);
  return (data[channelIndex(channel)] >> shift) & 1;
}

function setBit(
  data: Uint8ClampedArray,
  bitIndex: number,
  bit: number,
): number {
  const channel = bitIndex >>> 3;
  const shift = 7 - (bitIndex & 7);
  const index = channelIndex(channel);
  const previous = (data[index] >> shift) & 1;
  if (previous === bit) return 0;
  data[index] = (data[index] & ~(1 << shift)) | (bit << shift);
  return 1;
}

function readBytes(
  data: Uint8ClampedArray,
  byteCount: number,
  startBit = 0,
): Uint8Array {
  const result = new Uint8Array(byteCount);
  for (let byte = 0; byte < byteCount; byte += 1) {
    let value = 0;
    for (let bit = 0; bit < 8; bit += 1) {
      value = (value << 1) | getBit(data, startBit + byte * 8 + bit);
    }
    result[byte] = value;
  }
  return result;
}

function writeBytes(
  data: Uint8ClampedArray,
  bytes: Uint8Array,
  startBit = 0,
): number {
  let changed = 0;
  for (let byte = 0; byte < bytes.length; byte += 1) {
    const value = bytes[byte];
    for (let bit = 0; bit < 8; bit += 1) {
      const next = (value >> (7 - bit)) & 1;
      changed += setBit(data, startBit + byte * 8 + bit, next);
    }
  }
  return changed;
}

export function readHeader(pixels: PixelBuffer): StegoHeader | null {
  if (pixels.width * pixels.height * 3 < HEADER_BYTES * 8) return null;
  return parseHeaderBytes(readBytes(pixels.data, HEADER_BYTES));
}

export function readLsbBytes(
  pixels: PixelBuffer,
  byteCount: number,
  startByte = 0,
): Uint8Array {
  const available = capacityBytes(pixels.width, pixels.height) - startByte;
  const count = Math.max(0, Math.min(byteCount, available));
  return readBytes(pixels.data, count, startByte * 8);
}

export function embedPayload(
  pixels: PixelBuffer,
  payload: Uint8Array,
  options: { encrypted?: boolean } = {},
): EmbedResult {
  const capacity = capacityBytes(pixels.width, pixels.height);
  if (capacity < HEADER_BYTES) {
    throw new Error("Image is too small to carry a Stegify payload.");
  }
  if (payload.length > capacity - HEADER_BYTES) {
    throw new Error(
      `Payload is ${payload.length} bytes, but this image only holds ${capacity - HEADER_BYTES} bytes.`,
    );
  }

  const encrypted = Boolean(options.encrypted);
  const headerBytes = buildHeader(payload.length, encrypted);
  const headerView = new DataView(headerBytes.buffer);
  headerView.setUint32(10, crc32(payload), false);

  const data = new Uint8ClampedArray(pixels.data);
  let changedBits = writeBytes(data, headerBytes, 0);
  changedBits += writeBytes(data, payload, HEADER_BYTES * 8);

  return {
    data,
    header: {
      magic: MAGIC,
      version: STEGO_VERSION,
      flags: encrypted ? FLAG_ENCRYPTED : 0,
      encrypted,
      payloadLength: payload.length,
      crc: headerView.getUint32(10, false),
    },
    changedBits,
    capacity,
  };
}

export function extractPayload(pixels: PixelBuffer): ExtractionResult {
  const capacity = capacityBytes(pixels.width, pixels.height);
  if (capacity < HEADER_BYTES) {
    return { found: false, reason: "Image is too small to contain a Stegify header." };
  }

  const header = readHeader(pixels);
  if (!header) {
    return { found: false, reason: "No STGY signature in the RGB least-significant bits." };
  }
  if (header.version !== STEGO_VERSION) {
    return {
      found: true,
      header,
      payload: null,
      crcValid: false,
      error: `Unsupported payload version ${header.version}.`,
    };
  }
  if (header.payloadLength > capacity - HEADER_BYTES) {
    return {
      found: true,
      header,
      payload: null,
      crcValid: false,
      error: "The declared payload length exceeds this image's capacity.",
    };
  }

  const payload = readBytes(pixels.data, header.payloadLength, HEADER_BYTES * 8);
  const crcValid = crc32(payload) === header.crc;
  return { found: true, header, payload, crcValid };
}
