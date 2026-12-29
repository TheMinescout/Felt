import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  backupFilename,
  buildBackup,
  describeBackup,
  parseBackup,
  type Backup,
} from "@/lib/data/backup";
import { pickTextFile, saveTextFile } from "@/lib/data/files";
import { useFelt } from "@/lib/felt/store";
import { deviceTimeZone } from "@/lib/push/client";
import { syncReminders } from "@/lib/reminders/runtime";

/**
 * Export and import: the whole journal, its closet, and the settings that shape
 * advice, as one readable JSON file. Import replaces what is on this device, so
 * it always asks first and says exactly what is in the file.
 */
export function DataCard() {
  const garments = useFelt((s) => s.garments);
  const outings = useFelt((s) => s.outings);
  const replaceData = useFelt((s) => s.replaceData);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ name: string; backup: Backup; summary: string } | null>(
    null,
  );
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function exportAll() {
    setBusy(true);
    setStatus(null);
    const state = useFelt.getState();
    const backup = buildBackup({
      units: state.units,
      feelTarget: state.feelTarget,
      garments: state.garments,
      outings: state.outings,
      reminders: state.reminders,
      aiEnabled: state.aiEnabled,
      recommendationMode: state.recommendationMode,
    });
    const result = await saveTextFile(backupFilename(), `${JSON.stringify(backup, null, 2)}\n`);
    setBusy(false);
    setStatus(
      result.ok
        ? { kind: "ok", text: `Exported to ${result.location}.` }
        : { kind: "error", text: result.reason },
    );
  }

  async function chooseImport() {
    setStatus(null);
    setPending(null);
    const picked = await pickTextFile();
    if (!picked) return;
    if (!picked.ok) {
      setStatus({ kind: "error", text: picked.reason });
      return;
    }
    const parsed = parseBackup(picked.text);
    if (!parsed.ok) {
      setStatus({ kind: "error", text: parsed.error });
      return;
    }
    setPending({
      name: picked.name,
      backup: parsed.backup,
      summary: describeBackup(parsed.backup),
    });
  }

  async function confirmImport() {
    if (!pending) return;
    setBusy(true);
    const { backup, summary, name } = pending;
    replaceData(backup.data);
    await syncReminders(backup.data.reminders, deviceTimeZone()).catch(() => undefined);
    setPending(null);
    setBusy(false);
    setStatus({ kind: "ok", text: `Imported ${summary} from ${name}.` });
  }

  return (
    <div className="space-y-3 rounded-lg border border-line bg-surface p-3">
      <div>
        <p className="text-xs text-subtle">
          {outings.length === 0 && garments.length === 0
            ? "Nothing saved yet. Exports include the journal, the closet, and your settings."
            : `${outings.length} ${outings.length === 1 ? "entry" : "entries"} · ${garments.length} ${garments.length === 1 ? "garment" : "garments"} · saved on this device`}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          disabled={busy || (outings.length === 0 && garments.length === 0)}
          onClick={() => void exportAll()}
        >
          Export journal
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => void chooseImport()}>
          Import journal
        </Button>
      </div>

      {pending ? (
        <div className="space-y-2 rounded-md border border-line bg-surface-2 p-3">
          <p className="text-xs text-fg">
            Import {pending.summary} from <span className="break-all">{pending.name}</span>? This
            replaces what is on this device.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => void confirmImport()}>
              Import
            </Button>
            <Button variant="ghost" onClick={() => setPending(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {status ? (
        <p
          role="status"
          className={cn("text-xs", status.kind === "ok" ? "text-subtle" : "text-danger")}
        >
          {status.text}
        </p>
      ) : null}
    </div>
  );
}
