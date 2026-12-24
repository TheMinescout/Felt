import type { ReminderPrefs } from "@/lib/felt/reminders";
import {
  dropReminderSubscription,
  getPushConfig,
  saveReminderSubscription,
  type BrowserSubscription,
} from "./api";

export type PushState =
  | "unsupported"
  | "needs-install"
  | "blocked"
  | "off"
  | "on"
  | "server-missing";

export const isBrowser = () => typeof window !== "undefined" && typeof navigator !== "undefined";

export function isInstalled(): boolean {
  if (!isBrowser()) return false;
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return Boolean(standalone || iosStandalone);
}

export function isIos(): boolean {
  if (!isBrowser()) return false;
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

function swUrl(): string {
  // Relative to the served base so a preview proxy that mounts the app under a
  // path prefix still resolves the worker next to the page.
  const base = new URL(".", window.location.href);
  return new URL("sw.js", base).href;
}

export async function ensureRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!isBrowser() || !("serviceWorker" in navigator)) return null;
  try {
    const registration =
      (await navigator.serviceWorker.getRegistration()) ??
      (await navigator.serviceWorker.register(swUrl(), {
        scope: new URL(".", swUrl()).pathname,
      }));
    // `showNotification` needs an active worker; a just-registered one is still
    // installing, so wait for activation before handing it back.
    if (!registration.active) {
      await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((resolve) => setTimeout(resolve, 3_000)),
      ]);
    }
    return registration;
  } catch {
    return null;
  }
}

export function notificationPermission(): NotificationPermission | "unsupported" {
  if (!isBrowser() || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

/** iOS answers push only for a home-screen app, so install comes first there. */
export function pushAvailability(): "ok" | "unsupported" | "needs-install" {
  if (!isBrowser()) return "unsupported";
  if (isIos() && !isInstalled()) return "needs-install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return "unsupported";
  }
  return "ok";
}

export async function currentSubscription(): Promise<BrowserSubscription | null> {
  const registration = await navigator.serviceWorker?.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return null;
  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return null;
  return { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } };
}

function urlBase64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/**
 * Chrome can leave the promise pending when no one answers the prompt (headless,
 * kiosk, an embedded webview). Give up rather than leave the button spinning.
 */
async function requestPermission(): Promise<NotificationPermission> {
  if (Notification.permission === "granted") return "granted";
  const answer = await Promise.race([
    Notification.requestPermission(),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 20_000)),
  ]);
  return answer ?? "denied";
}

export type EnableResult =
  | { ok: true; subscription: BrowserSubscription }
  | { ok: false; state: PushState; reason?: string };

/**
 * Ask for permission, subscribe, and register the schedule with the server.
 * Permission must be requested from a user gesture — every caller is a button.
 */
export async function enablePush(
  prefs: ReminderPrefs,
  timeZone: string,
): Promise<EnableResult> {
  const availability = pushAvailability();
  if (availability !== "ok") return { ok: false, state: availability };

  const permission = await requestPermission();
  if (permission !== "granted") return { ok: false, state: "blocked" };

  const registration = await ensureRegistration();
  if (!registration) return { ok: false, state: "unsupported", reason: "No service worker." };

  const config = await getPushConfig();
  if (!config.enabled) return { ok: false, state: "server-missing", reason: config.reason };

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    try {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToBytes(config.publicKey),
      });
    } catch (err) {
      // No push service (headless browsers, some embedded webviews), or the
      // browser refused the key. Reminders still work while Felt is open.
      return {
        ok: false,
        state: "unsupported",
        reason: err instanceof Error ? err.message : "This browser refused a push subscription.",
      };
    }
  }

  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    return { ok: false, state: "unsupported", reason: "The browser returned no subscription keys." };
  }
  const payload: BrowserSubscription = {
    endpoint: json.endpoint,
    keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
  };
  await saveReminderSubscription({ data: { subscription: payload, prefs, timeZone } });
  return { ok: true, subscription: payload };
}

/** Push the current times to the server so the cron and this device agree. */
export async function syncSchedule(prefs: ReminderPrefs, timeZone: string): Promise<void> {
  if (!prefs.enabled || notificationPermission() !== "granted") return;
  const subscription = await currentSubscription();
  if (!subscription) return;
  await saveReminderSubscription({ data: { subscription, prefs, timeZone } });
}

export async function disablePush(): Promise<void> {
  const registration = await navigator.serviceWorker?.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  const endpoint = subscription.endpoint;
  await subscription.unsubscribe().catch(() => false);
  await dropReminderSubscription({ data: { endpoint } }).catch(() => undefined);
}

export type NotifyResult = { ok: true } | { ok: false; reason: string };

/** A real system notification, shown locally — no server, no push, no waiting. */
export async function showLocalNotification(
  title: string,
  options: NotificationOptions & { url?: string } = {},
): Promise<NotifyResult> {
  if (notificationPermission() !== "granted") {
    return { ok: false, reason: "This browser has not allowed notifications for Felt." };
  }
  const registration = await ensureRegistration();
  if (!registration) {
    return { ok: false, reason: "The service worker is not available on this page." };
  }
  const { url, ...rest } = options;
  try {
    await registration.showNotification(title, {
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      ...rest,
      data: { url: url ?? "/" },
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      reason:
        err instanceof Error
          ? `This browser refused the notification: ${err.message}`
          : "This browser refused the notification.",
    };
  }
}

export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}
