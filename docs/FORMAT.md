# STGY container format

Stegify writes a versioned bitstream into the least-significant bits of the RGB
channels of a lossless PNG. This document describes the on-disk format precisely
enough to build compatible tooling. The browser implementation lives in
[`src/lib/stego.ts`](../src/lib/stego.ts), [`src/lib/crypto.ts`](../src/lib/crypto.ts),
and [`src/lib/compress.ts`](../src/lib/compress.ts).

> Scope: this is a defensive, detection-resistant container, not a promise of
> mathematical undetectability. See [Limits](#limits).

## 1. Carriers and bit order

- One bit is stored per RGB channel, in memory order: pixel 0 R, pixel 0 G,
  pixel 0 B, pixel 1 R, … Alpha is never modified.
- Each byte is written most-significant bit first.
- Capacity: `floor(width * height * 3 / 8)` bytes.
- Maximum payload for v3:
  `floor((width * height * 3 - 30 * 8) / 8)` bytes.
- Output must stay a PNG. Screenshots, chat previews, resizing, or JPEG
  recompression destroy the payload.

## 2. Header (v3, 14 bytes + 16-byte salt)

| Offset | Size | Field | Notes |
| --- | --- | --- | --- |
| 0 | 4 | Magic | ASCII `STGY` (`53 54 47 59`) |
| 4 | 1 | Version | `0x03` |
| 5 | 1 | Flags | bit 0 encrypted, bit 1 scattered, bit 2 matching |
| 6 | 4 | Payload length | uint32 big-endian, ciphertext length when encrypted |
| 10 | 4 | CRC-32 | CRC-32 (IEEE) of the payload bytes as stored |
| 14 | 16 | Scatter salt | random per image, present only in v3 |

The header and salt are written through the **base map** (section 4), which is
the identity when no scatter key is supplied.

### Flags

- `0x01` **encrypted**: payload is an AES-256-GCM envelope; a passphrase is required.
- `0x02` **scattered**: header/salt and payload use the passphrase-derived Feistel
  permutation.
- `0x04` **matching**: LSB matching (±1 nudging) was used instead of LSB overwrite.

Flags are informative. Extraction does not trust them for placement; v3 uses the
same deterministic map reconstruction either way.

## 3. Encryption envelope

When the encrypted flag is set, the stored payload is:

```
salt[16] | iv[12] | AES-256-GCM ciphertext | tag[16]
```

- Key derivation: PBKDF2-HMAC-SHA-256, 200,000 iterations, 256-bit output.
- Scatter key: `SHA-256("stegify/scatter/v2\0" + UTF-8 passphrase)`, then the
  per-image salt is mixed in for the payload map.
- Wrong passphrase or tampered ciphertext fails GCM authentication.

## 4. Scatter maps

The base map is a 6-round Feistel permutation over the channel index domain with
cycle walking, keyed by eight 32-bit words derived from the scatter key. Images
large enough to need more than 15 bits per Feistel half fall back to identity;
browser-sized images stay far below that.

For v3 with `FLAG_SCATTERED`:

1. Reserve the first `30 * 8 = 240` channels of the base map (header + salt).
2. Derive `payloadKey = SHA-256("stegify/scatter/v3\0" || scatterKey || salt)`.
3. Build a second Feistel permutation over `channels - 240` ranks.
4. Map rank `r` to the `r`-th channel not in the reserved set.

Because the salt is fresh for every seal, two images hidden with the same
passphrase and payload use different channel orders.

Without `FLAG_SCATTERED`, the payload is written sequentially starting at
channel 240.

**Legacy v2:** a 14-byte header, no salt, and the payload starts at byte 14
through the base map. The base map is keyed by the passphrase-derived key when
scattered. Stegify still reads v2 so older images do not break.

## 5. Payload manifest and compression

The decrypted (or plaintext) payload is a UTF-8 JSON manifest produced by
`src/lib/payload.ts`. Before encryption, Stegify may gzip the manifest when it is
at least 48 bytes and saves at least 24 bytes. Gzip is detected after decryption
by the `1f 8b` magic. No extra header flag is needed.

Plain mode is hidden only, never encrypted.

## 6. Worked test vector

Deterministic sequential v3 seal used by the test suite:

- Payload: `STEGIFY-VECTOR-01` (17 bytes, ASCII)
- Salt: `000102030405060708090a0b0c0d0e0f`
- Flags: `0x00` (no encryption, no scatter, no matching)
- CRC-32: `ca7792bd`

Header stream (30 bytes, the first 240 bits written to channels 0–239):

```
53544759030000000011ca7792bd000102030405060708090a0b0c0d0e0f
```

- Magic: `STGY`
- Version: `03`
- Flags: `00`
- Length: `00000011` (17)
- CRC-32: `ca7792bd`
- Salt: `000102…0f`
- Payload begins at channel 240, byte-aligned.

This vector is asserted in `src/lib/stego.test.ts`.

## 7. Detection surface

- Sequential replacement is visible to chi-square, RS, and SPA estimators.
- Sequential LSB matching (scatter off) still changes the residual statistics
  differently from replacement, but the scatter is what removes the contiguous
  signature.
- Keyed scatter + LSB matching removes the fixed signature and the classic
  replacement fingerprint. It does not remove every statistical trace; a
  detector trained specifically on this format can still find signal.
- Encryption protects contents, not existence.

## Limits

- No format can guarantee absolute undetectability.
- Offline brute force of a weak passphrase is always possible.
- Metadata and pixel inspection can flag *suspicion*, even when no header is
  recoverable.
- Recompression, color management, or alpha flattening destroys the carrier.

## Compatibility

- Reader: v2 and v3, encrypted or plain, scattered or sequential.
- Writer: v3 only.
- CRC-32 is checked before any manifest/decryption step.

### Foreign and online tools

Generic stego extractors and online decoders target other layouts (for example a
4-byte length followed by raw LSB data). They do not look for the `STGY` magic
and the v3 salted header, so they generally report no payload on a Stegify PNG.
Hardened output additionally hides the header behind the passphrase-derived
scatter map.

This is compatibility, not proof of impossibility: there is no online service
that recognises STGY today, but the format is documented and open source. If a
passphrase is used, the payload is AES-256-GCM ciphertext; without the
passphrase an offline guess is the only route, and its difficulty depends on
passphrase strength.
