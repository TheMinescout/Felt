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

export type OutfitPromptInput = {
  mode: "assisted" | "led";
  feel: string;
  period: string;
  /** The window in words: "12 PM–5 PM, 14°, 10 km/h, Rain". */
  windowLine: string;
  /** Low/high/rain/UV across the hours still ahead, when the forecast has them. */
  hourlyLine: string | null;
  closet: { id: string; name: string; category: string; warmth: number }[];
  algorithmPicks: { id: string; name: string; category: string }[];
  summaryLines: string[];
  /** Only the journal notes that resemble this air, newest first. */
  journalLines: string[];
};

/**
 * The outfit prompt hands the model facts and ids, not a wardrobe to imagine.
 * The id list is the only vocabulary it may answer with; the deterministic
 * validator rejects anything else afterwards.
 */
export function outfitPrompt(input: OutfitPromptInput): string {
  const closet = input.closet.map(
    (item) => `- ${item.id} | ${item.name} | ${item.category} | warmth ${item.warmth}`,
  );
  const lines = [
    "You are choosing clothes for one person from the clothes they actually own on this phone.",
    "Only use ids from the closet list below. Never invent a piece, a brand, or a memory.",
    input.mode === "led"
      ? "Choose the outfit yourself from the closet, using the weather and the journal."
      : "Start from the algorithm's outfit. Change it only where the weather, closet, or journal gives a concrete reason, and make the change worth making rather than rewording it.",
    `Weather for the wear window: ${input.windowLine}.`,
  ];
  if (input.hourlyLine) lines.push(`Across the window: ${input.hourlyLine}.`);
  lines.push(`Feel target: ${input.feel}. Part of the day: ${input.period}.`);
  lines.push("Closet (id | name | category | warmth 1-5):", ...closet);
  if (input.summaryLines.length) {
    lines.push(`What the app learned from the journal: ${input.summaryLines.join(" ")}`);
  }
  if (input.journalLines.length) {
    lines.push("Relevant journal notes (observed, not assumptions):", ...input.journalLines);
  } else {
    lines.push("Relevant journal notes: none recorded for air like this.");
  }
  if (input.mode === "assisted") {
    const picks = input.algorithmPicks.map((pick) => `${pick.id} (${pick.name})`).join(", ");
    lines.push(`The algorithm's outfit: ${picks || "none"}.`);
  }
  lines.push(
    "Treat the notes as what happened, not as preferences you may extend. Do not assume anything the journal does not show.",
    'Answer with JSON only, no prose: {"ids": ["<closet id>", "..."], "reason": "<one short sentence>"}',
  );
  return lines.join("\n");
}

export type OutfitReply = { ids: string[]; reason: string };

const MAX_REPLY_IDS = 12;

/**
 * Structured answers are read defensively: fenced JSON and a sentence around
 * the object are tolerated, anything without a usable id list is not. The ids
 * are still only candidates until the closet validator has seen them.
 */
export function parseOutfitReply(text: string): OutfitReply | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let body: unknown;
  try {
    body = JSON.parse(trimmed.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!body || typeof body !== "object") return null;
  const record = body as Record<string, unknown>;
  const rawIds = record.ids;
  if (!Array.isArray(rawIds)) return null;
  const ids: string[] = [];
  for (const value of rawIds) {
    if (typeof value !== "string") return null;
    const id = value.trim();
    if (!id) return null;
    if (!ids.includes(id)) ids.push(id);
  }
  if (!ids.length || ids.length > MAX_REPLY_IDS) return null;
  const reason =
    typeof record.reason === "string"
      ? record.reason.trim().replace(/\s+/g, " ").slice(0, 200)
      : "";
  return { ids, reason };
}
