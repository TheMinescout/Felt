#!/usr/bin/env node
/**
 * The app mark, drawn as pixels with no image dependency: a raw RGBA buffer
 * written out as a PNG through node:zlib.
 *
 * One mark, several surfaces — the install icons in `public/`, the Android
 * launcher, the notification glyph, the splash screen — so they cannot drift
 * apart. Shared by `make-icons.mjs` and `make-android-icons.mjs`.
 */
import { deflateSync } from "node:zlib";

export const BG = [0x10, 0x11, 0x0f];
export const FG = [0xf2, 0xef, 0xe8];
export const ACCENT = [0x8e, 0xa8, 0xb2];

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

export function encodePng(width, height, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // truecolour + alpha
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 4 + 1);
    raw[row] = 0; // filter: none
    rgba.copy(raw, row + 1, y * width * 4, (y + 1) * width * 4);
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
    const sdf = Math.max(bar.left - u, u - bar.right, bar.top - v, v - bar.bottom) * box;
    best = Math.min(best, sdf);
  }
  return best;
}

const coverage = (sdf) => Math.max(0, Math.min(1, 0.5 - sdf));

/** Paint one pixel onto an accumulator, in premultiplied-friendly order. */
function blend(state, colour, alpha) {
  state.a = alpha + state.a * (1 - alpha);
  state.r = colour[0] * alpha + state.r * (1 - alpha);
  state.g = colour[1] * alpha + state.g * (1 - alpha);
  state.b = colour[2] * alpha + state.b * (1 - alpha);
}

/** App icon: ink plate, accent ring, bone mark. */
export function render(size, { maskable }) {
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
      const state = { r: BG[0], g: BG[1], b: BG[2], a: plateAlpha };
      if (ringAlpha > 0) blend(state, ACCENT, ringAlpha);
      if (glyphAlpha > 0) blend(state, FG, glyphAlpha);
      const i = (y * size + x) * 4;
      rgba[i] = Math.round(state.r);
      rgba[i + 1] = Math.round(state.g);
      rgba[i + 2] = Math.round(state.b);
      rgba[i + 3] = Math.round(state.a * 255);
    }
  }
  return encodePng(size, size, rgba);
}

/**
 * Android adaptive-icon foreground: the mark alone on transparency, kept inside
 * the 66dp safe zone so no launcher mask clips it.
 */
export function renderForeground(size, colour = FG) {
  const rgba = Buffer.alloc(size * size * 4);
  const inset = size * (0.5 - 66 / 108 / 2);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const alpha = coverage(glyphSdf(x + 0.5, y + 0.5, size, inset));
      const i = (y * size + x) * 4;
      rgba[i] = colour[0];
      rgba[i + 1] = colour[1];
      rgba[i + 2] = colour[2];
      rgba[i + 3] = Math.round(alpha * 255);
    }
  }
  return encodePng(size, size, rgba);
}

/** Status-bar glyph: white, because Android tints it itself. */
export function renderStatusIcon(size) {
  return renderForeground(size, [0xff, 0xff, 0xff]);
}

/** Splash: the ink colour, with the mark centred and small. */
export function renderSplash(width, height) {
  const rgba = Buffer.alloc(width * height * 4);
  const min = Math.min(width, height);
  const glyphSize = min * 0.62;
  const left = (width - glyphSize) / 2;
  const top = (height - glyphSize) / 2;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const state = { r: BG[0], g: BG[1], b: BG[2], a: 1 };
      const inGlyph = x >= left && x < left + glyphSize && y >= top && y < top + glyphSize;
      if (inGlyph) {
        const alpha = coverage(
          glyphSdf(x + 0.5 - left, y + 0.5 - top, glyphSize, glyphSize * 0.30),
        );
        if (alpha > 0) blend(state, FG, alpha);
      }
      const i = (y * width + x) * 4;
      rgba[i] = Math.round(state.r);
      rgba[i + 1] = Math.round(state.g);
      rgba[i + 2] = Math.round(state.b);
      rgba[i + 3] = 255;
    }
  }
  return encodePng(width, height, rgba);
}
