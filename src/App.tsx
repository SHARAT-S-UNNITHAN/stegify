import { useState } from "react";
import { ConcealPanel } from "./components/ConcealPanel";
import { RevealPanel } from "./components/RevealPanel";
import { ForensicsPanel } from "./components/ForensicsPanel";
import { InteropPanel } from "./components/InteropPanel";

type TabId = "conceal" | "reveal" | "inspect" | "interop";

const TABS: Array<{ id: TabId; index: string; label: string; sub: string }> = [
  { id: "conceal", index: "01", label: "Conceal", sub: "embed text or files" },
  { id: "reveal", index: "02", label: "Reveal", sub: "unlock and recover" },
  { id: "inspect", index: "03", label: "Forensics", sub: "probe + analyze" },
  { id: "interop", index: "04", label: "Interop", sub: "other tool formats" },
];

const MATRIX = Array.from({ length: 120 }, (_, index) => {
  const wave = Math.sin(index / 5.4) + Math.cos(index / 8.8);
  if (wave > 1.25) return "hot";
  if (index % 19 === 0 || index % 27 === 0) return "blue";
  if (index % 7 === 0 || index % 11 === 0) return "dim";
  return "";
});

function App() {
  const [tab, setTab] = useState<TabId>("conceal");

  return (
    <div className="app">
      <div className="page-mesh" aria-hidden="true" />
      <div className="page-grid" aria-hidden="true" />

      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="#top" aria-label="Stegify home">
            <span className="brand-mark" aria-hidden="true">
              <svg viewBox="0 0 64 64" role="presentation">
                <defs>
                  <linearGradient id="brand-tile" x1="6" y1="2" x2="58" y2="62" gradientUnits="userSpaceOnUse">
                    <stop offset="0" stopColor="#1b2350" />
                    <stop offset="0.56" stopColor="#3a2f86" />
                    <stop offset="1" stopColor="#0f7595" />
                  </linearGradient>
                </defs>
                <rect width="64" height="64" rx="16" fill="url(#brand-tile)" />
                <g fill="#ffffff">
                  <rect x="22.1" y="15.5" width="6.2" height="6.2" rx="1.5" />
                  <rect x="28.7" y="15.5" width="6.2" height="6.2" rx="1.5" />
                  <rect x="35.3" y="15.5" width="6.2" height="6.2" rx="1.5" />
                  <rect x="15.5" y="22.1" width="6.2" height="6.2" rx="1.5" />
                  <rect x="22.1" y="28.7" width="6.2" height="6.2" rx="1.5" />
                  <rect x="28.7" y="28.7" width="6.2" height="6.2" rx="1.5" />
                  <rect x="35.3" y="28.7" width="6.2" height="6.2" rx="1.5" />
                  <rect x="42.1" y="35.3" width="6.2" height="6.2" rx="1.5" />
                  <rect x="22.1" y="42.1" width="6.2" height="6.2" rx="1.5" />
                  <rect x="28.7" y="42.1" width="6.2" height="6.2" rx="1.5" />
                  <rect x="35.3" y="42.1" width="6.2" height="6.2" rx="1.5" />
                </g>
              </svg>
            </span>
            <span className="brand-text">
              <strong>STEGIFY</strong>
              <small>soft glass steganography</small>
            </span>
          </a>
          <div className="topbar-right">
            <span className="sys-chip">
              <i aria-hidden="true" />
              local engine
            </span>
            <span className="case-chip">PAYLOAD / 003</span>
            <a className="topbar-cta" href="#workbench">
              open workbench <span aria-hidden="true">↘</span>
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
                  <span className="outline-word">payload.</span>
                </span>
                <span className="hero-line">Leave only</span>
                <span className="hero-line">
                  <span className="mark-word">light.</span>
                </span>
              </h1>
              <p className="lede">
                Embed encrypted text or whole files in an ordinary image, recover them with
                a passphrase, and inspect a carrier the way a steganalyst would. Salted
                scatter and LSB matching remove the fingerprints generic detectors rely on.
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
                  <dt>Payloads</dt>
                  <dd>Text + files</dd>
                </div>
                <div>
                  <dt>Crypto</dt>
                  <dd>AES-256-GCM</dd>
                </div>
                <div>
                  <dt>Placement</dt>
                  <dd>Salted scatter</dd>
                </div>
              </dl>
            </div>

            <div className="hero-visual">
              <div className="scan-card glass">
                <div className="scan-head">
                  <span>carrier scan</span>
                  <span>S-003 / RGB</span>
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
                  <span className="scan-tag tag-br">salted map</span>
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
                    <span>manifest</span>
                    <strong>text / files</strong>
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
                <span>STG-003</span>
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
              {tab === "interop" ? <InteropPanel /> : null}
            </div>
          </section>

          <section className="method" id="method" aria-label="How Stegify works">
            <article className="method-block method-white">
              <span className="method-index">01</span>
              <h2>Hide any payload</h2>
              <p>
                Choose text or drop in files. Stegify packs them into one manifest,
                gzip-compresses it when that saves space, and writes it into the
                least-significant bit of each RGB channel — three bits per pixel.
              </p>
              <span className="method-meta">text + files / compressed / 3 bits per pixel</span>
            </article>
            <article className="method-block method-blue">
              <span className="method-index">02</span>
              <h2>Seal and scatter</h2>
              <p>
                AES-256-GCM encrypts the manifest. In keyed mode, a passphrase-derived
                Feistel permutation decides which channels carry which bit, and LSB
                matching nudges values ±1.
              </p>
              <span className="method-meta">authenticated + keyed + matched</span>
            </article>
            <article className="method-block method-lime">
              <span className="method-index">03</span>
              <h2>Inspect the trace</h2>
              <p>
                The forensic console tests sequential and keyed signatures, CRC-32,
                chi-square, RS and sample-pair estimates, PNG metadata, and the bit plane
                — then exports a hashed evidence bundle and explains what detectors can
                and cannot see.
              </p>
              <span className="method-meta">signature + statistics + evidence</span>
            </article>
          </section>

          <section className="resistance-strip" aria-label="Detection resistance summary">
            <div className="resistance-strip-head">
              <span className="section-index">04</span>
              <div>
                <h2>Why the payload is hard to find</h2>
                <p>
                  Hardened mode removes the three fingerprints that generic LSB tools
                  depend on.
                </p>
              </div>
            </div>
            <div className="resistance-strip-grid">
              <div>
                <strong>No fixed header</strong>
                <p>
                  The STGY magic, length, CRC, and a fresh per-image salt are scattered
                  through a passphrase-derived channel order. A signature scan of the first
                  pixels finds ordinary image noise.
                </p>
              </div>
              <div>
                <strong>No chi-square signature</strong>
                <p>
                  Sequential replacement equalises 2k / 2k+1 value pairs. LSB matching
                  moves values by ±1 instead, so pair histograms keep their natural skew.
                </p>
              </div>
              <div>
                <strong>Nothing readable leaks</strong>
                <p>
                  Text, filenames, MIME types, and CRC all sit inside the AES-GCM envelope.
                  Entropy and bit-plane views see ciphertext, not structure.
                </p>
              </div>
            </div>
          </section>

          <section className="limits" aria-label="Operational limits">
            <div className="limits-head">
              <span className="section-index">05</span>
              <h2>Operational limits</h2>
            </div>
            <div className="limits-grid">
              <p>
                <strong>Lossless only.</strong> Screenshots, chat apps, and social platforms
                recompress images. LSB payloads do not survive that.
              </p>
              <p>
                <strong>Resistant ≠ invisible.</strong> A detector built for this exact
                format, or a classifier trained on many outputs, can still find traces.
              </p>
              <p>
                <strong>Forensics is heuristic.</strong> A clean report cannot prove an image
                is free of third-party steganography.
              </p>
              <p>
                <strong>No online cracker target.</strong> Generic LSB extractors and online
                stego decoders do not recognise STGY. With a passphrase the payload is
                AES-256-GCM ciphertext; a weak passphrase can still be guessed offline.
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
              <span>payload in.</span>
              <span>light out.</span>
            </div>
          </div>

          <div className="credit-card glass">
            <div className="credit-monogram" aria-hidden="true">
              <svg viewBox="0 0 160 160" role="presentation">
                <defs>
                  <linearGradient id="credit-bg" x1="12" y1="6" x2="148" y2="156" gradientUnits="userSpaceOnUse">
                    <stop offset="0" stopColor="#1b2350" />
                    <stop offset="0.56" stopColor="#3a2f86" />
                    <stop offset="1" stopColor="#0f7595" />
                  </linearGradient>
                  <linearGradient id="credit-line" x1="12" y1="12" x2="148" y2="148" gradientUnits="userSpaceOnUse">
                    <stop offset="0" stopColor="#7be0c3" />
                    <stop offset="0.55" stopColor="#46c8e8" />
                    <stop offset="1" stopColor="#8f7bff" />
                  </linearGradient>
                  <radialGradient id="credit-glow" cx="0" cy="0" r="1" gradientTransform="translate(126 24) rotate(132) scale(82)">
                    <stop stopColor="#7be0c3" stopOpacity="0.34" />
                    <stop offset="1" stopColor="#7be0c3" stopOpacity="0" />
                  </radialGradient>
                </defs>
                <rect width="160" height="160" rx="38" fill="url(#credit-bg)" />
                <rect width="160" height="160" rx="38" fill="url(#credit-glow)" />
                <rect x="1.5" y="1.5" width="157" height="157" rx="36.5" fill="none" stroke="#ffffff" strokeOpacity="0.18" strokeWidth="3" />
                <g fill="url(#credit-line)">
                  <rect x="22" y="22" width="7" height="7" rx="2" />
                  <rect x="32" y="22" width="7" height="7" rx="2" opacity="0.72" />
                  <rect x="22" y="32" width="7" height="7" rx="2" opacity="0.72" />
                </g>
                <text x="80" y="103" textAnchor="middle" fill="#ffffff" fontFamily="'Segoe UI Variable Display','Segoe UI',Inter,system-ui,sans-serif" fontSize="66" fontWeight="650" letterSpacing="-3.5">
                  SU
                </text>
                <rect x="57" y="116" width="46" height="3" rx="1.5" fill="url(#credit-line)" />
                <text x="80" y="136" textAnchor="middle" fill="#dff8ff" fillOpacity="0.72" fontFamily="'Cascadia Code',Consolas,monospace" fontSize="7.4" letterSpacing="2.2">
                  SECURITY · OSINT · WEB
                </text>
              </svg>
            </div>
            <div className="credit-copy">
              <span className="credit-label">Designed &amp; built by</span>
              <h2>Sharat S Unnithan</h2>
              <p>
                Final-year BCA student from Kerala, India — focused on cybersecurity,
                OSINT, and web development. Stegify was designed and engineered end to end:
                interface, container, crypto envelope, keyed scatter engine, forensic
                analysis, and test suite.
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
