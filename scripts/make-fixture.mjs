import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const here = dirname(fileURLToPath(import.meta.url));
export const fixturePath = resolve(here, "fixtures/cover.png");

const WIDTH = 1200;
const HEIGHT = 900;

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const name = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])), 0);
  return Buffer.concat([length, name, data, crc]);
}

function png(width, height, rgb) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  let offset = 0;
  for (let y = 0; y < height; y += 1) {
    raw[offset] = 0;
    offset += 1;
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 3;
      raw[offset] = rgb[index];
      raw[offset + 1] = rgb[index + 1];
      raw[offset + 2] = rgb[index + 2];
      offset += 3;
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function hash(x, y) {
  const value = Math.sin(x * 127.1 + y * 311.7 + 17.13) * 43758.5453123;
  return value - Math.floor(value);
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

function noise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = smooth(x - xi);
  const yf = smooth(y - yi);
  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return a * (1 - xf) * (1 - yf) + b * xf * (1 - yf) + c * (1 - xf) * yf + d * xf * yf;
}

function fbm(x, y) {
  let total = 0;
  let amplitude = 1;
  let frequency = 1;
  let norm = 0;
  for (let octave = 0; octave < 4; octave += 1) {
    total += noise(x * frequency, y * frequency) * amplitude;
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }
  return total / norm;
}

function mix(a, b, t) {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function generate() {
  const rgb = Buffer.alloc(WIDTH * HEIGHT * 3);
  const horizon = 552;
  const sunX = 806;
  const sunY = 292;
  const sunRadius = 86;

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const index = (y * WIDTH + x) * 3;
      let r;
      let g;
      let b;

      if (y < horizon) {
        const t = y / horizon;
        r = mix(20, 219, t ** 1.55);
        g = mix(42, 108, t ** 1.35);
        b = mix(66, 82, t ** 1.1);

        const dx = x - sunX;
        const dy = y - sunY;
        const distance = Math.sqrt(dx * dx + dy * dy);
        const glow = Math.max(0, 1 - distance / 330) ** 2.2;
        r += glow * 92;
        g += glow * 54;
        b += glow * 18;

        if (distance < sunRadius) {
          const disk = Math.max(0, 1 - distance / sunRadius);
          r = mix(r, 255, 0.92);
          g = mix(g, 218, 0.88 + disk * 0.1);
          b = mix(b, 154, 0.75);
        }

        const cloud = fbm(x / 260, y / 90 + 14);
        if (cloud > 0.57 && y < horizon - 40) {
          const alpha = (cloud - 0.57) * 0.9;
          r = mix(r, 247, alpha * 0.5);
          g = mix(g, 205, alpha * 0.42);
          b = mix(b, 175, alpha * 0.35);
        }

        const ridgeA = horizon - 138 + Math.sin(x / 132) * 38 + Math.sin(x / 47 + 1.7) * 17;
        if (y > ridgeA) {
          const fog = Math.max(0, 1 - (y - ridgeA) / 120);
          r = mix(27, 86, fog * 0.45);
          g = mix(39, 88, fog * 0.4);
          b = mix(42, 84, fog * 0.4);
        }

        const ridgeB = horizon - 55 + Math.sin(x / 85 + 0.8) * 22 + Math.sin(x / 29 + 3.1) * 11;
        if (y > ridgeB) {
          r = 20;
          g = 34;
          b = 35;
        }
      } else {
        const depth = (y - horizon) / (HEIGHT - horizon);
        const ripple = Math.sin(y * 0.36 + Math.sin(x * 0.05) * 2.4) * 0.5 + 0.5;
        const reflect = fbm(x / 150, y / 60);
        r = mix(46, 12, depth) + ripple * 10 + reflect * 9;
        g = mix(42, 25, depth) + ripple * 7 + reflect * 7;
        b = mix(44, 28, depth) + ripple * 5 + reflect * 5;

        const sunTrail = Math.max(0, 1 - Math.abs(x - sunX) / (150 + depth * 240));
        r += sunTrail * (1 - depth) * 86 * ripple;
        g += sunTrail * (1 - depth) * 42 * ripple;
        b += sunTrail * (1 - depth) * 16 * ripple;

        const foreground = horizon + 22 + Math.sin(x / 93 + 2) * 8 + fbm(x / 60, 3) * 22;
        if (y < foreground) {
          r = mix(r, 11, 0.72);
          g = mix(g, 25, 0.7);
          b = mix(b, 25, 0.7);
        }
      }

      const grain = (hash(x, y) - 0.5) * 13;
      rgb[index] = Math.max(0, Math.min(255, r + grain));
      rgb[index + 1] = Math.max(0, Math.min(255, g + grain));
      rgb[index + 2] = Math.max(0, Math.min(255, b + grain));
    }
  }
  return png(WIDTH, HEIGHT, rgb);
}

export function ensureFixture(force = false) {
  mkdirSync(dirname(fixturePath), { recursive: true });
  if (!force && existsSync(fixturePath)) return fixturePath;
  writeFileSync(fixturePath, generate());
  return fixturePath;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const path = ensureFixture(process.argv.includes("--force"));
  const bytes = existsSync(path) ? (await import("node:fs")).statSync(path).size : 0;
  console.log(`cover fixture written to ${path} (${bytes} bytes)`);
}
