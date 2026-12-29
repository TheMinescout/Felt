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

export function clockLabel(minutes: number): string {
  const hour24 = Math.floor(minutes / 60);
  const minute = minutes % 60;
  const suffix = hour24 >= 12 ? "PM" : "AM";
  const hour = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour}:${String(minute).padStart(2, "0")} ${suffix}`;
}

const clock = clockLabel;

export function windowClock(spec: WindowSpec): string {
  return `${clock(spec.startMin)}–${clock(spec.endMin)}`;
}

export function minutesOfDay(now: Date): number {
  return now.getHours() * 60 + now.getMinutes();
}

/** The planning window: the hours a day's outfit decision is made for. */
export const PLAN_START_MIN = 7 * 60;
export const PLAN_END_MIN = 22 * 60;
/** Custom ranges move in quarter hours, so the labels are always readable. */
export const RANGE_STEP_MIN = 15;

/** A start and end on the local wall clock, in minutes after midnight. */
export type WearRange = { startMin: number; endMin: number };

/**
 * A named period or a custom range, reduced to what the forecast code needs.
 * Both are wall-clock spans; the hours inside them are found by absolute
 * instant, so a daylight-saving change never shifts a window edge.
 */
export type Span = { label: string; startMin: number; endMin: number };

export function windowSpan(id: Period): Span {
  const spec = windowSpec(id);
  return { label: spec.label, startMin: spec.startMin, endMin: spec.endMin };
}

export function rangeClock(range: WearRange): string {
  return `${clock(range.startMin)} – ${clock(range.endMin)}`;
}

export function rangeSpan(range: WearRange): Span {
  return { label: rangeClock(range), startMin: range.startMin, endMin: range.endMin };
}

export function rangeFromPeriod(id: Period): WearRange {
  const spec = windowSpec(id);
  return { startMin: spec.startMin, endMin: spec.endMin };
}

/** The named period whose span the range matches exactly, for the chips. */
export function windowOfRange(range: WearRange): Period | null {
  const hit = WINDOWS.find(
    (spec) => spec.startMin === range.startMin && spec.endMin === range.endMin,
  );
  return hit ? hit.id : null;
}

/** The named period closest to the middle of a range, for advice that keys on it. */
export function periodOfRange(range: WearRange): Period {
  const middle = (range.startMin + range.endMin) / 2;
  if (middle < 10 * 60) return "morning";
  if (middle < 12 * 60) return "midday";
  if (middle < 17 * 60) return "afternoon";
  return "evening";
}

function snapToStep(minutes: number): number {
  return Math.round(minutes / RANGE_STEP_MIN) * RANGE_STEP_MIN;
}

/** Whatever the slider hands over, this is a range the app can use. */
export function clampRange(range: WearRange): WearRange {
  const start = Math.min(
    Math.max(snapToStep(range.startMin), PLAN_START_MIN),
    PLAN_END_MIN - RANGE_STEP_MIN,
  );
  const end = Math.min(Math.max(snapToStep(range.endMin), start + RANGE_STEP_MIN), PLAN_END_MIN);
  return { startMin: start, endMin: end };
}

/** End must be later than start, both on a quarter hour inside the plan window. */
export function rangeIsValid(range: WearRange): boolean {
  const onStep = (minutes: number) => Number.isInteger(minutes) && minutes % RANGE_STEP_MIN === 0;
  return (
    onStep(range.startMin) &&
    onStep(range.endMin) &&
    range.startMin >= PLAN_START_MIN &&
    range.endMin <= PLAN_END_MIN &&
    range.endMin - range.startMin >= RANGE_STEP_MIN
  );
}

/**
 * A sensible default with manual choice still on top of it: the current named
 * period, started at the next quarter hour so it is never already expired.
 */
export function defaultRangeAt(now: Date): WearRange {
  const spec = windowSpec(defaultWindowAt(now));
  const minute = minutesOfDay(now);
  if (minute < spec.startMin || minute >= spec.endMin) {
    return { startMin: spec.startMin, endMin: spec.endMin };
  }
  const startMin = Math.min(
    Math.ceil(minute / RANGE_STEP_MIN) * RANGE_STEP_MIN,
    spec.endMin - RANGE_STEP_MIN,
  );
  return { startMin, endMin: spec.endMin };
}

export type WindowState = "past" | "active" | "future";

export function spanStateAt(span: Span, now: Date): WindowState {
  const minute = minutesOfDay(now);
  if (minute >= span.endMin) return "past";
  if (minute >= span.startMin) return "active";
  return "future";
}

export function windowStateAt(id: Period, now: Date): WindowState {
  return spanStateAt(windowSpan(id), now);
}

export function rangeStateAt(range: WearRange, now: Date): WindowState {
  return spanStateAt(rangeSpan(range), now);
}

/**
 * The hours to judge, as an absolute range. Active spans start now, because
 * their past hours are not upcoming weather; future spans get their whole
 * span; a span that has already ended has nothing left to say.
 */
export function spanBounds(span: Span, now: Date): { start: Date; end: Date } | null {
  const state = spanStateAt(span, now);
  if (state === "past") return null;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (state === "active") {
    start.setHours(now.getHours(), now.getMinutes(), 0, 0);
  } else {
    start.setMinutes(span.startMin);
  }
  end.setMinutes(span.endMin);
  return { start, end };
}

export function windowBounds(id: Period, now: Date): { start: Date; end: Date } | null {
  return spanBounds(windowSpan(id), now);
}

export function rangeBounds(range: WearRange, now: Date): { start: Date; end: Date } | null {
  return spanBounds(rangeSpan(range), now);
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

export type ForecastCore = {
  /** The span that was judged, for captions. */
  label: string;
  startMin: number;
  endMin: number;
  /** Change of the span's absolute bounds, for captions. */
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

export type WindowForecast = ForecastCore & { period: Period };

export type RangeForecast = ForecastCore & { range: WearRange };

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
 * Averages the hours that are still ahead in the span: temperature and
 * feels-like, the highest chance of rain, total rain, strongest wind and gust,
 * mean humidity, and the worst sky. Returns null when the reading has no hourly
 * detail (hand-entered weather, or something stored before this existed).
 */
export function forecastOverSpan(
  weather: Weather,
  span: Span,
  now: Date,
): ForecastCore | null {
  const bounds = spanBounds(span, now);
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
  const state = spanStateAt(span, now);
  const meanTemp = mean(temps) as number;

  return {
    label: span.label,
    startMin: span.startMin,
    endMin: span.endMin,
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

export function windowForecast(weather: Weather, id: Period, now: Date): WindowForecast | null {
  const core = forecastOverSpan(weather, windowSpan(id), now);
  return core ? { ...core, period: id } : null;
}

export function rangeForecast(weather: Weather, range: WearRange, now: Date): RangeForecast | null {
  const core = forecastOverSpan(weather, rangeSpan(range), now);
  return core ? { ...core, range } : null;
}

/**
 * The span as a reading the existing deterministic algorithm can score a
 * past day against: means for temperature, extremes for wind and rain.
 */
export function weatherForWindow(weather: Weather, forecast: ForecastCore): Weather {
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
export function describeWindow(forecast: ForecastCore, units: Units, now: Date): string {
  const ending = new Date(forecast.endISO);
  const endingLabel = clock(ending.getHours() * 60 + ending.getMinutes());
  const span =
    forecast.state === "active"
      ? `${clock(now.getHours() * 60 + now.getMinutes())}–${endingLabel}`
      : `${clock(forecast.startMin)}–${clock(forecast.endMin)}`;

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
