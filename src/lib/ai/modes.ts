/**
 * Who has the final say over the outfit shown in "Wear this".
 *
 * `algorithm` is the default and the behaviour of every release so far: the
 * deterministic engine picks, and on-device AI may only explain. The two AI
 * modes let the model revise (`assisted`) or choose (`led`), but never bypass
 * validation. The type lives apart from the native bridge so the store, the
 * backup schema, and the UI can share it without loading Capacitor.
 */
export type RecommendationMode = "algorithm" | "assisted" | "led";

export type AiRecommendationMode = Exclude<RecommendationMode, "algorithm">;

export const DEFAULT_RECOMMENDATION_MODE: RecommendationMode = "algorithm";

export const RECOMMENDATION_MODES: {
  id: RecommendationMode;
  label: string;
  summary: string;
  detail: string;
}[] = [
  {
    id: "algorithm",
    label: "Algorithm-led",
    summary: "Felt's rules choose the outfit.",
    detail: "AI can explain the suggestion but never changes the pieces. Works with AI off.",
  },
  {
    id: "assisted",
    label: "AI-assisted",
    summary: "The algorithm starts, AI may revise.",
    detail:
      "Gemini Nano can swap or add pieces from your closet when the weather and journal justify it.",
  },
  {
    id: "led",
    label: "AI-led",
    summary: "AI chooses, Felt validates.",
    detail:
      "Gemini Nano picks the outfit from your closet. Felt rejects missing pieces and unsafe picks.",
  },
];

export function isRecommendationMode(value: unknown): value is RecommendationMode {
  return value === "algorithm" || value === "assisted" || value === "led";
}

/** Older installs and older exports have no mode: they keep the algorithm. */
export function normalizeRecommendationMode(value: unknown): RecommendationMode {
  return isRecommendationMode(value) ? value : DEFAULT_RECOMMENDATION_MODE;
}

export function modeLabel(mode: RecommendationMode): string {
  return RECOMMENDATION_MODES.find((item) => item.id === mode)?.label ?? "Algorithm-led";
}

export function isAiMode(mode: RecommendationMode): mode is AiRecommendationMode {
  return mode === "assisted" || mode === "led";
}
