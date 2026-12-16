import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { ensureFixture, fixturePath } from "./make-fixture.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const textStego = resolve(here, "fixtures/verify-keyed.png");
const fileStego = resolve(here, "fixtures/verify-files.png");
const compressedStego = resolve(here, "fixtures/verify-compressed.png");
const evidenceZip = resolve(here, "fixtures/verify-evidence.zip");
const baseUrl = process.env.PREVIEW_URL || "http://127.0.0.1:4173";

async function launchBrowser() {
  for (const channel of ["msedge", "chrome"]) {
    try {
      return await chromium.launch({ channel });
    } catch {
      // Fall through to the next installed channel.
    }
  }
  return chromium.launch();
}

const browser = await launchBrowser();
const context = await browser.newContext({
  acceptDownloads: true,
  viewport: { width: 1440, height: 1180 },
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});

ensureFixture();
await page.goto(baseUrl, { waitUntil: "networkidle" });

const secret = "keyed verification — files and text";
const passphrase = "soft-glass-key-2026";

// Keyed text round trip.
await page.getByRole("tab", { name: /Conceal/ }).click();
await page.locator("#cover-image").setInputFiles(fixturePath);
await page.locator("#secret-message").fill(secret);
await page.locator("#conceal-passphrase").fill(passphrase);
await page.locator(".stealth-box").click();
await page.getByRole("button", { name: "Conceal payload", exact: true }).click();
await page.locator('[data-testid="conceal-result"]').waitFor();
const [textDownload] = await Promise.all([
  page.waitForEvent("download"),
  page.getByRole("link", { name: /Download stego PNG/ }).click(),
]);
await textDownload.saveAs(textStego);

await page.getByRole("tab", { name: /Reveal/ }).click();
await page.locator("#reveal-image").setInputFiles(textStego);
await page.locator("#reveal-passphrase").fill(passphrase);
await page.locator(".detect-card").getByText("keyed", { exact: true }).waitFor();
await page.getByRole("button", { name: "Reveal payload", exact: true }).click();
await page.locator('[data-testid="reveal-result"]').waitFor();
const revealed = await page.locator('[data-testid="revealed-text"]').innerText();
assert.equal(revealed, secret);

const geometry = await page.evaluate(() => {
  const workbench = document.querySelector(".workbench");
  const result = document.querySelector('[data-testid="reveal-result"]');
  const buttons = result.querySelector(".button-row");
  return {
    workbench: workbench.getBoundingClientRect().height,
    result: result.getBoundingClientRect().height,
    resultBottom: result.getBoundingClientRect().bottom - workbench.getBoundingClientRect().top,
    buttonsBottom: buttons.getBoundingClientRect().bottom - workbench.getBoundingClientRect().top,
    scrollHeight: workbench.scrollHeight,
    clientHeight: workbench.clientHeight,
  };
});

// Wrong passphrase must fail cleanly.
await page.locator("#reveal-passphrase").fill("wrong-passphrase");
await page.getByRole("button", { name: "Reveal payload", exact: true }).click();
await page.locator(".inline-error").waitFor();
const errorText = await page.locator(".inline-error").innerText();
assert.match(errorText, /No sequential or keyed|Decryption failed|wrong passphrase/i);

// Multi-file payload round trip (unencrypted sequential).
await page.getByRole("tab", { name: /Conceal/ }).click();
await page.locator("#cover-image").setInputFiles(fixturePath);
await page.locator(".image-name").first().waitFor();
await page.getByRole("button", { name: /Files/ }).click();
await page.locator("#payload-files").setInputFiles([
  { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("first file") },
  { name: "evidence.bin", mimeType: "application/octet-stream", buffer: Buffer.from([0, 1, 2, 255]) },
]);
await page.waitForTimeout(250);
await page.getByRole("button", { name: "Conceal payload", exact: true }).click();
await page.locator('[data-testid="conceal-result"]').waitFor();
const [fileDownload] = await Promise.all([
  page.waitForEvent("download"),
  page.getByRole("link", { name: /Download stego PNG/ }).click(),
]);
await fileDownload.saveAs(fileStego);

await page.getByRole("tab", { name: /Reveal/ }).click();
await page.locator("#reveal-image").setInputFiles(fileStego);
await page.getByRole("button", { name: "Reveal payload", exact: true }).click();
await page.locator('[data-testid="reveal-result"]').waitFor();
await page.getByText("2 entries recovered").waitFor();
assert.equal(await page.locator(".revealed-files .file-row").count(), 2);

// Compressible plain payload: gzip should engage, and reveal should expand it.
const longMessage = "compressible evidence ".repeat(90).trim();
await page.getByRole("tab", { name: /Conceal/ }).click();
await page.locator("#cover-image").setInputFiles(fixturePath);
await page.locator(".image-name").first().waitFor();
await page.locator("#secret-message").fill(longMessage);
await page.getByRole("button", { name: "Conceal payload", exact: true }).click();
await page.locator('[data-testid="conceal-result"]').waitFor();
const compressionNote = await page.locator(".compression-note").innerText();
assert.match(compressionNote, /gzip compressed/i);
assert.match(await page.locator(".hash-ledger").innerText(), /SHA-256/i);
const [compressedDownload] = await Promise.all([
  page.waitForEvent("download"),
  page.getByRole("link", { name: /Download stego PNG/ }).click(),
]);
await compressedDownload.saveAs(compressedStego);

await page.getByRole("tab", { name: /Reveal/ }).click();
await page.locator("#reveal-image").setInputFiles(compressedStego);
await page.getByRole("button", { name: "Reveal payload", exact: true }).click();
await page.locator('[data-testid="reveal-result"]').waitFor();
assert.equal(await page.locator('[data-testid="revealed-text"]').innerText(), longMessage);
assert.match(await page.locator('[data-testid="reveal-result"]').innerText(), /gzip manifest/i);

// Forensic report on a v3 carrier plus evidence ZIP export.
await page.getByRole("tab", { name: /Forensics/ }).click();
await page.locator("#forensic-image").setInputFiles(compressedStego);
await page.locator(".verdict-card").waitFor();
const metricText = await page.locator(".metric-grid").innerText();
assert.match(metricText, /RS estimate/i);
assert.match(metricText, /SPA estimate/i);
assert.match(await page.locator(".channel-card").innerText(), /RS/);
await page.locator(".custody-card input").first().fill("CASE-VERIFY-1");
const [evidenceDownload] = await Promise.all([
  page.waitForEvent("download"),
  page.getByRole("button", { name: /Export evidence ZIP/ }).click(),
]);
await evidenceDownload.saveAs(evidenceZip);
const zipBytes = await readFile(evidenceZip);
assert.equal(zipBytes.readUInt32LE(0), 0x04034b50);
const zipText = zipBytes.toString("latin1");
assert.ok(zipText.includes("manifest.json"));
assert.ok(zipText.includes("SHA256SUMS.txt"));
assert.ok(zipText.includes("CUSTODY.txt"));

// Interop tab: write a StegoToolkit-compatible PNG, then read it back through
// the foreign-format scanner.
const interopMessage = "Interop round-trip: Stegify wrote this for another tool.";
const interopPng = resolve(here, "fixtures/verify-interop.png");
await page.getByRole("tab", { name: /Interop/ }).click();
await page.getByRole("button", { name: /Export/ }).click();
await page.locator("#interop-cover").setInputFiles(fixturePath);
await page.locator("#interop-message").fill(interopMessage);
await page.getByRole("button", { name: "Build compatible PNG" }).click();
const interopLink = page.locator('#panel-interop a[download="verify-interop.png"], #panel-interop a.btn.primary[download]');
await interopLink.waitFor();
const [interopDownload] = await Promise.all([
  page.waitForEvent("download"),
  interopLink.click(),
]);
await interopDownload.saveAs(interopPng);

await page.getByRole("button", { name: /Import/ }).click();
await page.locator("#interop-stego").setInputFiles(interopPng);
await page.getByRole("button", { name: /Scan for a foreign payload/ }).click();
await page.locator('[data-testid="interop-result"]').waitFor();
assert.equal(
  await page.locator('[data-testid="interop-result"] pre').innerText(),
  interopMessage,
);
assert.match(
  await page.locator("#panel-interop .detect-card").innerText(),
  /StegoToolkit|Generic LSB/i,
);

// Service worker registration for the installable offline build.
const registered = await page.evaluate(async () => {
  if (!("serviceWorker" in navigator)) return false;
  const registration = await navigator.serviceWorker.getRegistration();
  return Boolean(registration);
});
assert.equal(registered, true);

// Prove the installed shell actually reloads with the network switched off.
await page.waitForFunction(
  () => Boolean(navigator.serviceWorker.controller),
  undefined,
  { timeout: 15_000 },
);
await context.setOffline(true);
await page.reload();
await page.locator("#hero-title").waitFor({ timeout: 15_000 });
await page.locator(".tabs").waitFor();
await context.setOffline(false);

// Single-file build runs directly from file:// with no server.
const singlePage = await context.newPage();
await singlePage.goto(pathToFileURL(resolve(process.cwd(), "dist/stegify-single.html")).href);
await singlePage.locator("#hero-title").waitFor();
assert.match(await singlePage.locator("#hero-title").innerText(), /payload/i);
assert.equal(await singlePage.locator(".tabs").isVisible(), true);
await singlePage.close();

await context.close();
await browser.close();
console.log("geometry", geometry);
if (errors.length) {
  console.error("Browser errors:", errors);
  process.exitCode = 1;
} else {
  console.log("keyed text round-trip + wrong-passphrase guard passed");
  console.log("multi-file payload round-trip passed");
  console.log("gzip conceal/reveal round-trip passed");
  console.log("forensic RS/SPA + evidence ZIP passed");
  console.log("service worker + single-file build passed");
}
