import { describe, expect, it } from "vitest";
import { createZip } from "./zip";

function latin1(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
}

describe("store-only ZIP writer", () => {
  it("writes local headers, central directory, and EOCD", () => {
    const a = new TextEncoder().encode("alpha evidence");
    const b = new Uint8Array([0, 1, 2, 3, 255]);
    const zip = createZip(
      [
        { name: "case/a.txt", data: a },
        { name: "case/b.bin", data: b },
      ],
      new Date("2026-01-02T03:04:06Z"),
    );

    const view = new DataView(zip.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(latin1(zip.subarray(30, 30 + 10))).toBe("case/a.txt");

    const eocd = zip.length - 22;
    expect(view.getUint32(eocd, true)).toBe(0x06054b50);
    expect(view.getUint16(eocd + 8, true)).toBe(2);
    expect(view.getUint16(eocd + 10, true)).toBe(2);
    expect(latin1(zip).includes("case/b.bin")).toBe(true);
  });

  it("rejects duplicate-free empty bundles gracefully", () => {
    const zip = createZip([]);
    const view = new DataView(zip.buffer);
    expect(zip).toHaveLength(22);
    expect(view.getUint32(0, true)).toBe(0x06054b50);
  });
});
