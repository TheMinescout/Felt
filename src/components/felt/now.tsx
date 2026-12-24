import { useEffect, useState } from "react";

export function useClientNow(): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
  }, []);
  return now;
}

export function usePeriodNow(): import("@/lib/felt/types").Period {
  const [period, setPeriod] = useState<import("@/lib/felt/types").Period>("all-day");
  useEffect(() => {
    const hour = new Date().getHours();
    if (hour < 11) setPeriod("morning");
    else if (hour < 17) setPeriod("afternoon");
    else setPeriod("evening");
  }, []);
  return period;
}
