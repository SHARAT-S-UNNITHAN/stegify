import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useLoadedImage } from "../hooks/useLoadedImage";
import { formatBytes, safeFilename, toHex } from "../lib/bytes";
import { scoreCarrier } from "../lib/carrier";
import { maybeCompress } from "../lib/compress";
import { deriveScatterKey, encryptBytes } from "../lib/crypto";
import { hashBlob, sha256HexAsync, shortHash } from "../lib/hash";
import { pixelsToPngBlob } from "../lib/image";
import {
  ENCRYPTION_OVERHEAD,
  embedPayload,
  extractPayload,
  maxPayloadBytes,
  type PixelBuffer,
} from "../lib/stego";
import {
  encodeManifest,
  makeFileManifest,
  makeTextManifest,
} from "../lib/payload";
import { DiffHeatmap } from "./DiffHeatmap";
import { ImageDrop } from "./ImageDrop";

const WORDS = [
  "amber", "atlas", "birch", "cobalt", "delta", "ember", "falcon", "granite",
  "harbor", "ivory", "juniper", "kestrel", "lantern", "meridian", "north",
  "onyx", "quartz", "raven", "signal", "tundra", "umber", "vector", "willow",
  "zephyr",
];

type PayloadMode = "text" | "files";

interface PickedFile {
  file: File;
  data: Uint8Array;
}

interface ConcealResult {
  url: string;
  filename: string;
  outputSize: number;
  payloadBytes: number;
  compressed: boolean;
  originalBytes: number;
  packedBytes: number;
  changedBits: number;
  encrypted: boolean;
  hardened: boolean;
  entryCount: number;
  outputHash: string;
  payloadHash: string;
  coverHash: string;
  saltHex: string;
  original: PixelBuffer;
  modified: PixelBuffer;
}

const encoder = new TextEncoder();

function suggestPassphrase(): string {
  const random = crypto.getRandomValues(new Uint32Array(4));
  const picked = Array.from(random, (value) => WORDS[value % WORDS.length]);
  const digits = (random[0] % 90) + 10;
  return `${picked.join("-")}-${digits}`;
}

export function ConcealPanel() {
  const { image, loading, error, load, clear, setError } = useLoadedImage();
  const [payloadMode, setPayloadMode] = useState<PayloadMode>("text");
  const [message, setMessage] = useState("");
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [readingFiles, setReadingFiles] = useState(false);
  const [passphrase, setPassphrase] = useState("");
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [stealth, setStealth] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ConcealResult | null>(null);
  const [packedEstimate, setPackedEstimate] = useState<{
    bytes: number;
    compressed: boolean;
  } | null>(null);
  const resultRef = useRef<ConcealResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(
    () => () => {
      if (resultRef.current) URL.revokeObjectURL(resultRef.current.url);
    },
    [],
  );

  const encrypted = passphrase.length > 0;
  const hardened = stealth && encrypted;
  const textBytes = encoder.encode(message).length;

  const manifestBytes = useMemo(() => {
    try {
      const manifest =
        payloadMode === "text"
          ? makeTextManifest(message)
          : makeFileManifest(
              files.map(({ file, data }) => ({
                name: file.name,
                mime: file.type,
                data,
              })),
            );
      if (payloadMode === "text" && !message.trim()) return null;
      if (payloadMode === "files" && files.length === 0) return null;
      return encodeManifest(manifest);
    } catch {
      return null;
    }
  }, [payloadMode, message, files]);

  const payloadBytes =
    (packedEstimate?.bytes ?? manifestBytes?.length ?? 0) +
    (encrypted ? ENCRYPTION_OVERHEAD : 0);
  const capacity = image ? maxPayloadBytes(image.width, image.height) : 0;
  const usage = capacity > 0 ? Math.min(100, (payloadBytes / capacity) * 100) : 0;
  const tooLarge = payloadBytes > capacity;
  const needsPassphrase = encrypted && passphrase.length < 8;
  const stealthBlocked = stealth && !encrypted;
  const carrierScore = useMemo(
    () => (image ? scoreCarrier(image.pixels) : null),
    [image],
  );
  const rateLabel =
    usage < 8 ? "low embedding rate" : usage < 20 ? "moderate embedding rate" : "high embedding rate";
  const rateTone = usage < 8 ? "is-low" : usage < 20 ? "is-moderate" : "is-high";

  useEffect(() => {
    if (!manifestBytes) {
      setPackedEstimate(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      maybeCompress(manifestBytes)
        .then((packed) => {
          if (!cancelled) {
            setPackedEstimate({
              bytes: packed.bytes.length,
              compressed: packed.compressed,
            });
          }
        })
        .catch(() => {
          if (!cancelled) {
            setPackedEstimate({
              bytes: manifestBytes.length,
              compressed: false,
            });
          }
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [manifestBytes]);
  const hasContent =
    payloadMode === "text" ? message.trim().length > 0 : files.length > 0;
  const canSubmit =
    Boolean(image) &&
    Boolean(manifestBytes) &&
    hasContent &&
    !tooLarge &&
    !busy &&
    !readingFiles &&
    !needsPassphrase &&
    !stealthBlocked;

  function resetResult() {
    if (resultRef.current) {
      URL.revokeObjectURL(resultRef.current.url);
      resultRef.current = null;
    }
    setResult(null);
  }

  function invalidateResult() {
    if (resultRef.current) resetResult();
  }

  async function addFiles(list: FileList | null) {
    if (!list || list.length === 0) return;
    setReadingFiles(true);
    setError(null);
    try {
      const next: PickedFile[] = [];
      for (const file of Array.from(list)) {
        const data = new Uint8Array(await file.arrayBuffer());
        next.push({ file, data });
      }
      setFiles((current) => [...current, ...next]);
      invalidateResult();
    } catch {
      setError("One of those files could not be read.");
    } finally {
      setReadingFiles(false);
    }
  }

  function removeFile(index: number) {
    setFiles((current) => current.filter((_, position) => position !== index));
    invalidateResult();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!image) {
      setError("Add a cover image before concealing a payload.");
      return;
    }
    if (!manifestBytes) {
      setError(
        payloadMode === "text"
          ? "Write a message to conceal."
          : "Add at least one file to conceal.",
      );
      return;
    }
    if (needsPassphrase) {
      setError("Use a passphrase of at least 8 characters, or leave it blank.");
      return;
    }
    if (stealthBlocked) {
      setError("Keyed scatter needs a passphrase. Add one, or turn scatter off.");
      return;
    }
    if (tooLarge) {
      setError("The payload is larger than this image can hold.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const packed = await maybeCompress(manifestBytes);
      const scatterKey = hardened
        ? await deriveScatterKey(passphrase)
        : undefined;
      const payload = encrypted
        ? await encryptBytes(packed.bytes, passphrase)
        : packed.bytes;
      const limit = maxPayloadBytes(image.width, image.height);
      if (payload.length > limit) {
        throw new Error(
          `The packed payload is ${formatBytes(payload.length)}, but this image holds ${formatBytes(limit)}.`,
        );
      }
      const embedded = embedPayload(image.pixels, payload, {
        encrypted,
        scatterKey,
        matching: hardened,
      });
      const pixels = {
        width: image.width,
        height: image.height,
        data: embedded.data,
      };
      const check = extractPayload(pixels, { scatterKey });
      if (!check.found || !check.crcValid) {
        throw new Error("Internal verification failed. No file was produced.");
      }
      const blob = await pixelsToPngBlob(pixels);
      const [outputHash, payloadHash, coverHash] = await Promise.all([
        hashBlob(blob),
        sha256HexAsync(payload),
        sha256HexAsync(new Uint8Array(await image.file.arrayBuffer())),
      ]);
      const url = URL.createObjectURL(blob);
      const filename = safeFilename(
        image.name,
        hardened ? "-keyed.png" : encrypted ? "-sealed.png" : "-stego.png",
      );
      resetResult();
      const next: ConcealResult = {
        url,
        filename,
        outputSize: blob.size,
        payloadBytes: payload.length,
        compressed: packed.compressed,
        originalBytes: packed.originalBytes,
        packedBytes: packed.bytes.length,
        changedBits: embedded.changedBits,
        encrypted,
        hardened,
        entryCount: payloadMode === "text" ? 1 : files.length,
        outputHash,
        payloadHash,
        coverHash,
        saltHex: embedded.header.salt
          ? toHex(embedded.header.salt).replaceAll(" ", "")
          : "",
        original: image.pixels,
        modified: pixels,
      };
      resultRef.current = next;
      setResult(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Concealment failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel-body">
      <div className="panel-intro">
        <span className="panel-index">01</span>
        <div>
          <h2>Conceal a payload</h2>
          <p>
            Hide text or files in the RGB least-significant bits of an image. Add a
            passphrase to encrypt, and turn on keyed scatter + LSB matching to remove the
            usual sequential-LSB fingerprint.
          </p>
        </div>
        <span className="panel-badge">PAYLOAD / LSB</span>
      </div>

      <form className="work-grid" onSubmit={handleSubmit}>
        <div className="stack">
          <ImageDrop
            id="cover-image"
            label="Drop a cover image"
            hint="PNG, JPEG, or WebP · every pixel carries three usable channels"
            image={image}
            busy={loading}
            onFile={(file) => {
              invalidateResult();
              void load(file);
            }}
            onClear={() => {
              invalidateResult();
              clear();
            }}
          />
          {error ? <p className="inline-error">{error}</p> : null}

          <div className="mode-switch" role="group" aria-label="Payload type">
            <button
              type="button"
              className={`mode-btn ${payloadMode === "text" ? "is-active" : ""}`}
              aria-pressed={payloadMode === "text"}
              onClick={() => {
                setPayloadMode("text");
                invalidateResult();
              }}
            >
              <span aria-hidden="true">¶</span> Text
            </button>
            <button
              type="button"
              className={`mode-btn ${payloadMode === "files" ? "is-active" : ""}`}
              aria-pressed={payloadMode === "files"}
              onClick={() => {
                setPayloadMode("files");
                invalidateResult();
              }}
            >
              <span aria-hidden="true">▤</span> Files
            </button>
          </div>

          {payloadMode === "text" ? (
            <div className="field">
              <div className="field-head">
                <label htmlFor="secret-message">Secret message</label>
                <span className="meter-label">{textBytes} bytes UTF-8</span>
              </div>
              <textarea
                id="secret-message"
                className="message-input"
                value={message}
                onChange={(event) => {
                  setMessage(event.target.value);
                  invalidateResult();
                }}
                placeholder="Type the text you want to hide…"
                rows={7}
                spellCheck={false}
              />
              <p className="field-note">
                The manifest stores the message as a UTF-8 text entry. The output is
                always a lossless PNG.
              </p>
            </div>
          ) : (
            <div className="field">
              <div className="field-head">
                <label>File payload</label>
                <span className="meter-label">
                  {files.length} file{files.length === 1 ? "" : "s"} ·{" "}
                  {formatBytes(files.reduce((sum, item) => sum + item.data.length, 0))}
                </span>
              </div>
              <input
                ref={fileInputRef}
                id="payload-files"
                className="visually-hidden"
                type="file"
                multiple
                onChange={(event) => {
                  void addFiles(event.target.files);
                  event.target.value = "";
                }}
              />
              <div className="file-drop">
                <button
                  type="button"
                  className="file-add"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <span aria-hidden="true">+</span>
                  {readingFiles ? "Reading files…" : "Add files"}
                </button>
                <span className="file-hint">
                  Any type · up to {formatBytes(capacity)} per image · names and MIME
                  types travel inside the encrypted manifest
                </span>
              </div>
              {files.length > 0 ? (
                <ul className="file-list">
                  {files.map(({ file, data }, index) => (
                    <li className="file-row" key={`${file.name}-${index}`}>
                      <span className="file-glyph" aria-hidden="true">
                        ▤
                      </span>
                      <span className="file-meta">
                        <strong title={file.name}>{file.name}</strong>
                        <small>
                          {formatBytes(data.length)} ·{" "}
                          {file.type || "application/octet-stream"}
                        </small>
                      </span>
                      <button
                        type="button"
                        className="file-remove"
                        onClick={() => removeFile(index)}
                        aria-label={`Remove ${file.name}`}
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="field-note">
                  Drop in documents, archives, keys, images — anything that fits. A single
                  PNG becomes the carrier for the whole set.
                </p>
              )}
            </div>
          )}

          <div className="notes-card compact">
            <p className="eyebrow">Carrier discipline</p>
            <ul>
              <li>Keep the exported PNG untouched — screenshots and chat previews recompress it.</li>
              <li>Keyed mode hides the signature and resists common LSB detectors. Encryption still protects the contents.</li>
              <li>Send the passphrase through a different channel than the image.</li>
            </ul>
          </div>
        </div>

        <aside className="stack">
          <div className="card settings-card">
            <div className="card-heading">
              <span className="tape" aria-hidden="true" />
              <h3>Payload settings</h3>
              <span className={`status-pill ${hardened ? "is-hardened" : encrypted ? "is-secure" : "is-plain"}`}>
                {hardened ? "AES + KEYED" : encrypted ? "AES-256-GCM" : "unencrypted"}
              </span>
            </div>

            <div className="field">
              <div className="field-head">
                <label htmlFor="conceal-passphrase">Passphrase</label>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    setPassphrase(suggestPassphrase());
                    setShowPassphrase(true);
                    invalidateResult();
                  }}
                >
                  generate
                </button>
              </div>
              <div className="passphrase-row">
                <input
                  id="conceal-passphrase"
                  className="input"
                  type={showPassphrase ? "text" : "password"}
                  value={passphrase}
                  onChange={(event) => {
                    setPassphrase(event.target.value);
                    invalidateResult();
                  }}
                  placeholder="Leave blank to embed plaintext"
                  autoComplete="new-password"
                  spellCheck={false}
                />
                <button
                  type="button"
                  className="eye-button"
                  onClick={() => setShowPassphrase((value) => !value)}
                  aria-label={showPassphrase ? "Hide passphrase" : "Show passphrase"}
                >
                  {showPassphrase ? "hide" : "show"}
                </button>
              </div>
              <p className="field-note">
                {encrypted
                  ? "PBKDF2-SHA256, 200,000 iterations. The passphrase is never stored."
                  : "Without a passphrase the payload is hidden, not encrypted."}
              </p>
              {needsPassphrase ? (
                <p className="field-warning">Use at least 8 characters.</p>
              ) : null}
            </div>

            <label className={`stealth-box ${stealth ? "is-on" : ""}`}>
              <input
                type="checkbox"
                checked={stealth}
                onChange={(event) => {
                  setStealth(event.target.checked);
                  invalidateResult();
                }}
              />
              <span className="switch" aria-hidden="true">
                <i />
              </span>
              <span className="stealth-copy">
                <strong>Keyed scatter + LSB matching</strong>
                <small>
                  Scatters header and payload across a passphrase-derived channel
                  permutation and nudges values ±1 instead of overwriting LSBs.
                </small>
              </span>
            </label>
            {stealthBlocked ? (
              <p className="field-warning">
                Keyed mode requires a passphrase of at least 8 characters.
              </p>
            ) : null}

            <div className="capacity-block">
              <div className="capacity-top">
                <span>Payload capacity</span>
                <strong>
                  {formatBytes(payloadBytes)} / {formatBytes(capacity)}
                </strong>
              </div>
              <div
                className={`capacity-track ${tooLarge ? "is-over" : ""}`}
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(usage)}
                aria-label="Payload capacity used"
              >
                <span style={{ width: `${usage}%` }} />
              </div>
              <p className="field-note">
                {tooLarge
                  ? "Over capacity. Use a larger image or a smaller payload."
                  : `${formatBytes(Math.max(0, capacity - payloadBytes))} free · 3 bits per pixel · ${payloadMode === "text" ? "1 text entry" : `${files.length} file${files.length === 1 ? "" : "s"}`}`}
                {packedEstimate?.compressed ? " · gzip active" : ""}
                {encrypted ? " · includes 44 B encryption envelope" : ""}
              </p>
              <div className={`rate-guard ${rateTone}`}>
                <strong>{rateLabel}</strong>
                <span>
                  {usage < 8
                    ? "Comfortable margin. Keep the carrier large relative to the payload."
                    : usage < 20
                      ? "Still workable, but statistical detectors have more signal to model."
                      : "Dense payload. Prefer a larger cover or compress the files before embedding."}
                </span>
              </div>
              {carrierScore ? (
                <p className={`carrier-note is-${carrierScore.label}`}>
                  <strong>Carrier texture {carrierScore.score}/100</strong>{" "}
                  {carrierScore.note}
                </p>
              ) : null}
            </div>
          </div>

          <button type="submit" className="btn primary wide" disabled={!canSubmit}>
            {busy ? "Concealing…" : "Conceal payload"}
            <span aria-hidden="true">→</span>
          </button>

          {result ? (
            <div className="result-card success reveal-in" data-testid="conceal-result">
              <div className="result-head">
                <span className="result-stamp">
                  {result.hardened ? "keyed" : result.encrypted ? "sealed" : "plain"}
                </span>
                <div>
                  <p className="eyebrow">Output ready</p>
                  <h3>{formatBytes(result.outputSize)} PNG created</h3>
                </div>
              </div>
              <dl className="stat-strip">
                <div>
                  <dt>Payload</dt>
                  <dd>{formatBytes(result.payloadBytes)}</dd>
                </div>
                <div>
                  <dt>Entries</dt>
                  <dd>{result.entryCount}</dd>
                </div>
                <div>
                  <dt>Integrity</dt>
                  <dd className="ok">CRC pass</dd>
                </div>
              </dl>

              <DiffHeatmap original={result.original} modified={result.modified} />

              <dl className="hash-ledger">
                <div>
                  <dt>Carrier SHA-256</dt>
                  <dd title={result.coverHash}>{shortHash(result.coverHash, 24)}</dd>
                </div>
                <div>
                  <dt>Payload SHA-256</dt>
                  <dd title={result.payloadHash}>{shortHash(result.payloadHash, 24)}</dd>
                </div>
                <div>
                  <dt>Output SHA-256</dt>
                  <dd title={result.outputHash}>{shortHash(result.outputHash, 24)}</dd>
                </div>
                <div>
                  <dt>Scatter salt</dt>
                  <dd title={result.saltHex}>
                    {result.saltHex ? shortHash(result.saltHex, 24) : "not used"}
                  </dd>
                </div>
              </dl>

              <p className="compression-note">
                {result.compressed
                  ? `gzip compressed the manifest ${formatBytes(result.originalBytes)} → ${formatBytes(result.packedBytes)} before sealing.`
                  : "Manifest stored without compression (no meaningful saving, or unsupported)."}
                {" "}
                {result.changedBits.toLocaleString()} channel bits changed.
              </p>
              <a
                className="btn primary wide"
                href={result.url}
                download={result.filename}
              >
                Download stego PNG <span aria-hidden="true">↓</span>
              </a>
              <button type="button" className="text-button center" onClick={resetResult}>
                Edit payload and re-conceal
              </button>
              <p className="micro-note">
                {result.hardened
                  ? "Keyed placement verified. Reveal requires the same passphrase."
                  : "Share the PNG, then send the passphrase through a separate channel."}
              </p>
            </div>
          ) : (
            <div className="process-note">
              <p className="eyebrow">Pipeline</p>
              <ol>
                <li>{payloadMode === "text" ? "UTF-8 text entry" : `${files.length} file manifest`}</li>
                <li className={encrypted ? "" : "is-muted"}>
                  {encrypted ? "AES-256-GCM seal" : "encryption skipped"}
                </li>
                <li className={hardened ? "" : "is-muted"}>
                  {hardened ? "Scatter + LSB matching" : "sequential LSB placement"}
                </li>
                <li>Verify CRC + export PNG</li>
              </ol>
            </div>
          )}
        </aside>
      </form>
    </div>
  );
}
