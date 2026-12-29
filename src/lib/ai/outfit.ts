import type {
  Category,
  FeelTarget,
  Garment,
  Outing,
  Period,
  Units,
  Weather,
} from "../felt/types.ts";
import { categoryLabel, comfortLabel, periodLabel } from "../felt/types.ts";
import {
  type Advice,
  type AdvicePick,
  gapsFor,
  requiredCategories,
  summarize,
  toPicks,
  weatherSimilarity,
} from "../felt/recommend.ts";
import {
  formatPercent,
  formatPrecip,
  formatShortDay,
  formatTemp,
  formatUv,
  formatWind,
} from "../felt/units.ts";
import type { ForecastCore } from "../felt/windows.ts";
import { generateOnDevice, type AiDeps } from "./ondevice.ts";
import { outfitPrompt, parseOutfitReply } from "./prompts.ts";
import type { AiRecommendationMode, RecommendationMode } from "./modes.ts";

/**
 * The AI side of the recommendation modes.
 *
 * Everything here is deterministic except the single model call: the prompt is
 * built from the closet, the window's forecast, the journal summary, and only
 * the notes that resemble this air. Whatever the model answers is parsed and
 * then validated against the same hard constraints the algorithm uses before it
 * can replace the outfit. A rejected answer never leaves the user without one.
 */

const TORSO: Category[] = ["base", "mid", "shell"];
/** Required by the air, not merely nice: wind, rain, sun, and cold. */
const SAFETY: Category[] = ["shell", "head", "hands"];
const NOTE_LIMIT = 4;

export type OutfitRequest = {
  mode: AiRecommendationMode;
  garments: Garment[];
  outings: Outing[];
  weather: Weather;
  feel: FeelTarget;
  period: Period;
  units: Units;
  /** The algorithm's outfit, which AI-assisted starts from and every failure falls back to. */
  base: Advice;
  /** The hourly span still ahead, when the reading has it. */
  forecast?: ForecastCore | null;
};

export type AiOutfitResult =
  | {
      ok: true;
      mode: AiRecommendationMode;
      advice: Advice;
      /** False when the model kept the algorithm's exact picks. */
      changed: boolean;
      changes: string[];
      rationale: string;
      engine: string;
      onDevice: boolean;
    }
  | { ok: false; mode: AiRecommendationMode; reason: string };

/** The journal is filtered, not dumped: only notes that resemble this air. */
export function relevantNotes(
  outings: Outing[],
  weather: Weather,
  units: Units,
  limit = NOTE_LIMIT,
): string[] {
  return outings
    .filter((outing) => outing.note.trim().length > 0)
    .map((outing) => {
      const similarity = outing.weather ? weatherSimilarity(weather, outing.weather) : 0.15;
      const off = outing.comfort && outing.comfort !== "right" ? 0.1 : 0;
      return { outing, score: similarity + off };
    })
    .sort((a, b) => b.score - a.score || b.outing.createdAt.localeCompare(a.outing.createdAt))
    .slice(0, limit)
    .map(({ outing }) => {
      const when = `${formatShortDay(outing.date)} ${periodLabel(outing.period).toLowerCase()}`;
      const felt = outing.comfort ? `, ${comfortLabel(outing.comfort).toLowerCase()}` : "";
      const air = outing.weather ? `, ${formatTemp(outing.weather.tempC, units)}` : "";
      return `- ${when}${felt}${air}: "${outing.note.trim().slice(0, 140)}"`;
    });
}

export function hourlyLine(forecast: ForecastCore | null | undefined, units: Units): string | null {
  if (!forecast) return null;
  const bits = [
    `${formatTemp(forecast.tempLowC, units)} to ${formatTemp(forecast.tempHighC, units)}`,
  ];
  if (forecast.precipChance != null) bits.push(`rain ${formatPercent(forecast.precipChance)}`);
  if (forecast.precipMm > 0) bits.push(`wet ${formatPrecip(forecast.precipMm, units)}`);
  bits.push(`wind ${formatWind(forecast.windKmh, units)}`);
  if (forecast.gustKmh != null) bits.push(`gusts ${formatWind(forecast.gustKmh, units)}`);
  if (forecast.uvMax != null) bits.push(`UV ${formatUv(forecast.uvMax)}`);
  if (forecast.humidity != null) bits.push(`humidity ${formatPercent(forecast.humidity)}`);
  bits.push(`${forecast.hours} hours of ${forecast.label}`);
  return bits.join(", ");
}

export type OutfitCheck = { ok: true; ids: string[] } | { ok: false; reason: string };

/**
 * The hard constraints. A model may choose differently from the algorithm, but
 * it may not choose a piece the user does not own, repeat a piece, leave the
 * body uncovered, or skip protection the air calls for.
 */
export function validateAiOutfit(
  ids: string[],
  input: { garments: Garment[]; weather: Weather; feel: FeelTarget; period: Period },
): OutfitCheck {
  if (!ids.length) {
    return {
      ok: false,
      reason: "The on-device model chose nothing, so the algorithm's outfit stands.",
    };
  }
  const byId = new Map(input.garments.map((garment) => [garment.id, garment]));
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) {
      return {
        ok: false,
        reason: "The on-device model named the same piece twice, so the algorithm's outfit stands.",
      };
    }
    seen.add(id);
    if (!byId.has(id)) {
      return {
        ok: false,
        reason:
          "The on-device model named a piece that is not in your closet, so the algorithm's outfit stands.",
      };
    }
  }

  const chosen = ids.map((id) => byId.get(id) as Garment);
  const has = (categories: Category[]) => chosen.some((g) => categories.includes(g.category));
  const owns = (categories: Category[]) =>
    input.garments.some((g) => categories.includes(g.category));
  const cover = (categories: Category[], what: string) => {
    if (owns(categories) && !has(categories)) {
      return {
        ok: false as const,
        reason: `The on-device outfit left out ${what}, so the algorithm's outfit stands.`,
      };
    }
    return null;
  };

  const missing =
    cover(TORSO, "anything for your torso") ??
    cover(["bottom"], "a bottom") ??
    cover(["feet"], "footwear");
  if (missing) return missing;

  const required = requiredCategories(input.weather, input.feel, input.period);
  for (const category of SAFETY) {
    if (required.includes(category) && owns([category]) && !has([category])) {
      return {
        ok: false,
        reason: `The on-device outfit left out a ${categoryLabel(category).toLowerCase()} the conditions call for, so the algorithm's outfit stands.`,
      };
    }
  }

  return { ok: true, ids };
}

/** What the model actually changed, in the user's words. */
export function describeChanges(before: AdvicePick[], after: AdvicePick[]): string[] {
  const beforeIds = new Set(before.map((pick) => pick.id));
  const afterIds = new Set(after.map((pick) => pick.id));
  const lines: string[] = [];
  for (const pick of before) {
    if (!afterIds.has(pick.id)) lines.push(`Left off the ${pick.name}.`);
  }
  for (const pick of after) {
    if (!beforeIds.has(pick.id)) lines.push(`Added the ${pick.name}.`);
  }
  return lines;
}

function sameOutfit(a: AdvicePick[], b: AdvicePick[]): boolean {
  if (a.length !== b.length) return false;
  const ids = new Set(a.map((pick) => pick.id));
  return b.every((pick) => ids.has(pick.id));
}

export function adviceFromAi(input: {
  mode: AiRecommendationMode;
  base: Advice;
  ids: string[];
  reason: string;
  garments: Garment[];
  weather: Weather;
  feel: FeelTarget;
  period: Period;
}): Advice {
  const picks = toPicks(input.ids, input.garments);
  const changes = describeChanges(input.base.picks, picks);
  const lead =
    input.mode === "led"
      ? "On-device AI chose this outfit."
      : "On-device AI revised the algorithm's outfit.";
  const detail = [lead, input.reason, ...changes]
    .filter((part) => part.trim().length > 0)
    .join(" ");
  return {
    confidence: input.base.confidence,
    title: input.mode === "led" ? "AI picked this" : "AI revised this",
    detail,
    picks,
    gaps: gapsFor(input.ids, input.garments, input.weather, input.feel, input.period),
  };
}

export function buildOutfitPrompt(request: OutfitRequest) {
  const summary = summarize(request.garments, request.outings, request.units);
  return outfitPrompt({
    mode: request.mode,
    feel: request.feel,
    period: request.period,
    windowLine: `${formatTemp(request.weather.tempC, request.units)}, ${formatWind(request.weather.windKmh, request.units)}, ${request.weather.condition}`,
    hourlyLine: hourlyLine(request.forecast, request.units),
    closet: request.garments.map((garment) => ({
      id: garment.id,
      name: garment.name,
      category: categoryLabel(garment.category),
      warmth: garment.warmth,
    })),
    algorithmPicks: request.base.picks,
    summaryLines: summary.lines,
    journalLines: relevantNotes(request.outings, request.weather, request.units),
  });
}

/**
 * One model call, then validation. A failure is reported, never hidden: the
 * caller keeps showing the algorithm's outfit and says AI was unavailable.
 */
export async function generateOutfitWithAi(
  request: OutfitRequest,
  deps: AiDeps,
): Promise<AiOutfitResult> {
  const result = await generateOnDevice(buildOutfitPrompt(request), deps);
  if (!result.ok) return { ok: false, mode: request.mode, reason: result.reason };

  const reply = parseOutfitReply(result.text);
  if (!reply) {
    return {
      ok: false,
      mode: request.mode,
      reason: "The on-device model's answer was not usable, so the algorithm's outfit stands.",
    };
  }
  const checked = validateAiOutfit(reply.ids, request);
  if (!checked.ok) return { ok: false, mode: request.mode, reason: checked.reason };

  const advice = adviceFromAi({
    mode: request.mode,
    base: request.base,
    ids: checked.ids,
    reason: reply.reason,
    garments: request.garments,
    weather: request.weather,
    feel: request.feel,
    period: request.period,
  });

  return {
    ok: true,
    mode: request.mode,
    advice,
    changed: !sameOutfit(request.base.picks, advice.picks),
    changes: describeChanges(request.base.picks, advice.picks),
    rationale: reply.reason,
    engine: result.engine,
    onDevice: result.onDevice,
  };
}

/** A stable key for "this exact request", so the UI only re-asks when it matters. */
export function outfitRequestKey(
  mode: RecommendationMode,
  enabled: boolean,
  request: Omit<OutfitRequest, "mode">,
): string {
  return [
    mode,
    enabled ? "ai-on" : "ai-off",
    request.base.picks.map((pick) => pick.id).join(","),
    request.base.detail,
    request.feel,
    request.period,
    request.units,
    request.weather.tempC,
    request.weather.windKmh,
    request.weather.humidity,
    request.weather.uv,
    request.weather.uvMax,
    request.weather.precipMm,
    request.weather.condition,
    request.forecast?.startISO ?? "",
    request.forecast?.endISO ?? "",
    request.garments.map((g) => `${g.id}:${g.warmth}:${g.category}`).join(","),
    request.outings
      .map((o) => `${o.id}:${o.note}:${o.comfort}:${o.weather?.tempC ?? ""}`)
      .join("|"),
  ].join("~");
}
