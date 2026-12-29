import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { HourlyPoint, Weather } from "./types.ts";
import {
  clampRange,
  defaultWindowAt,
  defaultRangeAt,
  describeWindow,
  periodOfRange,
  rangeBounds,
  rangeClock,
  rangeForecast,
  rangeFromPeriod,
  rangeIsValid,
  rangeStateAt,
  weatherForWindow,
  windowBounds,
  windowClock,
  windowForecast,
  windowOfRange,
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

describe("custom wear range", () => {
  it("names both ends of the range", () => {
    assert.equal(rangeClock({ startMin: 8 * 60 + 30, endMin: 18 * 60 }), "8:30 AM – 6:00 PM");
    assert.equal(rangeClock({ startMin: 7 * 60, endMin: 22 * 60 }), "7:00 AM – 10:00 PM");
  });

  it("accepts only quarter hours, inside the planning window, with the end after the start", () => {
    assert.equal(rangeIsValid({ startMin: 8 * 60 + 30, endMin: 18 * 60 }), true);
    assert.equal(rangeIsValid({ startMin: 21 * 60 + 45, endMin: 22 * 60 }), true);
    assert.equal(rangeIsValid({ startMin: 8 * 60 + 30, endMin: 8 * 60 + 45 }), true);
    assert.equal(rangeIsValid({ startMin: 8 * 60 + 30, endMin: 8 * 60 + 30 }), false);
    assert.equal(rangeIsValid({ startMin: 18 * 60, endMin: 8 * 60 }), false);
    assert.equal(rangeIsValid({ startMin: 6 * 60, endMin: 18 * 60 }), false);
    assert.equal(rangeIsValid({ startMin: 8 * 60 + 7, endMin: 18 * 60 }), false);
    assert.equal(rangeIsValid({ startMin: 20 * 60, endMin: 23 * 60 }), false);
  });

  it("clamps whatever the control hands over into a usable range", () => {
    assert.deepEqual(clampRange({ startMin: 8 * 60 + 7, endMin: 18 * 60 + 2 }), {
      startMin: 8 * 60,
      endMin: 18 * 60,
    });
    assert.deepEqual(clampRange({ startMin: 18 * 60, endMin: 8 * 60 }), {
      startMin: 18 * 60,
      endMin: 18 * 60 + 15,
    });
    assert.deepEqual(clampRange({ startMin: 6 * 60, endMin: 23 * 60 }), {
      startMin: 7 * 60,
      endMin: 22 * 60,
    });
  });

  it("defaults to the current period, started at the next quarter hour", () => {
    assert.deepEqual(defaultRangeAt(at(14, 20)), { startMin: 14 * 60 + 30, endMin: 17 * 60 });
    assert.deepEqual(defaultRangeAt(at(9, 0)), { startMin: 9 * 60, endMin: 10 * 60 });
    assert.deepEqual(defaultRangeAt(at(6, 30)), { startMin: 7 * 60, endMin: 10 * 60 });
    assert.deepEqual(defaultRangeAt(at(19, 5)), { startMin: 19 * 60 + 15, endMin: 22 * 60 });
    // Right before the window closes there is still a usable quarter hour.
    assert.deepEqual(defaultRangeAt(at(21, 55)), { startMin: 21 * 60 + 45, endMin: 22 * 60 });
    // After the planning window the last one is offered, and reads as past.
    assert.deepEqual(defaultRangeAt(at(23, 0)), { startMin: 17 * 60, endMin: 22 * 60 });
  });

  it("knows whether a range is running, still ahead, or gone", () => {
    const range = { startMin: 8 * 60 + 30, endMin: 18 * 60 };
    assert.equal(rangeStateAt(range, at(7, 0)), "future");
    assert.equal(rangeStateAt(range, at(8, 29)), "future");
    assert.equal(rangeStateAt(range, at(8, 30)), "active");
    assert.equal(rangeStateAt(range, at(17, 59)), "active");
    assert.equal(rangeStateAt(range, at(18, 0)), "past");
    assert.equal(rangeStateAt(range, at(20, 0)), "past");
  });

  it("starts an active range now, a future one at its own start, and has no bounds once past", () => {
    const range = { startMin: 8 * 60 + 30, endMin: 18 * 60 };
    const active = rangeBounds(range, at(11, 10));
    assert.ok(active);
    assert.equal(active.start.getHours(), 11);
    assert.equal(active.start.getMinutes(), 10);
    assert.equal(active.end.getHours(), 18);

    const future = rangeBounds(range, at(7, 0));
    assert.ok(future);
    assert.equal(future.start.getHours(), 8);
    assert.equal(future.start.getMinutes(), 30);
    assert.equal(future.end.getHours(), 18);

    assert.equal(rangeBounds({ startMin: 8 * 60, endMin: 10 * 60 }, at(12)), null);
  });

  it("maps a range to the named period it matches or sits in", () => {
    assert.equal(windowOfRange(rangeFromPeriod("afternoon")), "afternoon");
    assert.equal(windowOfRange({ startMin: 8 * 60 + 30, endMin: 18 * 60 }), null);
    assert.equal(periodOfRange({ startMin: 8 * 60, endMin: 12 * 60 }), "midday");
    assert.equal(periodOfRange({ startMin: 13 * 60, endMin: 16 * 60 }), "afternoon");
    assert.equal(periodOfRange({ startMin: 17 * 60, endMin: 22 * 60 }), "evening");
  });
});

describe("rangeForecast", () => {
  const weather = day((hour) => 10 + hour * 0.5);

  it("judges every hour of the selected interval, not one timestamp", () => {
    const forecast = rangeForecast(weather, { startMin: 8 * 60 + 30, endMin: 18 * 60 }, at(7));
    assert.ok(forecast);
    assert.equal(forecast.state, "future");
    assert.equal(forecast.hours, 10, "08:00 through 17:00");
    assert.equal(forecast.tempLowC, 14);
    assert.equal(forecast.tempHighC, 18.5);
    assert.equal(forecast.feelsLowC, 13);
    assert.equal(forecast.precipChance, 55);
    assert.equal(forecast.precipMm, 2);
    assert.equal(forecast.windKmh, 24);
    assert.equal(forecast.gustKmh, 38);
    assert.equal(forecast.humidity, 60);
    assert.equal(forecast.label, "8:30 AM – 6:00 PM");
  });

  it("drops the hours already behind an active range", () => {
    const forecast = rangeForecast(weather, { startMin: 13 * 60, endMin: 17 * 60 }, at(14, 20));
    assert.ok(forecast);
    assert.equal(forecast.state, "active");
    assert.equal(forecast.startISO, at(14, 20).toISOString());
    assert.equal(forecast.hours, 3);
  });

  it("uses a future range's whole span and nothing for a past one", () => {
    const future = rangeForecast(weather, { startMin: 19 * 60, endMin: 22 * 60 }, at(9));
    assert.ok(future);
    assert.equal(future.state, "future");
    assert.equal(future.hours, 3);
    assert.equal(rangeForecast(weather, { startMin: 8 * 60, endMin: 10 * 60 }, at(11)), null);
  });

  it("finds the hours by instant, so a daylight-saving day keeps the range honest", () => {
    const springForward = at(7, 0, 8, 2, 2026);
    const dst: Weather = {
      ...weather,
      hourly: [
        point(springForward, 8),
        point(at(8, 0, 8, 2, 2026), 10),
        point(at(9, 0, 8, 2, 2026), 12),
      ],
    };
    const forecast = rangeForecast(dst, { startMin: 7 * 60, endMin: 10 * 60 }, at(6, 0, 8, 2, 2026));
    assert.ok(forecast);
    assert.equal(forecast.hours, 3);
    const realHours =
      (new Date(forecast.endISO).getTime() - new Date(forecast.startISO).getTime()) / 3_600_000;
    assert.equal(realHours, 3, "06:00 local is a future range, so it keeps its full wall-clock span");
  });

  it("describes a custom range with its own clock, not a named period", () => {
    const forecast = rangeForecast(weather, { startMin: 8 * 60 + 30, endMin: 18 * 60 }, at(7));
    assert.ok(forecast);
    assert.match(describeWindow(forecast, "imperial", at(7)), /^8:30 AM–6:00 PM · /);
  });

  it("feeds the deterministic algorithm the range's own means and extremes", () => {
    const forecast = rangeForecast(weather, { startMin: 8 * 60 + 30, endMin: 18 * 60 }, at(7));
    assert.ok(forecast);
    const air = weatherForWindow(weather, forecast);
    assert.equal(air.tempC, 16.25);
    assert.equal(air.feelsC, 15.25);
    assert.equal(air.tempMinC, 14);
    assert.equal(air.tempMaxC, 18.5);
    assert.equal(air.precipChance, 55);
    assert.equal(air.windKmh, 24);
  });
});
