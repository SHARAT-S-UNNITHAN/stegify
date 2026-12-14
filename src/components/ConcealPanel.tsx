import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLoadedImage } from "../hooks/useLoadedImage";
import { formatBytes, safeFilename } from "../lib/bytes";
import { encryptText } from "../lib/crypto";
import { pixelsToPngBlob } from "../lib/image";
import {
  ENCRYPTION_OVERHEAD,
  embedPayload,
  extractPayload,
  maxPayloadBytes,
} from "../lib/stego";
import { ImageDrop } from "./ImageDrop";

const WORDS = [
  "amber",
  "atlas",
  "birch",
  "cobalt",
  "delta",
  "ember",
  "falcon",
  "granite",
  "harbor",
  "ivory",
  "juniper",
  "kestrel",
  "lantern",
  "meridian",
  "north",
  "onyx",
  "quartz",
  "raven",
  "signal",
  "tundra",
  "umber",
  "vector",
  "willow",
  "zephyr",
];

interface ConcealResult {
  url: string;
  filename: string;
  outputSize: number;
  payloadBytes: number;
  textBytes: number;
  changedBits: number;
  encrypted: boolean;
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
  const [message, setMessage] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ConcealResult | null>(null);
  const resultRef = useRef<ConcealResult | null>(null);

  useEffect(
    () => () => {
      if (resultRef.current) URL.revokeObjectURL(resultRef.current.url);
    },
    [],
  );

  const textBytes = encoder.encode(message).length;
  const encrypted = passphrase.length > 0;
  const payloadBytes = textBytes + (encrypted ? ENCRYPTION_OVERHEAD : 0);
  const capacity = image ? maxPayloadBytes(image.width, image.height) : 0;
  const usage = capacity > 0 ? Math.min(100, (payloadBytes / capacity) * 100) : 0;
  const tooLarge = payloadBytes > capacity;
  const canSubmit =
    Boolean(image) &&
    textBytes > 0 &&
    !tooLarge &&
    !busy &&
    (!encrypted || passphrase.length >= 8);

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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!image) {
      setError("Add a cover image before concealing a message.");
      return;
    }
    if (!message.trim()) {
      setError("Write a message to conceal.");
      return;
    }
    if (encrypted && passphrase.length < 8) {
      setError("Use a passphrase of at least 8 characters, or leave it blank.");
      return;
    }
    if (tooLarge) {
      setError("The payload is larger than this image can hold.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const payload = encrypted
        ? await encryptText(message, passphrase)
        : encoder.encode(message);
      const embedded = embedPayload(image.pixels, payload, { encrypted });
      const pixels = {
        width: image.width,
        height: image.height,
        data: embedded.data,
      };
      const check = extractPayload(pixels);
      if (!check.found || !check.crcValid) {
        throw new Error("Internal verification failed. No file was produced.");
      }
      const blob = await pixelsToPngBlob(pixels);
      const url = URL.createObjectURL(blob);
      const filename = safeFilename(
        image.name,
        encrypted ? "-sealed.png" : "-stego.png",
      );
      resetResult();
      const next = {
        url,
        filename,
        outputSize: blob.size,
        payloadBytes: payload.length,
        textBytes,
        changedBits: embedded.changedBits,
        encrypted,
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
          <h2>Conceal a message</h2>
          <p>
            Write text into the least-significant bits of an image. Add a passphrase to
            wrap it in AES-256-GCM before embedding.
          </p>
        </div>
        <span className="panel-badge">RGB / LSB</span>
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
              The output is always a lossless PNG. Never resize, recompress, or edit the
              file after sealing it.
            </p>
          </div>

          <div className="notes-card compact">
            <p className="eyebrow">Carrier discipline</p>
            <ul>
              <li>Keep the exported PNG untouched — screenshots and chat previews recompress it.</li>
              <li>Use a passphrase when the message matters. LSB hiding is not encryption.</li>
              <li>Send the passphrase through a different channel than the image.</li>
            </ul>
          </div>
        </div>

        <aside className="stack">
          <div className="card settings-card">
            <div className="card-heading">
              <span className="tape" aria-hidden="true" />
              <h3>Payload settings</h3>
              <span className={`status-pill ${encrypted ? "is-secure" : "is-plain"}`}>
                {encrypted ? "AES-256-GCM" : "unencrypted"}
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
                  : "Without a passphrase the message is hidden, not encrypted. Anyone can extract it."}
              </p>
              {encrypted && passphrase.length < 8 ? (
                <p className="field-warning">Use at least 8 characters.</p>
              ) : null}
            </div>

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
                  ? "Over capacity. Use a larger image or a shorter message."
                  : `${formatBytes(Math.max(0, capacity - payloadBytes))} free · 3 bits per pixel`}
                {encrypted ? " · includes 44 B encryption envelope" : ""}
              </p>
            </div>
          </div>

          <button type="submit" className="btn primary wide" disabled={!canSubmit}>
            {busy ? "Concealing…" : "Conceal message"}
            <span aria-hidden="true">→</span>
          </button>

          {result ? (
            <div className="result-card success reveal-in" data-testid="conceal-result">
              <div className="result-head">
                <span className="result-stamp">sealed</span>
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
                  <dt>Bits changed</dt>
                  <dd>{result.changedBits.toLocaleString("en-US")}</dd>
                </div>
                <div>
                  <dt>Integrity</dt>
                  <dd className="ok">CRC pass</dd>
                </div>
              </dl>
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
                Share the PNG, then send the passphrase through a separate channel.
              </p>
            </div>
          ) : (
            <div className="process-note">
              <p className="eyebrow">Pipeline</p>
              <ol>
                <li>UTF-8 encode</li>
                <li className={encrypted ? "" : "is-muted"}>
                  {encrypted ? "AES-256-GCM seal" : "encryption skipped"}
                </li>
                <li>Write RGB LSBs</li>
                <li>Verify CRC + export PNG</li>
              </ol>
            </div>
          )}
        </aside>
      </form>
    </div>
  );
}
