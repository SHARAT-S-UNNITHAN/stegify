<div align="center">

<img src="docs/banner.svg" alt="Stegify — image signal workbench: AES-256-GCM, RGB 3 bits per pixel, 100% local" width="100%" />

<br />

**Hide AES-256 encrypted text inside an ordinary image. Recover it with a passphrase. Inspect a carrier for LSB evidence.**

A local-only steganography console for people who treat pixels as evidence.

![tests](https://img.shields.io/badge/tests-20%20passing-d6ff3f?style=flat-square&labelColor=08123f&logo=vitest&logoColor=08123f)
![runtime](https://img.shields.io/badge/runtime-100%25%20local-1a37ff?style=flat-square&labelColor=08123f)
![crypto](https://img.shields.io/badge/crypto-AES--256--GCM-d6ff3f?style=flat-square&labelColor=08123f)
![stack](https://img.shields.io/badge/stack-Vite%20%2B%20React%2019-1a37ff?style=flat-square&labelColor=08123f)
![license](https://img.shields.io/badge/license-MIT-d6ff3f?style=flat-square&labelColor=08123f)

[**Launch the workbench**](#quick-start) · [**How it works**](#how-it-works) · [**Forensics**](#forensic-methodology) · [**Credits**](#credits)

</div>

> **Authorized use only.** Stegify is a personal-security and digital-forensics learning
> tool. Use it on files you own or are explicitly authorized to examine.

---

## Contents

- [The signal console](#the-signal-console)
- [What it does](#what-it-does)
- [Screenshots](#screenshots)
- [Quick start](#quick-start)
- [How it works](#how-it-works)
- [Forensic methodology](#forensic-methodology)
- [Security model](#security-model)
- [Limits and honest caveats](#limits-and-honest-caveats)
- [Project structure](#project-structure)
- [Testing](#testing)
- [Screenshot pipeline](#screenshot-pipeline)
- [Credits](#credits)
- [License](#license)

---

## The signal console

Stegify is built as a **cobalt blueprint / signal-lab console**, not a generic dashboard:
navy readout panels, electric-lime markers, oversized condensed headlines, cut-corner
controls, and monospaced instrument labels. The interface is deliberately industrial —
every panel reads like a scanning instrument rather than a form.

The whole app is one static bundle. There is no account system, no upload endpoint, and no
telemetry. Images are decoded, modified, and re-encoded entirely in the browser.

| Property | Value |
|---|---|
| Stack | **Vite 6 · React 19 · TypeScript** |
| Styling | **Hand-written CSS**, no framework or component library |
| Crypto | **Web Crypto API** — PBKDF2-SHA256 + AES-256-GCM |
| Image pipeline | **Canvas 2D**, lossless PNG export |
| Tests | **Vitest** — 20 passing |
| Runtime | **Static client-side app** |

---

## What it does

| Mode | What happens |
|---|---|
| **01 · Conceal** | Load a cover image, type UTF-8 text, optionally seal it with AES-256-GCM, write the payload into RGB least-significant bits, verify the result, and export a lossless PNG. |
| **02 · Reveal** | Probe for the STGY header, validate the CRC-32, and decrypt locally when a passphrase is supplied. |
| **03 · Forensics** | Report the STGY signature, per-channel LSB balance, Shannon entropy, chi-square pair equalisation, a bit-plane viewer, a raw LSB hex dump, and a downloadable JSON evidence report. |

Most web stego demos hide plaintext and stop. Stegify treats the payload as evidence:
a versioned container, authenticated encryption, CRC validation, explicit carrier
warnings, and a separate analysis mode.

---

## Screenshots

<div align="center">

### Conceal — encrypt, embed, verify

<img src="docs/screenshots/conceal.png" alt="Stegify conceal tab with encrypted payload and sealed PNG output" width="100%" />

### Reveal — probe the header, verify CRC, decrypt

<img src="docs/screenshots/reveal.png" alt="Stegify reveal tab showing a decrypted sealed payload" width="100%" />

### Forensics — signature, statistics, bit plane

<img src="docs/screenshots/forensics.png" alt="Stegify forensic inspection report with channel evidence and bit-plane viewer" width="100%" />

### Mobile signal console

<img src="docs/screenshots/mobile.png" alt="Stegify on a 390px mobile viewport" width="360" />

</div>

<details>
<summary><strong>Full-page overview</strong></summary>
<br />
<div align="center">
  <img src="docs/screenshots/full-page.png" alt="Full Stegify landing page and workbench" width="100%" />
</div>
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
npm test        # Vitest — stego, crypto, forensics
npm run build   # TypeScript check + production bundle
npm run preview # serve dist/ locally
```

`npm run build` emits a static `dist/` folder. There is no server-side component, so it can
be hosted anywhere that serves static files — or run locally with any static server.

---

## How it works

### 1 · The STGY container

Every payload begins with a 14-byte header written into the carrier's LSB stream:

| Offset | Size | Field |
|---:|---:|---|
| 0 | 4 | Magic `STGY` |
| 4 | 1 | Container version (`1`) |
| 5 | 1 | Flags — bit 0 = AES-256-GCM encrypted |
| 6 | 4 | Payload length, unsigned 32-bit big-endian |
| 10 | 4 | CRC-32 of the payload |
| 14 | n | Payload bytes |

Capacity is `floor(width × height × 3 / 8) − 14` bytes. The three RGB channels carry bits;
alpha is ignored.

### 2 · RGB least-significant-bit carrier

- Payload bits are written **MSB-first**, sequentially across `R → G → B` of each pixel.
- One bit replaces the least-significant bit of each channel.
- A 1200 × 900 image carries up to **395.5 KB**.
- Output is always **PNG**. LSB data is destroyed by JPEG compression, resizing,
  screenshots, and most platform previews.
- Transparency is flattened onto white before embedding so RGB values under fully
  transparent pixels cannot be discarded by a PNG encoder.

### 3 · Encryption envelope (optional)

When a passphrase is supplied:

1. A random **16-byte salt** and **12-byte IV** are generated with `crypto.getRandomValues`.
2. PBKDF2-SHA256 derives a 256-bit key using **200,000 iterations**.
3. AES-256-GCM encrypts the UTF-8 text; the GCM authentication tag is appended.
4. The envelope `salt (16) | IV (12) | ciphertext + tag (16)` is embedded as the payload.

The passphrase is never stored, logged, or written into the PNG. A wrong passphrase fails
GCM authentication instead of returning garbage.

---

## Forensic methodology

The inspection tab combines a definitive signature check with heuristic statistics:

- **STGY header** — magic, version, flags, declared length, and CRC-32 validation.
- **LSB ones ratio** — how close the RGB LSB stream is to an even 0/1 split.
- **Shannon entropy** — byte-value entropy per channel, plus binary entropy of the LSB stream.
- **Chi-square pair test** — compares counts of `2k` and `2k+1` values per channel
  (127 degrees of freedom). Sequential LSB replacement pushes pairs toward equality.
- **Bit-plane viewer** — samples and renders the bit-0 plane for R, G, or B.
- **Raw LSB preview** — the first 64 payload bytes as hex and ASCII.
- **JSON export** — file metadata plus the full analysis report.

A valid STGY header is strong evidence. A missing header proves nothing about third-party
tools, which may use different formats, DCT coefficients, palette entries, or encrypted
blobs.

---

## Security model

| Property | Implementation |
|---|---|
| Network | No uploads, no analytics, no remote API calls in the production bundle |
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
passphrase, the payload is recoverable. Use encryption for confidentiality; use stego only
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
│  ├─ styles.css               # hand-written signal-console design system
│  └─ main.tsx
├─ scripts/
│  ├─ make-fixture.mjs         # generates the demo cover image (pure Node PNG)
│  └─ screenshot.mjs           # Playwright capture pipeline
├─ docs/
│  ├─ banner.svg               # README banner
│  └─ screenshots/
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

- UTF-8 round-trips, including emoji and non-Latin text
- capacity boundaries and oversized-payload rejection
- encrypted-flag headers and CRC corruption detection
- malformed and oversized declared lengths
- raw LSB reads and header parsing
- AES-GCM encrypt/decrypt, wrong passphrase, fresh salt/IV, truncated envelopes
- signature detection, clean-image reports, bit planes, chi-square survival values

```bash
npm test
```

A browser smoke test also drives the real production build through conceal → download →
reveal, checks a clean-image verdict, and confirms that a wrong passphrase fails cleanly.

---

## Screenshot pipeline

Every screenshot is generated from the real production build with Playwright and a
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

<div align="center">

<table>
  <tr>
    <td align="center" width="150" valign="middle">
      <div style="font-family: 'Bahnschrift', 'Arial Narrow', sans-serif; font-size: 46px; font-weight: 700; color: #d6ff3f; background: #1a37ff; padding: 18px 12px; letter-spacing: -2px;">SU</div>
    </td>
    <td valign="middle" style="padding-left: 24px;">
      <sub><strong>DESIGNED &amp; BUILT BY</strong></sub>
      <h2 style="margin: 4px 0 6px;">Sharat S Unnithan</h2>
      <p style="margin: 0;">
        Final-year BCA student from Kerala, India — focused on cybersecurity, OSINT,
        and web development. Stegify was designed and engineered end to end:
        interface, stego container, crypto envelope, forensic engine, and test suite.
      </p>
    </td>
  </tr>
</table>

[**GitHub →**](https://github.com/SHARAT-S-UNNITHAN) &nbsp;·&nbsp;
[**LinkedIn →**](https://www.linkedin.com/in/sharat-s-unnithan-b363852a7/) &nbsp;·&nbsp;
**Kerala, India · 2026**

</div>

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
  <sub><strong>SIGNAL IN. SIGNAL OUT. TRUST THE MATH.</strong></sub>
</div>
