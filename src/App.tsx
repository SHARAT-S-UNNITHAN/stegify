import { useState } from "react";
import { ConcealPanel } from "./components/ConcealPanel";
import { RevealPanel } from "./components/RevealPanel";
import { ForensicsPanel } from "./components/ForensicsPanel";

type TabId = "conceal" | "reveal" | "inspect";

const TABS: Array<{ id: TabId; index: string; label: string; sub: string }> = [
  { id: "conceal", index: "01", label: "Conceal", sub: "embed + encrypt" },
  { id: "reveal", index: "02", label: "Reveal", sub: "extract + decrypt" },
  { id: "inspect", index: "03", label: "Forensics", sub: "detect + analyze" },
];

function App() {
  const [tab, setTab] = useState<TabId>("conceal");

  return (
    <div className="app">
      <div className="paper-grain" aria-hidden="true" />

      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="#top" aria-label="Stegify home">
            <span className="brand-mark">S</span>
            <span className="brand-word">STEGIFY</span>
            <span className="brand-sub">forensic steganography workbench</span>
          </a>
          <div className="topbar-status">
            <span className="status-dot" aria-hidden="true" />
            <span>local-only session</span>
            <span className="topbar-divider" aria-hidden="true" />
            <span className="case-number">CASE #STG-001</span>
          </div>
        </div>
      </header>

      <main id="top">
        <div className="shell">
          <section className="hero">
            <div className="hero-copy">
              <p className="eyebrow">Field kit / image steganography</p>
              <h1>
                Hide a message.
                <br />
                <em>Leave no visible trace.</em>
              </h1>
              <p className="lede">
                Seal text inside an ordinary image, reveal it with a passphrase, or inspect
                a carrier for LSB evidence. Everything runs in this browser tab — no
                uploads, no accounts, no telemetry.
              </p>
              <div className="hero-actions">
                <a className="btn primary" href="#workbench">
                  Open workbench <span aria-hidden="true">↓</span>
                </a>
                <span className="hero-note">
                  AES-256-GCM <i aria-hidden="true">·</i> PBKDF2 <i aria-hidden="true">·</i>{" "}
                  RGB LSB
                </span>
              </div>
              <div className="hero-tags" aria-label="Key properties">
                <span>lossless PNG</span>
                <span>100% browser-side</span>
                <span>forensic report</span>
              </div>
            </div>

            <aside className="dossier" aria-label="Case file summary">
              <span className="dossier-stamp">local only</span>
              <div className="dossier-head">
                <span>CASE FILE</span>
                <span>STG-001</span>
              </div>
              <div className="dossier-photo">
                <div className="photo-grid" aria-hidden="true" />
                <span className="photo-crosshair" aria-hidden="true" />
                <span className="photo-label">carrier: image / rgb</span>
                <span className="photo-code">LSB-0</span>
              </div>
              <dl className="dossier-table">
                <div>
                  <dt>Subject</dt>
                  <dd>Covert image comms</dd>
                </div>
                <div>
                  <dt>Method</dt>
                  <dd>LSB + AES-256-GCM</dd>
                </div>
                <div>
                  <dt>Carrier</dt>
                  <dd>PNG / lossless</dd>
                </div>
                <div>
                  <dt>Status</dt>
                  <dd className="status-ok">workbench ready</dd>
                </div>
              </dl>
              <div className="dossier-sign">
                <span>examined by</span>
                <strong>S. Unnithan</strong>
              </div>
              <div className="dossier-hole" aria-hidden="true" />
            </aside>
          </section>

          <section className="workbench" id="workbench">
            <div className="workbench-topline">
              <span>EVIDENCE WORKBENCH</span>
              <span className="workbench-rule" aria-hidden="true" />
              <span>SESSION / PRIVATE</span>
            </div>

            <div className="tabs" role="tablist" aria-label="Stegify workbench">
              {TABS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  id={`tab-${item.id}`}
                  aria-selected={tab === item.id}
                  aria-controls={`panel-${item.id}`}
                  className={`tab ${tab === item.id ? "is-active" : ""}`}
                  onClick={() => setTab(item.id)}
                >
                  <span className="tab-index">{item.index}</span>
                  <span className="tab-text">
                    <strong>{item.label}</strong>
                    <small>{item.sub}</small>
                  </span>
                </button>
              ))}
              <span className="tab-filler" aria-hidden="true" />
              <span className="tab-seal" aria-hidden="true">
                offline
              </span>
            </div>

            <div
              className="panel"
              role="tabpanel"
              id={`panel-${tab}`}
              aria-labelledby={`tab-${tab}`}
            >
              {tab === "conceal" ? <ConcealPanel /> : null}
              {tab === "reveal" ? <RevealPanel /> : null}
              {tab === "inspect" ? <ForensicsPanel /> : null}
            </div>
          </section>

          <section className="method" aria-label="How Stegify works">
            <article>
              <span className="method-index">01</span>
              <h2>Write into the carrier</h2>
              <p>
                Each pixel contributes three RGB channels. One payload bit replaces the
                least-significant bit of each channel, in sequence.
              </p>
              <span className="method-meta">3 bits / pixel</span>
            </article>
            <article>
              <span className="method-index">02</span>
              <h2>Seal before hiding</h2>
              <p>
                A passphrase derives a 256-bit key with PBKDF2-SHA256. AES-GCM encrypts and
                authenticates the text before it touches the image.
              </p>
              <span className="method-meta">authenticated</span>
            </article>
            <article>
              <span className="method-index">03</span>
              <h2>Inspect the trace</h2>
              <p>
                The forensic tab checks the STGY header, verifies CRC-32, and measures
                chi-square pair equalisation across every channel.
              </p>
              <span className="method-meta">heuristic + signature</span>
            </article>
          </section>

          <section className="limits">
            <p className="eyebrow">Operational limits</p>
            <div className="limits-grid">
              <p>
                <strong>Lossless only.</strong> Screenshots, chat apps, and social platforms
                recompress images. LSB payloads do not survive that.
              </p>
              <p>
                <strong>Hiding ≠ encryption.</strong> Without a passphrase, anyone who
                knows the format can read the payload.
              </p>
              <p>
                <strong>Forensics is heuristic.</strong> A clean report cannot prove an image
                is free of third-party steganography.
              </p>
            </div>
          </section>
        </div>
      </main>

      <footer className="footer">
        <div className="shell footer-inner">
          <div className="footer-brand">
            <span className="brand-mark">S</span>
            <div>
              <strong>STEGIFY</strong>
              <p>Conceal, reveal, and inspect — without trusting a server.</p>
            </div>
          </div>
          <div className="footer-credit">
            <p>
              Designed &amp; built by{" "}
              <a
                href="https://github.com/SHARAT-S-UNNITHAN"
                target="_blank"
                rel="noreferrer"
              >
                Sharat S Unnithan
              </a>
            </p>
            <p className="footer-links">
              <a
                href="https://www.linkedin.com/in/sharat-s-unnithan-b363852a7/"
                target="_blank"
                rel="noreferrer"
              >
                LinkedIn
              </a>
              <span aria-hidden="true">/</span>
              <a
                href="https://github.com/SHARAT-S-UNNITHAN"
                target="_blank"
                rel="noreferrer"
              >
                GitHub
              </a>
              <span aria-hidden="true">/</span>
              <span>MIT License · 2026</span>
            </p>
          </div>
          <div className="footer-stack">
            <span>Vite</span>
            <span>React 19</span>
            <span>TypeScript</span>
            <span>Web Crypto</span>
            <span>Canvas 2D</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
