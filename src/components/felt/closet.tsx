import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useFelt } from "@/lib/felt/store";
import { CATEGORIES, STARTERS, WARMTHS, warmthLabel, type Category, type Warmth } from "@/lib/felt/types";
import { Field, Panel, controlClass } from "./ui";
import { cn } from "@/lib/utils";

export function Closet() {
  const garments = useFelt((s) => s.garments);
  const addGarment = useFelt((s) => s.addGarment);
  const renameGarment = useFelt((s) => s.renameGarment);
  const setGarmentWarmth = useFelt((s) => s.setGarmentWarmth);
  const removeGarment = useFelt((s) => s.removeGarment);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<Category>("base");
  const [warmth, setWarmth] = useState<Warmth>(3);
  const [editing, setEditing] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const known = new Set(garments.map((g) => g.name.toLowerCase()));
  const starters = STARTERS.filter((item) => !known.has(item.name.toLowerCase()));

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl tracking-tight">Closet</h1>
        <p className="text-sm text-muted">Add what you actually own. Suggestions only use this list.</p>
      </div>

      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          const added = addGarment({ name, category, warmth });
          if (!added) return;
          setName("");
          setWarmth(3);
        }}
      >
        <Panel className="space-y-3">
          <Field label="Name">
            <input className={controlClass} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Layer">
            <select className={controlClass} value={category} onChange={(e) => setCategory(e.target.value as Category)}>
              {CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label}
                </option>
              ))}
            </select>
          </Field>
          <WarmthPicker value={warmth} onChange={setWarmth} label="Warmth" />
          <Button type="submit" size="block" disabled={!name.trim()}>
            Add to closet
          </Button>
        </Panel>
      </form>

      {starters.length > 0 && garments.length < 6 ? (
        <section className="space-y-2">
          <h2 className="text-sm font-medium text-muted">Usual pieces</h2>
          <div className="flex flex-wrap gap-2">
            {starters.map((item) => (
              <button
                key={item.name}
                type="button"
                className="press focus-ring min-h-11 rounded-full border border-line bg-surface px-3 text-sm"
                onClick={() => addGarment(item)}
              >
                {item.name}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {garments.length === 0 ? (
        <p className="text-sm text-muted">The closet is empty. A name and a warmth is enough to start.</p>
      ) : (
        CATEGORIES.map((cat) => {
          const items = garments.filter((g) => g.category === cat.id).slice().sort((a, b) => a.name.localeCompare(b.name));
          if (!items.length) return null;
          return (
            <section key={cat.id} className="space-y-2">
              <h2 className="text-sm font-medium text-muted">{cat.label}</h2>
              <ul className="overflow-hidden rounded-xl border border-line bg-surface">
                {items.map((garment) => (
                  <li key={garment.id} className="space-y-3 border-b border-line p-4 last:border-b-0">
                    {editing === garment.id ? (
                      <form
                        className="flex gap-2"
                        onSubmit={(event) => {
                          event.preventDefault();
                          renameGarment(garment.id, draftName);
                          setEditing(null);
                        }}
                      >
                        <input className={controlClass} value={draftName} maxLength={40} onChange={(e) => setDraftName(e.target.value)} />
                        <Button type="submit" variant="secondary">
                          Save
                        </Button>
                      </form>
                    ) : (
                      <div className="flex items-center justify-between gap-3">
                        <p className="font-medium">{garment.name}</p>
                        <button
                          type="button"
                          className="focus-ring press min-h-11 text-sm text-muted"
                          onClick={() => {
                            setEditing(garment.id);
                            setDraftName(garment.name);
                          }}
                        >
                          Rename
                        </button>
                      </div>
                    )}
                    <WarmthPicker value={garment.warmth} onChange={(next) => setGarmentWarmth(garment.id, next)} label={`${garment.name} warmth`} />
                    {confirmId === garment.id ? (
                      <div className="flex gap-2">
                        <button type="button" className="focus-ring press min-h-11 text-sm text-danger" onClick={() => removeGarment(garment.id)}>
                          Remove {garment.name}
                        </button>
                        <button type="button" className="focus-ring press min-h-11 text-sm text-muted" onClick={() => setConfirmId(null)}>
                          Keep
                        </button>
                      </div>
                    ) : (
                      <button type="button" className="focus-ring press min-h-11 text-sm text-muted" onClick={() => setConfirmId(garment.id)}>
                        Remove
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </div>
  );
}

function WarmthPicker({
  value,
  onChange,
  label,
}: {
  value: Warmth;
  onChange: (warmth: Warmth) => void;
  label: string;
}) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-muted">
        {label === "Warmth" ? "Warmth" : "Warmth"} · {warmthLabel(value)}
      </p>
      <div role="radiogroup" aria-label={label} className="flex">
        {WARMTHS.map((item) => {
          const selected = item.id === value;
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={item.label}
              onClick={() => onChange(item.id)}
              className="focus-ring press flex min-h-11 min-w-11 items-center justify-center"
            >
              <span className={cn("size-3 rounded-full", item.id <= value ? "bg-accent" : "bg-line")} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
