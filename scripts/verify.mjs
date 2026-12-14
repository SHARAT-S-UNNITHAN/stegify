import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { ensureFixture, fixturePath } from "./make-fixture.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const textStego = resolve(here, "fixtures/verify-keyed.png");
const fileStego = resolve(here, "fixtures/verify-files.png");
const browser = await chromium.launch({ channel: "msedge" });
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
await page.goto("http://127.0.0.1:4173", { waitUntil: "networkidle" });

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

await context.close();
await browser.close();
console.log("geometry", geometry);
if (errors.length) {
  console.error("Browser errors:", errors);
  process.exitCode = 1;
} else {
  console.log("keyed text round-trip + wrong-passphrase guard passed");
  console.log("multi-file payload round-trip passed");
}
