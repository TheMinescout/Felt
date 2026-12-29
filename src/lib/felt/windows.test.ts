import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { HourlyPoint, Weather } from "./types.ts";
import {
  defaultWindowAt,
  describeWindow,
  weatherForWindow,
  windowBounds,
  windowClock,
  windowForecast,
  windowSpec,
  windowStateAt,
} from "./windows.ts";

// A zone with daylight-saving changes, so window edges are tested against a real
// clock rather than a fixed-offset one.
process.env.TZ = "America/New_York";

const at = (hour: number, minute = 0, day = 15, month = 5, year = 2026) =>
  new Date(year, month, day, hour, minute, 0, 0);

const point = (when: Date, tempC: number, extra: Partial<HourlyPoint> = {}): HourlyPoint => ({
  at: when.toISOString(),
  tempC,
  feelsC: tempC - 1,
  humidity: 60,
  precipMm: 0,
  precipChance: 10,
  windKmh: 8,
  gustKmh: 16,
  uv: 2,
  cloud: 40,
  code: 0,
  ...extra,
});

/** A day of hourly weather, 0:00–23:00 local. */
const day = (temps: (hour: number) => number): Weather => ({
  source: "city",
  place: "Orlando",
  observedAt: at(9).toISOString(),
  tempC: temps(9),
  feelsC: temps(9) - 1,
  humidity: 60,
  windKmh: 8,
  gustKmh: 16,
  windDeg: 180,
  uv: 2,
  uvMax: 6,
  precipMm: 0,
  precipChance: 10,
  cloud: 40,
  dewC: null,
  pressureHpa: null,
  tempMinC: null,
  tempMaxC: null,
  code: 0,
  condition: "Clear",
  hourly: Array.from({ length: 24 }, (_, hour) =>
    point(
      at(hour),
      temps(hour),
      hour >= 12 && hour < 17 ? { precipChance: 55, precipMm: 0.4, windKmh: 24, gustKmh: 38 } : {},
    ),
  ),
  timezone: "America/New_York",
});

describe("window definitions", () => {
  it("keeps the published windows", () => {
    assert.equal(windowClock(windowSpec("all-day")), "7:00 AM–10:00 PM");
    assert.equal(windowClock(windowSpec("morning")), "7:00 AM–10:00 AM");
    assert.equal(windowClock(windowSpec("midday")), "10:00 AM–12:00 PM");
    assert.equal(windowClock(windowSpec("afternoon")), "12:00 PM–5:00 PM");
    assert.equal(windowClock(windowSpec("evening")), "5:00 PM–10:00 PM");
  });

  it("marks finished windows as past and upcoming ones as future", () => {
    const now = at(14, 20);
    assert.equal(windowStateAt("morning", now), "past");
    assert.equal(windowStateAt("midday", now), "past");
    assert.equal(windowStateAt("afternoon", now), "active");
    assert.equal(windowStateAt("evening", now), "future");
    assert.equal(windowStateAt("all-day", now), "active");
  });

  it("starts an active window at the current time, not at its past start", () => {
    const now = at(14, 20);
    const bounds = windowBounds("afternoon", now);
    assert.ok(bounds);
    assert.equal(bounds.start.getHours(), 14);
    assert.equal(bounds.start.getMinutes(), 20);
    assert.equal(bounds.end.getHours(), 17);
  });

  it("gives a future window its whole span", () => {
    const bounds = windowBounds("evening", at(11));
    assert.ok(bounds);
    assert.equal(bounds.start.getHours(), 17);
    assert.equal(bounds.end.getHours(), 22);
  });

  it("has no bounds once a window has passed", () => {
    assert.equal(windowBounds("morning", at(11)), null);
  });

  it("defaults to what is happening now, and to morning very early", () => {
    assert.equal(defaultWindowAt(at(6, 30)), "morning");
    assert.equal(defaultWindowAt(at(9)), "morning");
    assert.equal(defaultWindowAt(at(11)), "midday");
    assert.equal(defaultWindowAt(at(14)), "afternoon");
    assert.equal(defaultWindowAt(at(19)), "evening");
    assert.equal(defaultWindowAt(at(23)), "evening");
  });
});

describe("daylight saving", () => {
  it("keeps wall-clock window edges across a spring-forward day", () => {
    const bounds = windowBounds("all-day", at(6, 45, 8, 2, 2026));
    assert.ok(bounds);
    assert.equal(bounds.start.getHours(), 7);
    assert.equal(bounds.end.getHours(), 22);
    assert.equal(windowStateAt("morning", at(9, 30, 8, 2, 2026)), "active");
  });

  it("follows the clock rather than assuming a fixed UTC offset", () => {
    const winter = at(7, 0, 15, 0, 2026).toISOString();
    const summer = at(7, 0, 15, 6, 2026).toISOString();
    assert.equal(winter, "2026-01-15T12:00:00.000Z");
    assert.equal(summer, "2026-07-15T11:00:00.000Z");
  });

  it("picks the right local hour on a fall-back day", () => {
    const fallBack = at(7, 0, 1, 10, 2026);
    assert.equal(fallBack.toISOString(), "2026-11-01T12:00:00.000Z");
    const weather: Weather = {
      ...day((hour) => 10 + hour),
      hourly: [point(fallBack, 9), point(at(8, 0, 1, 10, 2026), 11)],
    };
    const forecast = windowForecast(weather, "all-day", at(6, 45, 1, 10, 2026));
    assert.ok(forecast);
    assert.equal(forecast.hours, 2);
    assert.equal(forecast.tempLowC, 9);
  });
});

describe("windowForecast", () => {
  const weather = day((hour) => 10 + hour * 0.5);

  it("uses only the hours still ahead in an active window", () => {
    const forecast = windowForecast(weather, "afternoon", at(14, 20));
    assert.ok(forecast);
    assert.equal(forecast.state, "active");
    assert.equal(forecast.hours, 3, "14:00, 15:00 and 16:00 remain");
    assert.equal(forecast.tempLowC, 17);
    assert.equal(forecast.tempHighC, 18);
  });

  it("uses the whole span of a future window", () => {
    const forecast = windowForecast(weather, "evening", at(9));
    assert.ok(forecast);
    assert.equal(forecast.state, "future");
    assert.equal(forecast.hours, 5);
    assert.equal(forecast.tempLowC, 18.5);
    assert.equal(forecast.tempHighC, 20.5);
  });

  it("judges rain, wind, gusts and humidity across the hours, not one timestamp", () => {
    const forecast = windowForecast(weather, "afternoon", at(12));
    assert.ok(forecast);
    assert.equal(forecast.precipChance, 55);
    assert.equal(forecast.precipMm, 2);
    assert.equal(forecast.windKmh, 24);
    assert.equal(forecast.gustKmh, 38);
    assert.equal(forecast.humidity, 60);
  });

  it("sums to the daily window and reports the worst sky in it", () => {
    const stormy = day((hour) => 10 + hour * 0.5);
    stormy.hourly = stormy.hourly?.map((hour) =>
      hour.at === at(15).toISOString() ? { ...hour, code: 95 } : hour,
    );
    const forecast = windowForecast(stormy, "all-day", at(7));
    assert.ok(forecast);
    assert.equal(forecast.hours, 15);
    assert.equal(forecast.condition, "Thunderstorm");
  });

  it("returns nothing for a window that has passed or a reading without hours", () => {
    assert.equal(windowForecast(weather, "morning", at(11)), null);
    const manual: Weather = { ...weather, hourly: undefined };
    assert.equal(windowForecast(manual, "afternoon", at(13)), null);
    assert.equal(windowForecast({ ...weather, hourly: [] }, "afternoon", at(13)), null);
  });

  it("describes the remaining hours in one line", () => {
    const forecast = windowForecast(weather, "afternoon", at(14, 20));
    assert.ok(forecast);
    const line = describeWindow(forecast, "imperial", at(14, 20));
    assert.match(line, /2:20 PM–5:00 PM/);
    assert.match(line, /rain 55%/);
    assert.match(line, /wind 15 mph/);
    assert.match(line, /gusts 24 mph/);
  });
});

describe("weatherForWindow", () => {
  it("gives the deterministic algorithm the window's own means and extremes", () => {
    const weather = day((hour) => 10 + hour * 0.5);
    const forecast = windowForecast(weather, "afternoon", at(12));
    assert.ok(forecast);
    const air = weatherForWindow(weather, forecast);
    assert.equal(air.tempC, 17);
    assert.equal(air.windKmh, 24);
    assert.equal(air.tempMaxC, 18);
    assert.equal(air.tempMinC, 16);
    assert.equal(air.precipChance, 55);
    assert.equal(air.place, "Orlando");
  });
});
