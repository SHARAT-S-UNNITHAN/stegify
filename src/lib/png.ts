import { crc32 } from "./bytes";

export interface PngChunk {
  type: string;
  length: number;
  offset: number;
  crcValid: boolean;
  /** Decoded text for textual chunks, otherwise undefined. */
  text?: string;
}

export interface PngInspection {
  format: "png";
  chunks: PngChunk[];
  bitDepth: number;
  colorType: number;
  interlace: number;
  width: number;
  height: number;
  metadata: PngChunk[];
}

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const TEXT_CHUNKS = new Set(["tEXt", "zTXt", "iTXt", "eXIf"]);

function isPng(bytes: Uint8Array): boolean {
  return PNG_SIGNATURE.every((value, index) => bytes[index] === value);
}

function latin1(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
}

/**
 * Walks the PNG chunk stream. Only structural information and textual metadata
 * are decoded; pixel data is left alone. Returns null for non-PNG carriers.
 */
export function inspectPng(bytes: Uint8Array): PngInspection | null {
  if (bytes.length < 33 || !isPng(bytes)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: PngChunk[] = [];
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;

  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset, false);
    if (offset + 12 + length > bytes.length) break;
    const type = latin1(bytes.subarray(offset + 4, offset + 8));
    const dataStart = offset + 8;
    const data = bytes.subarray(dataStart, dataStart + length);
    const expected = view.getUint32(dataStart + length, false);
    const actual = crc32(bytes.subarray(offset + 4, dataStart + length));
    const chunk: PngChunk = {
      type,
      length,
      offset,
      crcValid: expected === actual,
    };

    if (type === "IHDR" && length >= 13) {
      width = view.getUint32(dataStart, false);
      height = view.getUint32(dataStart + 4, false);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    }
    if (TEXT_CHUNKS.has(type)) {
      const separator = data.indexOf(0);
      const textBytes = separator >= 0 ? data.subarray(separator + 1) : data;
      const printable = Array.from(textBytes, (byte) =>
        byte >= 32 && byte <= 126 ? String.fromCharCode(byte) : byte === 0 ? 10 : 46,
      )
        .join("")
        .trim();
      if (printable) chunk.text = printable.slice(0, 320);
    }

    chunks.push(chunk);
    offset += 12 + length;
    if (type === "IEND") break;
  }

  return {
    format: "png",
    chunks,
    bitDepth,
    colorType,
    interlace,
    width,
    height,
    metadata: chunks.filter((chunk) => TEXT_CHUNKS.has(chunk.type)),
  };
}

export function describePngColor(colorType: number): string {
  switch (colorType) {
    case 0:
      return "grayscale";
    case 2:
      return "truecolor RGB";
    case 3:
      return "indexed palette";
    case 4:
      return "grayscale + alpha";
    case 6:
      return "truecolor + alpha";
    default:
      return `color type ${colorType}`;
  }
}
