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

const MATRIX = Array.from({ length: 108 }, (_, index) => {
  const wave = Math.sin(index / 5.2) + Math.cos(index / 9.5);
  if (wave > 1.28) return "hot";
  if (index % 17 === 0 || index % 23 === 0) return "blue";
  if (index % 7 === 0 || index % 11 === 0) return "dim";
  return "";
});

function App() {
  const [tab, setTab] = useState<TabId>("conceal");

  return (
    <div className="app">
      <div className="page-grid" aria-hidden="true" />

      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="#top" aria-label="Stegify home">
            <span className="brand-mark">
              S<span className="brand-pixel" />
            </span>
            <span className="brand-text">
              <strong>STEGIFY</strong>
              <small>image signal workbench</small>
            </span>
          </a>
          <div className="topbar-right">
            <span className="sys-chip">
              <i aria-hidden="true" />
              local engine
            </span>
            <span className="case-chip">CASE / 001</span>
            <a className="topbar-cta" href="#workbench">
              open console <span aria-hidden="true">↘</span>
            </a>
          </div>
        </div>
      </header>

      <main id="top">
        <div className="shell">
          <section className="hero" aria-labelledby="hero-title">
            <div className="hero-copy">
              <p className="hero-kicker">
                <span className="kicker-index">01</span>
                image steganography / forensic lab
              </p>
              <h1 id="hero-title">
                <span className="hero-line">Hide a</span>
                <span className="hero-line">
                  <span className="outline-word">message.</span>
                </span>
                <span className="hero-line">Leave no</span>
                <span className="hero-line">
                  <span className="mark-word">visible trace.</span>
                </span>
              </h1>
              <p className="lede">
                Embed AES-256 encrypted text in an ordinary image, recover it with a
                passphrase, or scan a carrier for LSB evidence. A local-only workbench
                built for people who treat pixels as evidence.
              </p>
              <div className="hero-actions">
                <a className="btn primary" href="#workbench">
                  Launch workbench <span aria-hidden="true">↘</span>
                </a>
                <a className="ghost-link" href="#method">
                  Read the method <span aria-hidden="true">↓</span>
                </a>
              </div>
              <dl className="hero-specs">
                <div>
                  <dt>Carrier</dt>
                  <dd>RGB · 3 bits / px</dd>
                </div>
                <div>
                  <dt>Crypto</dt>
                  <dd>AES-256-GCM</dd>
                </div>
                <div>
                  <dt>Runtime</dt>
                  <dd>100% local</dd>
                </div>
              </dl>
            </div>

            <div className="hero-visual">
              <div className="scan-card">
                <div className="scan-head">
                  <span>carrier scan</span>
                  <span>S-001 / RGB</span>
                </div>
                <div className="scan-display">
                  <div className="matrix" aria-hidden="true">
                    {MATRIX.map((tone, index) => (
                      <span
                        key={index}
                        className={tone ? `matrix-cell is-${tone}` : "matrix-cell"}
                      />
                    ))}
                  </div>
                  <span className="scan-sweep" aria-hidden="true" />
                  <span className="scan-reticle" aria-hidden="true" />
                  <span className="scan-tag tag-tl">lsb / bit 0</span>
                  <span className="scan-tag tag-br">3 bits / pixel</span>
                </div>
                <div className="scan-wave" aria-hidden="true">
                  <svg viewBox="0 0 420 76" preserveAspectRatio="none">
                    <path
                      d="M0 38 L18 38 L24 18 L31 58 L38 31 L45 45 L52 12 L59 64 L66 38 L78 38 L86 26 L92 50 L98 38 L118 38 L126 8 L133 68 L141 22 L149 55 L156 33 L164 43 L171 15 L178 61 L186 38 L210 38 L218 29 L226 47 L233 38 L254 38 L262 14 L269 62 L277 26 L284 51 L292 33 L300 44 L307 10 L314 66 L322 38 L344 38 L352 24 L359 52 L366 38 L390 38 L398 20 L405 56 L412 38 L420 38"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                    />
                  </svg>
                </div>
                <div className="scan-readout">
                  <div>
                    <span>capacity</span>
                    <strong>395.5 kb</strong>
                  </div>
                  <div>
                    <span>mode</span>
                    <strong>aes-256</strong>
                  </div>
                  <div>
                    <span>status</span>
                    <strong className="signal-ok">ready</strong>
                  </div>
                </div>
              </div>
              <div className="hero-sticker" aria-label="Privacy properties">
                <span>no uploads</span>
                <span>no accounts</span>
                <span>no telemetry</span>
              </div>
            </div>
          </section>

          <section className="workbench" id="workbench">
            <div className="console-bar">
              <div className="console-title">
                <span className="console-dot" aria-hidden="true" />
                workbench / live
              </div>
              <div className="console-meta">
                <span>STG-001</span>
                <span aria-hidden="true">/</span>
                <span>browser-only</span>
              </div>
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
                  <span className="tab-arrow" aria-hidden="true">
                    ↗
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

          <section className="method" id="method" aria-label="How Stegify works">
            <article className="method-block method-white">
              <span className="method-index">01</span>
              <h2>Write into the carrier</h2>
              <p>
                Every pixel contributes three RGB channels. One payload bit replaces the
                least-significant bit of each channel, in sequence, until the container is
                complete.
              </p>
              <span className="method-meta">3 bits / pixel</span>
            </article>
            <article className="method-block method-blue">
              <span className="method-index">02</span>
              <h2>Seal before hiding</h2>
              <p>
                A passphrase derives a 256-bit key with PBKDF2-SHA256. AES-GCM encrypts and
                authenticates the text before it touches the image.
              </p>
              <span className="method-meta">authenticated</span>
            </article>
            <article className="method-block method-lime">
              <span className="method-index">03</span>
              <h2>Inspect the trace</h2>
              <p>
                The forensic console checks the STGY header, verifies CRC-32, and measures
                chi-square pair equalisation across every channel.
              </p>
              <span className="method-meta">signature + heuristic</span>
            </article>
          </section>

          <section className="limits" aria-label="Operational limits">
            <div className="limits-head">
              <span className="section-index">04</span>
              <h2>Operational limits</h2>
            </div>
            <div className="limits-grid">
              <p>
                <strong>Lossless only.</strong> Screenshots, chat apps, and social platforms
                recompress images. LSB payloads do not survive that.
              </p>
              <p>
                <strong>Hiding ≠ encryption.</strong> Without a passphrase, anyone who knows
                the format can read the payload.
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
        <div className="shell">
          <div className="footer-top">
            <div className="footer-word" aria-hidden="true">
              STEGIFY
            </div>
            <div className="footer-tagline">
              <span>signal in.</span>
              <span>signal out.</span>
            </div>
          </div>

          <div className="credit-card">
            <div className="credit-monogram" aria-hidden="true">
              SU
            </div>
            <div className="credit-copy">
              <span className="credit-label">Designed &amp; built by</span>
              <h2>Sharat S Unnithan</h2>
              <p>
                Final-year BCA student from Kerala, India — focused on cybersecurity,
                OSINT, and web development. This workbench was designed and engineered end
                to end.
              </p>
            </div>
            <div className="credit-links">
              <a
                href="https://github.com/SHARAT-S-UNNITHAN"
                target="_blank"
                rel="noreferrer"
              >
                GitHub <span aria-hidden="true">↗</span>
              </a>
              <a
                href="https://www.linkedin.com/in/sharat-s-unnithan-b363852a7/"
                target="_blank"
                rel="noreferrer"
              >
                LinkedIn <span aria-hidden="true">↗</span>
              </a>
              <span className="credit-tag">SU / 2026 / KERALA</span>
            </div>
          </div>

          <div className="footer-bottom">
            <span>MIT License · 2026</span>
            <span>Vite · React 19 · TypeScript · Web Crypto · Canvas 2D</span>
            <a href="#top">Back to top ↑</a>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
