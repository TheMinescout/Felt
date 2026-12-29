import { useFelt } from "@/lib/felt/store";
import type { FeelTarget, Garment, Outing, Period, Units, Weather } from "@/lib/felt/types";
import { cn } from "@/lib/utils";
import { weatherForWindow, windowForecast, type WindowForecast } from "@/lib/felt/windows";
import { AiOutfitNote } from "./ai-outfit";
import { useOutfit } from "./use-outfit";
import { usePeriodNow, useWindowNow } from "./now";
import { Panel } from "./ui";

const CONFIDENCE: Record<"early" | "fair" | "solid", string> = {
  early: "Early read",
  fair: "Fair read",
  solid: "Solid read",
};

/**
 * The one-line answer to "what do I wear", on the screen where you log it.
 * The working detail — feel target, gaps, patterns — stays in Advice.
 */
export function Suggestion({
  onOpenAdvice,
  className,
}: {
  onOpenAdvice: () => void;
  className?: string;
}) {
  const garments = useFelt((s) => s.garments);
  const outings = useFelt((s) => s.outings);
  const weather = useFelt((s) => s.lastWeather);
  const feel = useFelt((s) => s.feelTarget);
  const units = useFelt((s) => s.units);
  const period = usePeriodNow();
  const now = useWindowNow();

  if (!weather || garments.length === 0) return null;
  return (
    <SuggestionBody
      garments={garments}
      outings={outings}
      weather={weather}
      feel={feel}
      units={units}
      period={period}
      forecast={now ? windowForecast(weather, period, now) : null}
      onOpenAdvice={onOpenAdvice}
      className={className}
    />
  );
}

function SuggestionBody({
  garments,
  outings,
  weather,
  feel,
  units,
  period,
  forecast,
  onOpenAdvice,
  className,
}: {
  garments: Garment[];
  outings: Outing[];
  weather: Weather;
  feel: FeelTarget;
  units: Units;
  period: Period;
  forecast: WindowForecast | null;
  onOpenAdvice: () => void;
  className?: string;
}) {
  const windowAir = forecast ? weatherForWindow(weather, forecast) : weather;
  const { advice, ai } = useOutfit({
    garments,
    outings,
    weather: windowAir,
    feel,
    units,
    period,
    forecast,
  });

  return (
    <Panel className={cn("space-y-2", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-lg tracking-tight">{advice.title}</h2>
        <p className="text-xs text-subtle">{CONFIDENCE[advice.confidence]}</p>
      </div>
      {advice.picks.length > 0 ? (
        <p className="text-sm">{advice.picks.map((pick) => pick.name).join(" · ")}</p>
      ) : null}
      <AiOutfitNote ai={ai} compact />
      <button
        type="button"
        onClick={onOpenAdvice}
        className="press focus-ring min-h-11 text-sm font-medium text-accent"
      >
        Why this, and what is missing
      </button>
    </Panel>
  );
}
