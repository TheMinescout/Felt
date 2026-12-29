import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { APP_VERSION } from "@/lib/app-version";
import type { AiStatus } from "@/lib/ai/ondevice";
import { useFelt } from "@/lib/felt/store";
import { formatClock } from "@/lib/felt/units";
import { onDeviceAiStatus } from "./ai-status";
import { DownloadLinks, ReleaseNotes } from "./update-prompt";
import { runUpdateCheck } from "./updates";
import { Panel, Toggle } from "./ui";

/**
 * Settings holds the two opt-in facilities the release adds: on-device AI and
 * version checking. Both are honest about what they can and cannot do, and
 * neither is needed for the journal or the recommendation algorithm.
 */
export function SettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const aiEnabled = useFelt((s) => s.aiEnabled);
  const setAiEnabled = useFelt((s) => s.setAiEnabled);
  const updates = useFelt((s) => s.updates);
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !aiEnabled) return;
    let alive = true;
    void onDeviceAiStatus().then((next) => {
      if (alive) setStatus(next);
    });
    return () => {
      alive = false;
    };
  }, [open, aiEnabled]);

  useEffect(() => {
    if (!open) setChecked(null);
  }, [open]);

  if (!open) return null;

  async function check() {
    setChecking(true);
    const result = await runUpdateCheck();
    setChecking(false);
    setChecked(result.message);
  }

  const latest = updates.latest;

  return (
    <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Settings">
      <button
        type="button"
        aria-label="Close settings"
        onClick={onClose}
        className="absolute inset-0 bg-bg/80"
      />
      <div className="absolute inset-x-0 bottom-0 mx-auto max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-line bg-surface p-4 pb-8">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-xl tracking-tight">Settings</h2>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        </div>

        <Panel className="mt-4 space-y-3">
          <h3 className="text-sm font-medium">On-device AI</h3>
          <Toggle
            checked={aiEnabled}
            onChange={setAiEnabled}
            label="AI note help and advice double-check"
            hint="Off by default. Runs on this device only, with no account and no API key."
          />
          {aiEnabled ? (
            <div className="space-y-1 text-xs text-subtle">
              <p>{status ? status.reason : "Checking what this device offers..."}</p>
              <p>
                When available it rewrites a journal note and comments on the suggestion. The
                recommendation itself always comes from Felt&apos;s own algorithm.
              </p>
              <p>Notes are never sent to a server.</p>
            </div>
          ) : (
            <p className="text-xs text-subtle">
              Notes still get keyword tags and a plain summary without AI.
            </p>
          )}
        </Panel>

        <Panel className="mt-4 space-y-3">
          <h3 className="text-sm font-medium">Version and updates</h3>
          <p className="text-sm text-fg">
            Felt {APP_VERSION} <span className="text-subtle">· installed on this device</span>
          </p>
          <p className="text-xs text-subtle">
            {updates.lastCheckedAt
              ? `Last checked ${formatClock(updates.lastCheckedAt)}.`
              : "Not checked yet."}{" "}
            Updates are downloaded from GitHub as an APK; Felt cannot install them silently.
          </p>
          <Button variant="secondary" disabled={checking} onClick={() => void check()}>
            {checking ? "Checking" : "Check for updates"}
          </Button>
          {checked ? <p className="text-xs text-muted">{checked}</p> : null}
          {latest ? (
            <div className="space-y-2 border-t border-line pt-3">
              <p className="text-sm font-medium">What&apos;s new in {latest.version}</p>
              <ReleaseNotes manifest={latest} limit={6} />
              <DownloadLinks manifest={latest} block />
            </div>
          ) : null}
        </Panel>
      </div>
    </div>
  );
}
