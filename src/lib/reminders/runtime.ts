import { useEffect } from "react";
import type { ReminderPrefs } from "@/lib/felt/reminders";
import { useFelt } from "@/lib/felt/store";
import {
  nativePermission,
  requestNativePermission,
  showNativeNow,
  syncNativeSchedule,
} from "@/lib/native/notifications";
import { isNativeApp } from "@/lib/native/platform";
import {
  disablePush,
  enablePush,
  notificationPermission,
  pushAvailability,
  showLocalNotification,
  syncSchedule,
} from "@/lib/push/client";

/**
 * One reminder API for both builds.
 *
 * Installed app: Android's own alarms, scheduled on the device, so a reminder
 * arrives with no server, no account and no battery-hungry background page.
 * Browser: Web Push plus an in-tab timer (see `lib/push`). The settings screen
 * and the app should not care which one is underneath.
 */
export type ReminderPermission = "granted" | "denied" | "default" | "unsupported";

export type ReminderSetupResult =
  | { ok: true }
  | {
      ok: false;
      state: "blocked" | "unsupported" | "needs-install" | "server-missing";
      reason?: string;
    };

export const remindersAreNative = isNativeApp();

/**
 * Android owns the alarms once they are scheduled, but a reinstall, a cleared
 * app or a restored backup leaves them missing. Reconcile on launch so the
 * stored times are the times that will ring.
 */
export function useNativeReminderReconcile(): void {
  const enabled = useFelt((s) => s.reminders.enabled);
  useEffect(() => {
    if (!enabled || !isNativeApp()) return;
    void syncNativeSchedule(useFelt.getState().reminders).catch(() => undefined);
  }, [enabled]);
}

/** Whether notifications can work here at all, before asking for permission. */
export function remindersAvailable(): boolean {
  if (isNativeApp()) return true;
  return pushAvailability() === "ok";
}

export async function reminderPermission(): Promise<ReminderPermission> {
  if (isNativeApp()) return nativePermission();
  return notificationPermission();
}

/** Every caller is a user gesture: browsers only show the prompt from one. */
export async function enableReminders(
  prefs: ReminderPrefs,
  timeZone: string,
): Promise<ReminderSetupResult> {
  if (isNativeApp()) {
    const permission = await requestNativePermission();
    if (permission === "granted") {
      await syncNativeSchedule({ ...prefs, enabled: true });
      return { ok: true };
    }
    return {
      ok: false,
      state: permission === "denied" ? "blocked" : "unsupported",
      reason:
        permission === "denied"
          ? "Android is blocking notifications for Felt. Allow them in the system settings, then try again."
          : "Android did not grant notification permission.",
    };
  }

  const result = await enablePush(prefs, timeZone);
  if (result.ok) return { ok: true };
  const state = result.state === "on" || result.state === "off" ? "unsupported" : result.state;
  return { ok: false, state, reason: result.reason };
}

export async function disableReminders(): Promise<void> {
  if (isNativeApp()) {
    await syncNativeSchedule({
      enabled: false,
      morningOn: false,
      morningTime: "07:30",
      eveningOn: false,
      eveningTime: "21:00",
    });
    return;
  }
  await disablePush().catch(() => undefined);
}

/** Keep the device and (on the web) the server agreeing on the times. */
export async function syncReminders(prefs: ReminderPrefs, timeZone: string): Promise<void> {
  if (isNativeApp()) {
    await syncNativeSchedule(prefs);
    return;
  }
  await syncSchedule(prefs, timeZone).catch(() => undefined);
}

export async function sendTestReminder(): Promise<{ ok: boolean; reason?: string }> {
  if (isNativeApp()) {
    return showNativeNow("Felt", "Reminders look like this. Twice a day, nothing more.", {
      tab: "today",
    });
  }
  const result = await showLocalNotification("Felt", {
    body: "Reminders look like this. Twice a day, nothing more.",
    tag: "felt-test",
    url: "/?tab=today",
  });
  return result.ok ? { ok: true } : { ok: false, reason: result.reason };
}
