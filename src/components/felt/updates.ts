import { useEffect, useRef } from "react";
import { APP_VERSION } from "@/lib/app-version";
import { useFelt } from "@/lib/felt/store";
import { checkForUpdate } from "@/lib/updates/check";
import { shouldCheckForUpdate, type UpdateCheck } from "@/lib/updates/version";

/**
 * The installed app compares itself with `public/version.json` in the GitHub
 * repository. Nothing is installed silently: a newer version only produces a
 * prompt that links to the downloadable APK.
 */
export async function runUpdateCheck(): Promise<UpdateCheck> {
  const check = await checkForUpdate({ installed: APP_VERSION });
  useFelt.getState().recordUpdateCheck({
    outcome: check.outcome,
    latest: check.latest,
    at: new Date().toISOString(),
  });
  return check;
}

/** Runs once per launch, and only if the last check is old enough. */
export function useUpdateCheck(ready: boolean): void {
  const ran = useRef(false);
  useEffect(() => {
    if (!ready || ran.current) return;
    ran.current = true;
    const { lastCheckedAt } = useFelt.getState().updates;
    if (!shouldCheckForUpdate(lastCheckedAt, new Date())) return;
    void runUpdateCheck();
  }, [ready]);
}
