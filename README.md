# Stegify

### Forensic steganography workbench — conceal, reveal, inspect.

**Hide AES-256 encrypted text inside an ordinary image, extract it with a passphrase, or analyze a carrier for LSB evidence. Everything runs in your browser.**

![tests](https://img.shields.io/badge/tests-20%20passing-315c47?style=flat-square)
![local only](https://img.shields.io/badge/network-local--only-1e4c60?style=flat-square)
![crypto](https://img.shields.io/badge/crypto-AES--256--GCM-a82b22?style=flat-square)
![license](https://img.shields.io/badge/license-MIT-a97824?style=flat-square)

<p align="center">
  <img src="docs/screenshots/hero.png" alt="Stegify — forensic steganography workbench landing page" width="100%" />
</p>

Stegify is a browser-side steganography workbench with a classified-dossier interface.
It writes text into the least-significant bits of an image, optionally encrypts it first
with AES-256-GCM, and includes a forensic tab that checks for its own payload format plus
generic sequential-LSB anomalies.

No account. No upload endpoint. No telemetry. The image and passphrase never leave the tab.

> **Use it on files you own or are authorized to examine.** Stegify is a personal-security
> and digital-forensics learning tool, not a guarantee of secrecy.

---

## Contents

- [What it does](#what-it-does)
- [Screenshots](#screenshots)
- [Quick start](#quick-start)
- [How it works](#how-it-works)
- [Security model](#security-model)
- [Limits and honest caveats](#limits-and-honest-caveats)
- [Project structure](#project-structure)
- [Testing](#testing)
- [Screenshots pipeline](#screenshots-pipeline)
- [Credits](#credits)
- [License](#license)

---

## What it does

| Mode | What happens |
|---|---|
| **01 · Conceal** | Drops a cover image, encodes UTF-8 text, optionally seals it with AES-256-GCM, writes the payload into RGB LSBs, verifies the result, and exports a lossless PNG. |
| **02 · Reveal** | Probes the STGY header, verifies the payload CRC-32, and decrypts the payload locally when a passphrase is supplied. |
| **03 · Forensics** | Reports the STGY signature, per-channel LSB balance, Shannon entropy, chi-square pair equalisation, a live bit-plane preview, a raw LSB hex dump, and a downloadable JSON evidence report. |

**Why another stego tool?** Most web demos hide plaintext and stop there. Stegify treats
the payload as evidence: authenticated encryption, a versioned container, CRC validation,
explicit carrier warnings, and a separate analysis mode.

### Design notes

- **Different stack from my earlier Next.js projects:** Vite 6 + React 19 + TypeScript,
  with **hand-written CSS** and no UI framework.
- **Dossier/evidence-lab visual language:** aged paper, red classification stamps,
  typewriter labels, case-file tabs, ruled evidence cards.
- **Keyboard-friendly and responsive:** semantic tabs, labelled inputs, visible focus,
  reduced-motion support, and a mobile layout.

---

## Screenshots

### Conceal — encrypt, embed, verify

<p align="center">
  <img src="docs/screenshots/conceal.png" alt="Stegify conceal tab with encrypted payload and sealed PNG output" width="100%" />
</p>

### Reveal — read the header, verify CRC, decrypt

<p align="center">
  <img src="docs/screenshots/reveal.png" alt="Stegify reveal tab showing a decrypted sealed payload" width="100%" />
</p>

### Forensics — signature, statistics, bit plane

<p align="center">
  <img src="docs/screenshots/forensics.png" alt="Stegify forensic inspection report with channel evidence and bit-plane viewer" width="100%" />
</p>

### Mobile

<p align="center">
  <img src="docs/screenshots/mobile.png" alt="Stegify on a 390px mobile viewport" width="360" />
</p>

<details>
<summary>Full-page overview</summary>
<p align="center">
  <img src="docs/screenshots/full-page.png" alt="Full Stegify landing page and workbench" width="100%" />
</p>
</details>

---

## Quick start

**Requirements:** Node.js 20+ and a modern browser with Web Crypto and Canvas 2D.

```bash
git clone https://github.com/SHARAT-S-UNNITHAN/stegify.git
cd stegify
npm install
npm run dev
```

Open **http://localhost:5173**.

```bash
npm test        # Vitest: stego, crypto, forensics
npm run build   # TypeScript check + production bundle
npm run preview # serve dist/ locally
```

There is no server-side component. `npm run build` emits a static `dist/` folder that can
be hosted anywhere — or opened from a local static server.

---

## How it works

### 1 · The STGY container

Every payload starts with a 14-byte header written into the carrier's LSB stream:

| Offset | Size | Field |
|---:|---:|---|
| 0 | 4 | Magic `STGY` |
| 4 | 1 | Container version (`1`) |
| 5 | 1 | Flags — bit 0 = AES-256-GCM encrypted |
| 6 | 4 | Payload length, unsigned 32-bit big-endian |
| 10 | 4 | CRC-32 of the payload |
| 14 | n | Payload bytes |

Capacity is `floor(width × height × 3 / 8) − 14` bytes. The three RGB channels carry
bits; alpha is ignored.

### 2 · RGB least-significant-bit carrier

- Payload bits are written **MSB-first**, sequentially across `R → G → B` of each pixel.
- One bit replaces the least-significant bit of each channel.
- A 1200 × 900 image carries up to **395.5 KB**.
- The output is always encoded as **PNG**. LSB data is destroyed by JPEG compression,
  resizing, screenshots, and platform previews.
- Transparency is flattened onto white before embedding so RGB values under fully
  transparent pixels cannot be discarded by a PNG encoder.

### 3 · Encryption envelope (optional)

When a passphrase is supplied:

1. A random **16-byte salt** and **12-byte IV** are generated with `crypto.getRandomValues`.
2. PBKDF2-SHA256 derives a 256-bit key using **200,000 iterations**.
3. AES-256-GCM encrypts the UTF-8 text. The GCM authentication tag is appended.
4. The envelope `salt (16) | IV (12) | ciphertext + tag (16)` is embedded as the payload.

The passphrase is never stored, logged, or included in the PNG. A wrong passphrase fails
GCM authentication instead of returning garbage.

### 4 · Forensic analysis

The inspection tab combines a definitive signature check with heuristic statistics:

- **STGY header** — magic, version, flags, declared length, CRC-32 validation.
- **LSB ones ratio** — how close the RGB LSB stream is to an even 0/1 split.
- **Shannon entropy** — byte-value entropy per channel, plus binary entropy of the LSB stream.
- **Chi-square pair test** — compares counts of `2k` and `2k+1` values per channel
  (127 degrees of freedom). Sequential LSB replacement pushes pairs toward equality.
- **Bit-plane viewer** — samples and renders the bit-0 plane for R, G, or B.
- **Raw LSB preview** — first 64 payload bytes as hex and ASCII.
- **JSON export** — file metadata plus the full analysis report.

A valid STGY header is strong evidence. A missing header proves nothing about third-party
tools, which may use different formats, DCT coefficients, palette entries, or encrypted
blobs.

---

## Security model

| Property | Implementation |
|---|---|
| Network | No uploads. No analytics. No remote API calls in the production bundle. |
| Encryption | AES-256-GCM (authenticated) via Web Crypto |
| Key derivation | PBKDF2-SHA256, 200,000 iterations, 16-byte random salt |
| Nonce | 12-byte random IV per encryption |
| Integrity | CRC-32 in the container + GCM authentication tag |
| Passphrase | Held in component memory only; never persisted |
| Image handling | Local `<canvas>` pixel access; object URLs revoked on clear/unmount |
| Runtime | Static client-side app; no database or backend |

**CRC-32 is not a MAC.** It detects accidental corruption, not deliberate tampering.
Authenticity comes from AES-GCM when a passphrase is used.

**Steganography is not plausible deniability.** If someone knows the method or finds the
passphrase, the payload is recoverable. Use encryption for confidentiality and stego only
to avoid casual inspection.

---

## Limits and honest caveats

- **Lossless only.** Recompression, resizing, cropping, colour adjustments, and most chat
  apps destroy the payload. Keep the original PNG.
- **Capacity is small.** Three bits per pixel is intentionally conservative.
- **Hiding ≠ encrypting.** Without a passphrase, anyone who knows the STGY format can read it.
- **Forensics is heuristic.** Statistical anomalies can appear in clean images, and a
  headerless third-party payload can be missed.
- **Browser memory is not a secure enclave.** A compromised browser or extension can read
  anything on the page.
- **No file-format exploits.** This tool does not exploit image parsers or execute payloads.

---

## Project structure

```text
stegify/
├─ src/
│  ├─ components/
│  │  ├─ ConcealPanel.tsx      # embedding + encryption workflow
│  │  ├─ RevealPanel.tsx       # extraction + decryption workflow
│  │  ├─ ForensicsPanel.tsx    # signature and statistical analysis
│  │  ├─ BitPlaneView.tsx      # sampled bit-0 canvas renderer
│  │  └─ ImageDrop.tsx         # drag/drop + preview + metadata
│  ├─ hooks/
│  │  └─ useLoadedImage.ts     # decode, flatten, cleanup object URLs
│  ├─ lib/
│  │  ├─ stego.ts              # STGY header, LSB embed/extract, CRC
│  │  ├─ crypto.ts             # PBKDF2 + AES-256-GCM envelope
│  │  ├─ forensics.ts          # channel stats, chi-square, verdicts
│  │  ├─ image.ts              # canvas decode/encode, downloads
│  │  ├─ bytes.ts              # formatting, CRC table, hex helpers
│  │  └─ *.test.ts             # Vitest suites
│  ├─ App.tsx                  # page shell, hero, tabs, credits
│  ├─ styles.css               # hand-written dossier design system
│  └─ main.tsx
├─ scripts/
│  ├─ make-fixture.mjs         # generates the demo cover image (pure Node PNG)
│  └─ screenshot.mjs           # Playwright capture pipeline
├─ docs/screenshots/
├─ index.html
└─ vite.config.ts
```

---

## Testing

```text
Test Files  3 passed (3)
Tests      20 passed (20)
```

Coverage includes:

- UTF-8 round-trips (including emoji and non-Latin text)
- capacity boundaries and oversized-payload rejection
- encrypted-flag headers and CRC corruption detection
- malformed/oversized declared lengths
- raw LSB reads and header parsing
- AES-GCM encrypt/decrypt, wrong passphrase, fresh salt/IV, truncated envelopes
- signature detection, clean-image reports, bit planes, chi-square survival values

```bash
npm test
```

---

## Screenshots pipeline

The screenshots are generated from the real production build with Playwright and a
procedurally generated 1200 × 900 cover image — no stock assets.

```bash
# terminal 1
npm run build
npm run preview -- --port 4173

# terminal 2
npm run shots
```

The script drives the actual conceal → download → reveal → forensic flows, then writes
`docs/screenshots/*.png`. It uses installed Microsoft Edge or Chrome, with a bundled
Chromium fallback.

---

## Credits

**Designed and built by [Sharat S Unnithan](https://github.com/SHARAT-S-UNNITHAN)** — a
final-year BCA student from Kerala, India, focused on cybersecurity, OSINT, and web
development.

- GitHub: **[@SHARAT-S-UNNITHAN](https://github.com/SHARAT-S-UNNITHAN)**
- LinkedIn: **[sharat-s-unnithan](https://www.linkedin.com/in/sharat-s-unnithan-b363852a7/)**

### Built with

- [Vite](https://vite.dev) · [React](https://react.dev) · [TypeScript](https://www.typescriptlang.org)
- Web Crypto API (PBKDF2 + AES-GCM) · Canvas 2D
- [Vitest](https://vitest.dev) for unit tests
- [Playwright](https://playwright.dev) for UI screenshots
- Hand-written CSS and inline SVG — no component or icon libraries
- LSB container, CRC-32, chi-square analysis, and encryption envelope implemented directly
  in this repository

If this project is useful or interesting, a ⭐ on the repository is appreciated.

---

## License

Released under the [MIT License](LICENSE).

<div align="center">
  <sub>Hide the message. Keep the evidence. Trust the math.</sub>
</div>
