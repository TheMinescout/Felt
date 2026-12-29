import { Button } from "@/components/ui/button";
import { useFelt } from "@/lib/felt/store";
import { APP_VERSION } from "@/lib/app-version";
import type { VersionManifest } from "@/lib/updates/version";

/** Notes are short by design; the prompt stays a glance, not a changelog page. */
export function ReleaseNotes({
  manifest,
  limit = 4,
}: {
  manifest: VersionManifest;
  limit?: number;
}) {
  if (!manifest.notes.length) {
    return <p className="text-sm text-muted">No release notes were published for this version.</p>;
  }
  return (
    <ul className="space-y-1 text-sm text-muted">
      {manifest.notes.slice(0, limit).map((note) => (
        <li key={note} className="flex gap-2">
          <span aria-hidden className="text-subtle">
            ·
          </span>
          <span>{note}</span>
        </li>
      ))}
      {manifest.notes.length > limit ? (
        <li className="text-xs text-subtle">
          and {manifest.notes.length - limit} more in the changelog.
        </li>
      ) : null}
    </ul>
  );
}

export function DownloadLinks({
  manifest,
  block = false,
}: {
  manifest: VersionManifest;
  block?: boolean;
}) {
  return (
    <div className={block ? "grid gap-2" : "flex flex-wrap items-center gap-x-4 gap-y-2"}>
      <a
        href={manifest.apkUrl}
        target="_blank"
        rel="noreferrer"
        className={`focus-ring inline-flex min-h-11 items-center justify-center rounded-md bg-accent px-4 text-sm font-medium text-accent-fg ${block ? "w-full" : ""}`}
      >
        Download the APK
      </a>
      <a
        href={manifest.releaseUrl}
        target="_blank"
        rel="noreferrer"
        className="focus-ring inline-flex min-h-11 items-center text-sm font-medium text-muted"
      >
        Release page
      </a>
    </div>
  );
}

/**
 * A non-blocking notice on launch. Dismissing it records the version, so the
 * same release does not nag again; Settings keeps it reachable.
 */
export function UpdatePrompt({ onOpenSettings }: { onOpenSettings: () => void }) {
  const updates = useFelt((s) => s.updates);
  const dismissUpdate = useFelt((s) => s.dismissUpdate);
  const manifest = updates.lastOutcome === "update" ? updates.latest : null;
  if (!manifest || manifest.version === updates.dismissedVersion) return null;

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Felt update available"
      className="fixed inset-x-3 bottom-3 z-30 mx-auto max-w-md rounded-xl border border-line bg-surface p-4 shadow-lg"
    >
      <p className="font-display text-lg tracking-tight">Felt {manifest.version} is available</p>
      <p className="mt-1 text-xs text-subtle">
        You have {APP_VERSION}. This is a download, not an automatic install.
      </p>
      <div className="mt-3">
        <ReleaseNotes manifest={manifest} limit={3} />
      </div>
      <div className="mt-3">
        <DownloadLinks manifest={manifest} />
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <Button variant="ghost" onClick={onOpenSettings}>
          What&apos;s new
        </Button>
        <Button variant="ghost" onClick={() => dismissUpdate(manifest.version)}>
          Not now
        </Button>
      </div>
    </div>
  );
}
