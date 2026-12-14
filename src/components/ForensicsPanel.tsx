import { useEffect, useState } from "react";
import { useLoadedImage } from "../hooks/useLoadedImage";
import { formatBytes, formatNumber, safeFilename, toHex, asciiPreview } from "../lib/bytes";
import {
  analyzePixels,
  verdictLabels,
  type ForensicReport,
  type ForensicVerdict,
} from "../lib/forensics";
import { downloadJson } from "../lib/image";
import { ImageDrop } from "./ImageDrop";
import { BitPlaneView } from "./BitPlaneView";

const VERDICT_COPY: Record<ForensicVerdict, string> = {
  signature: "A valid STGY payload is present and its CRC-32 matches.",
  corrupt: "STGY magic found, but the declared payload failed validation.",
  anomaly: "No signature, but LSB statistics look artificially balanced.",
  inconclusive: "No signature. Some LSB statistics are ambiguous.",
  clear: "No signature and no strong sequential-LSB anomaly.",
};

const CHANNEL_COLORS = ["#ff604a", "#81c484", "#60a4e4"];

export function ForensicsPanel() {
  const { image, loading, error, load, clear } = useLoadedImage();
  const [report, setReport] = useState<ForensicReport | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [channel, setChannel] = useState(0);

  useEffect(() => {
    if (!image) {
      setReport(null);
      setAnalyzing(false);
      return;
    }
    setAnalyzing(true);
    const timer = window.setTimeout(() => {
      setReport(analyzePixels(image.pixels));
      setAnalyzing(false);
    }, 40);
    return () => window.clearTimeout(timer);
  }, [image]);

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

  return (
    <div className="panel-body">
      <div className="panel-intro">
        <span className="panel-index">03</span>
        <div>
          <h2>Forensic inspection</h2>
          <p>
            Probe for an STGY signature, measure LSB balance, run a chi-square pair
            analysis, and view the raw bit plane.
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

          {analyzing ? (
            <div className="analysis-wait">
              <span className="scan-bars" aria-hidden="true" />
              <p>Scanning LSB planes, pairing histograms, checking signature…</p>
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
                <span>Signature</span>
                <strong className={report.header ? "ok" : "muted"}>
                  {report.header ? "STGY" : "none"}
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
                "This workbench detects its own STGY format plus generic LSB anomalies.",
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
                  <dt>Flags</dt>
                  <dd>{report.header.flags.toString(2).padStart(8, "0")}</dd>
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
                <p>No STGY header in this image.</p>
                <span>
                  {report
                    ? "The statistical report still measures whether another LSB tool may have written to the carrier."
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
                  <span>Entropy</span>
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
                    <span>{item.byteEntropy.toFixed(2)}</span>
                  </div>
                ))}
              </div>
              <p className="field-note">
                A high χ² p-value means value pairs are unusually equal — a signal of
                sequential LSB replacement.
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
              First {report.preview.length} bytes after the header, read directly from the
              RGB LSB stream.
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
