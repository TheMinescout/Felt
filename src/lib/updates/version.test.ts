import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  compareVersions,
  isNewerVersion,
  parseVersion,
  parseVersionManifest,
  shouldCheckForUpdate,
  updatePromptFor,
  type UpdateCheck,
} from "./version.ts";

describe("parseVersion", () => {
  it("reads plain and v-prefixed versions", () => {
    assert.deepEqual(parseVersion("1.2.3"), { major: 1, minor: 2, patch: 3, prerelease: [] });
    assert.deepEqual(parseVersion("v1.2.3"), { major: 1, minor: 2, patch: 3, prerelease: [] });
    assert.deepEqual(parseVersion(" 1.2.3-beta.1 "), {
      major: 1,
      minor: 2,
      patch: 3,
      prerelease: ["beta", "1"],
    });
  });

  it("rejects anything that is not a version", () => {
    for (const bad of ["", "1.2", "latest", "1.2.3.4", null, undefined, "1.x.3"]) {
      assert.equal(parseVersion(bad as string | null | undefined), null);
    }
  });
});

describe("compareVersions", () => {
  it("orders numbers, not strings", () => {
    assert.ok(compareVersions("1.10.0", "1.9.0") > 0);
    assert.ok(compareVersions("2.0.0", "10.0.0") < 0);
    assert.equal(compareVersions("1.1.0", "1.1.0"), 0);
  });

  it("puts a release above its prereleases", () => {
    assert.ok(compareVersions("1.1.0", "1.1.0-beta.1") > 0);
    assert.ok(compareVersions("1.1.0-beta.2", "1.1.0-beta.1") > 0);
    assert.ok(compareVersions("1.1.0-beta.2", "1.1.0-beta.10") < 0);
  });

  it("answers the update question directly", () => {
    assert.equal(isNewerVersion("1.1.0", "1.0.0"), true);
    assert.equal(isNewerVersion("1.0.0", "1.0.0"), false);
    assert.equal(isNewerVersion("1.0.0", "1.1.0"), false);
  });

  it("throws on nonsense rather than guessing", () => {
    assert.throws(() => compareVersions("latest", "1.0.0"));
  });
});

describe("parseVersionManifest", () => {
  it("reads the fields the prompt needs", () => {
    const manifest = parseVersionManifest({
      app: "felt",
      version: "1.2.0",
      releasedAt: "2026-12-29",
      notes: ["One", "", "Two"],
      apkUrl: "https://example.test/felt.apk",
      releaseUrl: "https://example.test/releases",
    });
    assert.deepEqual(manifest, {
      version: "1.2.0",
      releasedAt: "2026-12-29",
      notes: ["One", "Two"],
      apkUrl: "https://example.test/felt.apk",
      releaseUrl: "https://example.test/releases",
    });
  });

  it("fills in a download destination when the manifest forgets it", () => {
    const manifest = parseVersionManifest({ version: "1.2.0" });
    assert.ok(manifest);
    assert.match(manifest?.apkUrl ?? "", /apk\/felt-debug\.apk$/);
    assert.deepEqual(manifest?.notes, []);
  });

  it("rejects a manifest with no usable version", () => {
    assert.equal(parseVersionManifest(null), null);
    assert.equal(parseVersionManifest("1.2.0"), null);
    assert.equal(parseVersionManifest({}), null);
    assert.equal(parseVersionManifest({ version: "latest" }), null);
  });
});

describe("shouldCheckForUpdate", () => {
  const now = new Date("2026-12-29T12:00:00.000Z");

  it("checks when it has never checked", () => {
    assert.equal(shouldCheckForUpdate(null, now), true);
  });

  it("waits twelve hours between checks", () => {
    assert.equal(shouldCheckForUpdate("2026-12-29T01:00:00.000Z", now), false);
    assert.equal(shouldCheckForUpdate("2026-12-28T23:59:00.000Z", now), true);
  });

  it("checks again when the stored date is broken", () => {
    assert.equal(shouldCheckForUpdate("not a date", now), true);
  });
});

describe("updatePromptFor", () => {
  const check: UpdateCheck = {
    outcome: "update",
    installed: "1.0.0",
    latest: {
      version: "1.1.0",
      releasedAt: "2026-12-29",
      notes: ["Notes"],
      apkUrl: "https://example.test/felt.apk",
      releaseUrl: "https://example.test/releases",
    },
    message: "Version 1.1.0 is available.",
  };

  it("prompts for a newer version", () => {
    assert.equal(updatePromptFor(check, { dismissedVersion: null })?.version, "1.1.0");
  });

  it("does not nag about a dismissed version", () => {
    assert.equal(updatePromptFor(check, { dismissedVersion: "1.1.0" }), null);
  });

  it("prompts again for a version newer than the dismissed one", () => {
    const next: UpdateCheck = {
      ...check,
      latest: { ...check.latest!, version: "1.2.0" },
    };
    assert.equal(updatePromptFor(next, { dismissedVersion: "1.1.0" })?.version, "1.2.0");
  });

  it("says nothing when the app is current or the check failed", () => {
    assert.equal(
      updatePromptFor({ ...check, outcome: "current" }, { dismissedVersion: null }),
      null,
    );
    assert.equal(
      updatePromptFor({ ...check, outcome: "offline" }, { dismissedVersion: null }),
      null,
    );
  });
});
