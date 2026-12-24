import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { runPushTick, type PushClient, type TickDeps } from "./deliver.server.ts";
import type { StoredSubscription } from "./store.server.ts";

const sub = (over: Partial<StoredSubscription> = {}): StoredSubscription => ({
  endpoint: "https://push.example/abc",
  p256dh: "key",
  auth: "secret",
  timeZone: "America/New_York",
  morningOn: true,
  morningTime: "07:30",
  eveningOn: true,
  eveningTime: "21:00",
  morningSentOn: null,
  eveningSentOn: null,
  ...over,
});

type Sent = { endpoint: string; payload: string; options?: { urgency?: string } };

function harness(subs: StoredSubscription[], behaviour?: () => Promise<unknown>) {
  const sent: Sent[] = [];
  const marks: { endpoint: string; slot: string; date: string }[] = [];
  const removed: string[] = [];
  const client: PushClient = {
    sendNotification: async (subscription, payload, options) => {
      if (behaviour) await behaviour();
      sent.push({ endpoint: subscription.endpoint, payload, options });
      return {};
    },
  };
  const deps: TickDeps = {
    client: async () => client,
    list: async () => subs,
    markSent: async (endpoint, slot, date) => {
      marks.push({ endpoint, slot, date });
    },
    remove: async (endpoint) => {
      removed.push(endpoint);
    },
  };
  return { deps, sent, marks, removed };
}

/** 12:30 UTC = 07:30 in New York. */
const morning = new Date("2026-12-24T12:30:00Z");
/** 02:05 UTC the next day = 21:05 in New York. */
const evening = new Date("2026-12-25T02:05:00Z");

describe("runPushTick", () => {
  it("sends the morning reminder and records the local date", async () => {
    const h = harness([sub()]);
    const result = await runPushTick(morning, h.deps);

    assert.equal(result.checked, 1);
    assert.deepEqual(result.sent, [{ slot: "morning", endpoint: "https://push.example/abc" }]);
    assert.deepEqual(h.marks, [
      { endpoint: "https://push.example/abc", slot: "morning", date: "2026-12-24" },
    ]);

    const payload = JSON.parse(h.sent[0].payload) as { title: string; url: string };
    assert.match(payload.title, /wearing/i);
    assert.equal(payload.url, "/?tab=today&reminder=morning");
    assert.equal(h.sent[0].options?.urgency, "normal");
  });

  it("sends the evening reminder with low urgency", async () => {
    const h = harness([sub()]);
    const result = await runPushTick(evening, h.deps);

    assert.equal(result.sent[0]?.slot, "evening");
    assert.equal(h.sent[0].options?.urgency, "low");
    const payload = JSON.parse(h.sent[0].payload) as { title: string; url: string };
    assert.match(payload.title, /feel/i);
    assert.equal(payload.url, "/?tab=journal&reminder=evening");
  });

  it("does not resend a slot already recorded for that local date", async () => {
    const h = harness([sub({ morningSentOn: "2026-12-24" })]);
    const result = await runPushTick(morning, h.deps);
    assert.equal(result.sent.length, 0);
    assert.equal(h.sent.length, 0);
  });

  it("skips subscriptions with nothing due", async () => {
    const h = harness([sub()]);
    const result = await runPushTick(new Date("2026-12-24T18:00:00Z"), h.deps);
    assert.deepEqual(result.sent, []);
    assert.equal(h.sent.length, 0);
  });

  it("drops a subscription the push service says is gone", async () => {
    const h = harness([sub()], async () => {
      throw Object.assign(new Error("Gone"), { statusCode: 410 });
    });
    const result = await runPushTick(morning, h.deps);
    assert.equal(result.removed, 1);
    assert.deepEqual(h.removed, ["https://push.example/abc"]);
    assert.deepEqual(result.failed, []);
    assert.deepEqual(h.marks, [], "a gone endpoint is removed, not marked sent");
  });

  it("keeps the row and retries after a transient failure", async () => {
    const h = harness([sub()], async () => {
      throw Object.assign(new Error("Service unavailable"), { statusCode: 503 });
    });
    const result = await runPushTick(morning, h.deps);
    assert.equal(result.removed, 0);
    assert.deepEqual(result.failed, [
      { endpoint: "https://push.example/abc", reason: "Service unavailable" },
    ]);
    assert.deepEqual(h.marks, [], "nothing is marked sent until the push service accepts it");
  });

  it("keeps going when one device fails", async () => {
    let calls = 0;
    const h = harness([sub(), sub({ endpoint: "https://push.example/def" })], async () => {
      calls += 1;
      if (calls === 1) throw new Error("boom");
    });
    const result = await runPushTick(morning, h.deps);
    assert.equal(result.checked, 2);
    assert.equal(result.failed.length, 1);
    assert.deepEqual(result.sent, [{ slot: "morning", endpoint: "https://push.example/def" }]);
  });

  it("does nothing with no subscriptions", async () => {
    const h = harness([]);
    const result = await runPushTick(morning, h.deps);
    assert.deepEqual(result, { checked: 0, sent: [], removed: 0, failed: [] });
  });
});
