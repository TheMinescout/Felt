import { useState } from "react";
import { Button } from "@/components/ui/button";
import { summarize } from "@/lib/felt/recommend";
import { useFelt } from "@/lib/felt/store";
import {
  FEELS,
  type FeelTarget,
  type Garment,
  type Outing,
  type Period,
  type Units,
  type Weather,
} from "@/lib/felt/types";
import { formatShortDay, formatTemp, formatWind, localDate } from "@/lib/felt/units";
import {
  defaultRangeAt,
  periodOfRange,
  rangeClock,
  rangeForecast,
  rangeFromPeriod,
  weatherForWindow,
  windowOfRange,
  type ForecastCore,
  type WearRange,
} from "@/lib/felt/windows";
import { learningOutings } from "@/lib/felt/learning";
import { AiOutfitNote } from "./ai-outfit";
import { useOutfit } from "./use-outfit";
import { useAir } from "./air";
import { AdviceReviewCard } from "./advice-review";
import { useClientNow, useWindowNow } from "./now";
import { WearRangePicker } from "./range-picker";
import { CitySearch, QuietAction, WeatherFacts, WindowPicker, WearSummary } from "./weather-panel";
import { ChoiceRow, Panel } from "./ui";

const CONFIDENCE: Record<"early" | "fair" | "solid", string> = {
  early: "Early read",
  fair: "Fair read",
  solid: "Solid read",
};

export function Advise() {
  const now = useClientNow();
  const clock = useWindowNow();
  const [chosen, setChosen] = useState<WearRange | null>(null);
  const [searching, setSearching] = useState(false);
  const range = chosen ?? (clock ? defaultRangeAt(clock) : rangeFromPeriod("all-day"));
  // `recommend()` keys a little of its wording on the nearest named period.
  const activePeriod = windowOfRange(range) ?? periodOfRange(range);
  const units = useFelt((s) => s.units);
  const feel = useFelt((s) => s.feelTarget);
  const setFeel = useFelt((s) => s.setFeelTarget);
  const garments = useFelt((s) => s.garments);
  const outings = useFelt((s) => s.outings);
  const weather = useFelt((s) => s.lastWeather);
  const air = useAir();
  const summary = summarize(garments, outings, units);
  const forecast = weather && clock ? rangeForecast(weather, range, clock) : null;
  // Advice is judged on the hours still ahead in the chosen range.
  const windowAir = weather && forecast ? weatherForWindow(weather, forecast) : weather;
  const learned = learningOutings(outings);
  const todayIso = now ? localDate(now) : null;
  const weatherDay = weather ? localDate(new Date(weather.observedAt)) : null;

  return (
    <div className="space-y-8 lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start lg:gap-10 lg:space-y-0">
      <div className="space-y-8">
        <div>
          <h1 className="font-display text-2xl tracking-tight">Advice</h1>
          <p className="text-sm text-muted">
            How you want to feel, then what to put on for this air.
          </p>
        </div>

        <ChoiceRow
          label="How you want to feel"
          value={feel}
          options={FEELS.map((item) => ({ id: item.id as FeelTarget, label: item.label }))}
          onChange={setFeel}
        />

        <div className="space-y-3">
          <WearRangePicker value={range} onChange={setChosen} now={clock} />
          <WindowPicker
            value={windowOfRange(range)}
            onChange={(period) => setChosen(rangeFromPeriod(period))}
            now={clock}
            disablePast
          />
          <p className="text-xs text-subtle">
            Drag both handles, or keep it simple with a part of the day.
          </p>
        </div>

        {weather ? (
          <Panel className="space-y-4">
            <WeatherFacts weather={weather} units={units} now={now} />
            <WearSummary weather={weather} range={range} units={units} now={clock} />
            {todayIso && weatherDay && weatherDay !== todayIso ? (
              <p className="text-sm text-muted">
                This reading is from {formatShortDay(weatherDay)}, not today.
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-x-5 border-t border-line pt-3">
              <QuietAction disabled={air.busy} onClick={() => void air.fromDevice()}>
                {air.busy ? "Reading the air" : "Update location"}
              </QuietAction>
              <QuietAction disabled={air.busy} onClick={() => setSearching((v) => !v)}>
                Search a city
              </QuietAction>
            </div>
            {searching ? (
              <CitySearch
                busy={air.busy}
                onPick={(hit) => {
                  void air.fromCity(hit).then((ok) => {
                    if (ok) setSearching(false);
                  });
                }}
              />
            ) : null}
            {air.error ? <p className="text-sm text-danger">{air.error}</p> : null}
          </Panel>
        ) : (
          <Panel className="space-y-3">
            <h2 className="font-display text-xl tracking-tight">No air yet</h2>
            <p className="text-sm text-muted">
              Use your location or search a city. You can also enter numbers on Today.
            </p>
            <Button size="block" disabled={air.busy} onClick={() => void air.fromDevice()}>
              {air.busy ? "Reading the air" : "Use my location"}
            </Button>
            <CitySearch
              busy={air.busy}
              onPick={(hit) => {
                void air.fromCity(hit);
              }}
            />
            {air.error ? <p className="text-sm text-danger">{air.error}</p> : null}
          </Panel>
        )}

        {windowAir ? (
          <AdvicePanel
            garments={garments}
            outings={outings}
            weather={windowAir}
            feel={feel}
            units={units}
            period={activePeriod}
            forecast={forecast}
            rangeLabel={windowOfRange(range) ?? rangeClock(range)}
            learnedDays={learned.filter((outing) => outing.comfort).length}
            excludedDays={outings.length - learned.length}
          />
        ) : null}
      </div>

      <div className="space-y-8">
        <section className="space-y-3">
          <h2 className="font-display text-xl tracking-tight">{summary.title}</h2>
          {summary.lines.map((line) => (
            <p key={line} className="text-sm text-muted">
              {line}
            </p>
          ))}
        </section>
      </div>
    </div>
  );
}

/**
 * The advice panel asks for the outfit once and shows whichever authority the
 * user picked. The algorithm's outfit is already on screen while AI thinks, so
 * there is never a blank or invalid recommendation.
 */
function AdvicePanel({
  garments,
  outings,
  weather,
  feel,
  units,
  period,
  forecast,
  rangeLabel,
  learnedDays,
  excludedDays,
}: {
  garments: Garment[];
  outings: Outing[];
  weather: Weather;
  feel: FeelTarget;
  units: Units;
  period: Period;
  forecast: ForecastCore | null;
  rangeLabel: string;
  learnedDays: number;
  excludedDays: number;
}) {
  const { advice, ai, mode } = useOutfit({
    garments,
    outings,
    weather,
    feel,
    units,
    period,
    forecast,
  });

  return (
    <Panel className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-xl tracking-tight">{advice.title}</h2>
        <p className="text-xs text-muted">{CONFIDENCE[advice.confidence]}</p>
      </div>
      <p className="text-sm text-muted">{advice.detail}</p>
      {advice.picks.length > 0 ? (
        <ul className="border-t border-line">
          {advice.picks.map((pick) => (
            <li
              key={pick.id}
              className="flex items-baseline justify-between gap-3 border-b border-line py-3"
            >
              <span className="font-medium">{pick.name}</span>
              <span className="text-sm text-muted">{pick.category}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {advice.gaps.map((gap) => (
        <p key={gap} className="text-sm text-muted">
          {gap}
        </p>
      ))}
      <AiOutfitNote ai={ai} />
      <AdviceReviewCard
        mode={mode}
        advice={advice}
        feel={feel}
        period={rangeLabel}
        weatherLine={`${formatTemp(weather.tempC, units)}, ${formatWind(weather.windKmh, units)}, ${weather.condition}`}
        learnedDays={learnedDays}
        excludedDays={excludedDays}
      />
    </Panel>
  );
}
