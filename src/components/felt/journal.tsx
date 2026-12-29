import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useFelt } from "@/lib/felt/store";
import { isInLearning } from "@/lib/felt/learning";
import {
  CATEGORIES,
  comfortLabel,
  periodLabel,
  type Comfort,
  type Outing,
  type Period,
} from "@/lib/felt/types";
import {
  formatDay,
  formatPercent,
  formatTemp,
  formatUv,
  formatWind,
  localDate,
  windDirLabel,
} from "@/lib/felt/units";
import { readingAge } from "@/lib/felt/freshness";
import { DataCard } from "./data";
import { NoteInsight } from "./note-insight";
import { useClientNow } from "./now";
import { Chip, ComfortPicker, Field, Panel, PeriodPicker, Toggle, controlClass } from "./ui";

export function Journal() {
  const now = useClientNow();
  const outings = useFelt((s) => s.outings);
  const [undo, setUndo] = useState<Outing | null>(null);
  const todayIso = now ? localDate(now) : null;

  const groups: { date: string; items: Outing[] }[] = [];
  for (const outing of outings) {
    const last = groups[groups.length - 1];
    if (!last || last.date !== outing.date) groups.push({ date: outing.date, items: [outing] });
    else last.items.push(outing);
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl tracking-tight">Journal</h1>
        <p className="text-sm text-muted">
          {outings.length === 0
            ? "Each outing keeps the clothes, the air, and how you felt. Rate them once the day has told you."
            : "Open days are the ones still waiting on cold, warm, or just right. Anything can be changed, including the pieces."}
        </p>
      </div>

      {undo ? <UndoBar outing={undo} onDone={() => setUndo(null)} now={now} /> : null}

      {groups.map((group) => (
        <section key={group.date} className="space-y-3">
          <h2 className="font-display text-xl tracking-tight">
            {todayIso === group.date ? "Today" : formatDay(group.date)}
          </h2>
          {group.items.map((outing) => (
            <JournalEntry key={outing.id} outing={outing} now={now} onRemoved={setUndo} />
          ))}
        </section>
      ))}

      <section className="space-y-3">
        <h2 className="font-display text-xl tracking-tight">Your data</h2>
        <DataCard />
      </section>
    </div>
  );
}

function JournalEntry({
  outing,
  now,
  onRemoved,
}: {
  outing: Outing;
  now: Date | null;
  onRemoved: (outing: Outing) => void;
}) {
  const garments = useFelt((s) => s.garments);
  const units = useFelt((s) => s.units);
  const editOuting = useFelt((s) => s.editOuting);
  const removeOuting = useFelt((s) => s.removeOuting);
  const [editing, setEditing] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const names = outing.garmentIds.map(
    (id) => garments.find((g) => g.id === id)?.name ?? "Removed piece",
  );
  const weather = outing.weather;
  const dir = weather ? windDirLabel(weather.windDeg) : "";
  const age = weather && now ? readingAge(weather.observedAt, now) : null;

  function toggle(id: string) {
    const has = outing.garmentIds.includes(id);
    editOuting(outing.id, {
      garmentIds: has ? outing.garmentIds.filter((x) => x !== id) : [...outing.garmentIds, id],
    });
  }

  return (
    <Panel className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-medium">{periodLabel(outing.period)}</p>
        <p className="text-sm text-muted">
          {outing.comfort ? comfortLabel(outing.comfort) : "Not rated"}
        </p>
      </div>

      {weather ? (
        <>
          <p className="text-sm tabular-nums text-muted">
            {formatTemp(weather.tempC, units)} · {formatWind(weather.windKmh, units)}
            {dir ? ` ${dir}` : ""} · {formatPercent(weather.humidity)} humidity · UV{" "}
            {formatUv(weather.uv)}
          </p>
          <p className="text-xs text-subtle">
            {weather.place || "The air"}
            {age?.label ? ` · ${age.label}` : ""}
          </p>
        </>
      ) : (
        <p className="text-sm text-muted">No reading from that day. The clothes are still here.</p>
      )}

      <p className="text-sm">{names.join(", ") || "No pieces left on this one"}</p>

      {editing ? (
        <div className="space-y-3 rounded-md border border-line bg-surface-2 p-3">
          <PeriodPicker
            value={outing.period}
            onChange={(period: Period) => editOuting(outing.id, { period })}
          />
          <div className="space-y-3">
            {CATEGORIES.map((cat) => {
              const items = garments.filter((g) => g.category === cat.id);
              if (!items.length) return null;
              return (
                <div key={cat.id}>
                  <p className="mb-2 text-xs font-medium text-muted">{cat.label}</p>
                  <div className="flex flex-wrap gap-2">
                    {items.map((garment) => (
                      <Chip
                        key={garment.id}
                        on={outing.garmentIds.includes(garment.id)}
                        onClick={() => toggle(garment.id)}
                      >
                        {garment.name}
                      </Chip>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <Button variant="secondary" onClick={() => setEditing(false)}>
            Done editing
          </Button>
        </div>
      ) : null}

      <ComfortPicker
        value={outing.comfort}
        onChange={(comfort: Comfort | null) => editOuting(outing.id, { comfort })}
      />
      {noteOpen ? (
        <div className="space-y-2">
          <Field label="Note">
            <textarea
              className={`${controlClass} h-auto py-2`}
              rows={2}
              maxLength={180}
              autoFocus
              value={outing.note}
              onChange={(e) => editOuting(outing.id, { note: e.target.value })}
            />
          </Field>
          <button
            type="button"
            className="press focus-ring min-h-11 text-sm text-muted"
            onClick={() => setNoteOpen(false)}
          >
            Done with the note
          </button>
        </div>
      ) : outing.note ? (
        <button
          type="button"
          className="press focus-ring block min-h-11 w-full text-left text-sm text-muted"
          onClick={() => setNoteOpen(true)}
        >
          {outing.note}
        </button>
      ) : null}
      {!noteOpen && outing.note ? <NoteInsight note={outing.note} /> : null}

      <div className="border-t border-line pt-2">
        <Toggle
          checked={!isInLearning(outing)}
          onChange={(exclude) => editOuting(outing.id, { includeInLearning: !exclude })}
          label="Exclude from recommendations"
          hint={
            isInLearning(outing)
              ? "This outfit is part of what Felt learns from."
              : "Still in the journal, but advice and patterns ignore it."
          }
        />
      </div>

      <div className="flex flex-wrap items-center gap-x-5">
        <button
          type="button"
          className="press focus-ring min-h-11 text-sm text-muted"
          aria-expanded={editing}
          onClick={() => setEditing((v) => !v)}
        >
          {editing ? "Close pieces" : "Edit pieces"}
        </button>
        {!noteOpen && !outing.note ? (
          <button
            type="button"
            className="press focus-ring min-h-11 text-sm text-muted"
            onClick={() => setNoteOpen(true)}
          >
            Add a note
          </button>
        ) : null}
        {confirmId === outing.id ? (
          <>
            <button
              type="button"
              className="press focus-ring min-h-11 text-sm text-danger"
              onClick={() => {
                onRemoved(outing);
                removeOuting(outing.id);
              }}
            >
              Remove this outing
            </button>
            <button
              type="button"
              className="press focus-ring min-h-11 text-sm text-muted"
              onClick={() => setConfirmId(null)}
            >
              Keep
            </button>
          </>
        ) : (
          <button
            type="button"
            className="press focus-ring min-h-11 text-sm text-muted"
            onClick={() => setConfirmId(outing.id)}
          >
            Remove
          </button>
        )}
      </div>
    </Panel>
  );
}

function UndoBar({
  outing,
  onDone,
  now,
}: {
  outing: Outing;
  onDone: () => void;
  now: Date | null;
}) {
  const restoreOuting = useFelt((s) => s.restoreOuting);
  const when = now && outing.date === localDate(now) ? "today" : formatDay(outing.date);
  return (
    <Panel className="flex flex-wrap items-center justify-between gap-3 border-warn/40">
      <p className="text-sm">
        Removed the {periodLabel(outing.period).toLowerCase()} outing from {when}.{" "}
        <span className="text-muted">This goes away with the page.</span>
      </p>
      <div className="flex gap-2">
        <Button
          variant="secondary"
          onClick={() => {
            restoreOuting(outing);
            onDone();
          }}
        >
          Undo
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Dismiss
        </Button>
      </div>
    </Panel>
  );
}
