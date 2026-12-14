const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const PBKDF2_ITERATIONS = 200_000;
const KEY_BITS = 256;
const SCATTER_CONTEXT = "stegify/scatter/v2\0";

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

function webCrypto(): Crypto {
  if (!globalThis.crypto?.subtle) {
    throw new Error("Web Crypto is unavailable in this browser.");
  }
  return globalThis.crypto;
}

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await webCrypto().subtle.importKey(
    "raw",
    encoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return webCrypto().subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as unknown as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    material,
    { name: "AES-GCM", length: KEY_BITS },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Encrypts bytes with AES-256-GCM.
 * Envelope: salt (16) | IV (12) | ciphertext + authentication tag (16).
 */
export async function encryptBytes(
  bytes: Uint8Array,
  passphrase: string,
): Promise<Uint8Array> {
  if (!passphrase) throw new Error("A passphrase is required for encryption.");
  const salt = webCrypto().getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = webCrypto().getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(passphrase, salt);
  const ciphertext = new Uint8Array(
    await webCrypto().subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      bytes as unknown as BufferSource,
    ),
  );

  const envelope = new Uint8Array(SALT_BYTES + IV_BYTES + ciphertext.length);
  envelope.set(salt, 0);
  envelope.set(iv, SALT_BYTES);
  envelope.set(ciphertext, SALT_BYTES + IV_BYTES);
  return envelope;
}

export async function decryptBytes(
  envelope: Uint8Array,
  passphrase: string,
): Promise<Uint8Array> {
  if (!passphrase) throw new Error("A passphrase is required for decryption.");
  if (envelope.length < SALT_BYTES + IV_BYTES + TAG_BYTES) {
    throw new Error("Encrypted payload is too short to be valid.");
  }
  const salt = envelope.slice(0, SALT_BYTES);
  const iv = envelope.slice(SALT_BYTES, SALT_BYTES + IV_BYTES);
  const ciphertext = envelope.slice(SALT_BYTES + IV_BYTES);
  try {
    const key = await deriveKey(passphrase, salt);
    const plaintext = await webCrypto().subtle.decrypt(
      { name: "AES-GCM", iv },
      key,
      ciphertext as unknown as BufferSource,
    );
    return new Uint8Array(plaintext);
  } catch {
    throw new Error("Decryption failed: wrong passphrase or damaged payload.");
  }
}

export async function encryptText(
  text: string,
  passphrase: string,
): Promise<Uint8Array> {
  return encryptBytes(encoder.encode(text), passphrase);
}

export async function decryptText(
  envelope: Uint8Array,
  passphrase: string,
): Promise<string> {
  return decoder.decode(await decryptBytes(envelope, passphrase));
}

/**
 * Derives the keyed channel permutation. This is domain-separated from the
 * encryption key, so the scatter map adds no new secret material: both depend
 * on the same passphrase. The digest is fast because GCM already forces an
 * expensive PBKDF2 step for anyone guessing the passphrase.
 */
export async function deriveScatterKey(passphrase: string): Promise<Uint8Array> {
  if (!passphrase) throw new Error("A passphrase is required for keyed placement.");
  const digest = await webCrypto().subtle.digest(
    "SHA-256",
    encoder.encode(`${SCATTER_CONTEXT}${passphrase}`),
  );
  return new Uint8Array(digest);
}

export const cryptoProfile = {
  algorithm: "AES-256-GCM",
  derivation: `PBKDF2-SHA256 (${PBKDF2_ITERATIONS.toLocaleString("en-US")} iterations)`,
  saltBytes: SALT_BYTES,
  ivBytes: IV_BYTES,
  tagBytes: TAG_BYTES,
  scatter: "Keyed Feistel permutation + LSB matching",
};
