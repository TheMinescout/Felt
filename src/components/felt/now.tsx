import { useEffect, useState } from "react";
import { defaultWindowAt } from "@/lib/felt/windows";
import type { Period } from "@/lib/felt/types";

export function useClientNow(): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
  }, []);
  return now;
}

/** Ticking clock for anything that depends on the time of day. */
export function useWindowNow(intervalMs = 60_000): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** The window that contains the current local time, else the nearest useful one. */
export function usePeriodNow(): Period {
  const now = useWindowNow();
  return now ? defaultWindowAt(now) : "all-day";
}
