import type { HourlyPoint, Period, Units, Weather } from "./types.ts";
import { conditionFromCode } from "./weather.ts";
import { formatPercent, formatTemp, formatWind } from "./units.ts";

/**
 * The parts of the day, as clock windows.
 *
 * These are wall-clock windows: on a daylight-saving changeover day the window
 * still starts at 7:00 local, even though fewer or more real hours fit inside
 * it. `Date` constructors handle that; nothing here assumes 24 equal hours.
 */
export type WindowSpec = {
  id: Period;
  label: string;
  startMin: number;
  endMin: number;
};

export const WINDOWS: WindowSpec[] = [
  { id: "all-day", label: "All day", startMin: 7 * 60, endMin: 22 * 60 },
  { id: "morning", label: "Morning", startMin: 7 * 60, endMin: 10 * 60 },
  { id: "midday", label: "Midday", startMin: 10 * 60, endMin: 12 * 60 },
  { id: "afternoon", label: "Afternoon", startMin: 12 * 60, endMin: 17 * 60 },
  { id: "evening", label: "Evening", startMin: 17 * 60, endMin: 22 * 60 },
];

export function windowSpec(id: Period): WindowSpec {
  return WINDOWS.find((w) => w.id === id) ?? WINDOWS[0];
}

export function windowClock(spec: WindowSpec): string {
  return `${clock(spec.startMin)}–${clock(spec.endMin)}`;
}

function clock(minutes: number): string {
  const hour24 = Math.floor(minutes / 60);
  const minute = minutes % 60;
  const suffix = hour24 >= 12 ? "PM" : "AM";
  const hour = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour}:${String(minute).padStart(2, "0")} ${suffix}`;
}

export function minutesOfDay(now: Date): number {
  return now.getHours() * 60 + now.getMinutes();
}

export type WindowState = "past" | "active" | "future";

export function windowStateAt(id: Period, now: Date): WindowState {
  const spec = windowSpec(id);
  const minute = minutesOfDay(now);
  if (minute >= spec.endMin) return "past";
  if (minute >= spec.startMin) return "active";
  return "future";
}

/**
 * The hours to judge, as an absolute range. Active windows start now, because
 * their past hours are not upcoming weather; future windows get their whole
 * span; a window that has already ended has nothing left to say.
 */
export function windowBounds(id: Period, now: Date): { start: Date; end: Date } | null {
  const spec = windowSpec(id);
  const state = windowStateAt(id, now);
  if (state === "past") return null;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (state === "active") {
    start.setHours(now.getHours(), now.getMinutes(), 0, 0);
  } else {
    start.setMinutes(spec.startMin);
  }
  end.setMinutes(spec.endMin);
  return { start, end };
}

/** A sensible default, with manual choice still on top of it. */
export function defaultWindowAt(now: Date): Period {
  const minute = minutesOfDay(now);
  if (minute < WINDOWS[1].startMin) return "morning";
  const active = WINDOWS.find(
    (spec) => spec.id !== "all-day" && minute >= spec.startMin && minute < spec.endMin,
  );
  return active?.id ?? "evening";
}

export type WindowForecast = {
  period: Period;
  /** Change of the window's absolute bounds, for captions. */
  startISO: string;
  endISO: string;
  state: Exclude<WindowState, "past">;
  hours: number;
  tempLowC: number;
  tempHighC: number;
  feelsLowC: number;
  feelsHighC: number;
  tempMeanC: number;
  feelsMeanC: number;
  humidity: number | null;
  precipChance: number | null;
  precipMm: number;
  windKmh: number;
  gustKmh: number | null;
  uvMax: number | null;
  cloud: number | null;
  code: number | null;
  condition: string;
};

function numbers(points: HourlyPoint[], pick: (point: HourlyPoint) => number | null): number[] {
  return points
    .map(pick)
    .filter((value): value is number => value != null && Number.isFinite(value));
}

function mean(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

/** Clear weather is 0–3; rain, snow and thunder rank above it for a window. */
function worseCode(a: number | null, b: number | null): number | null {
  if (a == null) return b;
  if (b == null) return a;
  return severity(b) > severity(a) ? b : a;
}

function severity(code: number): number {
  if (code >= 95) return 5;
  if (code >= 71 && code <= 86) return 4;
  if (code >= 51) return 3;
  if (code === 45 || code === 48) return 2;
  if (code === 3) return 1;
  return 0;
}

/**
 * Averages the hours that are still ahead in the window: temperature and
 * feels-like, the highest chance of rain, total rain, strongest wind and gust,
 * mean humidity, and the worst sky. Returns null when the reading has no hourly
 * detail (hand-entered weather, or something stored before this existed).
 */
export function windowForecast(weather: Weather, id: Period, now: Date): WindowForecast | null {
  const bounds = windowBounds(id, now);
  if (!bounds) return null;
  const all = weather.hourly ?? [];
  if (!all.length) return null;

  // The hour stamped 14:00 describes 14:00–15:00, so it still counts at 14:25.
  const first = new Date(bounds.start);
  first.setMinutes(0, 0, 0);
  const points = all.filter((point) => {
    const at = new Date(point.at);
    return !Number.isNaN(at.getTime()) && at >= first && at < bounds.end;
  });
  if (!points.length) return null;

  const temps = numbers(points, (p) => p.tempC);
  const feels = numbers(points, (p) => p.feelsC);
  if (!temps.length) return null;
  const humidities = numbers(points, (p) => p.humidity);
  const chances = numbers(points, (p) => p.precipChance);
  const precip = numbers(points, (p) => p.precipMm);
  const winds = numbers(points, (p) => p.windKmh);
  const gusts = numbers(points, (p) => p.gustKmh);
  const uvs = numbers(points, (p) => p.uv);
  const clouds = numbers(points, (p) => p.cloud);
  const code = points.reduce<number | null>((worst, point) => worseCode(worst, point.code), null);
  const state = windowStateAt(id, now);
  const meanTemp = mean(temps) as number;

  return {
    period: id,
    startISO: bounds.start.toISOString(),
    endISO: bounds.end.toISOString(),
    state: state === "past" ? "future" : state,
    hours: points.length,
    tempLowC: Math.min(...temps),
    tempHighC: Math.max(...temps),
    feelsLowC: feels.length ? Math.min(...feels) : Math.min(...temps),
    feelsHighC: feels.length ? Math.max(...feels) : Math.max(...temps),
    tempMeanC: meanTemp,
    feelsMeanC: mean(feels) ?? meanTemp,
    humidity: mean(humidities),
    precipChance: chances.length ? Math.max(...chances) : null,
    precipMm: precip.reduce((total, value) => total + value, 0),
    windKmh: winds.length ? Math.max(...winds) : weather.windKmh,
    gustKmh: gusts.length ? Math.max(...gusts) : weather.gustKmh,
    uvMax: uvs.length ? Math.max(...uvs) : weather.uvMax,
    cloud: mean(clouds),
    code,
    condition: code == null ? weather.condition : conditionFromCode(code),
  };
}

/**
 * The window as a reading the existing deterministic algorithm can score a
 * past day against: means for temperature, extremes for wind and rain.
 */
export function weatherForWindow(weather: Weather, forecast: WindowForecast): Weather {
  return {
    ...weather,
    observedAt: forecast.startISO,
    tempC: forecast.tempMeanC,
    feelsC: forecast.feelsMeanC,
    humidity: forecast.humidity ?? weather.humidity,
    windKmh: forecast.windKmh,
    gustKmh: forecast.gustKmh,
    uv: forecast.uvMax ?? weather.uv,
    uvMax: forecast.uvMax ?? weather.uvMax,
    precipMm: forecast.precipMm || null,
    precipChance: forecast.precipChance,
    cloud: forecast.cloud ?? weather.cloud,
    tempMinC: forecast.tempLowC,
    tempMaxC: forecast.tempHighC,
    code: forecast.code ?? weather.code,
    condition: forecast.condition,
  };
}

/** One line under the window chips: "now–5 PM · 18°→14° · rain 40% · wind 24 mph". */
export function describeWindow(forecast: WindowForecast, units: Units, now: Date): string {
  const spec = windowSpec(forecast.period);
  const ending = new Date(forecast.endISO);
  const endingLabel = clock(ending.getHours() * 60 + ending.getMinutes());
  const span =
    forecast.state === "active"
      ? `${clock(now.getHours() * 60 + now.getMinutes())}–${endingLabel}`
      : windowClock(spec);

  const temp =
    Math.round(forecast.tempHighC) === Math.round(forecast.tempLowC)
      ? formatTemp(forecast.tempHighC, units)
      : `${formatTemp(forecast.tempLowC, units)}→${formatTemp(forecast.tempHighC, units)}`;
  const bits = [span, temp];
  if (forecast.precipChance != null) bits.push(`rain ${formatPercent(forecast.precipChance)}`);
  bits.push(`wind ${formatWind(forecast.windKmh, units)}`);
  if (forecast.gustKmh != null) bits.push(`gusts ${formatWind(forecast.gustKmh, units)}`);
  if (forecast.humidity != null) bits.push(`humidity ${formatPercent(forecast.humidity)}`);
  return bits.join(" · ");
}
