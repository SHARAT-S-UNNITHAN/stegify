import { describe, expect, it } from "vitest";
import {
  compressionSupported,
  gzipBytes,
  gunzipBytes,
  isGzip,
  maybeCompress,
  maybeDecompress,
} from "./compress";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

describe("payload compression", () => {
  it("round-trips gzip bytes", async () => {
    const source = encoder.encode("repeat ".repeat(200));
    const compressed = await gzipBytes(source);
    expect(isGzip(compressed)).toBe(true);
    expect(decoder.decode(await gunzipBytes(compressed))).toBe(
      "repeat ".repeat(200),
    );
  });

  it("only keeps compression when it saves meaningful space", async () => {
    const text = await maybeCompress(encoder.encode("compress me ".repeat(100)));
    expect(text.compressed).toBe(true);
    expect(text.bytes.length).toBeLessThan(text.originalBytes);

    const tiny = await maybeCompress(encoder.encode("short"));
    expect(tiny.compressed).toBe(false);
    expect(Array.from(tiny.bytes)).toEqual(Array.from(encoder.encode("short")));
  });

  it("decompresses only gzip payloads", async () => {
    const source = encoder.encode("plain manifest");
    expect(Array.from(await maybeDecompress(source))).toEqual(Array.from(source));
  });

  it("reports platform support", () => {
    expect(typeof compressionSupported()).toBe("boolean");
  });
});
