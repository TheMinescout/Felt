import { localClock, dueReminder, messageFor } from "./schedule.ts";
import type { StoredSubscription } from "./store.server.ts";

export type PushClient = {
  sendNotification: (
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload: string,
    options?: { TTL?: number; urgency?: string },
  ) => Promise<unknown>;
};

/** Everything the tick touches outside its own logic; injected so it can be tested. */
export type TickDeps = {
  client: () => Promise<PushClient>;
  list: () => Promise<StoredSubscription[]>;
  markSent: (endpoint: string, slot: "morning" | "evening", localDate: string) => Promise<void>;
  remove: (endpoint: string) => Promise<void>;
};

export type TickResult = {
  checked: number;
  sent: { slot: "morning" | "evening"; endpoint: string }[];
  removed: number;
  failed: { endpoint: string; reason: string }[];
};

async function defaultDeps(): Promise<TickDeps> {
  const [store, push] = await Promise.all([
    import("./store.server.ts"),
    import("./webpush.server.ts"),
  ]);
  return {
    client: async () => (await push.webPush()) as unknown as PushClient,
    list: store.listSubscriptions,
    markSent: store.markSent,
    remove: store.removeSubscription,
  };
}

/** The browser's push endpoint is gone (uninstalled, permission revoked). */
function isGone(err: unknown): boolean {
  const status = (err as { statusCode?: number }).statusCode;
  return status === 404 || status === 410;
}

/**
 * One cron pass: send every reminder that is due right now, then record it.
 *
 * Marks are written only after the push service accepts the message, so a
 * transient failure retries on the next pass instead of dropping the day.
 */
export async function runPushTick(
  now = new Date(),
  deps?: Partial<TickDeps>,
): Promise<TickResult> {
  // The real store and push client are only loaded for the dependency that is
  // actually missing, so a caller with its own store never touches the database.
  let fallback: TickDeps | null = null;
  const impl = async <K extends keyof TickDeps>(key: K): Promise<TickDeps[K]> => {
    const injected = deps?.[key];
    if (injected) return injected as TickDeps[K];
    fallback ??= await defaultDeps();
    return fallback[key];
  };

  const result: TickResult = { checked: 0, sent: [], removed: 0, failed: [] };

  const list = await impl("list");
  const subscriptions = await list();
  result.checked = subscriptions.length;
  if (subscriptions.length === 0) return result;

  const client = await (await impl("client"))();
  const markSent = await impl("markSent");
  const remove = await impl("remove");

  for (const sub of subscriptions) {
    const slot = dueReminder(sub, now);
    const clock = localClock(sub.timeZone, now);
    if (!slot || !clock) continue;

    try {
      await client.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(messageFor(slot)),
        { TTL: 60 * 60 * 6, urgency: slot === "morning" ? "normal" : "low" },
      );
      await markSent(sub.endpoint, slot, clock.date);
      result.sent.push({ slot, endpoint: sub.endpoint });
    } catch (err) {
      if (isGone(err)) {
        await remove(sub.endpoint);
        result.removed += 1;
        continue;
      }
      result.failed.push({
        endpoint: sub.endpoint,
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return result;
}
