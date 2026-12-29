import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  BACKUP_SCHEMA,
  backupFilename,
  buildBackup,
  describeBackup,
  missingGarments,
  parseBackup,
  type BackupData,
} from "./backup.ts";
import { DEFAULT_REMINDERS } from "../felt/reminders.ts";
import type { Garment, Outing, Weather } from "../felt/types.ts";

const weather: Weather = {
  source: "city",
  place: "Portland, Oregon",
  observedAt: "2026-12-24T15:00:00.000Z",
  tempC: 7.5,
  feelsC: 5.1,
  humidity: 82,
  windKmh: 14,
  gustKmh: 24,
  windDeg: 210,
  uv: 0.4,
  uvMax: 1.1,
  precipMm: 0.2,
  precipChance: 40,
  cloud: 88,
  dewC: 4.6,
  pressureHpa: 1012,
  tempMinC: 4,
  tempMaxC: 9,
  code: 61,
  condition: "Rain",
};

const coat: Garment = {
  id: "g-coat",
  name: "Wool coat",
  category: "shell",
  warmth: 5,
  createdAt: "2026-11-01T09:00:00.000Z",
};

const tee: Garment = {
  id: "g-tee",
  name: "Cotton tee",
  category: "base",
  warmth: 2,
  createdAt: "2026-11-01T09:00:00.000Z",
};

const outing: Outing = {
  id: "o-1",
  date: "2026-12-24",
  period: "morning",
  garmentIds: ["g-tee", "g-coat"],
  weather,
  comfort: "right",
  note: "Rain held off.",
  includeInLearning: true,
  createdAt: "2026-12-24T15:05:00.000Z",
};

const data: BackupData = {
  aiEnabled: false,
  recommendationMode: "algorithm",
  units: "metric",
  feelTarget: "warmer",
  garments: [tee, coat],
  outings: [outing],
  reminders: { ...DEFAULT_REMINDERS, enabled: true, morningTime: "06:45" },
};

const roundTrip = (payload: unknown): string => JSON.stringify(payload);

describe("buildBackup", () => {
  it("wraps the user's data with an app marker, a schema and a date", () => {
    const now = new Date("2026-12-24T18:30:00.000Z");
    const backup = buildBackup(data, now);
    assert.equal(backup.app, "felt");
    assert.equal(backup.schema, BACKUP_SCHEMA);
    assert.equal(backup.exportedAt, "2026-12-24T18:30:00.000Z");
    assert.deepEqual(backup.data, data);
  });

  it("carries only the journal, closet and settings", () => {
    const backup = buildBackup(data) as unknown as Record<string, unknown>;
    const keys = Object.keys(backup.data as Record<string, unknown>).sort();
    assert.deepEqual(keys, [
      "aiEnabled",
      "feelTarget",
      "garments",
      "outings",
      "recommendationMode",
      "reminders",
      "units",
    ]);
  });

  it("names the file after the day it was written", () => {
    assert.equal(backupFilename(new Date("2026-12-24T18:30:00.000Z")), "felt-2026-12-24.json");
  });
});

describe("parseBackup", () => {
  it("accepts what it exported", () => {
    const result = parseBackup(roundTrip(buildBackup(data)));
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.from, "backup");
    assert.deepEqual(result.backup.data.garments, [tee, coat]);
    assert.deepEqual(result.backup.data.outings, [outing]);
    assert.equal(result.backup.data.units, "metric");
    assert.equal(result.backup.data.reminders.morningTime, "06:45");
  });

  it("lifts data out of a browser's localStorage blob", () => {
    const stored = {
      state: {
        units: "imperial",
        feelTarget: "right",
        garments: [tee],
        outings: [outing],
        lastWeather: weather,
        draft: { period: "all-day", garmentIds: [], comfort: null, note: "" },
        reminders: DEFAULT_REMINDERS,
      },
      version: 2,
    };
    const result = parseBackup(roundTrip(stored));
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.from, "browser-store");
    assert.equal(result.backup.data.units, "imperial");
    assert.deepEqual(result.backup.data.garments, [tee]);
  });

  it("fills in defaults for reminders a browser store never had", () => {
    const result = parseBackup(
      roundTrip({ state: { garments: [], outings: [], units: "imperial", feelTarget: "right" } }),
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.deepEqual(result.backup.data.reminders, DEFAULT_REMINDERS);
  });

  it("explains plain non-JSON", () => {
    const result = parseBackup("not a file");
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.match(result.error, /not JSON/);
  });

  it("rejects a file that is not a Felt export", () => {
    const result = parseBackup(roundTrip({ hello: "world" }));
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.match(result.error, /Felt export/);
  });

  it("rejects an export from a newer app", () => {
    const result = parseBackup(roundTrip({ ...buildBackup(data), schema: BACKUP_SCHEMA + 1 }));
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.match(result.error, /newer Felt/);
  });

  it("names the field that is wrong", () => {
    const broken = {
      ...buildBackup(data),
      data: { ...data, outings: [{ ...outing, comfort: "balmy" }] },
    };
    const result = parseBackup(roundTrip(broken));
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.match(result.error, /data\.outings\.0\.comfort/);
  });

  it("keeps an outing logged before the air was read", () => {
    const result = parseBackup(
      roundTrip({
        ...buildBackup(data),
        data: { ...data, outings: [{ ...outing, weather: null }] },
      }),
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.backup.data.outings[0]?.weather, null);
  });

  it("refuses an outing whose weather is half a reading", () => {
    const broken = {
      ...buildBackup(data),
      data: { ...data, outings: [{ ...outing, weather: { tempC: 9 } }] },
    };
    const result = parseBackup(roundTrip(broken));
    assert.equal(result.ok, false);
  });

  it("keeps an unrated outing unrated", () => {
    const result = parseBackup(
      roundTrip({
        ...buildBackup(data),
        data: { ...data, outings: [{ ...outing, comfort: null }] },
      }),
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.backup.data.outings[0]?.comfort, null);
  });
});

describe("describeBackup", () => {
  it("counts what importing would bring", () => {
    assert.equal(describeBackup(buildBackup(data)), "1 entry and 2 garments");
  });

  it("uses the singular where it should", () => {
    const backup = buildBackup({ ...data, garments: [tee] });
    assert.equal(describeBackup(backup), "1 entry and 1 garment");
  });

  it("says nothing when there is nothing", () => {
    const backup = buildBackup({ ...data, garments: [], outings: [] });
    assert.equal(describeBackup(backup), "0 entries and 0 garments");
  });
});

describe("missingGarments", () => {
  it("finds entries pointing at garments the file lacks", () => {
    const backup = buildBackup({ ...data, garments: [tee] });
    assert.deepEqual(missingGarments(backup), ["g-coat"]);
  });

  it("finds nothing when the closet is complete", () => {
    assert.deepEqual(missingGarments(buildBackup(data)), []);
  });
});
