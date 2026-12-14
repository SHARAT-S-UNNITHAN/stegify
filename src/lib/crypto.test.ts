import { describe, expect, it } from "vitest";
import {
  cryptoProfile,
  decryptBytes,
  decryptText,
  deriveScatterKey,
  encryptBytes,
  encryptText,
} from "./crypto";

const message = "Coordinates: 9.9312° N, 76.2673° E\nBurn after reading.";

describe("AES-256-GCM envelope", () => {
  it("round-trips text with the correct passphrase", async () => {
    const envelope = await encryptText(message, "correct horse battery staple");
    expect(envelope.length).toBe(
      new TextEncoder().encode(message).length +
        cryptoProfile.saltBytes +
        cryptoProfile.ivBytes +
        cryptoProfile.tagBytes,
    );
    await expect(decryptText(envelope, "correct horse battery staple")).resolves.toBe(
      message,
    );
  });

  it("rejects the wrong passphrase", async () => {
    const envelope = await encryptText(message, "correct horse battery staple");
    await expect(decryptText(envelope, "wrong passphrase")).rejects.toThrow(
      /wrong passphrase/i,
    );
  });

  it("uses a fresh salt and IV for every encryption", async () => {
    const one = await encryptText("same message", "same passphrase");
    const two = await encryptText("same message", "same passphrase");
    expect(Array.from(one)).not.toEqual(Array.from(two));
  });

  it("rejects truncated envelopes", async () => {
    await expect(decryptText(new Uint8Array(8), "anything")).rejects.toThrow(
      /too short/i,
    );
  });

  it("rejects empty passphrases", async () => {
    await expect(encryptText("hello", "")).rejects.toThrow(/required/i);
    await expect(decryptText(new Uint8Array(64), "")).rejects.toThrow(/required/i);
  });

  it("round-trips arbitrary bytes", async () => {
    const bytes = new Uint8Array([0, 1, 2, 3, 254, 255, 128, 64]);
    const envelope = await encryptBytes(bytes, "binary passphrase");
    expect(Array.from(await decryptBytes(envelope, "binary passphrase"))).toEqual(
      Array.from(bytes),
    );
  });

  it("derives a deterministic, passphrase-bound scatter key", async () => {
    const one = await deriveScatterKey("same passphrase");
    const two = await deriveScatterKey("same passphrase");
    const other = await deriveScatterKey("different passphrase");
    expect(one).toHaveLength(32);
    expect(Array.from(one)).toEqual(Array.from(two));
    expect(Array.from(one)).not.toEqual(Array.from(other));
    await expect(deriveScatterKey("")).rejects.toThrow(/required/i);
  });
});
