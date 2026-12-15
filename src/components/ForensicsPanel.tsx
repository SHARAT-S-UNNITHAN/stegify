import { useEffect, useState } from "react";
import { useLoadedImage } from "../hooks/useLoadedImage";
import { formatBytes, formatNumber, safeFilename, toHex, asciiPreview } from "../lib/bytes";
import { deriveScatterKey } from "../lib/crypto";
import { buildEvidenceBundle, type CustodyFields } from "../lib/evidence";
import {
  analyzePixels,
  verdictLabels,
  type ForensicReport,
  type ForensicVerdict,
} from "../lib/forensics";
import { hashBlob, shortHash } from "../lib/hash";
import { downloadJson } from "../lib/image";
import { describePngColor, inspectPng, type PngInspection } from "../lib/png";
import { ImageDrop } from "./ImageDrop";
import { BitPlaneView } from "./BitPlaneView";

const VERDICT_COPY: Record<ForensicVerdict, string> = {
  signature: "A valid STGY payload is present and its CRC-32 matches.",
  corrupt: "STGY magic found, but the declared payload failed validation.",
  anomaly: "No signature, but LSB statistics look artificially balanced.",
  inconclusive: "No signature. Some LSB statistics are ambiguous.",
  clear: "No signature and no strong sequential-LSB anomaly.",
};

const CHANNEL_COLORS = ["#ff8a7a", "#6fd6b8", "#7fb6ff"];

const RESISTANCE = [
  {
    index: "01",
    title: "No fixed signature",
    body: "Keyed mode derives a Feistel permutation from the passphrase and writes the STGY header across that map. There is no contiguous magic string to grep for in the first pixels.",
  },
  {
    index: "02",
    title: "No chi-square fingerprint",
    body: "Classic LSB replacement pushes 2k / 2k+1 value pairs toward equality. LSB matching nudges values by ±1 instead, so the pair histogram keeps much more of the cover image's natural shape.",
  },
  {
    index: "03",
    title: "Payload looks random",
    body: "AES-256-GCM ciphertext, filenames, MIME types, length, and CRC all live inside the encrypted envelope. Entropy and bit-plane views see noise, which is already normal in photographs.",
  },
  {
    index: "04",
    title: "No metadata leak",
    body: "The container carries no plaintext manifest. An analyst cannot learn how many files were hidden, what they are called, or which program wrote them without first breaking the keyed placement.",
  },
  {
    index: "05",
    title: "Sparse, keyed writes",
    body: "Only the channels required for the payload are touched, in a passphrase-determined order. There is no block-wide rewrite pattern or sequential run for a detector to lock onto.",
  },
  {
    index: "06",
    title: "CRC is encrypted context",
    body: "The CRC-32 lives in the scrambled header. Even a detector that suspects a payload cannot validate a guess without reproducing the exact channel order.",
  },
];

export function ForensicsPanel() {
  const { image, loading, error, load, clear } = useLoadedImage();
  const [report, setReport] = useState<ForensicReport | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [channel, setChannel] = useState(0);
  const [passphrase, setPassphrase] = useState("");
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [png, setPng] = useState<PngInspection | null>(null);
  const [carrierHash, setCarrierHash] = useState("");
  const [custody, setCustody] = useState<CustodyFields>({
    caseId: "",
    examiner: "",
    location: "",
    notes: "",
  });
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!image) {
      setPng(null);
      setCarrierHash("");
      return;
    }
    let cancelled = false;
    void image.file.arrayBuffer().then((buffer) => {
      if (cancelled) return;
      const bytes = new Uint8Array(buffer);
      setPng(inspectPng(bytes));
      void hashBlob(new Blob([bytes as unknown as BlobPart])).then((hash) => {
        if (!cancelled) setCarrierHash(hash);
      });
    });
    return () => {
      cancelled = true;
    };
  }, [image]);

  useEffect(() => {
    if (!image) {
      setReport(null);
      setAnalyzing(false);
      return;
    }
    let cancelled = false;
    setAnalyzing(true);
    const timer = window.setTimeout(async () => {
      try {
        const scatterKey = passphrase
          ? await deriveScatterKey(passphrase)
          : undefined;
        if (!cancelled) setReport(analyzePixels(image.pixels, { scatterKey }));
      } catch {
        if (!cancelled) setReport(analyzePixels(image.pixels));
      } finally {
        if (!cancelled) setAnalyzing(false);
      }
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [image, passphrase]);

  function exportReport() {
    if (!image || !report) return;
    downloadJson(
      {
        tool: "Stegify Forensic Workbench",
        generatedAt: new Date().toISOString(),
        file: {
          name: image.name,
          type: image.type,
          size: image.size,
          width: image.width,
          height: image.height,
        },
        report: {
          ...report,
          preview: toHex(report.preview),
          previewAscii: asciiPreview(report.preview),
        },
      },
      safeFilename(image.name, "-forensic-report.json"),
    );
  }

  async function exportEvidence() {
    if (!image || !report) return;
    setExporting(true);
    try {
      const bundle = await buildEvidenceBundle(
        image,
        report,
        custody,
        verdictLabels[report.verdict],
      );
      const url = URL.createObjectURL(bundle.blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = bundle.filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4_000);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="panel-body">
      <div className="panel-intro">
        <span className="panel-index">03</span>
        <div>
          <h2>Forensic inspection</h2>
          <p>
            Probe sequential and keyed signatures, measure LSB balance, run a chi-square
            pair analysis, view the raw bit plane, and compare what generic detectors can
            actually see.
          </p>
        </div>
        <span className="panel-badge">READ / ANALYZE</span>
      </div>

      <div className="forensic-grid">
        <div className="stack">
          <ImageDrop
            id="forensic-image"
            label="Drop an image for analysis"
            hint="Works on normal images too — the report separates signatures from statistical noise"
            image={image}
            busy={loading}
            onFile={(file) => {
              setReport(null);
              void load(file);
            }}
            onClear={() => {
              setReport(null);
              clear();
            }}
          />
          {error ? <p className="inline-error">{error}</p> : null}

          <div className="card probe-card">
            <div className="card-heading">
              <h3>Keyed probe</h3>
              <span className={`status-pill ${report?.probeMode === "keyed" ? "is-hardened" : "is-plain"}`}>
                {report?.probeMode === "keyed" ? "unscrambled" : "optional"}
              </span>
            </div>
            <div className="field">
              <div className="field-head">
                <label htmlFor="forensic-passphrase">Passphrase</label>
                <span className="meter-label">unlocks scatter map</span>
              </div>
              <div className="passphrase-row">
                <input
                  id="forensic-passphrase"
                  className="input"
                  type={showPassphrase ? "text" : "password"}
                  value={passphrase}
                  onChange={(event) => setPassphrase(event.target.value)}
                  placeholder="Enter the passphrase to test keyed placement"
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
                The same passphrase drives the channel permutation. Without it, keyed
                payloads remain statistically invisible to this analyzer.
              </p>
            </div>
          </div>

          {analyzing ? (
            <div className="analysis-wait">
              <span className="scan-bars" aria-hidden="true" />
              <p>Scanning LSB planes, pairing histograms, checking signatures…</p>
            </div>
          ) : null}

          {report ? (
            <div className={`verdict-card verdict-${report.verdict}`}>
              <div className="verdict-stamp">{verdictLabels[report.verdict]}</div>
              <div className="verdict-main">
                <p className="eyebrow">Forensic assessment</p>
                <h3>{VERDICT_COPY[report.verdict]}</h3>
                <div className="score-row">
                  <span>LSB anomaly index</span>
                  <strong>{report.anomalyScore}/100</strong>
                </div>
                <div className="score-track" aria-hidden="true">
                  <span style={{ width: `${report.anomalyScore}%` }} />
                </div>
              </div>
            </div>
          ) : null}

          {report ? (
            <div className="metric-grid">
              <div className="metric">
                <span>Dimensions</span>
                <strong>
                  {report.width} × {report.height}
                </strong>
                <small>{formatNumber(report.pixels)} pixels</small>
              </div>
              <div className="metric">
                <span>Capacity</span>
                <strong>{formatBytes(report.capacity)}</strong>
                <small>RGB LSB, 3 bits/pixel</small>
              </div>
              <div className="metric">
                <span>LSB ones</span>
                <strong>{(report.lsbRatio * 100).toFixed(2)}%</strong>
                <small>{report.lsbEntropy.toFixed(3)} bits entropy</small>
              </div>
              <div className="metric">
                <span>RS estimate</span>
                <strong>{(report.rsRate * 100).toFixed(1)}%</strong>
                <small>regular/singular groups</small>
              </div>
              <div className="metric">
                <span>SPA estimate</span>
                <strong>{(report.spaRate * 100).toFixed(1)}%</strong>
                <small>sample-pair analysis</small>
              </div>
              <div className="metric">
                <span>Signature</span>
                <strong className={report.header ? "ok" : "muted"}>
                  {report.header
                    ? report.probeMode === "keyed"
                      ? "STGY keyed"
                      : "STGY"
                    : "none"}
                </strong>
                <small>
                  {report.header
                    ? report.crcValid
                      ? "CRC verified"
                      : "CRC failed"
                    : "no STGY header"}
                </small>
              </div>
            </div>
          ) : null}

          <div className="notes-card">
            <p className="eyebrow">Analyst notes</p>
            <ul>
              {(report?.notes ?? [
                "Load a PNG, JPEG, or WebP to run a local inspection.",
                "A missing signature does not prove an image is clean.",
                "This workbench detects sequential STGY, keyed STGY with the passphrase, and generic LSB anomalies.",
              ]).map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </div>
        </div>

        <aside className="stack">
          <div className="card evidence-card">
            <div className="card-heading">
              <span className="tape" aria-hidden="true" />
              <h3>Header inspection</h3>
              <span className="evidence-id">EV-{report ? "003" : "000"}</span>
            </div>
            {report?.header ? (
              <dl className="evidence-table">
                <div>
                  <dt>Magic</dt>
                  <dd>{report.header.magic}</dd>
                </div>
                <div>
                  <dt>Version</dt>
                  <dd>v{report.header.version}</dd>
                </div>
                <div>
                  <dt>Scatter salt</dt>
                  <dd title={report.header.salt ? toHex(report.header.salt).replaceAll(" ", "") : ""}>
                    {report.header.salt
                      ? shortHash(toHex(report.header.salt).replaceAll(" ", ""), 16)
                      : "none"}
                  </dd>
                </div>
                <div>
                  <dt>Carrier SHA-256</dt>
                  <dd title={carrierHash}>{shortHash(carrierHash, 18)}</dd>
                </div>
                <div>
                  <dt>Flags</dt>
                  <dd>{report.header.flags.toString(2).padStart(8, "0")}</dd>
                </div>
                <div>
                  <dt>Placement</dt>
                  <dd className="ok">
                    {report.header.scattered ? "keyed scatter" : "sequential"}
                    {report.header.matching ? " + match" : ""}
                  </dd>
                </div>
                <div>
                  <dt>Payload mode</dt>
                  <dd>{report.header.encrypted ? "AES-256-GCM" : "plaintext"}</dd>
                </div>
                <div>
                  <dt>Declared length</dt>
                  <dd>
                    {report.payloadBytes} B ({formatBytes(report.payloadBytes ?? 0)})
                  </dd>
                </div>
                <div>
                  <dt>CRC-32</dt>
                  <dd className={report.crcValid ? "ok" : "bad"}>
                    {report.crcValid ? "valid" : "invalid"}
                  </dd>
                </div>
              </dl>
            ) : (
              <div className="empty-evidence">
                <p>No readable STGY header.</p>
                <span>
                  {report
                    ? passphrase
                      ? "This passphrase did not produce a keyed or sequential header."
                      : "Enter the passphrase to test keyed placement. The statistical report still measures generic LSB signals."
                    : "Load an image to begin the inspection."}
                </span>
              </div>
            )}
            <div className="evidence-footer">
              <span>LOCAL ANALYSIS</span>
              <span>NO UPLOAD</span>
            </div>
          </div>

          {report ? (
            <div className="card channel-card">
              <div className="card-heading">
                <h3>Channel evidence</h3>
                <span className="evidence-id">R / G / B</span>
              </div>
              <div className="channel-table">
                <div className="channel-row channel-head">
                  <span>Ch</span>
                  <span>LSB 1s</span>
                  <span>χ² p</span>
                  <span>Pair dev</span>
                  <span>RS</span>
                  <span>SPA</span>
                </div>
                {report.channels.map((item) => (
                  <div className="channel-row" key={item.channel}>
                    <span
                      className="channel-dot"
                      style={{ background: CHANNEL_COLORS[report.channels.indexOf(item)] }}
                    >
                      {item.channel}
                    </span>
                    <span>{(item.ratio * 100).toFixed(2)}%</span>
                    <span>{item.chiSquareP.toFixed(3)}</span>
                    <span>{(item.pairDeviation * 100).toFixed(2)}%</span>
                    <span>{(item.rsRate * 100).toFixed(1)}%</span>
                    <span>{(item.spaRate * 100).toFixed(1)}%</span>
                  </div>
                ))}
              </div>
              <p className="field-note">
                A high χ² p-value means value pairs are unusually equal — a signal of
                sequential LSB replacement. Keyed LSB matching is designed to avoid it.
              </p>
            </div>
          ) : null}

          {image ? (
            <div className="card metadata-card">
              <div className="card-heading">
                <h3>Carrier metadata</h3>
                <span className="evidence-id">PNG CHUNKS</span>
              </div>
              {png ? (
                <>
                  <dl className="evidence-table">
                    <div>
                      <dt>Dimensions</dt>
                      <dd>
                        {png.width} × {png.height}
                      </dd>
                    </div>
                    <div>
                      <dt>Color</dt>
                      <dd>{describePngColor(png.colorType)}</dd>
                    </div>
                    <div>
                      <dt>Bit depth</dt>
                      <dd>{png.bitDepth}</dd>
                    </div>
                    <div>
                      <dt>Chunks</dt>
                      <dd>
                        {png.chunks.length} ·{" "}
                        {png.chunks.every((chunk) => chunk.crcValid) ? "CRCs valid" : "CRC mismatch"}
                      </dd>
                    </div>
                  </dl>
                  {png.metadata.length > 0 ? (
                    <ul className="metadata-list">
                      {png.metadata.map((chunk) => (
                        <li key={`${chunk.offset}-${chunk.type}`}>
                          <strong>{chunk.type}</strong>
                          <span>{chunk.text || `${chunk.length} bytes`}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="field-note">
                      No tEXt, zTXt, iTXt, or eXIf chunks. The carrier does not advertise
                      camera, editor, or software metadata.
                    </p>
                  )}
                </>
              ) : (
                <p className="field-note">
                  Chunk-level inspection is available for PNG carriers. JPEG and WebP
                  files are still analyzed pixel-by-pixel after browser decode.
                </p>
              )}
            </div>
          ) : null}

          {image && report ? (
            <div className="card custody-card">
              <div className="card-heading">
                <span className="tape" aria-hidden="true" />
                <h3>Evidence bundle</h3>
                <span className="evidence-id">ZIP</span>
              </div>
              <div className="custody-grid">
                <label>
                  <span>Case ID</span>
                  <input
                    className="input"
                    value={custody.caseId}
                    onChange={(event) =>
                      setCustody((current) => ({ ...current, caseId: event.target.value }))
                    }
                    placeholder="CASE-2026-001"
                  />
                </label>
                <label>
                  <span>Examiner</span>
                  <input
                    className="input"
                    value={custody.examiner}
                    onChange={(event) =>
                      setCustody((current) => ({ ...current, examiner: event.target.value }))
                    }
                    placeholder="Name or initials"
                  />
                </label>
                <label className="wide">
                  <span>Location</span>
                  <input
                    className="input"
                    value={custody.location}
                    onChange={(event) =>
                      setCustody((current) => ({ ...current, location: event.target.value }))
                    }
                    placeholder="Device, collection point, or workstation"
                  />
                </label>
                <label className="wide">
                  <span>Custody notes</span>
                  <textarea
                    className="input"
                    rows={2}
                    value={custody.notes}
                    onChange={(event) =>
                      setCustody((current) => ({ ...current, notes: event.target.value }))
                    }
                    placeholder="How the file was obtained and handled"
                  />
                </label>
              </div>
              <p className="hash-preview" title={carrierHash}>
                SHA-256 {shortHash(carrierHash, 32)}
              </p>
              <button
                type="button"
                className="btn primary wide"
                onClick={() => void exportEvidence()}
                disabled={exporting}
              >
                {exporting ? "Packing evidence…" : "Export evidence ZIP"}
                <span aria-hidden="true">↓</span>
              </button>
              <p className="micro-note">
                Contains the original file, report JSON, custody record, and SHA-256
                ledger. Built locally; nothing leaves this browser.
              </p>
            </div>
          ) : null}
        </aside>
      </div>

      {report ? (
        <div className="forensic-lower">
          <div className="card bitplane-card">
            <div className="card-heading">
              <h3>Bit-plane viewer</h3>
              <div className="channel-tabs" role="group" aria-label="Bit plane channel">
                {["R", "G", "B"].map((name, index) => (
                  <button
                    key={name}
                    type="button"
                    className={channel === index ? "is-active" : ""}
                    onClick={() => setChannel(index)}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
            <BitPlaneView pixels={image!.pixels} channel={channel} />
          </div>

          <div className="card preview-card">
            <div className="card-heading">
              <h3>Raw LSB preview</h3>
              <button type="button" className="text-button" onClick={exportReport}>
                export JSON
              </button>
            </div>
            <pre className="hex-preview">{toHex(report.preview) || "—"}</pre>
            <pre className="ascii-preview">{asciiPreview(report.preview) || "—"}</pre>
            <p className="field-note">
              First {report.preview.length} payload bytes after the header, read through
              the active {report.probeMode === "keyed" ? "keyed" : "sequential"} map.
            </p>
          </div>
        </div>
      ) : null}

      <section className="resistance-card" aria-labelledby="resistance-title">
        <div className="resistance-head">
          <div>
            <p className="eyebrow">Detection resistance</p>
            <h3 id="resistance-title">
              Why generic steganalysers come up empty
            </h3>
          </div>
          <span className="resistance-badge">KEYED / MATCHED</span>
        </div>
        <p className="resistance-lede">
          Standard LSB detectors look for a few reliable fingerprints. Stegify's hardened
          mode removes or scrambles every one of them. Without the passphrase, there is no
          dependable signal to confirm, locate, or extract — not with chi-square, RS
          analysis, sample-pair analysis, histogram inspection, or a bit-plane view.
        </p>
        <div className="resistance-grid">
          {RESISTANCE.map((item) => (
            <article key={item.index} className="resistance-item">
              <span className="resistance-index">{item.index}</span>
              <h4>{item.title}</h4>
              <p>{item.body}</p>
            </article>
          ))}
        </div>
        <p className="resistance-caveat">
          <strong>Honest limit:</strong> this is strong resistance to off-the-shelf
          detectors, not mathematical invisibility. A tool built specifically against this
          exact format, or a classifier trained on many Stegify outputs, can still find
          statistical traces. No steganography tool can truthfully promise absolute
          undetectability — and recompression destroys the payload anyway.
        </p>
      </section>
    </div>
  );
}
