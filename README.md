<div align="center">

<img src="docs/banner.svg" alt="Stegify — soft glass steganography workbench: AES-256-GCM, text and files, salted scatter, 100% local" width="100%" />

<br />

**Hide encrypted text or whole files inside an ordinary image. Recover them with a passphrase. Inspect the carrier like a steganalyst.**

A local-only steganography workbench built as a soft glass laboratory.

![tests](https://img.shields.io/badge/tests-47%20passing-6c5ce7?style=flat-square&labelColor=f3f0ff&logo=vitest&logoColor=6c5ce7)
![runtime](https://img.shields.io/badge/runtime-100%25%20local-46c8e8?style=flat-square&labelColor=edfbff)
![offline](https://img.shields.io/badge/offline-PWA%20%2B%20single--file-7be0c3?style=flat-square&labelColor=ecfdf7)
![pipeline](https://img.shields.io/badge/pipeline-tests%20%C2%B7%20build%20%C2%B7%20browser-5a8cff?style=flat-square&labelColor=eef3ff)
![release](https://img.shields.io/badge/release-tagged%20single--file-8f7bff?style=flat-square&labelColor=f4f0ff)
![crypto](https://img.shields.io/badge/crypto-AES--256--GCM-6c5ce7?style=flat-square&labelColor=f3f0ff)
![payloads](https://img.shields.io/badge/payloads-text%20%2B%20files-ff8f7a?style=flat-square&labelColor=fff1ee)
![stack](https://img.shields.io/badge/stack-Vite%20%2B%20React%2019-46c8e8?style=flat-square&labelColor=edfbff)
![license](https://img.shields.io/badge/license-MIT-7be0c3?style=flat-square&labelColor=ecfdf7)

[**Quick start**](#quick-start) · [**Features**](#features) · [**How it works**](#how-it-works) · [**Detection resistance**](#detection-resistance) · [**Forensics**](#forensic-methodology) · [**Interoperability**](#interoperability) · [**Credits**](#credits)

</div>

> **Authorized use only.** Stegify is a personal-security and digital-forensics learning
> tool. Use it on files you own or are explicitly authorized to examine.

---

## Contents

- [The soft glass lab](#the-soft-glass-lab)
- [What it does](#what-it-does)
- [Features](#features)
- [Screenshots](#screenshots)
- [Quick start](#quick-start)
- [How it works](#how-it-works)
- [Detection resistance](#detection-resistance)
- [Forensic methodology](#forensic-methodology)
- [Offline and distribution](#offline-and-distribution)
- [Interoperability](#interoperability)
- [Security model](#security-model)
- [Limits and honest caveats](#limits-and-honest-caveats)
- [Project structure](#project-structure)
- [Testing](#testing)
- [Screenshot pipeline](#screenshot-pipeline)
- [Credits](#credits)
- [License](#license)

---

## The soft glass lab

Stegify is styled as **soft glass**: frosted translucent panels floating over a slow
gradient mesh, rounded geometry, blurred instrument cards, and a violet / aqua / mint /
peach accent set. The workbench reads like a calm lab instrument rather than a form —
monospaced readouts, capacity meters, scan displays, and evidence cards sit inside the
same glass surfaces.

The whole app is one static bundle. There is no account system, no upload endpoint, and no
telemetry. Images are decoded, modified, and re-encoded entirely in the browser.

| Property | Value |
|---|---|
| Stack | **Vite 6 · React 19 · TypeScript** |
| Styling | **Hand-written CSS**, no framework or component library |
| Crypto | **Web Crypto API** — PBKDF2-SHA256 + AES-256-GCM |
| Placement | **RGB LSB**, sequential or keyed Feistel scatter with per-image salt |
| Payloads | **UTF-8 text + arbitrary files**, one versioned manifest, optional gzip |
| Hardening | **Keyed scatter + LSB matching** |
| Evidence | **SHA-256 ledger, PNG chunk inspection, store-only ZIP bundle** |
| Tests | **Vitest** — 47 passing across 9 suites |
| Runtime | **Static client-side app**, installable PWA and single-file build |

---

## What it does

| Mode | What happens |
|---|---|
| **01 · Conceal** | Load a cover image, write text or add any number of files, optionally seal the manifest with AES-256-GCM, and optionally enable keyed scatter + LSB matching. The manifest is gzip-compressed when that saves space. The result is verified, CRC-checked, hashed, compared against the cover in a diff heatmap, and exported as a lossless PNG. |
| **02 · Reveal** | Probe sequential and keyed signatures, validate the CRC-32, decrypt with the passphrase, decompress the manifest, and recover text or every embedded file — each offered as a download. |
| **03 · Forensics** | Report the STGY signature, per-channel LSB balance, Shannon entropy, chi-square pair equalisation, **RS and sample-pair estimates**, a bit-plane viewer, a raw LSB hex dump, PNG chunk metadata, and an exportable **ZIP evidence bundle** with SHA-256 hashes and chain-of-custody fields. A dedicated card explains exactly which generic detector signals are removed. |
| **04 · Interop** | Read images produced by **StegoToolkit** and other length-prefixed LSB tools, or build a compatible PNG they can extract. Supports sequential, seeded scatter and adaptive edge placement; RGB/R/G/B channels; 1–3 bit depths; Reed-Solomon RS-10/20/30; and the foreign AES-256-GCM envelope. |

Most web stego demos hide plaintext and stop. Stegify treats the payload as evidence:
a versioned container, authenticated encryption, CRC validation, explicit carrier
warnings, and a separate analysis mode.

---

## Features

### Payloads and capacity
- **UTF-8 text** or **up to 64 arbitrary files** in one versioned manifest.
- Filenames and MIME types travel with the payload, so recovery preserves the original shape.
- **Live capacity meter** with per-entry overhead, plus embedding-rate warnings when a
  carrier is too small or too smooth for the payload.
- **Carrier texture score** estimates how well a cover will absorb LSB changes.

### Encryption and placement
- **AES-256-GCM** authenticated encryption with **PBKDF2-SHA256, 200,000 iterations**.
- Fresh 16-byte salt and 12-byte IV for every seal; the passphrase is never stored or logged.
- Wrong passphrases fail GCM authentication instead of returning garbage.
- **RGB LSB placement** with optional **keyed Feistel scatter** and **LSB matching**.
- **Per-image scatter salt** (STGY v3), so identical payloads use different channel orders.
- **STGY v2 compatibility** keeps older carriers readable.

### Compression and verification
- **Gzip compression** before encryption when it saves at least 24 bytes.
- **CRC-32** validation on every extraction, plus an automatic round-trip check after sealing.
- **SHA-256 ledger** for the cover, stored payload, and exported PNG.
- **Pixel-level diff heatmap** showing exactly which channels changed.

### Reveal
- Probes **sequential and keyed** signatures, including partial header recovery.
- Decrypts, decompresses, and restores **text or every embedded file** as individual downloads.
- Reports container version, flags, CRC status, payload size, and gzip state.

### Forensics and evidence
- STGY signature check with declared length and CRC verification.
- Per-channel **LSB balance**, **Shannon entropy**, and **chi-square pair analysis**.
- **RS analysis** and **sample-pair analysis (SPA)** replacement estimates.
- Combined **LSB anomaly score** with heuristic notes.
- **Bit-plane viewer** and **raw LSB hex/ASCII preview** through the active map.
- **PNG chunk and metadata inspection** (`IHDR`, CRC validity, `tEXt`, `zTXt`, `iTXt`, `eXIf`).
- **Evidence ZIP bundle**: original file, `report.json`, `manifest.json`, `CUSTODY.txt`, and
  `SHA256SUMS.txt` with case ID, examiner, location, and UTC timestamps.
- Explicit detector-resistance card separating **detection** from **decryption**.

### Offline and privacy
- **100% local**: no uploads, accounts, analytics, or remote API calls.
- **Installable PWA** with an offline service-worker shell.
- **Single-file HTML build** that runs from `file://` on air-gapped machines.
- Responsive **soft glass** interface with keyboard-accessible tabs and labels.

### Interoperability
- **04 · Interop tab** for images that do not use Stegify's signed STGY container.
- **Import**: auto-detect across 28 StegoToolkit configurations, the older adaptive
  edge map, and generic big/little-endian 16/32-bit length prefixes; manual
  StegoToolkit settings; or generic LSB probing.
- **Export**: write a StegoToolkit-compatible PNG (sequential, scatter or adaptive)
  with optional AES-256-GCM and Reed-Solomon.
- **Reed-Solomon**: detects and repairs RSC2 containers automatically; supports
  RS-10, RS-20 and RS-30 on export.
- **Foreign AES envelope**: PBKDF2-SHA256 at 100,000 iterations, matching the
  StegoToolkit layout (separate from Stegify's own 200,000-iteration envelope).
- Documented in **[docs/INTEROP.md](docs/INTEROP.md)**, including what is and is
  not supported.

### Engineering
- TypeScript throughout, hand-written CSS, and no UI or crypto dependencies beyond the browser.
- **60 Vitest tests across 10 suites**, covering containers, crypto, compression, forensics,
  interop formats, PNG parsing, ZIP output, and evidence bundles.
- **Three-job CI** (unit, build/distribution, browser round-trip) and a tagged release pipeline.
- Published **[STGY v3 format specification](docs/FORMAT.md)** with a worked test vector,
  plus **[foreign-format notes](docs/INTEROP.md)**.

---

## Screenshots

<div align="center">

### Conceal — text or files, sealed, scattered, verified

<img src="docs/screenshots/conceal.png" alt="Stegify conceal tab with text payload, keyed scatter enabled, and sealed PNG output" width="100%" />

### Reveal — probe the signature, verify CRC, decrypt, recover entries

<img src="docs/screenshots/reveal.png" alt="Stegify reveal tab showing a keyed payload unlocked into text and file entries" width="100%" />

### Forensics — signature, statistics, bit plane, resistance evidence

<img src="docs/screenshots/forensics.png" alt="Stegify forensic inspection report with channel evidence, bit-plane viewer, and resistance explainer" width="100%" />

### Mobile workbench

<img src="docs/screenshots/mobile.png" alt="Stegify conceal workflow on a 390px mobile viewport" width="360" />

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

**Requirements:** Node.js 22.12+ and a modern browser with Web Crypto and Canvas 2D.

```bash
git clone https://github.com/SHARAT-S-UNNITHAN/stegify.git
cd stegify
npm install
npm run dev
```

Open **http://localhost:5173**.

```bash
npm test          # Vitest — stego, payload, crypto, forensics, evidence
npm run build     # TypeScript check + production bundle
npm run preview   # serve dist/ locally
npm run build:single  # also emit dist/stegify-single.html
npm run check:dist    # verify manifest, icons, single-file budget
npm run verify:browser # start preview + run the browser round-trip
```

`npm run build` emits a static `dist/` folder. There is no server-side component, so it can
be hosted anywhere that serves static files — or run locally with any static server.

The production build registers a service worker, so after one visit the workbench opens
offline. `npm run build:single` produces **`dist/stegify-single.html`**, a fully inlined
HTML file that runs from `file://` with no server and no network.

The on-disk container is specified in **[docs/FORMAT.md](docs/FORMAT.md)**, including the
v3 header layout, scatter derivation, compression rule, and a worked test vector.

---

## How it works

### 1 · The STGY v3 container

Every payload begins with a 14-byte header plus a 16-byte per-image scatter salt, written
into the carrier's LSB stream:

| Offset | Size | Field |
|---:|---:|---|
| 0 | 4 | Magic `STGY` |
| 4 | 1 | Container version (`3`) |
| 5 | 1 | Flags — bit 0 encrypted, bit 1 scattered, bit 2 matching |
| 6 | 4 | Payload length, unsigned 32-bit big-endian |
| 10 | 4 | CRC-32 of the payload |
| 14 | 16 | Random scatter salt (fresh for every seal) |
| 30 | n | Payload bytes |

Payload bytes start at channel `30 × 8 = 240`. Capacity is
`floor(width × height × 3 / 8)` bytes total, and the largest v3 payload is
`floor((width × height × 3 − 30 × 8) / 8)` bytes. The three RGB channels carry bits;
alpha is ignored.

The reader still accepts **v2** images: a 14-byte header with no salt and the payload
starting at byte 14 through the same optional scatter map.

### 2 · The payload manifest

Text and files share one versioned manifest:

```text
version byte (1) │ kind byte (0 = text, 1 = files) │ uint16 entry count
per entry: uint16 name length │ uint16 MIME length │ uint32 data length │ name │ MIME │ data
```

A text payload is a single `message.txt` entry. A file payload can carry up to 64 files of
any type; filenames and MIME types travel inside the manifest. That manifest is what gets
encrypted, so nothing readable about the payload appears in the image.

### 3 · RGB least-significant-bit carrier

- Payload bits are written **MSB-first**, one bit per RGB channel.
- One bit replaces the least-significant bit of each channel.
- A 1200 × 900 image carries up to **395.5 KB**.
- Output is always **PNG**. LSB data is destroyed by JPEG compression, resizing,
  screenshots, and most platform previews.
- Transparency is flattened onto white before embedding so RGB values under fully
  transparent pixels cannot be discarded by a PNG encoder.

### 4 · Keyed scatter and LSB matching

With a passphrase, hardened mode changes both *where* and *how* bits are written:

1. A scatter key is derived as `SHA-256("stegify/scatter/v2\0" + passphrase)`.
2. The key seeds a **6-round Feistel permutation** with cycle walking over the RGB channel
   domain — a bijection that maps logical payload positions to scattered physical channels
   without allocating a multi-megabyte shuffle table.
3. The header, the per-image salt, and the payload are written through that permutation, so
   the magic string, length, and CRC are not contiguous.
4. The payload map is re-keyed with `SHA-256("stegify/scatter/v3\0" || scatterKey || salt)`.
   The 240 channels reserved for the header and salt are excluded from the payload domain.
   Two images sealed with the same passphrase and payload therefore use different channel
   orders.
5. **LSB matching** nudges a channel value by ±1 instead of forcing its parity. The embedded
   bit is still correct, but the `2k / 2k+1` histogram is not flattened.

Hardened mode requires a passphrase and forces encryption. Without the passphrase, neither
the scatter map nor the payload can be reconstructed.

### 5 · Payload compression and hashing

Before encryption, the manifest is gzip-compressed when it is at least 48 bytes and saves at
least 24 bytes. Gzip is detected by its `1f 8b` magic after decryption, so no extra header
flag is needed. Already-compressed files pass through untouched.

Conceal reports SHA-256 hashes for the cover file, the stored payload, and the exported PNG,
plus a pixel-level diff heatmap. These hashes are the same primitives used in the forensic
evidence bundle.

### 6 · Encryption envelope (optional, required for hardened mode)

When a passphrase is supplied:

1. A random **16-byte salt** and **12-byte IV** are generated with `crypto.getRandomValues`.
2. PBKDF2-SHA256 derives a 256-bit key using **200,000 iterations**.
3. AES-256-GCM encrypts the manifest; the GCM authentication tag is appended.
4. The envelope `salt (16) | IV (12) | ciphertext + tag (16)` is embedded as the payload.

The passphrase is never stored, logged, or written into the PNG. A wrong passphrase fails
GCM authentication instead of returning garbage.

---

## Detection resistance

Stegify's hardened mode is designed so that **off-the-shelf LSB steganalysers cannot
confirm, locate, or extract the payload without the passphrase**. That is a specific,
testable claim, not a promise of invisibility. Here is the reasoning, signal by signal.

| Common detector | What it looks for | Why it comes up empty |
|---|---|---|
| **Signature / magic scan** | `STGY`, `PK`, common headers in the first pixels | Header and payload are written through a passphrase-derived Feistel permutation. No fixed string sits at a predictable offset. |
| **Chi-square pair test** | Equality of `2k` and `2k+1` value counts caused by LSB replacement | LSB matching changes values by ±1 instead of overwriting parity, leaving pair histograms close to the cover's natural shape. |
| **RS / sample-pair analysis** | Structured parity changes in smooth regions | Scattered writes and ±1 nudges break the local block regularity these estimators assume. |
| **Histogram / entropy scan** | Unnatural spikes or saturated bit planes | AES-GCM ciphertext is indistinguishable from noise, and photographs already contain noisy LSBs. |
| **Metadata inspection** | Filenames, MIME types, counts, tool fingerprints | The manifest, entry count, names, sizes, and CRC all live inside the encrypted envelope. The PNG carries no payload metadata. |
| **Header confirmation** | Validate a suspected payload via length/CRC | The CRC and length are inside the scrambled region. A guess cannot be validated without reproducing the exact channel order. |

**The honest limit.** This is strong resistance to generic detectors, not mathematical
undetectability. A tool written specifically against this exact format — or a classifier
trained on many Stegify outputs — can still find statistical traces. No steganography tool
can truthfully promise absolute invisibility, and any recompression destroys the payload
outright. Encrypt the payload; harden the placement; still assume a determined analyst with
the method and enough samples may notice *something*.

---

## Forensic methodology

The inspection tab combines a definitive signature check with heuristic statistics:

- **STGY header** — magic, version, flags, salt, declared length, and CRC-32 validation,
  probed sequentially and through a keyed map when a passphrase is supplied.
- **LSB ones ratio** — how close the RGB LSB stream is to an even 0/1 split.
- **Shannon entropy** — byte-value entropy per channel, plus binary entropy of the LSB stream.
- **Chi-square pair test** — compares counts of `2k` and `2k+1` values per channel
  (127 degrees of freedom).
- **RS analysis** — regular/singular groups estimate how much of each channel looks
  LSB-replaced.
- **Sample-pair analysis (SPA)** — solves the standard X/Y/W/Z quadratic as an independent
  replacement estimate. Both target overwrite placement; LSB matching weakens them.
- **Bit-plane viewer** — samples and renders the bit-0 plane for R, G, or B.
- **Raw LSB preview** — the first 64 payload bytes as hex and ASCII, read through the active
  sequential or keyed map.
- **PNG chunk inspection** — IHDR fields, chunk CRC validity, and `tEXt` / `zTXt` / `iTXt` /
  `eXIf` metadata for PNG carriers.
- **Evidence export** — a store-only ZIP containing the original file, `analysis/report.json`,
  `manifest.json`, `CUSTODY.txt`, and a `SHA256SUMS.txt` ledger. Case ID, examiner, location,
  and custody notes are recorded; collection and export timestamps are UTC.

A valid STGY header is strong evidence. A missing header proves nothing about third-party
tools, which may use different formats, DCT coefficients, palette entries, or encrypted
blobs. The report states this explicitly instead of declaring an image "clean".

---

## Offline and distribution

Stegify is designed to work with no network at all.

| Artifact | How | Notes |
|---|---|---|
| **Static site** | `npm run build` | `dist/` can be served by any static host or opened from a local server. |
| **Installable PWA** | Production build | `public/manifest.webmanifest` plus `public/sw.js` cache the shell after the first visit. Install from the browser menu; the app then opens standalone and offline. |
| **Single-file HTML** | `npm run build:single` | Writes `dist/stegify-single.html` with CSS and JS inlined. Runs directly from `file://`, useful on air-gapped machines. |
| **CI** | `.github/workflows/ci.yml` | Unit tests, build + distribution checks, and a Playwright browser round-trip on every push and pull request. |
| **Release** | `.github/workflows/release.yml` | Tagging `v*` runs the full suite, builds the single-file bundle, and publishes it with a SHA-256 checksum on GitHub Releases. |

Offline mode does not change the threat model: everything still runs locally, and no
passphrase or payload leaves the tab. The service worker only caches same-origin shell
assets; it does not cache or transmit user files.

Cut a release by pushing a version tag; the release workflow tests, bundles, and attaches
`stegify-single.html` with a SHA-256 checksum:

```bash
git tag v1.1.0
git push origin v1.1.0
```

---

## Interoperability

Stegify's own container is signed and versioned, but other tools rarely are. The
**04 · Interop** tab speaks the common length-prefixed LSB family so images can
move between tools.

| Direction | What it handles |
|---|---|
| **Import** | StegoToolkit layouts (sequential, seeded scatter, adaptive edge), RGB/R/G/B channels, 1–3 bits per value, 4-byte big-endian length prefix, optional RSC2 Reed-Solomon, optional AES-256-GCM (PBKDF2-SHA256, 100,000 iterations). Auto-detect tries 28 layouts plus older adaptive and generic LE/BE 16/32-bit length variants. |
| **Export** | Builds a StegoToolkit-compatible PNG using sequential, scatter or adaptive placement, any channel, 1–3 bit depth, optional AES envelope, and optional RS-10/20/30. |

The format was reconstructed from the published StegoToolkit page and its client
bundle and verified bidirectionally against the real worker during development;
see [docs/INTEROP.md](docs/INTEROP.md) for the exact layout and limits.

**What it does not do:** it is not a universal stego decoder. OpenStego,
steghide, OutGuess, JPEG-DCT methods and tools with different headers or bit
orders are out of scope. Because foreign formats have no signature, the reader
must know or guess the method, channels, bit depth, seed and passphrase, and a
clean image can occasionally yield a false positive — the panel scores matches
and labels binary/noise results.

---

## Security model

| Property | Implementation |
|---|---|
| Network | No uploads, no analytics, no remote API calls in the production bundle |
| Encryption | AES-256-GCM (authenticated) via Web Crypto |
| Key derivation | PBKDF2-SHA256, 200,000 iterations, 16-byte random salt |
| Nonce | 12-byte random IV per encryption |
| Placement key | SHA-256 domain-separated passphrase hash seeding a Feistel permutation |
| Integrity | CRC-32 in the container + GCM authentication tag |
| Passphrase | Held in component memory only; never persisted |
| Image handling | Local `<canvas>` pixel access; object URLs revoked on clear/unmount |
| Runtime | Static client-side app; no database or backend |

**CRC-32 is not a MAC.** It detects accidental corruption, not deliberate tampering.
Authenticity comes from AES-GCM when a passphrase is used.

**Steganography is not plausible deniability.** If someone knows the method or finds the
passphrase, the payload is recoverable. Use encryption for confidentiality; use stego only
to avoid casual inspection.

### Why online stego crackers cannot open STGY output

- **No generic recognizer.** STGY is not the 4-byte-length LSB layout that StegoToolkit-style
  extractors, `zsteg`, and most online stego decoders look for. Run against a Stegify PNG,
  they find no valid payload.
- **No public cracker target for STGY.** Online cracking services attack password hashes or
  a known container format. A Stegify image exposes neither: the message is inside AES-GCM
  ciphertext, and the passphrase is never written to the file or sent anywhere.
- **Encrypted before embedding.** In hardened mode a passphrase is mandatory, and the
  payload is AES-256-GCM with PBKDF2-SHA256 (200,000 iterations) and a fresh salt/IV.
  Without the passphrase, extraction yields ciphertext, not text.
- **Header hidden too.** Keyed scatter + LSB matching place the header, length, CRC and salt
  behind the passphrase-derived channel order, so a scanner does not see an STGY signature.

**What this does not mean:** no system should be called mathematically "uncrackable".
Someone who knows the format and holds the PNG can try to guess a weak passphrase offline,
and steganalysis may still flag that an image carries LSB changes. A long random passphrase
and hardened mode are what make recovery impractical — not the secrecy of the project,
whose source is public.

---

## Limits and honest caveats

- **Lossless only.** Recompression, resizing, cropping, colour adjustments, and most chat
  apps destroy the payload. Keep the original PNG.
- **Capacity is small.** Three bits per pixel, shared by all files in the manifest.
- **Hiding ≠ encrypting.** Without a passphrase the payload is unencrypted and sequential;
  anyone who knows the STGY format can read it. Hardened mode forces encryption.
- **Resistance is not invisibility.** See [Detection resistance](#detection-resistance).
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
│  │  ├─ ConcealPanel.tsx      # text/files, compression, hashes, diff heatmap
│  │  ├─ RevealPanel.tsx       # keyed probe, decryption, decompression, recovery
│  │  ├─ ForensicsPanel.tsx    # signature + RS/SPA + metadata + evidence ZIP
│  │  ├─ InteropPanel.tsx      # foreign-format import/export workbench
│  │  ├─ DiffHeatmap.tsx       # before/after pixel change view
│  │  ├─ BitPlaneView.tsx      # sampled bit-0 canvas renderer
│  │  └─ ImageDrop.tsx         # drag/drop + preview + metadata
│  ├─ hooks/
│  │  └─ useLoadedImage.ts     # decode, flatten, cleanup object URLs
│  ├─ lib/
│  │  ├─ stego.ts              # STGY v3 (+ v2 read), Feistel scatter, LSB embed/extract
│  │  ├─ payload.ts            # text/file manifest encode/decode
│  │  ├─ crypto.ts             # PBKDF2, AES-256-GCM, scatter-key derivation
│  │  ├─ compress.ts           # gzip via CompressionStream
│  │  ├─ forensics.ts          # channel stats, chi-square, RS, SPA, keyed probe
│  │  ├─ interop.ts            # foreign LSB formats, Reed-Solomon, AES envelope
│  │  ├─ carrier.ts            # cover texture / embedding suitability score
│  │  ├─ png.ts                # PNG chunk + metadata inspection
│  │  ├─ zip.ts                # store-only ZIP writer
│  │  ├─ evidence.ts           # custody record + hashed evidence bundle
│  │  ├─ sha256.ts, hash.ts    # sync SHA-256 + Web Crypto helpers
│  │  ├─ image.ts              # canvas decode/encode, downloads
│  │  ├─ bytes.ts              # formatting, CRC table, hex helpers
│  │  └─ *.test.ts             # Vitest suites
│  ├─ App.tsx                  # soft glass shell, hero, tabs, credits
│  ├─ styles.css               # hand-written soft glass design system
│  └─ main.tsx                 # root render + service-worker registration
├─ scripts/
│  ├─ make-fixture.mjs         # generates the demo cover image (pure Node PNG)
│  ├─ make-icons.mjs           # renders PWA icons from icon.svg
│  ├─ bundle-single.mjs        # inlines the production build into one HTML file
│  ├─ check-dist.mjs           # validates PWA assets and bundle-size budget
│  ├─ ci-verify.mjs            # starts preview + runs the browser round-trip
│  ├─ screenshot.mjs           # Playwright capture pipeline
│  └─ verify.mjs               # browser round-trip smoke test
├─ docs/
│  ├─ FORMAT.md                # STGY v3 specification + test vector
│  ├─ INTEROP.md               # foreign LSB format notes and limits
│  ├─ banner.svg               # README banner
│  ├─ monogram.svg             # author monogram
│  └─ screenshots/
├─ public/
│  ├─ manifest.webmanifest     # PWA manifest
│  ├─ sw.js                    # offline shell cache
│  ├─ icon.svg, icon-192.png, icon-512.png
├─ .github/workflows/
│  ├─ ci.yml                   # unit + build + distribution + browser jobs
│  └─ release.yml              # tagged single-file release asset
├─ .github/dependabot.yml      # weekly npm + Actions update PRs
├─ index.html
└─ vite.config.ts
```

---

## Testing

```text
Test Files  10 passed (10)
Tests      60 passed (60)
```

Coverage includes:

- manifest round-trips for text and multi-file payloads, including binary data
- true per-channel LSB writes and capacity boundaries
- keyed Feistel scatter round-trips, per-image salt variation, mismatched-key failure
- legacy v2 sequential extraction and the documented v3 test vector
- LSB matching behaviour and sequential-vs-keyed extraction
- gzip round-trips and compression thresholds
- SHA-256 vectors and sensitivity
- UTF-8 round-trips, including emoji and non-Latin text
- oversized-payload rejection, encrypted-flag headers, CRC corruption detection
- malformed and oversized declared lengths, raw LSB reads, header parsing
- AES-GCM encrypt/decrypt, wrong passphrase, fresh salt/IV, truncated envelopes
- signature detection, clean-image reports, keyed probes, bit planes, chi-square
- RS/SPA response to sequential embedding
- PNG chunk parsing, metadata extraction, and CRC validation
- store-only ZIP structure plus evidence manifest, custody fields, and hash ledger
- foreign-format round-trips: sequential/scatter/adaptive placement, channels and bit depths,
  the StegoToolkit AES envelope, Reed-Solomon repair, and auto-detect ranking

```bash
npm test
```

`scripts/verify.mjs` also drives the real production build through a keyed text round-trip,
a wrong-passphrase guard, a multi-file payload round-trip, a gzip conceal/reveal cycle,
forensic RS/SPA plus evidence ZIP export, an offline service-worker reload, and the
single-file bundle loaded directly from `file://` in a headless browser.

`npm run check:dist` validates the PWA manifest, icons, service worker, and the 512 KiB
single-file budget. CI runs that check in the build job and the browser round-trip in a
separate job; tagged pushes additionally publish the single-file bundle as a release asset.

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
      <img src="docs/monogram.svg" alt="Sharat S Unnithan monogram" width="110" height="110" />
    </td>
    <td valign="middle" style="padding-left: 24px;">
      <sub><strong>DESIGNED &amp; BUILT BY</strong></sub>
      <h2 style="margin: 4px 0 6px;">Sharat S Unnithan</h2>
      <p style="margin: 0;">
        Final-year BCA student from Kerala, India — focused on cybersecurity, OSINT,
        and web development. Stegify was designed and engineered end to end:
        interface, stego container, payload manifest, crypto envelope, keyed scatter
        engine, forensic analysis, and test suite.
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
- STGY v3 container, payload manifest, per-image salted Feistel scatter, LSB matching,
  CRC-32, gzip, RS/SPA analysis, SHA-256 evidence ledger, and the encryption envelope
  implemented directly in this repository

If this project is useful or interesting, a ⭐ on the repository is appreciated.

---

## License

Released under the [MIT License](LICENSE).

<div align="center">
  <sub><strong>PAYLOAD IN. LIGHT OUT.</strong></sub>
</div>
