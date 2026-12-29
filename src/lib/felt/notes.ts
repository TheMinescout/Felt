/**
 * Deterministic note handling: every device gets this, with no AI involved.
 *
 * A note is free text ("wore the merino crew, still cold in the wind"). The
 * keywords and the one-line reading are derived from that text each time they
 * are shown, so they can never drift from the note or need storing.
 */
export type NoteSignal = "cold" | "warm" | "wet" | "windy" | "sunny" | "comfortable";

const STOPWORDS = new Set(
  `a about above after again against all almost along also although always am among an and another any anybody
  anything are around as at away back be became because been before being below between both but by came can
  cannot could did do does doing done down during each either else enough even ever every few for from further
  get gets got had has have having he her here hers herself him himself his how however i if in into is it its
  itself just keep kept know knows last later least less let like long made make makes many may maybe me might
  more most much must my myself near need needs never new next no nobody none nor not nothing now of off often on
  once one only or other others otherwise our ours ourselves out over own perhaps put quite rather really said
  same say says see seemed seems several she should since so some somebody someone something sometimes still
  such than that the their theirs them themselves then there these they thing things this those though through
  thus to today together too toward under until up upon us use used very want wants was way we wear wearing wore
  well were what whatever when where whether which while who whom whose why will with within without would yet
  you your yours yourself yourselves today tonight morning afternoon evening day days time`
    .split(/\s+/)
    .filter(Boolean),
);

const SIGNAL_WORDS: Record<NoteSignal, string[]> = {
  cold: ["cold", "chilly", "freezing", "froze", "frozen", "cool", "shiver", "shivering", "colder"],
  warm: ["warm", "hot", "sweating", "sweat", "overheated", "boiling", "stuffy", "warmer"],
  wet: [
    "rain",
    "rainy",
    "rained",
    "wet",
    "drizzle",
    "drizzled",
    "soaked",
    "downpour",
    "snow",
    "snowy",
    "sleet",
  ],
  windy: ["wind", "windy", "gust", "gusty", "breeze", "breezy", "blustery"],
  sunny: ["sun", "sunny", "glare", "sunburn", "bright", "shade"],
  comfortable: ["comfortable", "comfy", "perfect", "right", "great", "fine", "good", "happy"],
};

const SIGNAL_PHRASE: Record<NoteSignal, string> = {
  cold: "cold",
  warm: "warm",
  wet: "wet",
  windy: "windy",
  sunny: "sunny",
  comfortable: "comfortable",
};

const SIGNAL_ORDER: NoteSignal[] = ["cold", "warm", "wet", "windy", "sunny", "comfortable"];

export function noteWords(note: string): string[] {
  return note
    .toLowerCase()
    .replace(/[’']/g, "")
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3 && !/^\d+$/.test(word));
}

/**
 * The words worth keeping, in the order they were written. Stopwords and
 * one-letter noise are dropped, and a plural shares the slot of its singular so
 * "shell" is not listed twice for "shells".
 */
export function extractKeywords(note: string, limit = 6): string[] {
  const seen = new Set<string>();
  const keywords: string[] = [];
  for (const word of noteWords(note)) {
    if (STOPWORDS.has(word)) continue;
    const key = word.length > 4 && word.endsWith("s") ? word.slice(0, -1) : word;
    if (seen.has(key)) continue;
    seen.add(key);
    keywords.push(word);
    if (keywords.length >= limit) break;
  }
  return keywords;
}

export function noteSignals(note: string): NoteSignal[] {
  const words = new Set(noteWords(note));
  return SIGNAL_ORDER.filter((signal) => SIGNAL_WORDS[signal].some((word) => words.has(word)));
}

export type NoteInterpretation = {
  keywords: string[];
  signals: NoteSignal[];
  /** One plain sentence, empty for an empty note. */
  summary: string;
};

export function interpretNote(note: string, limit = 6): NoteInterpretation {
  const text = note.trim();
  if (!text) return { keywords: [], signals: [], summary: "" };
  const keywords = extractKeywords(text, limit);
  const signals = noteSignals(text);
  const parts: string[] = [];
  if (signals.length)
    parts.push(`Sounds ${joinWords(signals.map((signal) => SIGNAL_PHRASE[signal]))}.`);
  if (keywords.length) parts.push(`Keywords: ${keywords.join(", ")}.`);
  return { keywords, signals, summary: parts.join(" ") };
}

function joinWords(words: string[]): string {
  if (words.length <= 1) return words[0] ?? "";
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}
