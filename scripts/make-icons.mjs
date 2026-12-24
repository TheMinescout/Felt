#!/usr/bin/env node
/**
 * Renders the install icons (and favicon PNG fallbacks).
 *
 *   node scripts/make-icons.mjs
 *
 * The mark is an italic "F" built from three bars, in the app's accent colour
 * on the app's background, so the icon matches the wordmark's serif slant.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { render } from "./icon-render.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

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
