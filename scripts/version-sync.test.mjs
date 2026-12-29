import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { applyVersion, versionCode } from "./sync-version.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, path), "utf8");
const pkg = JSON.parse(read("package.json"));
const manifest = JSON.parse(read("public/version.json"));
const gradle = read("android/app/build.gradle");
const changelog = read("CHANGELOG.md");

describe("release metadata", () => {
  it("has a semantic version as the single source", () => {
    assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  });

  it("publishes a version.json that matches package.json", () => {
    assert.equal(manifest.version, pkg.version);
    assert.ok(Array.isArray(manifest.notes) && manifest.notes.length > 0);
    assert.match(manifest.apkUrl, /apk\/felt-debug\.apk$/);
    assert.match(manifest.releaseUrl, /^https:\/\/github\.com\//);
  });

  it("keeps the Android versionName in step", () => {
    assert.match(gradle, new RegExp(`versionName "${pkg.version}"`));
    assert.match(gradle, new RegExp(`versionCode ${versionCode(pkg.version)}`));
  });

  it("keeps human-readable notes for the released version", () => {
    assert.match(changelog, new RegExp(`^## ${pkg.version.replace(/\./g, "\\.")} — `, "m"));
  });
});

describe("applyVersion", () => {
  it("writes both the name and a numeric code", () => {
    const before = 'versionCode 1\n        versionName "1.0"';
    assert.equal(applyVersion(before, "1.2.3"), 'versionCode 10203\n        versionName "1.2.3"');
    assert.equal(versionCode("1.2.3"), 10203);
  });

  it("refuses a gradle file it cannot update", () => {
    assert.throws(() => applyVersion("android { }", "1.0.0"));
  });
});
