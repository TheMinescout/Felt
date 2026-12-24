import type { ReminderSlot } from "@/lib/felt/reminders";

/** The scheduling columns of a stored push subscription. */
export type SubscriptionSchedule = {
  timeZone: string;
  morningOn: boolean;
  morningTime: string;
  eveningOn: boolean;
  eveningTime: string;
  morningSentOn: string | null;
  eveningSentOn: string | null;
};

export type PushMessage = {
  slot: ReminderSlot;
  title: string;
  body: string;
  tag: string;
  url: string;
  action: string;
};

const MESSAGES: Record<ReminderSlot, PushMessage> = {
  morning: {
    slot: "morning",
    title: "What are you wearing?",
    body: "Log today's outfit while it is still fresh. It only takes a moment.",
    tag: "felt-morning",
    url: "/?tab=today&reminder=morning",
    action: "Log it",
  },
  evening: {
    slot: "evening",
    title: "How did it feel?",
    body: "Say whether today's outfit was right. Tomorrow's suggestion gets sharper.",
    tag: "felt-evening",
    url: "/?tab=journal&reminder=evening",
    action: "Rate it",
  },
};

export const messageFor = (slot: ReminderSlot): PushMessage => MESSAGES[slot];

/**
 * Local wall clock in `timeZone`, as a date key plus minutes after midnight.
 * Null for an unknown zone, which is a bad row rather than a reason to guess.
 */
export function localClock(
  timeZone: string,
  now: Date,
): { date: string; minutes: number } | null {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now);
    const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
    const year = get("year");
    const month = get("month");
    const day = get("day");
    const hour = Number(get("hour"));
    const minute = Number(get("minute"));
    if (!year || Number.isNaN(hour) || Number.isNaN(minute)) return null;
    return { date: `${year}-${month}-${day}`, minutes: hour * 60 + minute };
  } catch {
    return null;
  }
}

const clockMinutes = (value: string): number | null => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours > 23 || minutes > 59 ? null : hours * 60 + minutes;
};

/**
 * Which slot the cron owes this subscription right now.
 *
 * The server cannot see the journal, so unlike the in-app scheduler this fires
 * on schedule alone — the client is what knows a day is already logged or rated.
 * Each slot is bounded to `graceMinutes` after its time: a cron that missed the
 * evening must not deliver "how did it feel?" at two in the morning.
 */
export function dueReminder(
  sub: SubscriptionSchedule,
  now: Date,
  graceMinutes = 180,
): ReminderSlot | null {
  const clock = localClock(sub.timeZone, now);
  if (!clock) return null;
  const morning = clockMinutes(sub.morningTime);
  const evening = clockMinutes(sub.eveningTime);

  if (
    sub.eveningOn &&
    evening != null &&
    clock.minutes >= evening &&
    clock.minutes - evening <= graceMinutes &&
    sub.eveningSentOn !== clock.date
  ) {
    return "evening";
  }

  if (
    sub.morningOn &&
    morning != null &&
    evening != null &&
    clock.minutes >= morning &&
    clock.minutes < evening &&
    clock.minutes - morning <= graceMinutes &&
    sub.morningSentOn !== clock.date
  ) {
    return "morning";
  }

  return null;
}
