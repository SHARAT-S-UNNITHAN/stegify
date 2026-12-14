import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { ensureFixture, fixturePath } from "./make-fixture.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const shots = resolve(root, "docs/screenshots");
const stegoPath = resolve(here, "fixtures/stego.png");
const baseUrl = process.env.PREVIEW_URL || "http://127.0.0.1:4173";

const SECRET = `SUBJECT: HALCYON
WINDOW: 02:15–02:40
RENDEZVOUS: Old lighthouse, north jetty.
AUTH: SWORDFISH-9

Confirm receipt with a postcard.
Burn after reading.`;

const PASSPHRASE = "tundra-harbor-67-lantern";

async function launchBrowser() {
  for (const channel of ["msedge", "chrome"]) {
    try {
      const browser = await chromium.launch({ channel });
      console.log(`using ${channel}`);
      return browser;
    } catch {
      // Try the next installed channel.
    }
  }
  console.log("using bundled chromium");
  return chromium.launch();
}

async function upload(page, inputId, file) {
  await page.locator(`#${inputId}`).setInputFiles(file);
  await page.locator(".image-name").first().waitFor({ state: "visible" });
  await page.waitForTimeout(350);
}

async function conceal(page) {
  await page.getByRole("tab", { name: /Conceal/ }).click();
  await upload(page, "cover-image", fixturePath);
  await page.locator("#secret-message").fill(SECRET);
  await page.locator("#conceal-passphrase").fill(PASSPHRASE);
  await page.locator(".stealth-box").click();
  await page.getByRole("button", { name: "Conceal payload", exact: true }).click();
  await page.locator('[data-testid="conceal-result"]').waitFor({ state: "visible" });
  await page.waitForTimeout(350);
}

async function reveal(page) {
  await page.getByRole("tab", { name: /Reveal/ }).click();
  await upload(page, "reveal-image", stegoPath);
  await page.locator("#reveal-passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: "Reveal payload", exact: true }).click();
  await page.locator('[data-testid="reveal-result"]').waitFor({ state: "visible" });
  await page.waitForTimeout(350);
}

async function inspect(page) {
  await page.getByRole("tab", { name: /Forensics/ }).click();
  await upload(page, "forensic-image", stegoPath);
  await page.locator("#forensic-passphrase").fill(PASSPHRASE);
  await page.locator(".verdict-signature").waitFor({ state: "visible" });
  await page.locator(".resistance-card").waitFor({ state: "visible" });
  await page.locator("canvas").waitFor({ state: "visible" });
  await page.waitForTimeout(500);
}

async function hideTopbar(page) {
  await page.locator(".topbar").evaluate((element) => {
    element.style.visibility = "hidden";
  });
}

async function showTopbar(page) {
  await page.locator(".topbar").evaluate((element) => {
    element.style.visibility = "visible";
  });
}

async function captureWorkbench(page, filename) {
  await hideTopbar(page);
  await page.locator(".workbench").screenshot({ path: resolve(shots, filename) });
  await showTopbar(page);
}

async function main() {
  mkdirSync(shots, { recursive: true });
  ensureFixture();
  const browser = await launchBrowser();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1220 },
    deviceScaleFactor: 1,
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });

  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);

  await conceal(page);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: /Download stego PNG/ }).click(),
  ]);
  await download.saveAs(stegoPath);
  console.log(`stego fixture saved to ${stegoPath}`);

  await captureWorkbench(page, "conceal.png");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  await page.screenshot({ path: resolve(shots, "hero.png") });
  await page.screenshot({ path: resolve(shots, "full-page.png"), fullPage: true });

  await reveal(page);
  await captureWorkbench(page, "reveal.png");

  await inspect(page);
  await captureWorkbench(page, "forensics.png");

  const mobileContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    acceptDownloads: true,
  });
  const mobile = await mobileContext.newPage();
  await mobile.goto(baseUrl, { waitUntil: "networkidle" });
  await conceal(mobile);
  await hideTopbar(mobile);
  await mobile.waitForTimeout(300);
  await mobile.locator(".workbench").screenshot({
    path: resolve(shots, "mobile.png"),
  });
  await showTopbar(mobile);
  await mobileContext.close();

  await context.close();
  await browser.close();

  if (errors.length) {
    console.error("Browser errors:");
    for (const error of errors) console.error(` - ${error}`);
    process.exitCode = 1;
  } else {
    console.log("screenshots written to docs/screenshots");
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
