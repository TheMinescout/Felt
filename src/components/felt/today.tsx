import { useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useFelt } from "@/lib/felt/store";
import { CATEGORIES, periodLabel, type Category, type Comfort } from "@/lib/felt/types";
import { formatMonthDay, formatWeekday, localDate } from "@/lib/felt/units";
import { useClientNow } from "./now";
import { NoteInsight } from "./note-insight";
import { Suggestion } from "./suggestion";
import { ComfortPicker, Field, Panel, PeriodPicker, Chip, controlClass } from "./ui";
import { WeatherPanel } from "./weather-panel";

export function Today({
  onOpenCloset,
  onOpenAdvice,
}: {
  onOpenCloset: () => void;
  onOpenAdvice: () => void;
}) {
  const now = useClientNow();
  const garments = useFelt((s) => s.garments);
  const outings = useFelt((s) => s.outings);
  const draft = useFelt((s) => s.draft);
  const weather = useFelt((s) => s.lastWeather);
  const setDraftPeriod = useFelt((s) => s.setDraftPeriod);
  const toggleDraftGarment = useFelt((s) => s.toggleDraftGarment);
  const setDraftGarments = useFelt((s) => s.setDraftGarments);
  const setDraftComfort = useFelt((s) => s.setDraftComfort);
  const setDraftNote = useFelt((s) => s.setDraftNote);
  const addGarment = useFelt((s) => s.addGarment);
  const addOuting = useFelt((s) => s.addOuting);
  const editOuting = useFelt((s) => s.editOuting);
  const [piece, setPiece] = useState("");
  const [category, setCategory] = useState<Category>("base");
  const [saved, setSaved] = useState(false);

  const todayIso = now ? localDate(now) : null;
  const openToday = todayIso ? outings.filter((o) => o.date === todayIso && !o.comfort) : [];
  const olderOpen = todayIso ? outings.filter((o) => o.date < todayIso && !o.comfort).length : 0;
  const last = outings[0];
  const reusable = last ? last.garmentIds.filter((id) => garments.some((g) => g.id === id)) : [];
  const canLog = draft.garmentIds.length > 0;
  const hasSide = openToday.length > 0 || olderOpen > 0 || Boolean(weather && garments.length > 0);

  function addPiece() {
    const garment = addGarment({ name: piece, category, warmth: 3 });
    if (!garment) return;
    toggleDraftGarment(garment.id);
    setPiece("");
  }

  function log() {
    const id = addOuting();
    setSaved(Boolean(id));
  }

  return (
    <div
      className={cn(
        "space-y-8",
        hasSide &&
          "lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start lg:gap-10 lg:space-y-0",
      )}
    >
      <div className="space-y-8">
        <div>
          <h1 className="font-display text-2xl tracking-tight">
            {now ? formatWeekday(now) : "Today"}
          </h1>
          <p className="text-sm text-muted">
            {now ? formatMonthDay(now) : "Log clothes against the air, then say how it felt."}
          </p>
        </div>

        <WeatherPanel now={now} />

        <section className="space-y-4">
          <div className="flex items-end justify-between gap-3">
            <h2 className="font-display text-xl tracking-tight">What you have on</h2>
            {reusable.length > 0 ? (
              <button
                type="button"
                className="press focus-ring min-h-11 text-sm text-muted"
                onClick={() => setDraftGarments(reusable)}
              >
                Same as last time
              </button>
            ) : null}
          </div>
          <PeriodPicker value={draft.period} onChange={setDraftPeriod} />
          {garments.length === 0 ? (
            <Panel>
              <p className="text-sm text-muted">
                Nothing in the closet yet. Add what you own, or type a piece below — it joins the
                closet as you go.
              </p>
              <Button className="mt-3" variant="secondary" onClick={onOpenCloset}>
                Open the closet
              </Button>
            </Panel>
          ) : (
            <div className="space-y-4">
              {CATEGORIES.map((cat) => {
                const items = garments
                  .filter((g) => g.category === cat.id)
                  .slice()
                  .sort((a, b) => a.name.localeCompare(b.name));
                if (!items.length) return null;
                return (
                  <div key={cat.id}>
                    <p className="mb-2 text-xs font-medium text-muted">{cat.label}</p>
                    <div className="flex flex-wrap gap-2">
                      {items.map((garment) => (
                        <Chip
                          key={garment.id}
                          on={draft.garmentIds.includes(garment.id)}
                          onClick={() => toggleDraftGarment(garment.id)}
                        >
                          {garment.name}
                        </Chip>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              addPiece();
            }}
          >
            <Field label="Add a piece you have on">
              <input
                className={controlClass}
                value={piece}
                maxLength={40}
                onChange={(e) => setPiece(e.target.value)}
              />
            </Field>
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-40 flex-1">
                <Field label="Layer">
                  <select
                    className={controlClass}
                    value={category}
                    onChange={(e) => setCategory(e.target.value as Category)}
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Button type="submit" variant="secondary" disabled={!piece.trim()}>
                Add and select
              </Button>
            </div>
          </form>
        </section>

        <section className="space-y-3">
          <h2 className="font-display text-xl tracking-tight">How it feels, if you know</h2>
          <p className="text-sm text-muted">You can leave this blank and answer tonight.</p>
          <ComfortPicker value={draft.comfort} onChange={setDraftComfort} />
          <Field label="Note">
            <textarea
              className={`${controlClass} h-auto py-2`}
              rows={2}
              maxLength={180}
              value={draft.note}
              onChange={(e) => setDraftNote(e.target.value)}
            />
          </Field>
          <NoteInsight note={draft.note} />
        </section>

        {/* In reach of the thumb on a phone, inline on a wide screen. */}
        <div className="sticky bottom-0 z-10 -mx-4 border-t border-line bg-bg/95 px-4 py-3 backdrop-blur lg:static lg:mx-0 lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
          <Button size="block" disabled={!canLog} onClick={log}>
            Log this outing
          </Button>
          <p className="mt-2 text-center text-sm text-muted lg:text-left">
            {canLog
              ? weather
                ? "Saved with the air as it is now."
                : "Saved without a reading. The clothes still count."
              : saved
                ? "Logged. Come back when you know if you were cold or warm."
                : "Select or add what you have on."}
          </p>
        </div>
      </div>

      <div className="space-y-8">
        <Suggestion onOpenAdvice={onOpenAdvice} />

        {openToday.length > 0 ? (
          <Panel className="space-y-4">
            <h2 className="font-display text-xl tracking-tight">How did it wear?</h2>
            {openToday.map((outing) => (
              <div
                key={outing.id}
                className="space-y-3 border-t border-line pt-3 first:border-t-0 first:pt-0"
              >
                <p className="text-sm text-muted">
                  {periodLabel(outing.period)} ·{" "}
                  {outing.garmentIds
                    .map((id) => garments.find((g) => g.id === id)?.name)
                    .filter(Boolean)
                    .join(", ") || "Pieces removed"}
                  {outing.weather ? "" : " · no reading"}
                </p>
                <ComfortPicker
                  value={outing.comfort}
                  onChange={(comfort: Comfort | null) => editOuting(outing.id, { comfort })}
                />
              </div>
            ))}
          </Panel>
        ) : null}

        {olderOpen > 0 ? (
          <p className="text-sm text-muted">
            {olderOpen === 1
              ? "An older outing still needs a feeling."
              : `${olderOpen} older outings still need a feeling.`}{" "}
            They are in the journal.
          </p>
        ) : null}
      </div>
    </div>
  );
}
