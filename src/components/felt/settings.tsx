import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { APP_VERSION } from "@/lib/app-version";
import { downloadOnDeviceModel, type AiStatus } from "@/lib/ai/ondevice";
import { modeLabel, normalizeRecommendationMode, RECOMMENDATION_MODES } from "@/lib/ai/modes";
import { cn } from "@/lib/utils";
import { useFelt } from "@/lib/felt/store";
import { formatClock } from "@/lib/felt/units";
import { onDeviceAiStatus } from "./ai-status";
import { DownloadLinks, ReleaseNotes } from "./update-prompt";
import { runUpdateCheck } from "./updates";
import { Panel, Toggle } from "./ui";

const AI_STATE_LABEL: Record<AiStatus["state"], string> = {
  available: "Ready on this device",
  downloadable: "Supported, not downloaded",
  downloading: "Downloading",
  unavailable: "Not available on this device",
  unsupported: "Not available here",
  error: "The check did not finish",
};

const AI_CONFIG_LABEL: Record<string, string> = {
  "preview-fast": "Gemini Nano 4 Fast (PREVIEW + FAST)",
  "stable-default": "Stable Gemini Nano (STABLE + FULL)",
};

/** What the platform actually said, model name included, so a report is actionable. */
function AiDiagnostics({ status }: { status: AiStatus }) {
  const rows: { label: string; value: string }[] = [
    {
      label: "Client",
      value: status.config ? (AI_CONFIG_LABEL[status.config] ?? status.config) : "—",
    },
    { label: "Base model", value: status.model ?? "not reported by the SDK" },
    { label: "Preview fast", value: status.previewFast ? "ready" : "not ready" },
    { label: "Stable fallback", value: status.stableAvailable ? "ready" : "not ready" },
  ];
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
      {rows.map((row) => (
        <div key={row.label} className="contents">
          <dt>{row.label}</dt>
          <dd className="truncate text-fg">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Settings holds the two opt-in facilities the release adds: on-device AI and
 * version checking. Both are honest about what they can and cannot do, and
 * neither is needed for the journal or the recommendation algorithm.
 */
export function SettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const aiEnabled = useFelt((s) => s.aiEnabled);
  const setAiEnabled = useFelt((s) => s.setAiEnabled);
  const recommendationMode = normalizeRecommendationMode(useFelt((s) => s.recommendationMode));
  const setRecommendationMode = useFelt((s) => s.setRecommendationMode);
  const updates = useFelt((s) => s.updates);
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadMessage, setDownloadMessage] = useState<string | null>(null);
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
    if (!open) {
      setChecked(null);
      setDownloadMessage(null);
    }
  }, [open]);

  if (!open) return null;

  async function check() {
    setChecking(true);
    const result = await runUpdateCheck();
    setChecking(false);
    setChecked(result.message);
  }

  async function refreshAi() {
    const next = await onDeviceAiStatus(true);
    setStatus(next);
    return next;
  }

  async function download() {
    setDownloading(true);
    const result = await downloadOnDeviceModel();
    setDownloadMessage(result.reason);
    await refreshAi();
    setDownloading(false);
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
            label="AI note help and outfit choices"
            hint="Off by default. Runs on this device only, with no account and no API key."
          />
          <div>
            <p className="mb-2 text-xs font-medium text-muted">Who chooses the outfit</p>
            <div role="radiogroup" aria-label="Who chooses the outfit" className="space-y-2">
              {RECOMMENDATION_MODES.map((item) => {
                const selected = item.id === recommendationMode;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setRecommendationMode(item.id)}
                    className={cn(
                      "press focus-ring w-full rounded-md border p-3 text-left",
                      selected ? "border-accent bg-surface-2" : "border-line bg-surface",
                    )}
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="text-sm font-medium">{item.label}</span>
                      <span className="text-xs text-subtle">
                        {selected ? "Active" : item.summary}
                      </span>
                    </span>
                    <span className="mt-1 block text-xs text-subtle">{item.detail}</span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-subtle">Active: {modeLabel(recommendationMode)}.</p>
            {!aiEnabled && recommendationMode !== "algorithm" ? (
              <p className="mt-1 text-xs text-warn">
                On-device AI is off, so the algorithm chooses until you turn it on.
              </p>
            ) : null}
          </div>
          {aiEnabled ? (
            <div className="space-y-2 text-xs text-subtle">
              <p className="text-sm font-medium text-fg">
                {status ? AI_STATE_LABEL[status.state] : "Checking what this device offers…"}
              </p>
              <p>
                {status ? status.reason : "Asking AICore for the Gemini Nano 4 Fast preview first."}
              </p>
              {status ? <AiDiagnostics status={status} /> : null}
              {status?.canDownload ? (
                <Button variant="secondary" disabled={downloading} onClick={() => void download()}>
                  {downloading ? "Starting download" : "Download the on-device model"}
                </Button>
              ) : null}
              {downloadMessage ? <p className="text-muted">{downloadMessage}</p> : null}
              {status && status.state !== "available" ? (
                <Button variant="ghost" onClick={() => void refreshAi()}>
                  Check again
                </Button>
              ) : null}
              <p className="border-t border-line pt-2">
                When available it rewrites a journal note and takes the part you chose above:
                explain, revise, or pick the outfit. Felt still rejects pieces you do not own and
                outfits that break its safety rules.
              </p>
              <p>Notes are never sent to a server.</p>
              <p>
                Needs Android with AICore. Gemini Nano 4 Fast is a PREVIEW model, so it is only
                present on devices enrolled in the AICore Developer Preview.
              </p>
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
