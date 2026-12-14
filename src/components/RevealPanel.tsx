import { useMemo, useState } from "react";
import { useLoadedImage } from "../hooks/useLoadedImage";
import { formatBytes, safeFilename } from "../lib/bytes";
import { decryptText } from "../lib/crypto";
import { downloadText } from "../lib/image";
import { extractPayload, readHeader } from "../lib/stego";
import { ImageDrop } from "./ImageDrop";

interface RevealResult {
  text: string;
  encrypted: boolean;
  payloadBytes: number;
  crcValid: boolean;
}

const decoder = new TextDecoder("utf-8");

export function RevealPanel() {
  const { image, loading, error, load, clear, setError } = useLoadedImage();
  const [passphrase, setPassphrase] = useState("");
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RevealResult | null>(null);
  const [copied, setCopied] = useState(false);

  const probe = useMemo(() => {
    if (!image) return null;
    const header = readHeader(image.pixels);
    const extraction = extractPayload(image.pixels);
    return { header, extraction };
  }, [image]);

  function invalidate() {
    setResult(null);
    setCopied(false);
    setError(null);
  }

  async function handleReveal() {
    if (!image) {
      setError("Add a stego image to inspect.");
      return;
    }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const extraction = extractPayload(image.pixels);
      if (!extraction.found) {
        throw new Error(
          "No Stegify signature found. This may be a normal image, or it was resized or recompressed.",
        );
      }
      if (!extraction.payload) {
        throw new Error(extraction.error || "The payload could not be read.");
      }
      if (extraction.header.encrypted) {
        if (!passphrase) {
          throw new Error("This payload is AES-256-GCM encrypted. Enter its passphrase.");
        }
        const text = await decryptText(extraction.payload, passphrase);
        setResult({
          text,
          encrypted: true,
          payloadBytes: extraction.payload.length,
          crcValid: extraction.crcValid,
        });
      } else {
        setResult({
          text: decoder.decode(extraction.payload),
          encrypted: false,
          payloadBytes: extraction.payload.length,
          crcValid: extraction.crcValid,
        });
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Extraction failed.");
    } finally {
      setBusy(false);
    }
  }

  async function copyText() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1_800);
    } catch {
      setError("Clipboard access was denied. Select the text and copy it manually.");
    }
  }

  return (
    <div className="panel-body">
      <div className="panel-intro">
        <span className="panel-index">02</span>
        <div>
          <h2>Reveal a message</h2>
          <p>
            Read the STGY header from the image, verify its CRC, then decrypt the payload
            locally if it is sealed.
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
              <h3>Decryption key</h3>
              <span className="status-pill is-plain">only if sealed</span>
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
                    setResult(null);
                    setError(null);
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
                Decryption happens in this tab. Nothing is uploaded to a server.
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
                  <strong className={probe?.header ? "ok" : "muted"}>
                    {probe?.header ? "detected" : "not found"}
                  </strong>
                </div>
                <div className="detect-row">
                  <span>Mode</span>
                  <strong>
                    {probe?.header
                      ? probe.header.encrypted
                        ? "AES-256-GCM"
                        : "plaintext"
                      : "—"}
                  </strong>
                </div>
                <div className="detect-row">
                  <span>Declared payload</span>
                  <strong>
                    {probe?.header
                      ? formatBytes(probe.header.payloadLength)
                      : "—"}
                  </strong>
                </div>
                <div className="detect-row">
                  <span>CRC-32</span>
                  <strong
                    className={
                      probe?.extraction.found
                        ? probe.extraction.crcValid
                          ? "ok"
                          : "bad"
                        : "muted"
                    }
                  >
                    {probe?.extraction.found
                      ? probe.extraction.crcValid
                        ? "verified"
                        : "failed"
                      : "—"}
                  </strong>
                </div>
              </>
            ) : (
              <p className="detect-empty">
                Load an image to probe its least-significant-bit header.
              </p>
            )}
          </div>

          <button
            type="button"
            className="btn primary wide"
            onClick={() => void handleReveal()}
            disabled={!image || loading || busy}
          >
            {busy ? "Extracting…" : "Reveal message"}
            <span aria-hidden="true">→</span>
          </button>

          {result ? (
            <div className="result-card reveal-in" data-testid="reveal-result">
              <div className="result-head">
                <span className="result-stamp">opened</span>
                <div>
                  <p className="eyebrow">Extraction successful</p>
                  <h3>
                    {result.encrypted ? "Sealed payload decrypted" : "Plaintext payload"}
                  </h3>
                </div>
              </div>
              <pre className="revealed-text" data-testid="revealed-text">
                {result.text}
              </pre>
              <dl className="stat-strip">
                <div>
                  <dt>Bytes</dt>
                  <dd>{result.payloadBytes}</dd>
                </div>
                <div>
                  <dt>Encryption</dt>
                  <dd>{result.encrypted ? "AES-256-GCM" : "none"}</dd>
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
              <div className="button-row">
                <button type="button" className="btn secondary" onClick={() => void copyText()}>
                  {copied ? "Copied ✓" : "Copy text"}
                </button>
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() =>
                    downloadText(
                      result.text,
                      safeFilename(image?.name ?? "stegify", "-message.txt"),
                    )
                  }
                >
                  Save .txt
                </button>
              </div>
            </div>
          ) : (
            <div className="process-note">
              <p className="eyebrow">Extraction order</p>
              <ol>
                <li>Find STGY magic + version</li>
                <li>Read 32-bit length + CRC</li>
                <li>Pull RGB LSB payload</li>
                <li>Decrypt only if flagged</li>
              </ol>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
