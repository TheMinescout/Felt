#!/usr/bin/env node
/**
 * Keeps the places a release version appears in step with `package.json`.
 *
 * `package.json` is the single source: the web build injects it as
 * `__APP_VERSION__`, and this script writes the Android `versionName` (plus a
 * numeric `versionCode` derived from it). `public/version.json` is not written
 * here — it is the published manifest and carries release notes — but the test
 * beside this script fails when it drifts from `package.json`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export function versionCode(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(String(version).trim());
  if (!match) throw new Error(`Not a version: ${version}`);
  const [, major, minor, patch] = match;
  return Number(major) * 10_000 + Number(minor) * 100 + Number(patch);
}

export function applyVersion(gradle, version) {
  const withName = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${version}"`);
  const withCode = withName.replace(/versionCode\s+\d+/, `versionCode ${versionCode(version)}`);
  if (!withName.includes(`versionName "${version}"`) || !withCode.match(/versionCode\s+\d+/)) {
    throw new Error("android/app/build.gradle has no versionName/versionCode to update.");
  }
  return withCode;
}

function main() {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const gradlePath = join(root, "android", "app", "build.gradle");
  const before = readFileSync(gradlePath, "utf8");
  const after = applyVersion(before, pkg.version);
  writeFileSync(gradlePath, after);
  console.log(
    after === before
      ? `android versionName already ${pkg.version}`
      : `android versionName ${pkg.version}, versionCode ${versionCode(pkg.version)}`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
