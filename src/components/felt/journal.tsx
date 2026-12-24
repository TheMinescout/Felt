import { useState } from "react";
import { useFelt } from "@/lib/felt/store";
import { comfortLabel, periodLabel, type Comfort } from "@/lib/felt/types";
import { formatDay, formatPercent, formatTemp, formatUv, formatWind, localDate, windDirLabel } from "@/lib/felt/units";
import { useClientNow } from "./now";
import { ComfortPicker, Field, Panel, controlClass } from "./ui";

export function Journal() {
  const now = useClientNow();
  const outings = useFelt((s) => s.outings);
  const garments = useFelt((s) => s.garments);
  const units = useFelt((s) => s.units);
  const setComfort = useFelt((s) => s.setComfort);
  const setNote = useFelt((s) => s.setNote);
  const removeOuting = useFelt((s) => s.removeOuting);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const todayIso = now ? localDate(now) : null;

  const groups: { date: string; items: typeof outings }[] = [];
  for (const outing of outings) {
    const last = groups[groups.length - 1];
    if (!last || last.date !== outing.date) groups.push({ date: outing.date, items: [outing] });
    else last.items.push(outing);
  }

  if (outings.length === 0) {
    return (
      <div className="space-y-3">
        <h1 className="font-display text-2xl tracking-tight">Journal</h1>
        <p className="text-sm text-muted">
          Each outing keeps the clothes, the air, and how you felt. Rate them once the day has told you.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl tracking-tight">Journal</h1>
        <p className="text-sm text-muted">Open days are the ones still waiting on cold, warm, or just right.</p>
      </div>
      {groups.map((group) => (
        <section key={group.date} className="space-y-3">
          <h2 className="font-display text-xl tracking-tight">{todayIso === group.date ? "Today" : formatDay(group.date)}</h2>
          {group.items.map((outing) => {
            const names = outing.garmentIds.map((id) => garments.find((g) => g.id === id)?.name ?? "Removed piece");
            const dir = windDirLabel(outing.weather.windDeg);
            return (
              <Panel key={outing.id} className="space-y-3">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="font-medium">{periodLabel(outing.period)}</p>
                  <p className="text-sm text-muted">{outing.comfort ? comfortLabel(outing.comfort) : "Not rated"}</p>
                </div>
                <p className="text-sm tabular-nums text-muted">
                  {formatTemp(outing.weather.tempC, units)} · {formatWind(outing.weather.windKmh, units)}
                  {dir ? ` ${dir}` : ""} · {formatPercent(outing.weather.humidity)} humidity · UV {formatUv(outing.weather.uv)}
                </p>
                <p className="text-sm">{names.join(", ")}</p>
                {outing.weather.place ? <p className="text-xs text-subtle">{outing.weather.place}</p> : null}
                <ComfortPicker
                  value={outing.comfort}
                  onChange={(comfort: Comfort | null) => setComfort(outing.id, comfort)}
                />
                <Field label="Note">
                  <textarea
                    className={`${controlClass} h-auto py-2`}
                    rows={2}
                    maxLength={180}
                    value={outing.note}
                    onChange={(e) => setNote(outing.id, e.target.value)}
                  />
                </Field>
                {confirmId === outing.id ? (
                  <div className="flex gap-2">
                    <button type="button" className="focus-ring press min-h-11 text-sm text-danger" onClick={() => removeOuting(outing.id)}>
                      Remove this outing
                    </button>
                    <button type="button" className="focus-ring press min-h-11 text-sm text-muted" onClick={() => setConfirmId(null)}>
                      Keep
                    </button>
                  </div>
                ) : (
                  <button type="button" className="focus-ring press min-h-11 text-sm text-muted" onClick={() => setConfirmId(outing.id)}>
                    Remove
                  </button>
                )}
              </Panel>
            );
          })}
        </section>
      ))}
    </div>
  );
}
