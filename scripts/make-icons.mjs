#!/usr/bin/env node
/**
 * Renders the install icons (and favicon PNG fallbacks) without any image
 * dependency: a raw RGBA buffer written straight out as a PNG with node:zlib.
 *
 *   node scripts/make-icons.mjs
 *
 * The mark is an italic "F" built from three bars, in the app's accent colour
 * on the app's background, so the icon matches the wordmark's serif slant.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BG = [0x10, 0x11, 0x0f];
const FG = [0xf2, 0xef, 0xe8];
const ACCENT = [0x8e, 0xa8, 0xb2];

function crc32(buf) {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function encodePng(size, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // truecolour + alpha
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1);
    raw[row] = 0; // filter: none
    rgba.copy(raw, row + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Signed distance to a rounded rectangle, in pixels. Negative inside. */
function roundedRect(x, y, left, top, right, bottom, radius) {
  const cx = Math.max(left + radius, Math.min(x, right - radius));
  const cy = Math.max(top + radius, Math.min(y, bottom - radius));
  return Math.hypot(x - cx, y - cy) - radius;
}

/**
 * Bars of an italic "F", in a unit box (0..1) that is scaled and slanted.
 * `slant` shifts each row right as it moves up, matching a serif italic.
 */
const BARS = [
  { left: 0.3, top: 0.22, right: 0.42, bottom: 0.78 },
  { left: 0.3, top: 0.22, right: 0.7, bottom: 0.33 },
  { left: 0.3, top: 0.45, right: 0.62, bottom: 0.55 },
];
const SLANT = 0.08;

function glyphSdf(x, y, size, inset) {
  const box = size - inset * 2;
  const v = (y - inset) / box;
  const u = (x - inset - (0.5 - v) * SLANT * box) / box;
  let best = Infinity;
  for (const bar of BARS) {
    const sdf =
      Math.max(bar.left - u, u - bar.right, bar.top - v, v - bar.bottom) * box;
    best = Math.min(best, sdf);
  }
  return best;
}

const coverage = (sdf) => Math.max(0, Math.min(1, 0.5 - sdf));

function render(size, { maskable }) {
  const rgba = Buffer.alloc(size * size * 4);
  const plateRadius = maskable ? 0 : size * 0.22;
  const inset = size * (maskable ? 0.2 : 0.16);
  const ringWidth = Math.max(1, size * 0.012);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const px = x + 0.5;
      const py = y + 0.5;
      const plateAlpha = maskable ? 1 : coverage(roundedRect(px, py, 0, 0, size, size, plateRadius));
      const ringAlpha = maskable
        ? 0
        : coverage(Math.abs(roundedRect(px, py, 0, 0, size, size, plateRadius)) - ringWidth);
      const glyphAlpha = coverage(glyphSdf(px, py, size, inset));
      const i = (y * size + x) * 4;
      // Accent ring under the bone glyph, both over the ink plate.
      let r = BG[0];
      let g = BG[1];
      let b = BG[2];
      let a = plateAlpha;
      const blend = (colour, alpha) => {
        a = alpha + a * (1 - alpha);
        r = colour[0] * alpha + r * (1 - alpha);
        g = colour[1] * alpha + g * (1 - alpha);
        b = colour[2] * alpha + b * (1 - alpha);
      };
      if (ringAlpha > 0) blend(ACCENT, ringAlpha);
      if (glyphAlpha > 0) blend(FG, glyphAlpha);
      rgba[i] = Math.round(r);
      rgba[i + 1] = Math.round(g);
      rgba[i + 2] = Math.round(b);
      rgba[i + 3] = Math.round(a * 255);
    }
  }
  return encodePng(size, rgba);
}

const out = [
  ["public/icons/icon-192.png", 192, { maskable: false }],
  ["public/icons/icon-512.png", 512, { maskable: false }],
  ["public/icons/icon-maskable-512.png", 512, { maskable: true }],
  ["public/apple-touch-icon.png", 180, { maskable: false }],
];

for (const [path, size, options] of out) {
  const target = join(ROOT, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, render(size, options));
  console.log(`wrote ${path}`);
}
