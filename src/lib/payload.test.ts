import { describe, expect, it } from "vitest";
import {
  decodeManifest,
  encodeManifest,
  makeFileManifest,
  makeTextManifest,
  textOf,
} from "./payload";

const encoder = new TextEncoder();

describe("payload manifest", () => {
  it("round-trips a text payload", () => {
    const manifest = makeTextManifest("Burn after reading 🔐");
    const decoded = decodeManifest(encodeManifest(manifest));
    expect(decoded.kind).toBe("text");
    expect(decoded.entries).toHaveLength(1);
    expect(decoded.entries[0].name).toBe("message.txt");
    expect(textOf(decoded.entries[0])).toBe("Burn after reading 🔐");
  });

  it("round-trips multiple binary files", () => {
    const manifest = makeFileManifest([
      {
        name: "notes.txt",
        mime: "text/plain",
        data: encoder.encode("first entry"),
      },
      {
        name: "evidence.bin",
        mime: "application/octet-stream",
        data: new Uint8Array([0, 1, 2, 255, 128]),
      },
    ]);
    const decoded = decodeManifest(encodeManifest(manifest));
    expect(decoded.kind).toBe("files");
    expect(decoded.entries).toHaveLength(2);
    expect(decoded.entries[0].name).toBe("notes.txt");
    expect(textOf(decoded.entries[0])).toBe("first entry");
    expect(decoded.entries[1].name).toBe("evidence.bin");
    expect(Array.from(decoded.entries[1].data)).toEqual([0, 1, 2, 255, 128]);
  });

  it("rejects empty payloads", () => {
    expect(() =>
      encodeManifest({ kind: "files", entries: [] }),
    ).toThrow(/empty/i);
  });

  it("rejects truncated manifests", () => {
    const encoded = encodeManifest(makeTextManifest("truncate me"));
    expect(() => decodeManifest(encoded.slice(0, 10))).toThrow(/truncated|invalid/i);
  });
});
