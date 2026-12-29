import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useFelt } from "@/lib/felt/store";
import type { Period, Units, Weather } from "@/lib/felt/types";
import {
  WINDOWS,
  defaultRangeAt,
  describeWindow,
  rangeClock,
  rangeForecast,
  rangeFromPeriod,
  rangeStateAt,
  windowClock,
  windowOfRange,
  windowSpec,
  windowStateAt,
  type WearRange,
} from "@/lib/felt/windows";
import {
  formatClock,
  formatPercent,
  formatPrecip,
  formatPressure,
  formatTemp,
  formatUv,
  formatWind,
  precipUnit,
  pressureUnit,
  tempUnit,
  uvWord,
  windDirLabel,
  windUnit,
} from "@/lib/felt/units";
import {
  CONDITIONS,
  DIR_OPTIONS,
  emptyManual,
  manualToWeather,
  searchPlaces,
  weatherToManual,
  type ManualInput,
  type PlaceHit,
} from "@/lib/felt/weather";
import { readingAge } from "@/lib/felt/freshness";
import { useAir } from "./air";
import { useWindowNow } from "./now";
import { WearRangePicker } from "./range-picker";
import { Field, Panel, controlClass } from "./ui";

function sourceLabel(weather: Weather): string {
  if (weather.source === "manual") return "Entered by hand";
  if (weather.source === "city") return "City lookup";
  return "From this device";
}

export function WeatherFacts({
  weather,
  units,
  now = null,
  hero = false,
}: {
  weather: Weather;
  units: Units;
  now?: Date | null;
  hero?: boolean;
}) {
  const dir = windDirLabel(weather.windDeg);
  const wind = `${formatWind(weather.windKmh, units)}${dir ? ` ${dir}` : ""}`;
  const uvBits = [
    uvWord(weather.uv),
    weather.uvMax != null && Math.abs(weather.uvMax - weather.uv) >= 0.5
      ? `high ${formatUv(weather.uvMax)}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const place = weather.place || (weather.source === "manual" ? "Entered by hand" : "The air");
  const age = now ? readingAge(weather.observedAt, now) : null;

  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted">{place}</p>
          <p
            className={`font-display tabular-nums tracking-tight ${hero ? "text-display" : "text-3xl"}`}
          >
            {formatTemp(weather.tempC, units)}
          </p>
          <p className="mt-1 text-sm text-muted">Feels {formatTemp(weather.feelsC, units)}</p>
        </div>
        <p className="pb-1 text-right text-sm text-fg">{weather.condition}</p>
      </div>
      <dl className="mt-5 grid grid-cols-3 gap-x-3 gap-y-4">
        <Fact
          label="Wind"
          value={wind}
          sub={weather.gustKmh != null ? `gust ${formatWind(weather.gustKmh, units)}` : undefined}
        />
        <Fact label="Humidity" value={formatPercent(weather.humidity)} />
        <Fact label="UV" value={formatUv(weather.uv)} sub={uvBits || undefined} />
        <Fact
          label="Rain"
          value={formatPrecip(weather.precipMm, units)}
          sub={
            weather.precipChance != null ? `${Math.round(weather.precipChance)}% chance` : undefined
          }
        />
        <Fact label="Cloud" value={formatPercent(weather.cloud)} />
        <Fact label="Dew" value={formatTemp(weather.dewC, units)} />
        <Fact label="Pressure" value={formatPressure(weather.pressureHpa, units)} />
        <Fact
          label="High / low"
          value={
            weather.tempMaxC != null || weather.tempMinC != null
              ? `${formatTemp(weather.tempMaxC, units)} / ${formatTemp(weather.tempMinC, units)}`
              : "—"
          }
        />
      </dl>
      <p className="mt-4 text-xs text-subtle">
        {sourceLabel(weather)}
        {weather.observedAt ? ` · ${formatClock(weather.observedAt)}` : ""}
        {age?.label ? ` · ${age.label}` : ""}
      </p>
      {age?.stale ? (
        <p className="mt-2 text-sm text-warn">
          That reading is old. Refresh it and the clothes will match the air you are in.
        </p>
      ) : null}
    </div>
  );
}

export function QuietAction({
  children,
  onClick,
  disabled,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="press focus-ring min-h-11 text-sm font-medium text-accent disabled:opacity-50"
    >
      {children}
    </button>
  );
}

function Fact({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1 truncate text-sm font-medium tabular-nums text-fg">{value}</dd>
      {sub ? <dd className="truncate text-xs tabular-nums text-subtle">{sub}</dd> : null}
    </div>
  );
}

export function CitySearch({ busy, onPick }: { busy: boolean; onPick: (hit: PlaceHit) => void }) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);

  async function search() {
    setSearching(true);
    setError(null);
    try {
      const next = await searchPlaces(query);
      setHits(next);
      if (query.trim().length >= 2 && next.length === 0) setError("No matches.");
    } catch (err) {
      setHits([]);
      setError(err instanceof Error ? err.message : "Could not search just now.");
    } finally {
      setSearching(false);
    }
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        void search();
      }}
    >
      <Field label="City">
        <input
          className={controlClass}
          value={query}
          autoFocus
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Orlando"
        />
      </Field>
      <Button
        type="submit"
        variant="secondary"
        size="block"
        disabled={busy || searching || query.trim().length < 2}
      >
        {searching ? "Searching" : "Find city"}
      </Button>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      {hits.length > 0 ? (
        <div className="overflow-hidden rounded-md border border-line">
          {hits.map((hit) => (
            <button
              key={hit.id}
              type="button"
              disabled={busy}
              onClick={() => onPick(hit)}
              className="press focus-ring block min-h-11 w-full border-b border-line px-3 text-left text-sm last:border-b-0"
            >
              {hit.label}
            </button>
          ))}
        </div>
      ) : null}
    </form>
  );
}

/**
 * Parts of the day, as shortcuts for the range. A window that has ended cannot
 * be shown as upcoming weather, so it is disabled and marked rather than
 * offered; the custom range stays the primary control above them.
 */
export function WindowPicker({
  value,
  onChange,
  now,
  disablePast = false,
}: {
  value: Period | null;
  onChange: (period: Period) => void;
  now: Date | null;
  disablePast?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Part of the day"
      className="grid grid-cols-2 gap-2 sm:grid-cols-3"
    >
      {WINDOWS.map((window) => {
        const state = now ? windowStateAt(window.id, now) : "future";
        const selected = value === window.id;
        const past = !now || state === "past";
        return (
          <button
            key={window.id}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={past && disablePast}
            onClick={() => onChange(window.id)}
            className={`press focus-ring min-h-11 rounded-md border px-2 text-left text-sm disabled:opacity-45 ${
              selected ? "border-accent bg-accent text-accent-fg" : "border-line bg-surface text-fg"
            }`}
          >
            <span className="block font-medium">{window.label}</span>
            <span className="block text-xs tabular-nums opacity-75">
              {windowClock(window)}
              {past && state === "past" ? " · past" : ""}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** What the remaining hours of the chosen range actually hold. */
export function WearSummary({
  weather,
  range,
  units,
  now,
  className,
}: {
  weather: Weather;
  range: WearRange;
  units: Units;
  now: Date | null;
  className?: string;
}) {
  if (!now) return null;
  const forecast = rangeForecast(weather, range, now);
  const named = windowOfRange(range);
  const name = named ? windowSpec(named).label : rangeClock(range);
  if (rangeStateAt(range, now) === "past") {
    return (
      <p className={`text-sm text-subtle ${className ?? ""}`}>
        {named ? `${name} (${rangeClock(range)})` : name} has passed. Pick what is still ahead.
      </p>
    );
  }
  if (!forecast) {
    return (
      <p className={`text-sm text-subtle ${className ?? ""}`}>
        {`No hourly forecast for ${named ? name.toLowerCase() : rangeClock(range)}. Refresh the air for hour-by-hour detail.`}
      </p>
    );
  }
  return (
    <>
      <p className={`text-sm tabular-nums text-muted ${className ?? ""}`}>
        {describeWindow(forecast, units, now)}
      </p>
      <p className="text-xs text-subtle">
        {forecast.hours} {forecast.hours === 1 ? "hour" : "hours"} of forecast
        {forecast.feelsLowC !== forecast.tempLowC || forecast.feelsHighC !== forecast.tempHighC
          ? ` · feels ${formatTemp(forecast.feelsLowC, units)} to ${formatTemp(forecast.feelsHighC, units)}`
          : ""}
        {forecast.condition ? ` · ${forecast.condition.toLowerCase()}` : ""}
      </p>
    </>
  );
}

export function WeatherPanel({ now = null }: { now?: Date | null }) {
  const clock = useWindowNow();
  const [range, setRange] = useState<WearRange | null>(null);
  const activeRange = range ?? (clock ? defaultRangeAt(clock) : rangeFromPeriod("all-day"));
  const units = useFelt((s) => s.units);
  const weather = useFelt((s) => s.lastWeather);
  const setLastWeather = useFelt((s) => s.setLastWeather);
  const air = useAir();
  const [mode, setMode] = useState<"view" | "manual" | "search">("view");
  const [manual, setManual] = useState<ManualInput>(emptyManual());
  const [formError, setFormError] = useState<string | null>(null);
  const [more, setMore] = useState(false);

  function openManual(from?: Weather | null) {
    setManual(from ? weatherToManual(from, units) : emptyManual());
    setFormError(null);
    setMore(Boolean(from));
    setMode("manual");
  }

  function saveManual() {
    const result = manualToWeather(manual, units);
    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    setLastWeather(result.weather);
    setMode("view");
  }

  const unitTemp = tempUnit(units);
  const unitWind = windUnit(units);
  const unitPrecip = precipUnit(units);
  const unitPressure = pressureUnit(units);

  return (
    <Panel>
      {mode === "view" && weather ? (
        <WeatherFacts weather={weather} units={units} now={now} hero />
      ) : null}
      {mode === "view" && !weather ? (
        <div>
          <h2 className="font-display text-xl tracking-tight">The air</h2>
          <p className="mt-1 text-sm text-muted">Wind, temperature, humidity, UV, and the rest.</p>
        </div>
      ) : null}

      {mode === "view" && weather ? (
        <div className="mt-4 space-y-3 border-t border-line pt-3">
          <WearRangePicker value={activeRange} onChange={setRange} now={clock} />
          <WindowPicker
            value={windowOfRange(activeRange)}
            onChange={(period) => setRange(rangeFromPeriod(period))}
            now={clock}
            disablePast
          />
          <WearSummary weather={weather} range={activeRange} units={units} now={clock} />
        </div>
      ) : null}

      {mode === "view" && weather ? (
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-line pt-3">
          <QuietAction disabled={air.busy} onClick={() => void air.fromDevice()}>
            {air.busy ? "Reading the air" : "Update location"}
          </QuietAction>
          <QuietAction disabled={air.busy} onClick={() => setMode("search")}>
            Search a city
          </QuietAction>
          <QuietAction disabled={air.busy} onClick={() => openManual(weather)}>
            Enter numbers
          </QuietAction>
        </div>
      ) : null}

      {mode === "view" && !weather ? (
        <div className="mt-4 grid gap-2">
          <Button size="block" disabled={air.busy} onClick={() => void air.fromDevice()}>
            {air.busy ? "Reading the air" : "Use my location"}
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" disabled={air.busy} onClick={() => setMode("search")}>
              Search a city
            </Button>
            <Button variant="secondary" disabled={air.busy} onClick={() => openManual(null)}>
              Enter numbers
            </Button>
          </div>
        </div>
      ) : null}

      {mode === "search" ? (
        <div className="space-y-3">
          <CitySearch
            busy={air.busy}
            onPick={(hit) => {
              void air.fromCity(hit).then((ok) => {
                if (ok) setMode("view");
              });
            }}
          />
          <Button variant="ghost" onClick={() => setMode("view")}>
            Back
          </Button>
        </div>
      ) : null}

      {mode === "manual" ? (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            saveManual();
          }}
        >
          <p className="text-sm text-muted">
            Temperature, wind, humidity, and UV are required. The rest can wait.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Temperature (${unitTemp})`}>
              <input
                className={controlClass}
                inputMode="decimal"
                value={manual.temp}
                onChange={(e) => setManual({ ...manual, temp: e.target.value })}
              />
            </Field>
            <Field label={`Feels like (${unitTemp})`}>
              <input
                className={controlClass}
                inputMode="decimal"
                value={manual.feels}
                onChange={(e) => setManual({ ...manual, feels: e.target.value })}
              />
            </Field>
            <Field label={`Wind (${unitWind})`}>
              <input
                className={controlClass}
                inputMode="decimal"
                value={manual.wind}
                onChange={(e) => setManual({ ...manual, wind: e.target.value })}
              />
            </Field>
            <Field label="Humidity (%)">
              <input
                className={controlClass}
                inputMode="decimal"
                value={manual.humidity}
                onChange={(e) => setManual({ ...manual, humidity: e.target.value })}
              />
            </Field>
            <Field label="UV">
              <input
                className={controlClass}
                inputMode="decimal"
                value={manual.uv}
                onChange={(e) => setManual({ ...manual, uv: e.target.value })}
              />
            </Field>
            <Field label="Condition">
              <select
                className={controlClass}
                value={manual.condition}
                onChange={(e) => setManual({ ...manual, condition: e.target.value })}
              >
                <option value="">Not set</option>
                {CONDITIONS.map((condition) => (
                  <option key={condition} value={condition}>
                    {condition}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <button
            type="button"
            className="focus-ring min-h-11 text-sm text-muted"
            aria-expanded={more}
            onClick={() => setMore((v) => !v)}
          >
            {more ? "Hide the rest" : "More air"}
          </button>
          {more ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Place">
                <input
                  className={controlClass}
                  value={manual.place}
                  onChange={(e) => setManual({ ...manual, place: e.target.value })}
                />
              </Field>
              <Field label="Direction">
                <select
                  className={controlClass}
                  value={manual.windDeg}
                  onChange={(e) => setManual({ ...manual, windDeg: e.target.value })}
                >
                  <option value="">Not set</option>
                  {DIR_OPTIONS.map((dir) => (
                    <option key={dir.deg} value={dir.deg}>
                      {dir.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={`Gust (${unitWind})`}>
                <input
                  className={controlClass}
                  inputMode="decimal"
                  value={manual.gust}
                  onChange={(e) => setManual({ ...manual, gust: e.target.value })}
                />
              </Field>
              <Field label="UV high">
                <input
                  className={controlClass}
                  inputMode="decimal"
                  value={manual.uvMax}
                  onChange={(e) => setManual({ ...manual, uvMax: e.target.value })}
                />
              </Field>
              <Field label={`Rain (${unitPrecip})`}>
                <input
                  className={controlClass}
                  inputMode="decimal"
                  value={manual.precip}
                  onChange={(e) => setManual({ ...manual, precip: e.target.value })}
                />
              </Field>
              <Field label="Chance of rain (%)">
                <input
                  className={controlClass}
                  inputMode="decimal"
                  value={manual.precipChance}
                  onChange={(e) => setManual({ ...manual, precipChance: e.target.value })}
                />
              </Field>
              <Field label="Cloud (%)">
                <input
                  className={controlClass}
                  inputMode="decimal"
                  value={manual.cloud}
                  onChange={(e) => setManual({ ...manual, cloud: e.target.value })}
                />
              </Field>
              <Field label={`Dew point (${unitTemp})`}>
                <input
                  className={controlClass}
                  inputMode="decimal"
                  value={manual.dew}
                  onChange={(e) => setManual({ ...manual, dew: e.target.value })}
                />
              </Field>
              <Field label={`Pressure (${unitPressure})`}>
                <input
                  className={controlClass}
                  inputMode="decimal"
                  value={manual.pressure}
                  onChange={(e) => setManual({ ...manual, pressure: e.target.value })}
                />
              </Field>
              <Field label={`High (${unitTemp})`}>
                <input
                  className={controlClass}
                  inputMode="decimal"
                  value={manual.tempMax}
                  onChange={(e) => setManual({ ...manual, tempMax: e.target.value })}
                />
              </Field>
              <Field label={`Low (${unitTemp})`}>
                <input
                  className={controlClass}
                  inputMode="decimal"
                  value={manual.tempMin}
                  onChange={(e) => setManual({ ...manual, tempMin: e.target.value })}
                />
              </Field>
            </div>
          ) : null}
          {formError ? <p className="text-sm text-danger">{formError}</p> : null}
          <Button type="submit" size="block">
            Use these numbers
          </Button>
          <Button variant="ghost" onClick={() => setMode("view")}>
            Cancel
          </Button>
        </form>
      ) : null}

      {air.error ? <p className="mt-3 text-sm text-danger">{air.error}</p> : null}
    </Panel>
  );
}
