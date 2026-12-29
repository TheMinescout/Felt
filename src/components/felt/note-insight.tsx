import { useEffect, useState } from "react";
import { summarizeNoteOnDevice, type AiStatus } from "@/lib/ai/ondevice";
import { interpretNote } from "@/lib/felt/notes";
import { useFelt } from "@/lib/felt/store";
import { onDeviceAiStatus } from "./ai-status";

/**
 * The deterministic reading of a note, plus an optional on-device rewrite.
 *
 * Keywords and the summary appear with no AI at all. When the user has turned
 * AI assistance on and this device actually offers a model, a button asks it for
 * one shorter sentence. The note itself never leaves the device.
 */
export function NoteInsight({ note, className }: { note: string; className?: string }) {
  const aiEnabled = useFelt((s) => s.aiEnabled);
  const { keywords, summary } = interpretNote(note);
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [ai, setAi] = useState<{ text: string; engine: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setAi(null);
    setError(null);
  }, [note]);

  useEffect(() => {
    if (!aiEnabled) {
      setStatus(null);
      return;
    }
    let alive = true;
    void onDeviceAiStatus().then((next) => {
      if (alive) setStatus(next);
    });
    return () => {
      alive = false;
    };
  }, [aiEnabled]);

  if (!note.trim()) return null;

  async function writeSummary() {
    setBusy(true);
    setError(null);
    const result = await summarizeNoteOnDevice(note, interpretNote(note), { enabled: aiEnabled });
    setBusy(false);
    if (result.ok) setAi({ text: result.text, engine: result.engine });
    else setError(result.reason);
  }

  return (
    <div className={className}>
      {keywords.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {keywords.map((keyword) => (
            <span
              key={keyword}
              className="rounded-full border border-line px-2 py-0.5 text-[11px] text-muted"
            >
              {keyword}
            </span>
          ))}
        </div>
      ) : null}
      {summary ? <p className="mt-1.5 text-xs text-subtle">{summary}</p> : null}

      {aiEnabled ? (
        <div className="mt-2 border-t border-line pt-2">
          {status?.usable ? (
            ai ? (
              <p className="text-xs text-fg">
                <span className="text-subtle">On-device · {ai.engine}: </span>
                {ai.text}
              </p>
            ) : (
              <button
                type="button"
                className="press focus-ring min-h-11 text-xs font-medium text-accent disabled:opacity-50"
                disabled={busy}
                onClick={() => void writeSummary()}
              >
                {busy ? "Reading on this device" : "Summarize on this device"}
              </button>
            )
          ) : (
            <p className="text-xs text-subtle">
              {status ? `${status.reason} Keywords still work.` : "Checking for on-device AI..."}
            </p>
          )}
          {error ? <p className="mt-1 text-xs text-warn">{error}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
