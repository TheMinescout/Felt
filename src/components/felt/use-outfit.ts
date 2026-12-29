import { useEffect, useRef, useState } from "react";
import { recommend, type Advice } from "@/lib/felt/recommend";
import { useFelt } from "@/lib/felt/store";
import type { FeelTarget, Garment, Outing, Period, Units, Weather } from "@/lib/felt/types";
import type { ForecastCore } from "@/lib/felt/windows";
import { generateOutfitWithAi, outfitRequestKey, type AiOutfitResult } from "@/lib/ai/outfit";
import {
  isAiMode,
  normalizeRecommendationMode,
  type AiRecommendationMode,
  type RecommendationMode,
} from "@/lib/ai/modes";

/**
 * The one place the screen decides which outfit to show.
 *
 * The deterministic recommendation is always computed and always shown first.
 * In an AI mode the model is asked in the background; only a validated answer
 * replaces the algorithm's outfit, and a failure leaves the deterministic one
 * in place with the reason attached.
 */
export type AiOutfitState =
  | { state: "off" }
  | { state: "running"; mode: AiRecommendationMode }
  | { state: "failed"; reason: string }
  | {
      state: "changed";
      mode: AiRecommendationMode;
      engine: string;
      rationale: string;
      changes: string[];
    }
  | { state: "kept"; mode: AiRecommendationMode; engine: string; rationale: string };

export type OutfitView = {
  advice: Advice;
  mode: RecommendationMode;
  aiEnabled: boolean;
  ai: AiOutfitState;
};

export function useOutfit(input: {
  garments: Garment[];
  outings: Outing[];
  weather: Weather;
  feel: FeelTarget;
  units: Units;
  period: Period;
  forecast?: ForecastCore | null;
}): OutfitView {
  const mode = normalizeRecommendationMode(useFelt((s) => s.recommendationMode));
  const aiEnabled = useFelt((s) => s.aiEnabled);
  const base = recommend(input);
  const request = { ...input, base };
  const key = outfitRequestKey(mode, aiEnabled, request);
  const latest = useRef({ request, mode });
  latest.current = { request, mode };
  const [result, setResult] = useState<{ key: string; value: AiOutfitResult } | null>(null);

  useEffect(() => {
    if (!aiEnabled || !isAiMode(mode)) {
      setResult(null);
      return;
    }
    let alive = true;
    const current = latest.current;
    if (!isAiMode(current.mode)) return;
    void generateOutfitWithAi({ ...current.request, mode: current.mode }, { enabled: true })
      .then((value) => {
        if (alive) setResult({ key, value });
      })
      .catch((error: unknown) => {
        if (!alive) return;
        setResult({
          key,
          value: {
            ok: false,
            mode,
            reason: error instanceof Error ? error.message : "The on-device model failed.",
          },
        });
      });
    return () => {
      alive = false;
    };
  }, [key, mode, aiEnabled]);

  const settled = result?.key === key ? result.value : null;
  const ai: AiOutfitState =
    !aiEnabled || !isAiMode(mode)
      ? { state: "off" }
      : !settled
        ? { state: "running", mode }
        : settled.ok
          ? settled.changed
            ? {
                state: "changed",
                mode: settled.mode,
                engine: settled.engine,
                rationale: settled.rationale,
                changes: settled.changes,
              }
            : {
                state: "kept",
                mode: settled.mode,
                engine: settled.engine,
                rationale: settled.rationale,
              }
          : { state: "failed", reason: settled.reason };

  return {
    advice: settled?.ok ? settled.advice : base,
    mode,
    aiEnabled,
    ai,
  };
}
