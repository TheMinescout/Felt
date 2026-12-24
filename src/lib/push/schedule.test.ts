import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { dueReminder, localClock, messageFor, type SubscriptionSchedule } from "./schedule.ts";

const schedule = (over: Partial<SubscriptionSchedule> = {}): SubscriptionSchedule => ({
  timeZone: "America/New_York",
  morningOn: true,
  morningTime: "07:30",
  eveningOn: true,
  eveningTime: "21:00",
  morningSentOn: null,
  eveningSentOn: null,
  ...over,
});

/** 2026-12-24T12:00:00Z — 07:00 in New York (EST, UTC-5). */
const utc = (iso: string) => new Date(iso);

describe("localClock", () => {
  it("reads the wall clock of the subscription's zone", () => {
    assert.deepEqual(localClock("America/New_York", utc("2026-12-24T12:00:00Z")), {
      date: "2026-12-24",
      minutes: 7 * 60,
    });
    assert.deepEqual(localClock("Asia/Tokyo", utc("2026-12-24T12:00:00Z")), {
      date: "2026-12-24",
      minutes: 21 * 60,
    });
  });

  it("uses the local date, not the UTC one, around midnight", () => {
    assert.deepEqual(localClock("America/New_York", utc("2026-12-25T02:00:00Z")), {
      date: "2026-12-24",
      minutes: 21 * 60,
    });
  });

  it("returns null for an unknown zone", () => {
    assert.equal(localClock("Mars/Olympus_Mons", utc("2026-12-24T12:00:00Z")), null);
  });
});

describe("dueReminder", () => {
  it("sends the morning reminder once the time arrives", () => {
    assert.equal(dueReminder(schedule(), utc("2026-12-24T12:30:00Z")), "morning");
  });

  it("waits for the morning time", () => {
    assert.equal(dueReminder(schedule(), utc("2026-12-24T12:00:00Z")), null);
  });

  it("does not send a morning reminder in the afternoon", () => {
    assert.equal(dueReminder(schedule(), utc("2026-12-24T18:00:00Z")), null);
  });

  it("sends the evening reminder in the evening", () => {
    assert.equal(dueReminder(schedule(), utc("2026-12-25T02:05:00Z")), "evening");
  });

  it("never sends an evening reminder in the small hours when the cron missed it", () => {
    // 03:00 next day in New York — three hours past the window.
    assert.equal(dueReminder(schedule(), utc("2026-12-25T08:00:00Z")), null);
  });

  it("honours the grace window boundary", () => {
    // 23:59 local = 179 minutes after 21:00.
    assert.equal(dueReminder(schedule(), utc("2026-12-25T04:59:00Z")), "evening");
    // 00:01 local the next day = 181 minutes after: outside the window, and the
    // local date has rolled over anyway.
    assert.equal(dueReminder(schedule(), utc("2026-12-25T05:01:00Z")), null);
  });

  it("is idempotent for the local date it already sent on", () => {
    assert.equal(dueReminder(schedule({ morningSentOn: "2026-12-24" }), utc("2026-12-24T12:30:00Z")), null);
    assert.equal(
      dueReminder(schedule({ eveningSentOn: "2026-12-24" }), utc("2026-12-25T02:05:00Z")),
      null,
    );
  });

  it("sends again the next local day", () => {
    const next = schedule({ morningSentOn: "2026-12-23" });
    assert.equal(dueReminder(next, utc("2026-12-24T12:30:00Z")), "morning");
  });

  it("prefers the evening when both slots are somehow owed", () => {
    const both = schedule({ morningSentOn: null, eveningSentOn: null });
    assert.equal(dueReminder(both, utc("2026-12-25T02:05:00Z")), "evening");
  });

  it("respects the per-slot switches", () => {
    assert.equal(dueReminder(schedule({ morningOn: false }), utc("2026-12-24T12:30:00Z")), null);
    assert.equal(dueReminder(schedule({ eveningOn: false }), utc("2026-12-25T02:05:00Z")), null);
  });

  it("tracks a device in another timezone", () => {
    const tokyo = schedule({ timeZone: "Asia/Tokyo" });
    // 07:00 in Tokyo is 22:00 UTC the day before — still the morning there.
    assert.equal(dueReminder(tokyo, utc("2026-12-24T22:30:00Z")), "morning");
  });

  it("ignores a subscription with an unusable zone", () => {
    assert.equal(dueReminder(schedule({ timeZone: "Nowhere" }), utc("2026-12-24T12:30:00Z")), null);
  });
});

describe("messageFor", () => {
  it("deep links each slot to the section it is about", () => {
    assert.equal(messageFor("morning").url, "/?tab=today&reminder=morning");
    assert.equal(messageFor("evening").url, "/?tab=journal&reminder=evening");
    assert.ok(messageFor("morning").title.length > 0);
    assert.ok(messageFor("evening").body.length > 0);
  });
});
