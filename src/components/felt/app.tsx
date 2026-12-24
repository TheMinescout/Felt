import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { useFelt } from "@/lib/felt/store";
import type { Units } from "@/lib/felt/types";
import { Advise } from "./advise";
import { Closet } from "./closet";
import { Journal } from "./journal";
import { Today } from "./today";

type Tab = "today" | "journal" | "closet" | "advice";

const TABS: { id: Tab; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "journal", label: "Journal" },
  { id: "closet", label: "Closet" },
  { id: "advice", label: "Advice" },
];

export function FeltApp() {
  const [tab, setTab] = useState<Tab>("today");
  const units = useFelt((s) => s.units);
  const setUnits = useFelt((s) => s.setUnits);

  useEffect(() => {
    void useFelt.persist.rehydrate();
  }, []);

  return (
    <div className="min-h-dvh bg-bg text-fg">
      <header className="sticky top-0 z-20 border-b border-line bg-bg">
        <div className="mx-auto max-w-xl px-4">
          <div className="flex items-center justify-between py-3">
            <button
              type="button"
              onClick={() => setTab("today")}
              className="press focus-ring min-h-11 rounded-sm px-1 font-display text-2xl italic leading-none tracking-tight"
            >
              Felt
            </button>
            <UnitsToggle units={units} onChange={setUnits} />
          </div>
          <nav aria-label="Sections" className="grid grid-cols-4">
            {TABS.map((item) => {
              const selected = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={selected ? "page" : undefined}
                  onClick={() => setTab(item.id)}
                  className={cn(
                    "press focus-ring min-h-11 border-b-2 text-sm font-medium",
                    selected ? "border-accent text-fg" : "border-transparent text-muted",
                  )}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-xl px-4 pt-6 pb-24">
        <div key={tab} className="felt-rise">
          {tab === "today" ? (
            <Today onOpenCloset={() => setTab("closet")} onOpenAdvice={() => setTab("advice")} />
          ) : null}
          {tab === "journal" ? <Journal /> : null}
          {tab === "closet" ? <Closet /> : null}
          {tab === "advice" ? <Advise /> : null}
        </div>
      </main>
    </div>
  );
}

function UnitsToggle({ units, onChange }: { units: Units; onChange: (units: Units) => void }) {
  return (
    <div className="flex rounded-md border border-line p-1" role="group" aria-label="Units">
      {(
        [
          ["imperial", "°F"],
          ["metric", "°C"],
        ] as const
      ).map(([id, label]) => {
        const selected = units === id;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(id)}
            className={cn(
              "press focus-ring min-h-11 min-w-11 rounded-sm px-2 text-sm font-medium",
              selected ? "bg-surface-2 text-fg" : "text-muted",
            )}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
