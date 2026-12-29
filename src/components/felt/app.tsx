import { useEffect, useState } from "react";
import { Settings2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFelt } from "@/lib/felt/store";
import type { Units } from "@/lib/felt/types";
import { Advise } from "./advise";
import { Closet } from "./closet";
import { Journal } from "./journal";
import { useReminderRuntime, useResubscribeListener } from "@/lib/push/local";
import { useNativeShell } from "@/lib/native/shell";
import { useNativeReminderReconcile } from "@/lib/reminders/runtime";
import { ReminderBell } from "./reminders";
import { SettingsSheet } from "./settings";
import { Today } from "./today";
import { UpdatePrompt } from "./update-prompt";
import { useUpdateCheck } from "./updates";

type Tab = "today" | "journal" | "closet" | "advice";

const TABS: { id: Tab; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "journal", label: "Journal" },
  { id: "closet", label: "Closet" },
  { id: "advice", label: "Advice" },
];

const isTab = (value: string | null): value is Tab =>
  value === "today" || value === "journal" || value === "closet" || value === "advice";

/** Deep links: a notification (or shortcut) opens the section it is about. */
function tabFromUrl(): Tab | null {
  if (typeof window === "undefined") return null;
  const value = new URLSearchParams(window.location.search).get("tab");
  return isTab(value) ? value : null;
}

function clearReminderParams(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("tab") && !url.searchParams.has("reminder")) return;
  url.searchParams.delete("tab");
  url.searchParams.delete("reminder");
  window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
}

export function FeltApp() {
  const [tab, setTab] = useState<Tab>(() => tabFromUrl() ?? "today");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const units = useFelt((s) => s.units);
  const setUnits = useFelt((s) => s.setUnits);

  useReminderRuntime();
  useNativeReminderReconcile();
  useResubscribeListener();
  useNativeShell({ tab, onSelectTab: setTab, canGoBack: tab !== "today" });
  useUpdateCheck(hydrated);

  useEffect(() => {
    void useFelt.persist.rehydrate().then(() => setHydrated(true));
    clearReminderParams();
  }, []);

  return (
    <div className="min-h-dvh bg-bg text-fg">
      <header className="sticky top-0 z-20 border-b border-line bg-bg">
        <div className="mx-auto w-full max-w-2xl px-4 lg:max-w-5xl">
          <div className="flex items-center justify-between py-3">
            <button
              type="button"
              onClick={() => setTab("today")}
              className="press focus-ring min-h-11 rounded-sm px-1 font-display text-2xl italic leading-none tracking-tight"
            >
              Felt
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Settings"
                onClick={() => setSettingsOpen(true)}
                className="press focus-ring flex min-h-11 min-w-11 items-center justify-center rounded-md text-muted"
              >
                <Settings2 aria-hidden size={20} />
              </button>
              <UnitsToggle units={units} onChange={setUnits} />
              <ReminderBell onOpenJournal={() => setTab("journal")} />
            </div>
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
      <main
        className={cn(
          "mx-auto w-full max-w-2xl px-4 pt-6 pb-24",
          (tab === "today" || tab === "advice") && "lg:max-w-5xl",
        )}
      >
        <div key={tab} className="felt-rise">
          {tab === "today" ? (
            <Today onOpenCloset={() => setTab("closet")} onOpenAdvice={() => setTab("advice")} />
          ) : null}
          {tab === "journal" ? <Journal /> : null}
          {tab === "closet" ? <Closet /> : null}
          {tab === "advice" ? <Advise /> : null}
        </div>
      </main>
      <UpdatePrompt onOpenSettings={() => setSettingsOpen(true)} />
      <SettingsSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} />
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
