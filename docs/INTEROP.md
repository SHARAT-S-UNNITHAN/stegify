# Interoperability: reading and writing foreign LSB formats

Stegify's native container is **STGY** (see [FORMAT.md](FORMAT.md)). Most other
steganography tools do not use a signed container. They write a raw bit stream —
usually a 4-byte length followed by the payload — into the least-significant bits
of the image channels.

The **04 · Interop** tab implements that family so images can move between
Stegify and other tools.

## Supported layout family

The engine covers the length-prefixed LSB formats used by StegoToolkit and
similar tools:

| Setting | Values |
|---|---|
| Length prefix | 4-byte big-endian or little-endian, or 2-byte big-endian / little-endian |
| Method | sequential, seeded scatter, adaptive edge |
| Channels | RGB (all), red, green, blue |
| Bit depth | 1, 2 or 3 bits per channel value (sequential / scatter) |
| Scatter seed | 32-bit integer, default 42 |
| Error correction | Reed-Solomon RS-10, RS-20, RS-30 (RSC2 container) |
| Encryption | AES-256-GCM with PBKDF2-SHA256, 100,000 iterations |

### StegoToolkit specifics

These details were reconstructed from the published StegoToolkit page and its
client bundle, then checked bidirectionally against the real worker.

- **Bit order:** each payload byte is written MSB-first. Within a channel value,
  the `bitDepth` bits are written MSB-first into the low bits.
- **Wrapper:** a 4-byte big-endian payload length followed by the payload.
  A final partial group is left-aligned in the low-bit window.
- **Scatter:** the pixel order is a Fisher-Yates shuffle over
  `0 .. width*height-1` using the LCG
  `state = (1664525 * state + 1013904223) mod 2^32`, `next = state / 2^32`.
- **Adaptive edge:** per pixel, a Sobel magnitude is computed from the masked
  grayscale neighbourhood (top six bits per channel, `& 0xfc`; older variants
  used the full byte). Magnitude greater than 30 carries 2 bits, otherwise 1 bit.
  Capacity is accounted at 2 bits per value.
- **AES envelope:** `uint32 big-endian ciphertext length | salt(16) | iv(12) | ciphertext+tag`.
  PBKDF2-SHA256 with 100,000 iterations derives the AES-256-GCM key.
- **Reed-Solomon:** container magic `RSC2`, version 1, level index, original
  length (little-endian), parity length at byte 14. The code is GF(256) with
  polynomial `0x11d`; each block holds up to 223 data bytes plus the parity bytes
  for the chosen level.

## What the tab does

### Import

- **Auto-detect** tries the 28 StegoToolkit configurations, the older adaptive
  edge map, and generic big/little-endian 16/32-bit length prefixes. Matches are
  scored (text > decrypted > encrypted envelope > binary) and listed.
- **StegoToolkit — manual** extracts with exactly the selected method, channel,
  bit depth, seed and passphrase.
- **Generic LSB** probes the 16/32-bit length-prefix variants at the selected
  channel and bit depth.
- Reed-Solomon containers are detected and repaired automatically when present.
- If a passphrase is supplied, an AES envelope is decrypted locally.

### Export

The encoder writes a StegoToolkit-compatible image:

1. optional AES-256-GCM encryption (100,000-iteration PBKDF2-SHA256);
2. optional RSC2 Reed-Solomon wrapper;
3. 4-byte big-endian length prefix;
4. LSB placement using the chosen method, channels, bit depth and seed.

The result is always a lossless PNG.

## Honest limits

- **Interoperability is format-specific.** This is not a universal decoder. It
  does not read OpenStego, steghide, OutGuess, JPEG DCT methods, encrypted
  proprietary formats, or tools that use different bit orders or headers.
- **No signature means guessing.** A foreign extractor must know (or brute-force)
  the method, channels, bit depth, seed and passphrase. Auto-detect covers the
  listed matrix, not every possible tool.
- **False positives are possible.** A random image can produce a plausible length.
  The panel scores confidence and labels noise/binary results; a text verdict is
  the strongest signal.
- **Lossless only.** Screenshots, chat compression, resizing and JPEG conversion
  destroy LSB payloads produced by either tool.
- **Not undetectable.** Writing a foreign-friendly format gives up STGY's keyed
  scattering, signed header and LSB matching unless you choose scatter or adaptive.
