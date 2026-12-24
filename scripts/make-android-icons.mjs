#!/usr/bin/env node
/**
 * Paints the Android launcher icon, notification glyph and splash screen with
 * the same mark as the web install icons.
 *
 *   npx cap add android        # once, creates android/
 *   node scripts/make-android-icons.mjs
 *
 * Kept separate from `make-icons.mjs` because it writes into the generated
 * Android project (all densities, plus each splash image at its own size), and
 * re-running it is always safe.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { render, renderForeground, renderSplash, renderStatusIcon } from "./icon-render.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const RES = join(ROOT, "android/app/src/main/res");
const BG_HEX = "#10110f";

if (!existsSync(RES)) {
  console.error("No android/ project yet — run `npx cap add android` first.");
  process.exit(1);
}

const DENSITIES = [
  ["mdpi", 1],
  ["hdpi", 1.5],
  ["xhdpi", 2],
  ["xxhdpi", 3],
  ["xxxhdpi", 4],
];

let written = 0;
const write = (path, buffer) => {
  writeFileSync(path, buffer);
  written += 1;
};

/** Legacy square/round icons plus the adaptive foreground at 108dp. */
function launcherIcons(dir, size) {
  write(join(dir, "ic_launcher.png"), render(size, { maskable: false }));
  write(join(dir, "ic_launcher_round.png"), render(size, { maskable: true }));
  write(join(dir, "ic_launcher_foreground.png"), renderForeground(Math.round(108 * (size / 48))));
}

for (const [density, scale] of DENSITIES) {
  const dir = join(RES, `mipmap-${density}`);
  if (!existsSync(dir)) continue;
  launcherIcons(dir, Math.round(48 * scale));
}

/** Status-bar glyph, per density; the folder is ours to create. */
for (const [density, scale] of DENSITIES) {
  const dir = join(RES, `drawable-${density}`);
  mkdirSync(dir, { recursive: true });
  write(join(dir, "ic_stat_felt.png"), renderStatusIcon(Math.round(24 * scale)));
}

/** PNG width/height live at bytes 16..24 — read them instead of guessing. */
function pngSize(path) {
  const header = readFileSync(path).subarray(16, 24);
  return { width: header.readUInt32BE(0), height: header.readUInt32BE(4) };
}

for (const entry of readdirSync(RES)) {
  if (!entry.startsWith("drawable")) continue;
  const splash = join(RES, entry, "splash.png");
  if (!existsSync(splash)) continue;
  const { width, height } = pngSize(splash);
  write(splash, renderSplash(width, height));
}

writeFileSync(
  join(RES, "values/ic_launcher_background.xml"),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">${BG_HEX}</color>
</resources>
`,
);

console.log(`wrote ${written} images into android/app/src/main/res`);
