import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const dist = path.join(process.cwd(), "dist");
const html = await readFile(path.join(dist, "index.html"), "utf8");

async function readAsset(href) {
  const clean = href.replace(/^\/+/, "").split("?")[0];
  return readFile(path.join(dist, clean), "utf8");
}

let output = html;

// Remove modulepreload hints; the scripts are inlined below.
output = output.replace(/\s*<link[^>]+rel="modulepreload"[^>]*>/g, "");

// Inline the stylesheet.
const stylePattern = /<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"[^>]*>/;
const styleMatch = output.match(stylePattern);
if (styleMatch) {
  const css = await readAsset(styleMatch[1]);
  output = output.replace(styleMatch[0], () => `<style>\n${css}\n</style>`);
}

// Inline every module script in document order.
const scriptPattern = /<script[^>]*src="([^"]+)"[^>]*><\/script>/g;
const scripts = [...output.matchAll(scriptPattern)];
for (const match of scripts) {
  const js = (await readAsset(match[1])).replace(/<\/script/gi, "<\\/script");
  output = output.replace(match[0], () => `<script type="module">\n${js}\n</script>`);
}

// Make the favicon and manifest self-contained/removable for file:// use.
try {
  const icon = await readFile(path.join(dist, "icon.svg"));
  const data = `data:image/svg+xml;base64,${icon.toString("base64")}`;
  output = output.replace(/href="\/icon\.svg(?:\?[^"]*)?"/, () => `href="${data}"`);
} catch {
  // Icon is optional.
}
output = output.replace(/\s*<link[^>]+rel="manifest"[^>]*>/g, "");
output = output.replace(/\s*<link[^>]+rel="apple-touch-icon"[^>]*>/g, "");

const target = path.join(dist, "stegify-single.html");
await writeFile(target, output, "utf8");
const size = Buffer.byteLength(output);
console.log(`wrote ${path.relative(process.cwd(), target)} (${(size / 1024).toFixed(1)} KiB)`);
