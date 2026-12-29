/**
 * Version comparison for the update check.
 *
 * The installed version comes from the build (`__APP_VERSION__`, sourced from
 * `package.json`); the latest version comes from `public/version.json` in the
 * repository. Both are plain semantic versions, so they are compared here
 * rather than with string equality.
 */
export type ParsedVersion = {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
};

const SEMVER = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

export function parseVersion(value: string | null | undefined): ParsedVersion | null {
  if (typeof value !== "string") return null;
  const match = SEMVER.exec(value.trim());
  if (!match) return null;
  const [, major, minor, patch, prerelease] = match;
  return {
    major: Number(major),
    minor: Number(minor),
    patch: Number(patch),
    prerelease: prerelease ? prerelease.split(".") : [],
  };
}

/** Negative when `a` is older, zero when equal, positive when `a` is newer. */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) throw new Error(`Not a version: ${!left ? a : b}`);
  const numeric =
    Math.sign(left.major - right.major) ||
    Math.sign(left.minor - right.minor) ||
    Math.sign(left.patch - right.patch);
  if (numeric !== 0) return numeric;

  // A release outranks its own prereleases: 1.1.0 > 1.1.0-beta.2
  if (!left.prerelease.length && !right.prerelease.length) return 0;
  if (!left.prerelease.length) return 1;
  if (!right.prerelease.length) return -1;

  const length = Math.max(left.prerelease.length, right.prerelease.length);
  for (let i = 0; i < length; i += 1) {
    const l = left.prerelease[i];
    const r = right.prerelease[i];
    if (l == null) return -1;
    if (r == null) return 1;
    if (l === r) continue;
    const ln = /^\d+$/.test(l);
    const rn = /^\d+$/.test(r);
    if (ln && rn) return Math.sign(Number(l) - Number(r));
    if (ln) return -1;
    if (rn) return 1;
    return l < r ? -1 : 1;
  }
  return 0;
}

export function isNewerVersion(latest: string, installed: string): boolean {
  return compareVersions(latest, installed) > 0;
}

export type VersionManifest = {
  version: string;
  releasedAt: string | null;
  notes: string[];
  apkUrl: string;
  releaseUrl: string;
};

/** The repository is the update channel; there is no server in this app. */
export const VERSION_MANIFEST_URL =
  "https://raw.githubusercontent.com/TheMinescout/Felt/main/public/version.json";

export const REPOSITORY_URL = "https://github.com/TheMinescout/Felt";

const asString = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

/**
 * Accepts only what the update prompt can use. A manifest with no usable
 * version is malformed; missing notes or links degrade to empty/defaults
 * instead of failing the whole check.
 */
export function parseVersionManifest(value: unknown): VersionManifest | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const version = asString(raw.version);
  if (!version || !parseVersion(version)) return null;
  const notes = Array.isArray(raw.notes)
    ? raw.notes.map((note) => asString(note)).filter((note): note is string => note != null)
    : [];
  return {
    version,
    releasedAt: asString(raw.releasedAt),
    notes,
    apkUrl: asString(raw.apkUrl) ?? `${REPOSITORY_URL}/raw/main/apk/felt-debug.apk`,
    releaseUrl: asString(raw.releaseUrl) ?? `${REPOSITORY_URL}/releases`,
  };
}

export type UpdateOutcome = "update" | "current" | "offline" | "malformed";

export type UpdateCheck = {
  outcome: UpdateOutcome;
  installed: string;
  latest: VersionManifest | null;
  /** A sentence the Settings card can show verbatim. */
  message: string;
};

export type UpdateState = {
  dismissedVersion: string | null;
  lastCheckedAt: string | null;
  latest: VersionManifest | null;
  lastOutcome: UpdateOutcome | null;
};

export const DEFAULT_UPDATE_STATE: UpdateState = {
  dismissedVersion: null,
  lastCheckedAt: null,
  latest: null,
  lastOutcome: null,
};

/** Twelve hours: enough to notice a release without asking GitHub on every open. */
export const UPDATE_CHECK_INTERVAL_MS = 12 * 60 * 60 * 1000;

export function shouldCheckForUpdate(lastCheckedAt: string | null, now: Date): boolean {
  if (!lastCheckedAt) return true;
  const at = new Date(lastCheckedAt);
  if (Number.isNaN(at.getTime())) return true;
  return now.getTime() - at.getTime() >= UPDATE_CHECK_INTERVAL_MS;
}

/**
 * Informational only: the APK is installed by the user from the download link.
 * There is no silent installer, so the prompt must not imply one.
 */
export function updatePromptFor(
  check: UpdateCheck,
  state: Pick<UpdateState, "dismissedVersion">,
): VersionManifest | null {
  if (check.outcome !== "update" || !check.latest) return null;
  if (state.dismissedVersion === check.latest.version) return null;
  return check.latest;
}
