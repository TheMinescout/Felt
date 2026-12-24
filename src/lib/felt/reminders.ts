import type { Outing, Units, Weather } from "./types.ts";
import { formatTemp, formatWind, localDate } from "./units.ts";

export type ReminderSlot = "morning" | "evening";

export type ReminderPrefs = {
  enabled: boolean;
  morningOn: boolean;
  morningTime: string;
  eveningOn: boolean;
  eveningTime: string;
};

export const DEFAULT_REMINDERS: ReminderPrefs = {
  enabled: false,
  morningOn: true,
  morningTime: "07:30",
  eveningOn: true,
  eveningTime: "21:00",
};

export type ReminderMessage = {
  slot: ReminderSlot;
  title: string;
  body: string;
  tag: string;
  url: string;
};

/**
 * The wording of a reminder, shared by every delivery path: the in-app timer,
 * the web push cron, and the Android alarms scheduled ahead of time.
 */
export const REMINDER_COPY: Record<
  ReminderSlot,
  { title: string; body: string; tag: string; url: string; tab: "today" | "journal" }
> = {
  morning: {
    title: "What are you wearing?",
    body: "Log today's outfit while it is still fresh.",
    tag: "felt-morning",
    url: "/?tab=today&reminder=morning",
    tab: "today",
  },
  evening: {
    title: "How did it feel?",
    body: "You logged today's outfit. One tap says whether it was right.",
    tag: "felt-evening",
    url: "/?tab=journal&reminder=evening",
    tab: "journal",
  },
};

/** Minutes after local midnight for an "HH:MM" string, or null if malformed. */
export function parseClock(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function withWeather(body: string, weather: Weather | null, units: Units, today: string): string {
  if (!weather) return body;
  if (localDate(new Date(weather.observedAt)) !== today) return body;
  return `${body} Right now: ${formatTemp(weather.tempC, units)} and ${formatWind(weather.windKmh, units)}.`;
}

/**
 * Which reminder, if any, should fire right now — the single rule used by both
 * the in-app scheduler and (mirrored, minus journal state) the push cron.
 *
 * Morning: nothing logged today yet, and we're inside the morning window.
 * Evening: the day is over but its outfit is unrated — or never logged at all.
 */
export function reminderFor(input: {
  now: Date;
  prefs: ReminderPrefs;
  outings: Pick<Outing, "date" | "comfort">[];
  sent?: Partial<Record<ReminderSlot, string>>;
  weather?: Weather | null;
  units?: Units;
}): ReminderMessage | null {
  const { now, prefs, outings, sent = {}, weather = null, units = "imperial" } = input;
  if (!prefs.enabled) return null;

  const today = localDate(now);
  const minutes = now.getHours() * 60 + now.getMinutes();
  const morning = parseClock(prefs.morningTime);
  const evening = parseClock(prefs.eveningTime);
  const loggedToday = outings.filter((outing) => outing.date === today);
  const unrated = loggedToday.filter((outing) => outing.comfort == null);

  const eveningDue =
    prefs.eveningOn &&
    evening != null &&
    minutes >= evening &&
    sent.evening !== today &&
    (loggedToday.length === 0 || unrated.length > 0);

  if (eveningDue) {
    if (loggedToday.length === 0) {
      return {
        slot: "evening",
        title: "Nothing logged today",
        body: "What did you end up wearing? Today is the day Felt learns from.",
        tag: "felt-evening",
        url: "/?tab=journal&reminder=evening",
      };
    }
    return { slot: "evening", ...REMINDER_COPY.evening };
  }

  const morningDue =
    prefs.morningOn &&
    morning != null &&
    evening != null &&
    minutes >= morning &&
    minutes < evening &&
    sent.morning !== today &&
    loggedToday.length === 0;

  if (morningDue) {
    return {
      slot: "morning",
      ...REMINDER_COPY.morning,
      body: withWeather(REMINDER_COPY.morning.body, weather, units, today),
    };
  }

  return null;
}

/** The next enabled reminder, as a wall-clock Date in the device's timezone. */
export function nextReminderAt(
  now: Date,
  prefs: ReminderPrefs,
): { slot: ReminderSlot; at: Date } | null {
  if (!prefs.enabled) return null;
  const candidates: { slot: ReminderSlot; at: Date }[] = [];
  for (const [slot, on, time] of [
    ["morning", prefs.morningOn, prefs.morningTime],
    ["evening", prefs.eveningOn, prefs.eveningTime],
  ] as const) {
    const minutes = parseClock(time);
    if (!on || minutes == null) continue;
    for (const dayOffset of [0, 1]) {
      const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset);
      at.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
      if (at.getTime() > now.getTime()) {
        candidates.push({ slot, at });
        break;
      }
    }
  }
  if (candidates.length === 0) return null;
  return candidates.sort((a, b) => a.at.getTime() - b.at.getTime())[0];
}

export function describeReminder(at: Date, now: Date): string {
  const sameDay = localDate(at) === localDate(now);
  const clock = new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" }).format(at);
  const day = new Intl.DateTimeFormat("en", { weekday: "long" }).format(at);
  return sameDay ? `today at ${clock}` : `${day} at ${clock}`;
}
