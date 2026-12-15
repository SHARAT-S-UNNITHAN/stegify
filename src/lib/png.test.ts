import { describe, expect, it } from "vitest";
import { crc32 } from "./bytes";
import { describePngColor, inspectPng } from "./png";

const encoder = new TextEncoder();

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  out.set(encoder.encode(type), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)), false);
  return out;
}

function makePng(includeText: boolean): Uint8Array {
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, 32, false);
  view.setUint32(4, 16, false);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[12] = 0;
  const parts = [signature, chunk("IHDR", ihdr)];
  if (includeText) {
    parts.push(chunk("tEXt", encoder.encode("Software\0Stegify")));
  }
  parts.push(chunk("IDAT", new Uint8Array([1, 2, 3])));
  parts.push(chunk("IEND", new Uint8Array()));
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const png = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    png.set(part, offset);
    offset += part.length;
  }
  return png;
}

describe("PNG chunk inspection", () => {
  it("reads header fields and metadata chunks", () => {
    const inspection = inspectPng(makePng(true));
    expect(inspection).not.toBeNull();
    if (!inspection) return;
    expect(inspection.width).toBe(32);
    expect(inspection.height).toBe(16);
    expect(inspection.bitDepth).toBe(8);
    expect(describePngColor(inspection.colorType)).toBe("truecolor + alpha");
    expect(inspection.metadata).toHaveLength(1);
    expect(inspection.metadata[0].type).toBe("tEXt");
    expect(inspection.metadata[0].text).toContain("Stegify");
    expect(inspection.chunks.every((item) => item.crcValid)).toBe(true);
  });

  it("returns null for non-PNG data", () => {
    expect(inspectPng(new Uint8Array([1, 2, 3, 4]))).toBeNull();
  });
});
