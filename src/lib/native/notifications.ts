import { LocalNotifications } from "@capacitor/local-notifications";
import { parseClock, REMINDER_COPY, type ReminderPrefs, type ReminderSlot } from "@/lib/felt/reminders";
import { isNativeApp } from "./platform";

export type NativePermission = "granted" | "denied" | "default" | "unsupported";

/** Stable ids so rescheduling replaces the previous alarms instead of piling up. */
const SLOT_IDS: Record<ReminderSlot, number> = { morning: 4101, evening: 4102 };
const TEST_ID = 4103;
const CHANNEL_ID = "felt-reminders";

const copyFor = (slot: ReminderSlot) => REMINDER_COPY[slot];

export async function nativePermission(): Promise<NativePermission> {
  if (!isNativeApp()) return "unsupported";
  const { display } = await LocalNotifications.checkPermissions();
  if (display === "granted") return "granted";
  return display === "denied" ? "denied" : "default";
}

export async function requestNativePermission(): Promise<NativePermission> {
  if (!isNativeApp()) return "unsupported";
  const { display } = await LocalNotifications.requestPermissions();
  if (display === "granted") return "granted";
  return display === "denied" ? "denied" : "default";
}

async function ensureChannel(): Promise<void> {
  await LocalNotifications.createChannel({
    id: CHANNEL_ID,
    name: "Reminders",
    description: "The morning and evening nudge",
    importance: 4,
    visibility: 1,
    vibration: true,
  }).catch(() => undefined);
}

/**
 * Replace both daily alarms with the current preferences.
 *
 * The system delivers these even when Felt is closed, which is what the web
 * build needs a push server for: same two nudges, no account, no cron.
 */
export async function syncNativeSchedule(prefs: ReminderPrefs): Promise<void> {
  if (!isNativeApp()) return;
  await LocalNotifications.cancel({
    notifications: [{ id: SLOT_IDS.morning }, { id: SLOT_IDS.evening }],
  }).catch(() => undefined);
  if (!prefs.enabled) return;
  if ((await nativePermission()) !== "granted") return;

  await ensureChannel();
  const notifications = (["morning", "evening"] as const).flatMap((slot) => {
    const on = slot === "morning" ? prefs.morningOn : prefs.eveningOn;
    const minutes = parseClock(slot === "morning" ? prefs.morningTime : prefs.eveningTime);
    if (!on || minutes == null) return [];
    const copy = copyFor(slot);
    return [
      {
        id: SLOT_IDS[slot],
        title: copy.title,
        body: copy.body,
        channelId: CHANNEL_ID,
        smallIcon: "ic_stat_felt",
        iconColor: "#a9c7a0",
        extra: { tab: copy.tab, slot },
        schedule: {
          on: { hour: Math.floor(minutes / 60), minute: minutes % 60 },
          repeats: true,
          allowWhileIdle: true,
        },
      },
    ];
  });

  if (notifications.length > 0) {
    await LocalNotifications.schedule({ notifications });
  }
}

/** A real notification, a second from now, so the user can see and feel it. */
export async function showNativeNow(
  title: string,
  body: string,
  extra: Record<string, string> = {},
): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!isNativeApp()) return { ok: false, reason: "Not running in the app." };
  if ((await nativePermission()) !== "granted") {
    return { ok: false, reason: "Android is blocking notifications for Felt." };
  }
  await ensureChannel();
  try {
    await LocalNotifications.schedule({
      notifications: [
        {
          id: TEST_ID,
          title,
          body,
          channelId: CHANNEL_ID,
          smallIcon: "ic_stat_felt",
          iconColor: "#a9c7a0",
          extra,
          schedule: { at: new Date(Date.now() + 1_000), allowWhileIdle: true },
        },
      ],
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : "Android refused the notification.",
    };
  }
}

/** The tab a notification is about, from its payload. */
export type NotificationTap = { tab: "today" | "journal" | null };

export async function onNotificationTap(handler: (tap: NotificationTap) => void): Promise<() => void> {
  if (!isNativeApp()) return () => undefined;
  const handle = await LocalNotifications.addListener(
    "localNotificationActionPerformed",
    (event) => {
      const extra = (event.notification.extra ?? {}) as { tab?: string };
      handler({ tab: extra.tab === "journal" ? "journal" : extra.tab === "today" ? "today" : null });
    },
  );
  return () => void handle.remove();
}
