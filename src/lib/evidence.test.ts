import { describe, expect, it } from "vitest";
import { buildEvidenceBundle } from "./evidence";
import { analyzePixels } from "./forensics";
import type { LoadedImage } from "./image";
import type { PixelBuffer } from "./stego";

function makeImage(): LoadedImage {
  const width = 48;
  const height = 32;
  const data = new Uint8ClampedArray(width * height * 4);
  let state = 987654321;
  for (let i = 0; i < data.length; i += 1) {
    state = (state * 1664525 + 1013904223) >>> 0;
    data[i] = i % 4 === 3 ? 255 : state >>> 24;
  }
  const pixels: PixelBuffer = { width, height, data };
  const bytes = new TextEncoder().encode("not really a png, but evidence bytes");
  return {
    file: {
      arrayBuffer: async () =>
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    } as unknown as File,
    name: "carrier.png",
    type: "image/png",
    size: bytes.length,
    width,
    height,
    pixels,
    previewUrl: "blob:test",
  };
}

describe("evidence bundle", () => {
  it("produces a ZIP with manifest, custody record, and hashes", async () => {
    const image = makeImage();
    const report = analyzePixels(image.pixels);
    const bundle = await buildEvidenceBundle(
      image,
      report,
      {
        caseId: "CASE-42",
        examiner: "A. Examiner",
        location: "Lab bench 3",
        notes: "Seized from a test fixture.",
      },
      "No obvious payload",
    );

    expect(bundle.filename).toBe("CASE-42-evidence.zip");
    expect(bundle.manifest.custody.caseId).toBe("CASE-42");
    expect(bundle.manifest.subject.sha256).toHaveLength(64);
    expect(bundle.manifest.analysis.verdict).toBe("clear");
    expect(bundle.manifest.files.map((file) => file.path)).toContain(
      "analysis/report.json",
    );

    const bytes = new Uint8Array(await bundle.blob.arrayBuffer());
    const view = new DataView(bytes.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    const text = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
    expect(text).toContain("manifest.json");
    expect(text).toContain("CUSTODY.txt");
    expect(text).toContain("SHA256SUMS.txt");
    expect(text).toContain("original/carrier.png");
  });
});
