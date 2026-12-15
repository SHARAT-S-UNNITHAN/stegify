import { useEffect, useMemo, useRef, useState } from "react";
import { useLoadedImage } from "../hooks/useLoadedImage";
import { formatBytes, safeFilename } from "../lib/bytes";
import { maybeDecompress } from "../lib/compress";
import { decryptBytes, deriveScatterKey } from "../lib/crypto";
import { downloadText } from "../lib/image";
import {
  decodeManifest,
  isTextEntry,
  textOf,
  type PayloadEntry,
} from "../lib/payload";
import {
  extractPayload,
  readHeader,
  type ExtractionResult,
  type StegoHeader,
} from "../lib/stego";
import { ImageDrop } from "./ImageDrop";

interface RevealedEntry extends PayloadEntry {
  url: string;
}

interface RevealResult {
  entries: RevealedEntry[];
  encrypted: boolean;
  scattered: boolean;
  matching: boolean;
  compressed: boolean;
  payloadBytes: number;
  crcValid: boolean;
}

export function RevealPanel() {
  const { image, loading, error, load, clear, setError } = useLoadedImage();
  const [passphrase, setPassphrase] = useState("");
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [busy, setBusy] = useState(false);
  const [probing, setProbing] = useState(false);
  const [result, setResult] = useState<RevealResult | null>(null);
  const [keyedProbe, setKeyedProbe] = useState<ExtractionResult | null>(null);
  const [copied, setCopied] = useState(false);
  const urlsRef = useRef<string[]>([]);

  const classic = useMemo(() => {
    if (!image) return null;
    return {
      header: readHeader(image.pixels),
      extraction: extractPayload(image.pixels),
    };
  }, [image]);

  useEffect(() => {
    let cancelled = false;
    if (!image || !passphrase) {
      setKeyedProbe(null);
      setProbing(false);
      return;
    }
    setProbing(true);
    deriveScatterKey(passphrase)
      .then((key) => extractPayload(image.pixels, { scatterKey: key }))
      .then((extraction) => {
        if (!cancelled) setKeyedProbe(extraction);
      })
      .catch(() => {
        if (!cancelled) setKeyedProbe(null);
      })
      .finally(() => {
        if (!cancelled) setProbing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [image, passphrase]);

  useEffect(
    () => () => {
      urlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      urlsRef.current = [];
    },
    [],
  );

  function clearUrls() {
    urlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    urlsRef.current = [];
  }

  function invalidate() {
    clearUrls();
    setResult(null);
    setCopied(false);
    setError(null);
  }

  const activeExtraction: ExtractionResult | null =
    keyedProbe?.found ? keyedProbe : classic?.extraction ?? null;
  const activeHeader: StegoHeader | null =
    keyedProbe?.found ? keyedProbe.header : classic?.header ?? null;

  async function handleReveal() {
    if (!image) {
      setError("Add a stego image to inspect.");
      return;
    }
    setBusy(true);
    setError(null);
    clearUrls();
    setResult(null);

    try {
      let extraction: ExtractionResult = { found: false, reason: "No payload yet." };
      if (passphrase) {
        const scatterKey = await deriveScatterKey(passphrase);
        extraction = extractPayload(image.pixels, { scatterKey });
      }
      if (!extraction.found) {
        extraction = extractPayload(image.pixels);
      }
      if (!extraction.found) {
        throw new Error(
          passphrase
            ? "No sequential or keyed STGY payload matched this image and passphrase."
            : "No sequential STGY signature found. If this image uses keyed scatter, enter its passphrase.",
        );
      }
      if (!extraction.payload) {
        throw new Error(
          extraction.error ||
            "The payload is keyed or damaged and could not be read.",
        );
      }

      let inner: Uint8Array;
      if (extraction.header.encrypted) {
        if (!passphrase) {
          throw new Error(
            "This payload is AES-256-GCM encrypted. Enter its passphrase.",
          );
        }
        inner = await decryptBytes(extraction.payload, passphrase);
      } else {
        inner = extraction.payload;
      }

      let packed = false;
      try {
        const decompressed = await maybeDecompress(inner);
        packed = decompressed !== inner;
        inner = decompressed;
      } catch {
        throw new Error("The compressed payload could not be decompressed.");
      }

      const manifest = decodeManifest(inner);
      const entries: RevealedEntry[] = manifest.entries.map((entry) => {
        const url = URL.createObjectURL(
          new Blob([entry.data as unknown as BlobPart], {
            type: entry.mime || "application/octet-stream",
          }),
        );
        urlsRef.current.push(url);
        return { ...entry, url };
      });

      setResult({
        entries,
        encrypted: extraction.header.encrypted,
        scattered: extraction.header.scattered,
        matching: extraction.header.matching,
        compressed: packed,
        payloadBytes: extraction.payload.length,
        crcValid: extraction.crcValid,
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Extraction failed.");
    } finally {
      setBusy(false);
    }
  }

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1_800);
    } catch {
      setError("Clipboard access was denied. Select the text and copy it manually.");
    }
  }

  const textEntry =
    result?.entries.length === 1 && isTextEntry(result.entries[0])
      ? result.entries[0]
      : null;
  const revealedText = textEntry ? textOf(textEntry) : null;
  const placement = activeHeader
    ? activeHeader.scattered
      ? "keyed scatter + matching"
      : activeHeader.matching
        ? "sequential + matching"
        : "sequential"
    : "—";

  return (
    <div className="panel-body">
      <div className="panel-intro">
        <span className="panel-index">02</span>
        <div>
          <h2>Reveal a payload</h2>
          <p>
            Probe sequential and keyed signatures, verify the CRC, decrypt locally, and
            recover text or files. The passphrase unlocks both the content and the scatter
            map.
          </p>
        </div>
        <span className="panel-badge">READ / VERIFY</span>
      </div>

      <div className="work-grid">
        <div className="stack">
          <ImageDrop
            id="reveal-image"
            label="Drop a stego image"
            hint="Use the original PNG produced by Stegify — not a screenshot or recompressed copy"
            image={image}
            busy={loading}
            onFile={(file) => {
              invalidate();
              void load(file);
            }}
            onClear={() => {
              invalidate();
              clear();
            }}
          />
          {error ? <p className="inline-error">{error}</p> : null}

          <div className="card">
            <div className="card-heading">
              <h3>Unlock key</h3>
              <span className={`status-pill ${keyedProbe?.found ? "is-hardened" : "is-plain"}`}>
                {keyedProbe?.found ? "keyed match" : "decrypt + unscramble"}
              </span>
            </div>
            <div className="field">
              <label htmlFor="reveal-passphrase">Passphrase</label>
              <div className="passphrase-row">
                <input
                  id="reveal-passphrase"
                  className="input"
                  type={showPassphrase ? "text" : "password"}
                  value={passphrase}
                  onChange={(event) => {
                    setPassphrase(event.target.value);
                    invalidate();
                  }}
                  placeholder="Passphrase used when the payload was sealed"
                  autoComplete="off"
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
                Typing a passphrase also runs a keyed probe. Decryption happens in this
                tab; nothing is uploaded.
              </p>
            </div>
          </div>

          <div className="notes-card compact">
            <p className="eyebrow">Evidence handling</p>
            <ul>
              <li>Preserve the original PNG. Every extraction should run against that copy.</li>
              <li>A CRC pass proves integrity, not the identity of the sender.</li>
              <li>Clear the passphrase when finished, especially on a shared machine.</li>
            </ul>
          </div>
        </div>

        <aside className="stack">
          <div className="detect-card">
            <div className="detect-scanline" aria-hidden="true" />
            <p className="eyebrow">Signature probe</p>
            {image ? (
              <>
                <div className="detect-row">
                  <span>STGY header</span>
                  <strong className={activeHeader ? "ok" : "muted"}>
                    {activeHeader
                      ? keyedProbe?.found
                        ? "keyed"
                        : "sequential"
                      : probing
                        ? "scanning…"
                        : "not found"}
                  </strong>
                </div>
                <div className="detect-row">
                  <span>Placement</span>
                  <strong>{placement}</strong>
                </div>
                <div className="detect-row">
                  <span>Payload mode</span>
                  <strong>
                    {activeHeader
                      ? activeHeader.encrypted
                        ? "AES-256-GCM"
                        : "plaintext"
                      : "—"}
                  </strong>
                </div>
                <div className="detect-row">
                  <span>Declared payload</span>
                  <strong>
                    {activeHeader ? formatBytes(activeHeader.payloadLength) : "—"}
                  </strong>
                </div>
                <div className="detect-row">
                  <span>CRC-32</span>
                  <strong
                    className={
                      activeExtraction?.found
                        ? activeExtraction.crcValid
                          ? "ok"
                          : "bad"
                        : "muted"
                    }
                  >
                    {activeExtraction?.found
                      ? activeExtraction.crcValid
                        ? "verified"
                        : "failed"
                      : "—"}
                  </strong>
                </div>
              </>
            ) : (
              <p className="detect-empty">
                Load an image to probe its sequential and keyed LSB headers.
              </p>
            )}
          </div>

          <button
            type="button"
            className="btn primary wide"
            onClick={() => void handleReveal()}
            disabled={!image || loading || busy}
          >
            {busy ? "Extracting…" : "Reveal payload"}
            <span aria-hidden="true">→</span>
          </button>

          {result ? (
            <div className="result-card reveal-in" data-testid="reveal-result">
              <div className="result-head">
                <span className="result-stamp">
                  {result.scattered ? "keyed" : "opened"}
                </span>
                <div>
                  <p className="eyebrow">Extraction successful</p>
                  <h3>
                    {result.entries.length === 1
                      ? "1 entry recovered"
                      : `${result.entries.length} entries recovered`}
                  </h3>
                </div>
              </div>

              {revealedText !== null ? (
                <pre className="revealed-text" data-testid="revealed-text">
                  {revealedText}
                </pre>
              ) : null}

              <ul className="revealed-files">
                {result.entries.map((entry, index) => (
                  <li className="file-row" key={`${entry.name}-${index}`}>
                    <span className="file-glyph" aria-hidden="true">
                      ▤
                    </span>
                    <span className="file-meta">
                      <strong title={entry.name}>{entry.name}</strong>
                      <small>
                        {formatBytes(entry.data.length)} · {entry.mime || "binary"}
                      </small>
                    </span>
                    <a className="file-download" href={entry.url} download={entry.name}>
                      save
                    </a>
                  </li>
                ))}
              </ul>

              <dl className="stat-strip">
                <div>
                  <dt>Bytes</dt>
                  <dd>{result.payloadBytes}</dd>
                </div>
                <div>
                  <dt>Placement</dt>
                  <dd>{result.scattered ? "keyed" : "sequential"}</dd>
                </div>
                <div>
                  <dt>CRC</dt>
                  <dd className={result.crcValid ? "ok" : "bad"}>
                    {result.crcValid ? "pass" : "fail"}
                  </dd>
                </div>
              </dl>
              {!result.crcValid ? (
                <p className="field-warning">
                  CRC mismatch. The image was modified or the payload is damaged.
                </p>
              ) : null}
              {result.compressed ? (
                <p className="micro-note">
                  gzip manifest detected inside the envelope and expanded locally.
                </p>
              ) : null}

              {revealedText !== null ? (
                <div className="button-row">
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => void copyText(revealedText)}
                  >
                    {copied ? "Copied ✓" : "Copy text"}
                  </button>
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() =>
                      downloadText(
                        revealedText,
                        safeFilename(image?.name ?? "stegify", "-message.txt"),
                      )
                    }
                  >
                    Save .txt
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="process-note">
              <p className="eyebrow">Extraction order</p>
              <ol>
                <li>Try keyed map, then sequential</li>
                <li>Read STGY v2/v3 header + CRC</li>
                <li>Decrypt only if flagged</li>
                <li>Decompress, then decode manifest</li>
              </ol>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
