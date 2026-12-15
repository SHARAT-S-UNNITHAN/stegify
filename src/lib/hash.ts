import { sha256 } from "./sha256";

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** SHA-256 through Web Crypto, with the synchronous implementation as fallback. */
export async function sha256HexAsync(bytes: Uint8Array): Promise<string> {
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest(
      "SHA-256",
      bytes as unknown as BufferSource,
    );
    return toHex(new Uint8Array(digest));
  }
  return toHex(sha256(bytes));
}

export async function hashBlob(blob: Blob): Promise<string> {
  return sha256HexAsync(new Uint8Array(await blob.arrayBuffer()));
}

export function shortHash(hash: string, length = 16): string {
  if (!hash) return "—";
  return hash.length <= length ? hash : `${hash.slice(0, length)}…`;
}
