import { useEffect, useMemo, useRef, useState } from "react";
import { useLoadedImage } from "../hooks/useLoadedImage";
import { formatBytes, safeFilename } from "../lib/bytes";
import {
  autoDetectForeign,
  encodeForeign,
  encodedWireSize,
  extractForeign,
  extractGenericFormat,
  interopCapacity,
  type InteropAlgorithm,
  type InteropCandidate,
  type InteropChannel,
  type InteropConfig,
  type InteropEncodeConfig,
  type InteropResult,
  type ReedSolomonLevel,
} from "../lib/interop";
import {
  downloadBlob,
  downloadText,
  pixelsToPngBlob,
} from "../lib/image";
import { ImageDrop } from "./ImageDrop";

type Mode = "import" | "export";

const ALGORITHMS: Array<{ id: InteropAlgorithm; label: string }> = [
  { id: "sequential", label: "Sequential" },
  { id: "scatter", label: "Seeded scatter" },
  { id: "adaptive", label: "Adaptive edge" },
];

const CHANNELS: Array<{ id: InteropChannel; label: string }> = [
  { id: "all", label: "RGB (all)" },
  { id: "r", label: "Red" },
  { id: "g", label: "Green" },
  { id: "b", label: "Blue" },
];

const RS_LEVELS: Array<{ id: ReedSolomonLevel; label: string }> = [
  { id: "none", label: "None" },
  { id: "rs-10", label: "RS-10" },
  { id: "rs-20", label: "RS-20" },
  { id: "rs-30", label: "RS-30" },
];

const encoder = new TextEncoder();

function ConfigFields({
  algorithm,
  channel,
  bitDepth,
  seed,
  password,
  rsLevel,
  showRs,
  showSeed,
  onChange,
}: {
  algorithm: InteropAlgorithm;
  channel: InteropChannel;
  bitDepth: number;
  seed: string;
  password: string;
  rsLevel: ReedSolomonLevel;
  showRs: boolean;
  showSeed: boolean;
  onChange: (patch: {
    algorithm?: InteropAlgorithm;
    channel?: InteropChannel;
    bitDepth?: number;
    seed?: string;
    password?: string;
    rsLevel?: ReedSolomonLevel;
  }) => void;
}) {
  return (
    <div className="field-grid">
      <div className="field">
        <label>Method</label>
        <select
          className="input"
          value={algorithm}
          onChange={(event) => onChange({ algorithm: event.target.value as InteropAlgorithm })}
        >
          {ALGORITHMS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Channels</label>
        <select
          className="input"
          value={channel}
          onChange={(event) => onChange({ channel: event.target.value as InteropChannel })}
        >
          {CHANNELS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Bit depth</label>
        <select
          className="input"
          value={bitDepth}
          disabled={algorithm === "adaptive"}
          onChange={(event) => onChange({ bitDepth: Number(event.target.value) })}
        >
          {[1, 2, 3].map((value) => (
            <option key={value} value={value}>
              {value}-bit
            </option>
          ))}
        </select>
      </div>
      {showSeed ? (
        <div className="field">
          <label>Scatter seed</label>
          <input
            className="input"
            type="number"
            value={seed}
            onChange={(event) => onChange({ seed: event.target.value })}
            placeholder="42"
          />
        </div>
      ) : null}
      {showRs ? (
        <div className="field">
          <label>Reed-Solomon</label>
          <select
            className="input"
            value={rsLevel}
            onChange={(event) => onChange({ rsLevel: event.target.value as ReedSolomonLevel })}
          >
            {RS_LEVELS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="field field-wide">
        <label>Passphrase (AES-256-GCM, optional)</label>
        <input
          className="input"
          type="password"
          value={password}
          onChange={(event) => onChange({ password: event.target.value })}
          placeholder="Leave blank if the payload was not encrypted"
          autoComplete="off"
          spellCheck={false}
        />
      </div>
    </div>
  );
}

export function InteropPanel() {
  const [mode, setMode] = useState<Mode>("import");

  // Import state
  const stego = useLoadedImage();
  const [preset, setPreset] = useState<"auto" | "stegotoolkit" | "generic">("auto");
  const [importConfig, setImportConfig] = useState({
    algorithm: "sequential" as InteropAlgorithm,
    channel: "all" as InteropChannel,
    bitDepth: 1,
    seed: "42",
    password: "",
    rsLevel: "none" as ReedSolomonLevel,
  });
  const [busy, setBusy] = useState(false);
  const [candidates, setCandidates] = useState<InteropCandidate[]>([]);
  const [selected, setSelected] = useState<InteropResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Export state
  const cover = useLoadedImage();
  const [message, setMessage] = useState("");
  const [exportConfig, setExportConfig] = useState({
    algorithm: "sequential" as InteropAlgorithm,
    channel: "all" as InteropChannel,
    bitDepth: 1,
    seed: "42",
    password: "",
    rsLevel: "none" as ReedSolomonLevel,
  });
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exported, setExported] = useState<{
    url: string;
    filename: string;
    format: string;
    bytes: number;
    wireBytes: number;
    usedPercent: number;
  } | null>(null);
  const exportUrlRef = useRef<string | null>(null);

  useEffect(
    () => () => {
      if (exportUrlRef.current) URL.revokeObjectURL(exportUrlRef.current);
    },
    [],
  );

  const decodeConfig: InteropConfig = useMemo(
    () => ({
      algorithm: importConfig.algorithm,
      channel: importConfig.channel,
      bitDepth: importConfig.bitDepth,
      seed: importConfig.algorithm === "scatter" ? Number(importConfig.seed || 42) : null,
      password: importConfig.password || null,
      rsLevel: importConfig.rsLevel,
    }),
    [importConfig],
  );

  const encodeConfig: InteropEncodeConfig = useMemo(
    () => ({
      algorithm: exportConfig.algorithm,
      channel: exportConfig.channel,
      bitDepth: exportConfig.bitDepth,
      seed: exportConfig.algorithm === "scatter" ? Number(exportConfig.seed || 42) : null,
      password: exportConfig.password || null,
      rsLevel: exportConfig.rsLevel,
    }),
    [exportConfig],
  );

  const exportCapacity = cover.image ? interopCapacity(cover.image.pixels, {
    ...encodeConfig,
    rsLevel: "none",
  }) : 0;
  const textBytes = encoder.encode(message).length;
  const wireBytes = textBytes ? encodedWireSize(textBytes, encodeConfig) : 0;

  function invalidateImport() {
    setCandidates([]);
    setSelected(null);
    setImportError(null);
    setCopied(false);
  }

  function invalidateExport() {
    if (exportUrlRef.current) {
      URL.revokeObjectURL(exportUrlRef.current);
      exportUrlRef.current = null;
    }
    setExported(null);
    setExportError(null);
  }

  async function runImport() {
    if (!stego.image) {
      setImportError("Add an image to inspect.");
      return;
    }
    setBusy(true);
    invalidateImport();
    try {
      if (preset === "auto") {
        const found = await autoDetectForeign(stego.image.pixels, {
          password: importConfig.password || null,
          includeGeneric: true,
          includeLegacyEdge: true,
        });
        setCandidates(found);
        setSelected(found[0] ?? null);
        if (found.length === 0) {
          setImportError(
            "No length-prefixed payload matched. Try another method, channel, bit depth or passphrase.",
          );
        }
      } else if (preset === "generic") {
        const result = await extractGenericFormat(stego.image.pixels, decodeConfig);
        if (!result) {
          setImportError("No generic BE/LE length-prefixed payload matched this configuration.");
        } else {
          setSelected(result);
          setCandidates([{ ...result, score: 100 }]);
        }
      } else {
        const result = await extractForeign(stego.image.pixels, decodeConfig);
        if (!result.found || result.analysis.kind === "empty") {
          setImportError("No valid length prefix matched this configuration.");
        } else {
          setSelected(result);
          setCandidates([{ ...result, score: 100 }]);
        }
      }
    } catch (cause) {
      setImportError(cause instanceof Error ? cause.message : "Extraction failed.");
    } finally {
      setBusy(false);
    }
  }

  async function runExport() {
    if (!cover.image) {
      setExportError("Add a cover image first.");
      return;
    }
    if (!message.trim()) {
      setExportError("Write a message to hide.");
      return;
    }
    setExportBusy(true);
    invalidateExport();
    try {
      const result = await encodeForeign(cover.image.pixels, encoder.encode(message), encodeConfig);
      const blob = await pixelsToPngBlob({
        width: cover.image.width,
        height: cover.image.height,
        data: result.data,
      });
      const url = URL.createObjectURL(blob);
      exportUrlRef.current = url;
      setExported({
        url,
        filename: safeFilename(cover.image.name, "-foreign.png"),
        format: result.format,
        bytes: result.payloadBytes,
        wireBytes: result.wireBytes,
        usedPercent: result.usedPercent,
      });
    } catch (cause) {
      setExportError(cause instanceof Error ? cause.message : "Encoding failed.");
    } finally {
      setExportBusy(false);
    }
  }

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1_800);
    } catch {
      setImportError("Clipboard access was denied. Select the text and copy it manually.");
    }
  }

  function saveRaw(result: InteropResult) {
    if (!result.data) return;
    const blob = new Blob([result.data as unknown as BlobPart], {
      type: result.analysis.kind === "text" ? "text/plain;charset=utf-8" : "application/octet-stream",
    });
    downloadBlob(blob, safeFilename(stego.image?.name ?? "foreign", "-payload.bin"));
  }

  const selectedText = selected?.analysis.text ?? null;

  return (
    <div className="panel-body">
      <div className="panel-intro">
        <span className="panel-index">04</span>
        <div>
          <h2>Read &amp; write other tools</h2>
          <p>
            Stegify normally uses its signed STGY container. This panel speaks the common
            length-prefixed LSB family used by StegoToolkit and other tools, so you can open
            an image they produced or build a PNG their extractor understands.
          </p>
        </div>
        <span className="panel-badge">INTEROP / LSB</span>
      </div>

      <div className="mode-switch" role="group" aria-label="Interop mode">
        <button
          type="button"
          className={`mode-btn ${mode === "import" ? "is-active" : ""}`}
          aria-pressed={mode === "import"}
          onClick={() => setMode("import")}
        >
          <span aria-hidden="true">↙</span> Import
        </button>
        <button
          type="button"
          className={`mode-btn ${mode === "export" ? "is-active" : ""}`}
          aria-pressed={mode === "export"}
          onClick={() => setMode("export")}
        >
          <span aria-hidden="true">↗</span> Export
        </button>
      </div>

      {mode === "import" ? (
        <div className="work-grid">
          <div className="stack">
            <ImageDrop
              id="interop-stego"
              label="Drop an image from another tool"
              hint="PNG or lossless copy. Screenshots and recompressed photos lose LSB data."
              image={stego.image}
              busy={stego.loading}
              onFile={(file) => {
                invalidateImport();
                void stego.load(file);
              }}
              onClear={() => {
                invalidateImport();
                stego.clear();
              }}
            />
            {importError ? <p className="inline-error">{importError}</p> : null}

            <div className="card">
              <div className="card-heading">
                <h3>Source layout</h3>
                <span className="status-pill is-plain">
                  {preset === "auto" ? "auto scan" : preset === "generic" ? "generic" : "manual"}
                </span>
              </div>

              <div className="field">
                <label>Tool preset</label>
                <select
                  className="input"
                  value={preset}
                  onChange={(event) => {
                    setPreset(event.target.value as "auto" | "stegotoolkit" | "generic");
                    invalidateImport();
                  }}
                >
                  <option value="auto">Auto-detect (StegoToolkit matrix + generic)</option>
                  <option value="stegotoolkit">StegoToolkit — manual settings</option>
                  <option value="generic">Generic LSB — other tools</option>
                </select>
                <p className="field-note">
                  Auto-detect tries 28 StegoToolkit layouts plus little/big-endian 16/32-bit
                  length prefixes. Manual mode uses exactly the settings you choose.
                </p>
              </div>

              <ConfigFields
                algorithm={importConfig.algorithm}
                channel={importConfig.channel}
                bitDepth={importConfig.bitDepth}
                seed={importConfig.seed}
                password={importConfig.password}
                rsLevel={importConfig.rsLevel}
                showRs={false}
                showSeed={importConfig.algorithm === "scatter"}
                onChange={(patch) => {
                  setImportConfig((current) => ({ ...current, ...patch }));
                  invalidateImport();
                }}
              />
            </div>

            <button
              type="button"
              className="btn primary wide"
              onClick={() => void runImport()}
              disabled={!stego.image || stego.loading || busy}
            >
              {busy ? "Scanning…" : "Scan for a foreign payload"}
              <span aria-hidden="true">→</span>
            </button>
          </div>

          <aside className="stack">
            <div className="detect-card">
              <div className="detect-scanline" aria-hidden="true" />
              <p className="eyebrow">Detected layout</p>
              {selected ? (
                <>
                  <div className="detect-row">
                    <span>Format</span>
                    <strong className="ok">{selected.format === "stegotoolkit" ? "StegoToolkit" : "Generic LSB"}</strong>
                  </div>
                  <div className="detect-row">
                    <span>Placement</span>
                    <strong>{selected.config?.algorithm ?? "—"}</strong>
                  </div>
                  <div className="detect-row">
                    <span>Type</span>
                    <strong>{selected.analysis.kind}</strong>
                  </div>
                  <div className="detect-row">
                    <span>Crypto</span>
                    <strong>{selected.encrypted ? "AES-256-GCM" : selected.decrypted ? "decrypted" : "plaintext"}</strong>
                  </div>
                  <div className="detect-row">
                    <span>Reed-Solomon</span>
                    <strong>{selected.rsApplied ? (selected.rsRecovered ? "repaired" : "applied") : "none"}</strong>
                  </div>
                  <div className="detect-row">
                    <span>Entropy</span>
                    <strong>{selected.analysis.entropy.toFixed(2)} bits/byte</strong>
                  </div>
                </>
              ) : (
                <p className="detect-empty">
                  Load an image and scan. Nothing is uploaded; the whole search runs in this tab.
                </p>
              )}
            </div>

            {candidates.length > 1 ? (
              <div className="card">
                <div className="card-heading">
                  <h3>Matches</h3>
                  <span className="meter-label">{candidates.length}</span>
                </div>
                <ul className="interop-candidates">
                  {candidates.slice(0, 8).map((candidate, index) => (
                    <li key={`${candidate.label}-${index}`}>
                      <button
                        type="button"
                        className={`candidate-row ${selected === candidate ? "is-active" : ""}`}
                        onClick={() => setSelected(candidate)}
                      >
                        <span>
                          <strong>{candidate.label}</strong>
                          <small>
                            {candidate.analysis.kind} · {formatBytes(candidate.data?.length ?? 0)}
                          </small>
                        </span>
                        <span className="candidate-score">{candidate.score}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {selected ? (
              <div className="result-card reveal-in" data-testid="interop-result">
                <div className="result-head">
                  <span className="result-stamp">{selected.analysis.kind}</span>
                  <div>
                    <p className="eyebrow">
                      {selected.decrypted ? "Decrypted locally" : "Extraction result"}
                    </p>
                    <h3>{selected.analysis.hint}</h3>
                  </div>
                </div>

                {selected.passwordFailed ? (
                  <p className="field-warning">
                    Passphrase rejected. The envelope is intact but the key is wrong.
                  </p>
                ) : null}

                {selectedText !== null ? (
                  <pre className="revealed-text">{selectedText}</pre>
                ) : selected.data && selected.data.length > 0 ? (
                  <p className="field-note">
                    No readable text. The raw bytes are available if this is a binary payload.
                  </p>
                ) : (
                  <p className="field-note">The payload is empty.</p>
                )}

                {selected.analysis.flags.length ? (
                  <p className="micro-note">Flags: {selected.analysis.flags.join(", ")}</p>
                ) : null}

                <dl className="stat-strip">
                  <div>
                    <dt>Bytes</dt>
                    <dd>{selected.data?.length ?? 0}</dd>
                  </div>
                  <div>
                    <dt>Printable</dt>
                    <dd>{Math.round(selected.analysis.printableRatio * 100)}%</dd>
                  </div>
                  <div>
                    <dt>Score</dt>
                    <dd>{candidates.find((candidate) => candidate === selected)?.score ?? "—"}</dd>
                  </div>
                </dl>

                <div className="button-row">
                  {selectedText !== null ? (
                    <>
                      <button
                        type="button"
                        className="btn secondary"
                        onClick={() => void copyText(selectedText)}
                      >
                        {copied ? "Copied ✓" : "Copy text"}
                      </button>
                      <button
                        type="button"
                        className="btn secondary"
                        onClick={() =>
                          downloadText(
                            selectedText,
                            safeFilename(stego.image?.name ?? "foreign", "-message.txt"),
                          )
                        }
                      >
                        Save .txt
                      </button>
                    </>
                  ) : null}
                  {selected.data && selected.data.length > 0 ? (
                    <button
                      type="button"
                      className="btn secondary"
                      onClick={() => saveRaw(selected)}
                    >
                      Save raw
                    </button>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="process-note">
                <p className="eyebrow">How foreign decoding works</p>
                <ol>
                  <li>Read the first 32 bits for a 4-byte big-endian length</li>
                  <li>Try sequential, seeded scatter, and adaptive edge layouts</li>
                  <li>Unwrap Reed-Solomon when the RSC2 container is present</li>
                  <li>Decrypt AES-256-GCM when a passphrase is supplied</li>
                </ol>
              </div>
            )}

            <div className="notes-card compact">
              <p className="eyebrow">Why it failed before</p>
              <ul>
                <li>Stegify's Reveal only reads its own signed STGY container.</li>
                <li>Other tools store no signature, so the layout must be guessed.</li>
                <li>Adaptive, scatter, Reed-Solomon and AES settings must match the encoder.</li>
                <li>Stegify's own Conceal output uses the signed STGY container, so these
                  foreign tools — and generic online LSB decoders — cannot read it.</li>
              </ul>
            </div>
          </aside>
        </div>
      ) : (
        <div className="work-grid">
          <div className="stack">
            <ImageDrop
              id="interop-cover"
              label="Drop a cover image"
              hint="Use a PNG or a large, detailed photo. Larger images hold longer messages."
              image={cover.image}
              busy={cover.loading}
              onFile={(file) => {
                invalidateExport();
                void cover.load(file);
              }}
              onClear={() => {
                invalidateExport();
                cover.clear();
              }}
            />
            {exportError ? <p className="inline-error">{exportError}</p> : null}

            <div className="field">
              <div className="field-head">
                <label htmlFor="interop-message">Message</label>
                <span className="meter-label">
                  {formatBytes(textBytes)} · wire {formatBytes(wireBytes)} · capacity{" "}
                  {formatBytes(exportCapacity)}
                </span>
              </div>
              <textarea
                id="interop-message"
                className="message-input"
                value={message}
                onChange={(event) => {
                  setMessage(event.target.value);
                  invalidateExport();
                }}
                placeholder="Text another tool's extractor should recover…"
                rows={7}
                spellCheck={false}
              />
            </div>

            <div className="card">
              <div className="card-heading">
                <h3>Encoder layout</h3>
                <span className="status-pill is-hardened">compatible</span>
              </div>
              <ConfigFields
                algorithm={exportConfig.algorithm}
                channel={exportConfig.channel}
                bitDepth={exportConfig.bitDepth}
                seed={exportConfig.seed}
                password={exportConfig.password}
                rsLevel={exportConfig.rsLevel}
                showRs
                showSeed={exportConfig.algorithm === "scatter"}
                onChange={(patch) => {
                  setExportConfig((current) => ({ ...current, ...patch }));
                  invalidateExport();
                }}
              />
            </div>

            <button
              type="button"
              className="btn primary wide"
              onClick={() => void runExport()}
              disabled={!cover.image || cover.loading || exportBusy}
            >
              {exportBusy ? "Building…" : "Build compatible PNG"}
              <span aria-hidden="true">→</span>
            </button>
          </div>

          <aside className="stack">
            <div className="detect-card">
              <div className="detect-scanline" aria-hidden="true" />
              <p className="eyebrow">Reader settings</p>
              <div className="detect-row">
                <span>Tool</span>
                <strong className="ok">StegoToolkit / generic LSB</strong>
              </div>
              <div className="detect-row">
                <span>Method</span>
                <strong>{exportConfig.algorithm}</strong>
              </div>
              <div className="detect-row">
                <span>Channels</span>
                <strong>{exportConfig.channel === "all" ? "RGB" : exportConfig.channel.toUpperCase()}</strong>
              </div>
              <div className="detect-row">
                <span>Bit depth</span>
                <strong>{exportConfig.algorithm === "adaptive" ? "1–2 (edge)" : `${exportConfig.bitDepth}-bit`}</strong>
              </div>
              <div className="detect-row">
                <span>Passphrase</span>
                <strong>{exportConfig.password ? "AES-256-GCM" : "none"}</strong>
              </div>
              <div className="detect-row">
                <span>Reed-Solomon</span>
                <strong>{exportConfig.rsLevel}</strong>
              </div>
            </div>

            {exported ? (
              <div className="result-card reveal-in">
                <div className="result-head">
                  <span className="result-stamp">ready</span>
                  <div>
                    <p className="eyebrow">Compatible image built</p>
                    <h3>{exported.format}</h3>
                  </div>
                </div>
                <p className="field-note">
                  Share the exact PNG. In the other tool's extractor, choose sequential /
                  scatter / adaptive, the same channels, bit depth and passphrase.
                </p>
                <dl className="stat-strip">
                  <div>
                    <dt>Message</dt>
                    <dd>{exported.bytes}</dd>
                  </div>
                  <div>
                    <dt>Wire</dt>
                    <dd>{exported.wireBytes}</dd>
                  </div>
                  <div>
                    <dt>Used</dt>
                    <dd>{exported.usedPercent.toFixed(1)}%</dd>
                  </div>
                </dl>
                <a className="btn primary wide" href={exported.url} download={exported.filename}>
                  Download {exported.filename}
                </a>
              </div>
            ) : (
              <div className="process-note">
                <p className="eyebrow">Output format</p>
                <ol>
                  <li>4-byte big-endian payload length</li>
                  <li>Optional AES-256-GCM (PBKDF2-SHA256, 100k)</li>
                  <li>Optional RSC2 Reed-Solomon wrapper</li>
                  <li>LSB payload in the chosen channel order</li>
                </ol>
              </div>
            )}

            <div className="notes-card compact">
              <p className="eyebrow">Compatibility notes</p>
              <ul>
                <li>StegoToolkit's extractor expects sequential, scatter or adaptive exactly.</li>
                <li>Adaptive uses 2 bits at strong edges and 1 bit elsewhere.</li>
                <li>Password, seed, channel and bit depth must match at the reader.</li>
                <li>Only lossless PNG copies keep the payload intact.</li>
                <li>Interop export is for compatibility. For a private message, use
                  Conceal with a strong passphrase instead — other tools cannot read STGY.</li>
              </ul>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
