import { describe, expect, it } from "vitest";
import { sha256, sha256Hex } from "./sha256";

describe("synchronous SHA-256", () => {
  it("matches the empty-string vector", () => {
    expect(sha256Hex(new Uint8Array())).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
  });

  it("matches the abc vector", () => {
    expect(sha256Hex(new TextEncoder().encode("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("returns 32 raw bytes", () => {
    expect(sha256(new TextEncoder().encode("stegify"))).toHaveLength(32);
  });

  it("is sensitive to a single-bit change", () => {
    const one = sha256(new TextEncoder().encode("payload"));
    const two = sha256(new TextEncoder().encode("payloae"));
    expect(Array.from(one)).not.toEqual(Array.from(two));
  });
});
