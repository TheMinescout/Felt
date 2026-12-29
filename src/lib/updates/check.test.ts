import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { checkForUpdate, compare } from "./check.ts";
import { VERSION_MANIFEST_URL, type VersionManifest } from "./version.ts";

const manifest: VersionManifest = {
  version: "1.1.0",
  releasedAt: "2026-12-29",
  notes: ["Journal exclusion", "Weather windows"],
  apkUrl: "https://example.test/felt.apk",
  releaseUrl: "https://example.test/releases",
};

const response = (body: unknown, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

describe("checkForUpdate", () => {
  it("finds a newer published version", async () => {
    const check = await checkForUpdate({
      installed: "1.0.0",
      fetchImpl: async () => response(manifest),
    });
    assert.equal(check.outcome, "update");
    assert.equal(check.latest?.version, "1.1.0");
    assert.deepEqual(check.latest?.notes, manifest.notes);
    assert.match(check.message, /1\.1\.0/);
  });

  it("reports the app as current when versions match", async () => {
    const check = await checkForUpdate({
      installed: "1.1.0",
      fetchImpl: async () => response(manifest),
    });
    assert.equal(check.outcome, "current");
  });

  it("does not downgrade a newer installed version", async () => {
    const check = await checkForUpdate({
      installed: "2.0.0",
      fetchImpl: async () => response(manifest),
    });
    assert.equal(check.outcome, "current");
  });

  it("survives being offline", async () => {
    const check = await checkForUpdate({
      installed: "1.0.0",
      fetchImpl: async () => {
        throw new TypeError("Failed to fetch");
      },
    });
    assert.equal(check.outcome, "offline");
    assert.equal(check.latest, null);
    assert.match(check.message, /failed/);
  });

  it("survives a 404 or a rate limit", async () => {
    const check = await checkForUpdate({
      installed: "1.0.0",
      fetchImpl: async () => response({}, 404),
    });
    assert.equal(check.outcome, "offline");
    assert.match(check.message, /404/);
  });

  it("survives JSON that is not the published manifest", async () => {
    const check = await checkForUpdate({
      installed: "1.0.0",
      fetchImpl: async () => response("<html>Not found</html>"),
    });
    assert.equal(check.outcome, "malformed");
  });

  it("survives a manifest with a broken version", async () => {
    const check = await checkForUpdate({
      installed: "1.0.0",
      fetchImpl: async () => response({ ...manifest, version: "newest" }),
    });
    assert.equal(check.outcome, "malformed");
  });

  it("accepts a manifest with no notes", async () => {
    const check = await checkForUpdate({
      installed: "1.0.0",
      fetchImpl: async () => response({ ...manifest, notes: undefined }),
    });
    assert.equal(check.outcome, "update");
    assert.deepEqual(check.latest?.notes, []);
  });

  it("uses the repository manifest URL by default", async () => {
    let requested = "";
    await checkForUpdate({
      installed: "1.0.0",
      fetchImpl: async (url) => {
        requested = url;
        return response(manifest);
      },
    });
    assert.equal(requested, VERSION_MANIFEST_URL);
    assert.match(requested, /^https:\/\/raw\.githubusercontent\.com\//);
  });

  it("gives up rather than hanging when the network stalls", async () => {
    const check = await checkForUpdate({
      installed: "1.0.0",
      timeoutMs: 5,
      fetchImpl: (url, init) =>
        new Promise((resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const error = new Error("aborted");
            error.name = "AbortError";
            reject(error);
          });
          // Never answers on its own.
          void url;
          void resolve;
        }),
    });
    assert.equal(check.outcome, "offline");
    assert.match(check.message, /timed out/);
  });
});

describe("compare", () => {
  it("labels an unreadable installed version as malformed instead of crashing", () => {
    const result = compare("not-a-version", manifest);
    assert.equal(result.outcome, "malformed");
  });
});
