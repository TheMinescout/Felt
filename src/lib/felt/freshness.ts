import { formatShortDay } from "./units.ts";

export type Freshness = {
  /** Short phrase for a caption: "just now", "40 min ago", "yesterday", "from Tuesday". */
  label: string;
  /** Old enough that the advice built on it deserves a caveat (over three hours). */
  stale: boolean;
};

const MINUTE = 60_000;
const STALE_AFTER = 3 * 60 * MINUTE;

/**
 * How old a weather reading is, in the words the app uses elsewhere. The
 * reading is stored, not refetched, so this is the only thing standing between
 * yesterday's sunshine and a screen that looks current.
 */
export function readingAge(observedAt: string | null | undefined, now: Date): Freshness {
  const at = observedAt ? new Date(observedAt) : null;
  if (!at || Number.isNaN(at.getTime())) return { label: "", stale: false };

  const ms = now.getTime() - at.getTime();
  const minutes = Math.round(ms / MINUTE);
  const stale = ms >= STALE_AFTER;

  if (minutes < 0) return { label: "just now", stale: false };
  if (minutes < 2) return { label: "just now", stale };
  if (minutes < 60) return { label: `${minutes} min ago`, stale };

  const days = Math.floor((startOfDay(now) - startOfDay(at)) / 86_400_000);
  if (days === 0) {
    const hours = Math.max(1, Math.round(minutes / 60));
    return { label: `${hours} h ago`, stale };
  }
  if (days === 1) return { label: "yesterday", stale };
  return { label: `from ${formatShortDay(localIso(at))}`, stale };
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function localIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
