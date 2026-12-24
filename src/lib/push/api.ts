import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import type { ReminderPrefs } from "@/lib/felt/reminders";

export type PushConfig = { enabled: true; publicKey: string } | { enabled: false; reason: string };

export type BrowserSubscription = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

export type SubscriptionPayload = {
  subscription: BrowserSubscription;
  prefs: ReminderPrefs;
  timeZone: string;
};

const isClock = (value: unknown): value is string =>
  typeof value === "string" && /^([01]?\d|2[0-3]):[0-5]\d$/.test(value.trim());

function validTimeZone(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return value;
  } catch {
    return "UTC";
  }
}

/** The subscription's VAPID public key, or why push cannot work here. */
export const getPushConfig = createServerFn({ method: "GET" }).handler(
  async (): Promise<PushConfig> => {
    try {
      const { getVapid } = await import("./vapid.server.ts");
      const { publicKey } = await getVapid();
      return { enabled: true, publicKey };
    } catch (err) {
      return {
        enabled: false,
        reason: err instanceof Error ? err.message : "Push is not configured.",
      };
    }
  },
);

/**
 * Store or refresh this device's subscription. Public endpoint: everything here
 * is validated, because anyone can reach it and the row drives outbound pushes.
 */
export const saveReminderSubscription = createServerFn({ method: "POST" })
  .validator((data: SubscriptionPayload) => {
    const subscription = data?.subscription;
    if (!subscription || typeof subscription.endpoint !== "string") {
      throw new Error("Missing push subscription.");
    }
    const endpoint = subscription.endpoint.trim();
    if (!endpoint.startsWith("https://") || endpoint.length > 2048) {
      throw new Error("Push endpoint must be an https URL.");
    }
    const p256dh = subscription.keys?.p256dh;
    const auth = subscription.keys?.auth;
    if (typeof p256dh !== "string" || typeof auth !== "string" || !p256dh || !auth) {
      throw new Error("Push subscription keys are incomplete.");
    }
    const prefs = data.prefs ?? {};
    return {
      endpoint,
      p256dh: p256dh.slice(0, 512),
      auth: auth.slice(0, 512),
      timeZone: validTimeZone(data.timeZone),
      morningOn: Boolean(prefs.morningOn),
      morningTime: isClock(prefs.morningTime) ? prefs.morningTime.trim() : "07:30",
      eveningOn: Boolean(prefs.eveningOn),
      eveningTime: isClock(prefs.eveningTime) ? prefs.eveningTime.trim() : "21:00",
    };
  })
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const { saveSubscription } = await import("./store.server.ts");
    const userAgent = getRequestHeader("user-agent") ?? null;
    await saveSubscription({ ...data, userAgent: userAgent?.slice(0, 300) ?? null });
    return { ok: true };
  });

/** Forget this device — used when reminders are switched off or permission is lost. */
export const dropReminderSubscription = createServerFn({ method: "POST" })
  .validator((data: { endpoint: string }) => {
    if (typeof data?.endpoint !== "string" || !data.endpoint.startsWith("https://")) {
      throw new Error("Missing push endpoint.");
    }
    return { endpoint: data.endpoint };
  })
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const { removeSubscription } = await import("./store.server.ts");
    await removeSubscription(data.endpoint);
    return { ok: true };
  });

export type ReminderState = { morningSentOn: string | null; eveningSentOn: string | null };

/**
 * Whether the cron already delivered today's slot for this device — the app asks
 * before firing its own notification so a push and an open tab never both buzz.
 */
export const getReminderState = createServerFn({ method: "POST" })
  .validator((data: { endpoint: string }) => {
    if (typeof data?.endpoint !== "string" || !data.endpoint.startsWith("https://")) {
      throw new Error("Missing push endpoint.");
    }
    return { endpoint: data.endpoint };
  })
  .handler(async ({ data }): Promise<ReminderState> => {
    const { findSubscription } = await import("./store.server.ts");
    const row = await findSubscription(data.endpoint);
    return {
      morningSentOn: row?.morningSentOn ?? null,
      eveningSentOn: row?.eveningSentOn ?? null,
    };
  });
