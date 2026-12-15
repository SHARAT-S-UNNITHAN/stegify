import { readFile, stat } from "node:fs/promises";
import path from "node:path";

const dist = path.join(process.cwd(), "dist");
const failures = [];

async function sizeOf(file) {
  const info = await stat(path.join(dist, file));
  return info.size;
}

async function textOf(file) {
  return readFile(path.join(dist, file), "utf8");
}

function kib(bytes) {
  return `${(bytes / 1024).toFixed(1)} KiB`;
}

const index = await textOf("index.html");
if (!index.includes('id="root"')) failures.push("index.html is missing the React root");
if (/<script[^>]+src="\/assets\//.test(index) === false) {
  failures.push("index.html does not reference a built JS asset");
}

for (const asset of ["manifest.webmanifest", "sw.js", "icon.svg", "icon-192.png", "icon-512.png"]) {
  const size = await sizeOf(asset).catch(() => 0);
  if (size <= 0) failures.push(`missing or empty public asset: ${asset}`);
}

const manifest = JSON.parse(await textOf("manifest.webmanifest"));
const iconSizes = new Set(manifest.icons.map((icon) => icon.sizes));
for (const size of ["192x192", "512x512"]) {
  if (!iconSizes.has(size)) failures.push(`manifest is missing a ${size} icon`);
}

const singlePath = path.join(dist, "stegify-single.html");
const singleSize = await stat(singlePath)
  .then((info) => info.size)
  .catch(() => 0);
if (singleSize <= 0) {
  failures.push("single-file bundle is missing (run npm run build:single)");
} else {
  const single = await textOf("stegify-single.html");
  if (!single.includes("<style>")) failures.push("single-file bundle did not inline CSS");
  if (!single.includes('<script type="module">')) {
    failures.push("single-file bundle did not inline the module script");
  }
  if (/<script[^>]+src="\/assets\//.test(single)) {
    failures.push("single-file bundle still references external JS assets");
  }
  if (singleSize > 512 * 1024) {
    failures.push(`single-file bundle is over budget: ${kib(singleSize)} > 512.0 KiB`);
  }
}

if (failures.length) {
  console.error("distribution checks failed:");
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}

console.log("distribution checks passed");
console.log(` - single-file bundle: ${kib(singleSize)}`);
console.log(` - manifest icons: ${[...iconSizes].join(", ")}`);
console.log(` - service worker: ${kib(await sizeOf("sw.js"))}`);
