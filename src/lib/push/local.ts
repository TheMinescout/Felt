import { useEffect, useState } from "react";
import { reminderFor, type ReminderPrefs, type ReminderSlot } from "@/lib/felt/reminders";
import type { Outing, Units, Weather } from "@/lib/felt/types";
import { useFelt } from "@/lib/felt/store";
import { localDate } from "@/lib/felt/units";
import { getReminderState } from "./api";
import {
  currentSubscription,
  ensureRegistration,
  notificationPermission,
  showLocalNotification,
  syncSchedule,
} from "./client";

const SENT_KEY = "felt-reminders-sent-v1";

type Sent = Partial<Record<ReminderSlot, string>>;

export function readSent(): Sent {
  try {
    return JSON.parse(localStorage.getItem(SENT_KEY) ?? "{}") as Sent;
  } catch {
    return {};
  }
}

function writeSent(sent: Sent): void {
  try {
    localStorage.setItem(SENT_KEY, JSON.stringify(sent));
  } catch {
    // Private mode with storage disabled: the reminder still shows, it just is
    // not deduped. Not worth failing the tick over.
  }
}

export function markSent(slot: ReminderSlot, date: string): void {
  writeSent({ ...readSent(), [slot]: date });
}

export type CheckInput = {
  now: Date;
  prefs: ReminderPrefs;
  outings: Pick<Outing, "date" | "comfort">[];
  weather: Weather | null;
  units: Units;
};

/**
 * Fire a reminder if one is due, unless the push cron already delivered it.
 * Returns the slot it showed, for the UI to report.
 */
export async function checkAndNotify(input: CheckInput): Promise<ReminderSlot | null> {
  if (notificationPermission() !== "granted") return null;
  const message = reminderFor({
    now: input.now,
    prefs: input.prefs,
    outings: input.outings,
    sent: readSent(),
    weather: input.weather,
    units: input.units,
  });
  if (!message) return null;

  const today = localDate(input.now);
  const subscription = await currentSubscription();
  if (subscription) {
    const state = await getReminderState({ data: { endpoint: subscription.endpoint } }).catch(
      () => null,
    );
    const sentOn = message.slot === "morning" ? state?.morningSentOn : state?.eveningSentOn;
    if (sentOn === today) {
      markSent(message.slot, today);
      return null;
    }
  }

  const shown = await showLocalNotification(message.title, {
    body: message.body,
    tag: message.tag,
    url: message.url,
  });
  if (!shown.ok) return null;
  markSent(message.slot, today);
  return message.slot;
}

/**
 * Keep reminders alive while Felt is open: check on mount, once a minute, and
 * whenever the tab is brought back. A closed tab cannot buzz — that is what the
 * push cron is for.
 */
export function useReminderRuntime(): void {
  const enabled = useFelt((s) => s.reminders.enabled);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    const tick = async () => {
      const state = useFelt.getState();
      if (cancelled) return;
      await checkAndNotify({
        now: new Date(),
        prefs: state.reminders,
        outings: state.outings,
        weather: state.lastWeather,
        units: state.units,
      });
    };

    void (async () => {
      await ensureRegistration();
      await tick();
      await syncSchedule(useFelt.getState().reminders, deviceTz()).catch(() => undefined);
    })();

    const interval = window.setInterval(tick, 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [enabled]);
}

function deviceTz(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** Resubscribe after the browser rotates an endpoint (SW pushsubscriptionchange). */
export function useResubscribeListener(): void {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type !== "felt:resubscribe") return;
      const state = useFelt.getState();
      void syncSchedule(state.reminders, deviceTz()).catch(() => undefined);
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, []);
}

/** Explicit user-facing notification test — proves the permission and the SW. */
export function useTestNotification(): {
  send: () => Promise<boolean>;
  sent: boolean;
  problem: string | null;
} {
  const [state, setState] = useState<{ sent: boolean; problem: string | null }>({
    sent: false,
    problem: null,
  });
  return {
    ...state,
    send: async () => {
      const result = await showLocalNotification("Felt", {
        body: "Reminders look like this. Twice a day, nothing more.",
        tag: "felt-test",
        url: "/?tab=today",
      });
      setState({ sent: result.ok, problem: result.ok ? null : result.reason });
      return result.ok;
    },
  };
}
