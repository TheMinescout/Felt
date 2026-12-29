import {
  VERSION_MANIFEST_URL,
  compareVersions,
  parseVersionManifest,
  type UpdateCheck,
  type VersionManifest,
} from "./version.ts";

type FetchLike = (
  input: string,
  init?: { signal?: AbortSignal },
) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}>;

export type CheckOptions = {
  installed: string;
  url?: string;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
};

/**
 * Never throws. Update checking is a convenience: offline, a 404, an HTML error
 * page, or a manifest for a newer schema all leave the app running normally.
 */
export async function checkForUpdate(options: CheckOptions): Promise<UpdateCheck> {
  const { installed, url = VERSION_MANIFEST_URL, timeoutMs = 8000, fetchImpl } = options;
  const doFetch: FetchLike = fetchImpl ?? (fetch as unknown as FetchLike);
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  let payload: unknown;
  try {
    const response = await doFetch(url, controller ? { signal: controller.signal } : undefined);
    if (!response.ok) {
      return offline(installed, `GitHub answered ${response.status}.`);
    }
    payload = await response.json();
  } catch (error) {
    const reason = error instanceof Error && error.name === "AbortError" ? "timed out" : "failed";
    return offline(installed, `The version check ${reason}.`);
  } finally {
    if (timer) clearTimeout(timer);
  }

  const latest = parseVersionManifest(payload);
  if (!latest) {
    return {
      outcome: "malformed",
      installed,
      latest: null,
      message: "The published version file could not be read.",
    };
  }
  return compare(installed, latest);
}

export function compare(installed: string, latest: VersionManifest): UpdateCheck {
  let newer: boolean;
  try {
    newer = compareVersions(latest.version, installed) > 0;
  } catch {
    return {
      outcome: "malformed",
      installed,
      latest: null,
      message: "The installed or published version is not a version number.",
    };
  }
  return {
    outcome: newer ? "update" : "current",
    installed,
    latest,
    message: newer
      ? `Version ${latest.version} is available.`
      : `You are on the newest version (${installed}).`,
  };
}

function offline(installed: string, message: string): UpdateCheck {
  return { outcome: "offline", installed, latest: null, message };
}
