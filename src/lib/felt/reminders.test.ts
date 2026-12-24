import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_REMINDERS,
  parseClock,
  reminderFor,
  nextReminderAt,
  type ReminderPrefs,
} from "./reminders.ts";
import type { Outing, Weather } from "./types.ts";

const prefs = (over: Partial<ReminderPrefs> = {}): ReminderPrefs => ({
  ...DEFAULT_REMINDERS,
  enabled: true,
  ...over,
});

const at = (hours: number, minutes = 0) => new Date(2026, 11, 24, hours, minutes);

const outing = (over: Partial<Outing> = {}): Pick<Outing, "date" | "comfort"> => ({
  date: "2026-12-24",
  comfort: null,
  ...over,
});

const weather = (tempC: number): Weather => ({
  source: "city",
  place: "Orlando",
  observedAt: new Date(2026, 11, 24, 8, 0).toISOString(),
  tempC,
  feelsC: tempC,
  humidity: 60,
  windKmh: 19,
  gustKmh: 26,
  windDeg: 180,
  uv: 3,
  uvMax: 4,
  precipMm: null,
  precipChance: null,
  cloud: 40,
  dewC: tempC - 6,
  pressureHpa: 1012,
  tempMinC: tempC - 4,
  tempMaxC: tempC + 4,
  code: 2,
  condition: "Partly cloudy",
});

describe("parseClock", () => {
  it("reads HH:MM", () => {
    assert.equal(parseClock("07:30"), 450);
    assert.equal(parseClock("21:05"), 1265);
    assert.equal(parseClock(" 6:00 "), 360);
  });

  it("rejects nonsense", () => {
    assert.equal(parseClock("2400"), null);
    assert.equal(parseClock("7"), null);
    assert.equal(parseClock("24:00"), null);
    assert.equal(parseClock("7:60"), null);
  });
});

describe("reminderFor", () => {
  it("says nothing before the morning time", () => {
    assert.equal(reminderFor({ now: at(7), prefs: prefs(), outings: [] }), null);
  });

  it("asks what you're wearing once the morning window opens", () => {
    const message = reminderFor({ now: at(7, 31), prefs: prefs(), outings: [] });
    assert.equal(message?.slot, "morning");
    assert.match(message?.body ?? "", /Log today's outfit/);
    assert.equal(message?.url, "/?tab=today&reminder=morning");
  });

  it("adds today's air when the reading is from today", () => {
    const message = reminderFor({
      now: at(8),
      prefs: prefs(),
      outings: [],
      weather: weather(8.9),
      units: "imperial",
    });
    assert.match(message?.body ?? "", /Right now: 48° and 12 mph\./);
  });

  it("stays quiet in the morning once an outfit is logged", () => {
    assert.equal(reminderFor({ now: at(8), prefs: prefs(), outings: [outing()] }), null);
  });

  it("asks how it felt in the evening when an outfit is unrated", () => {
    const message = reminderFor({ now: at(21, 5), prefs: prefs(), outings: [outing()] });
    assert.equal(message?.slot, "evening");
    assert.equal(message?.title, "How did it feel?");
    assert.equal(message?.url, "/?tab=journal&reminder=evening");
  });

  it("nudges an empty log in the evening", () => {
    const message = reminderFor({ now: at(22), prefs: prefs(), outings: [] });
    assert.equal(message?.slot, "evening");
    assert.equal(message?.title, "Nothing logged today");
  });

  it("stays quiet once the day is rated", () => {
    assert.equal(
      reminderFor({ now: at(22), prefs: prefs(), outings: [outing({ comfort: "right" })] }),
      null,
    );
  });

  it("does not re-fire a slot already sent today", () => {
    assert.equal(
      reminderFor({
        now: at(8),
        prefs: prefs(),
        outings: [],
        sent: { morning: "2026-12-24" },
      }),
      null,
    );
    assert.equal(
      reminderFor({
        now: at(21, 30),
        prefs: prefs(),
        outings: [outing()],
        sent: { evening: "2026-12-24" },
      }),
      null,
    );
  });

  it("still fires when the last send was yesterday", () => {
    const message = reminderFor({
      now: at(8),
      prefs: prefs(),
      outings: [],
      sent: { morning: "2026-12-23" },
    });
    assert.equal(message?.slot, "morning");
  });

  it("respects the master switch and per-slot switches", () => {
    assert.equal(reminderFor({ now: at(8), prefs: prefs({ enabled: false }), outings: [] }), null);
    assert.equal(reminderFor({ now: at(8), prefs: prefs({ morningOn: false }), outings: [] }), null);
    assert.equal(
      reminderFor({ now: at(22), prefs: prefs({ eveningOn: false }), outings: [outing()] }),
      null,
    );
  });

  it("honours custom times", () => {
    const late = prefs({ morningTime: "11:00", eveningTime: "23:00" });
    assert.equal(reminderFor({ now: at(10, 30), prefs: late, outings: [] }), null);
    assert.equal(reminderFor({ now: at(11, 1), prefs: late, outings: [] })?.slot, "morning");
  });

  it("ignores outings from other days", () => {
    const message = reminderFor({
      now: at(8),
      prefs: prefs(),
      outings: [outing({ date: "2026-12-23", comfort: "right" })],
    });
    assert.equal(message?.slot, "morning");
  });
});

describe("nextReminderAt", () => {
  it("returns today's morning before it passes", () => {
    const next = nextReminderAt(at(6), prefs());
    assert.equal(next?.slot, "morning");
    assert.equal(next?.at.getHours(), 7);
    assert.equal(next?.at.getMinutes(), 30);
    assert.equal(next?.at.getDate(), 24);
  });

  it("rolls to the evening after the morning has passed", () => {
    const next = nextReminderAt(at(9), prefs());
    assert.equal(next?.slot, "evening");
    assert.equal(next?.at.getHours(), 21);
  });

  it("rolls to tomorrow once the day's reminders are done", () => {
    const next = nextReminderAt(at(22), prefs());
    assert.equal(next?.slot, "morning");
    assert.equal(next?.at.getDate(), 25);
  });

  it("skips disabled slots", () => {
    assert.equal(nextReminderAt(at(6), prefs({ morningOn: false }))?.slot, "evening");
    assert.equal(nextReminderAt(at(22), prefs({ morningOn: false, eveningOn: false })), null);
    assert.equal(nextReminderAt(at(6), prefs({ enabled: false })), null);
  });
});
