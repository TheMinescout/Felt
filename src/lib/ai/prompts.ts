import type { Advice } from "../felt/recommend.ts";
import type { NoteInterpretation } from "../felt/notes.ts";

/**
 * Prompts are kept here, apart from the native bridge, so what the model is
 * asked stays reviewable and testable. Both prompts ask for short plain text and
 * repeat that the deterministic app output is the authority.
 */
export function noteSummaryPrompt(note: string, interpretation: NoteInterpretation): string {
  return [
    "You are helping with a private outfit journal stored on this phone.",
    "Rewrite the note below as one short sentence (max 25 words).",
    "Only use what the note says. Do not invent weather, clothes, or feelings.",
    `Note: ${note.trim()}`,
    `Clues already found on the device: ${interpretation.summary || "none"}.`,
    "Answer with the sentence only.",
  ].join("\n");
}

export function adviceReviewPrompt(input: {
  advice: Advice;
  feel: string;
  period: string;
  weatherLine: string;
  learnedDays: number;
  excludedDays: number;
}): string {
  const picks = input.advice.picks.map((pick) => `${pick.name} (${pick.category})`).join(", ");
  return [
    "You are double-checking an outfit suggestion from a fixed, rules-based algorithm.",
    "You cannot change the suggestion or the user's preferences.",
    "Say whether the suggestion is consistent with the stated weather and feel target.",
    "Reply in this exact shape:",
    "AGREE: <one sentence>",
    "or",
    "FLAG: <one sentence naming the inconsistency>",
    `Weather for the window: ${input.weatherLine}.`,
    `Feel target: ${input.feel}. Part of the day: ${input.period}.`,
    `Algorithm output: ${input.advice.detail}`,
    `Pieces: ${picks || "none"}. Gaps: ${input.advice.gaps.join(" ") || "none"}.`,
    `Rated days used: ${input.learnedDays}. Excluded from learning: ${input.excludedDays}.`,
  ].join("\n");
}

export type AdviceReview = {
  verdict: "agrees" | "flags";
  comment: string;
};

/**
 * The model's reply is advisory text. Anything that does not start with AGREE
 * or FLAG is treated as a flag, so a confusing answer can never read as a
 * silent endorsement.
 */
export function parseAdviceReview(text: string): AdviceReview | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const match = /^(AGREE|FLAG)\s*:?\s*([\s\S]*)$/i.exec(trimmed);
  if (!match) {
    return { verdict: "flags", comment: trimmed.slice(0, 240) };
  }
  const comment = (match[2] ?? "").trim().replace(/\s+/g, " ").slice(0, 240);
  return { verdict: match[1].toUpperCase() === "AGREE" ? "agrees" : "flags", comment };
}
