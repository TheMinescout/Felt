import { z } from "zod";
import {
  CATEGORIES,
  COMFORTS,
  FEELS,
  PERIODS,
  type Garment,
  type Outing,
  type Units,
  type FeelTarget,
} from "../felt/types.ts";
import { DEFAULT_REMINDERS, type ReminderPrefs } from "../felt/reminders.ts";
import {
  DEFAULT_RECOMMENDATION_MODE,
  RECOMMENDATION_MODES,
  type RecommendationMode,
} from "../ai/modes.ts";

/**
 * What "export" writes and "import" accepts.
 *
 * Deliberately only the user's own data: the journal, the closet those entries
 * point at, and the settings that shape recommendations. Cached weather and the
 * half-typed draft stay behind — they are rebuilt, not remembered.
 */
export const BACKUP_SCHEMA = 1;

export type BackupData = {
  units: Units;
  feelTarget: FeelTarget;
  garments: Garment[];
  outings: Outing[];
  reminders: ReminderPrefs;
  aiEnabled: boolean;
  recommendationMode: RecommendationMode;
};

export type Backup = {
  app: "felt";
  schema: typeof BACKUP_SCHEMA;
  exportedAt: string;
  data: BackupData;
};

const categoryIds = CATEGORIES.map((c) => c.id) as [Garment["category"], ...Garment["category"][]];

const warmthSchema = z
  .number()
  .int()
  .min(1)
  .max(5)
  .transform((value) => value as Garment["warmth"]);

const garmentSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: z.enum(categoryIds),
  warmth: warmthSchema,
  createdAt: z.string(),
});

const hourlySchema = z.object({
  at: z.string(),
  tempC: z.number().nullable(),
  feelsC: z.number().nullable(),
  humidity: z.number().nullable(),
  precipMm: z.number().nullable(),
  precipChance: z.number().nullable(),
  windKmh: z.number().nullable(),
  gustKmh: z.number().nullable(),
  uv: z.number().nullable(),
  cloud: z.number().nullable(),
  code: z.number().nullable(),
});

const weatherSchema = z.object({
  source: z.enum(["location", "city", "manual"]),
  place: z.string(),
  observedAt: z.string(),
  tempC: z.number(),
  feelsC: z.number(),
  humidity: z.number(),
  windKmh: z.number(),
  gustKmh: z.number().nullable(),
  windDeg: z.number().nullable(),
  uv: z.number(),
  uvMax: z.number().nullable(),
  precipMm: z.number().nullable(),
  precipChance: z.number().nullable(),
  cloud: z.number().nullable(),
  dewC: z.number().nullable(),
  pressureHpa: z.number().nullable(),
  tempMinC: z.number().nullable(),
  tempMaxC: z.number().nullable(),
  code: z.number().nullable(),
  condition: z.string(),
  // Optional so an export from before hourly detail still imports.
  hourly: z.array(hourlySchema).optional(),
  timezone: z.string().nullable().optional(),
});

const outingSchema = z.object({
  id: z.string().min(1),
  date: z.string(),
  period: z.enum(PERIODS.map((p) => p.id) as [Outing["period"], ...Outing["period"][]]),
  garmentIds: z.array(z.string()),
  weather: weatherSchema.nullable(),
  comfort: z
    .enum(
      COMFORTS.map((c) => c.id) as [
        NonNullable<Outing["comfort"]>,
        ...NonNullable<Outing["comfort"]>[],
      ],
    )
    .nullable(),
  note: z.string(),
  // Missing on exports from before outfits could be excluded: keep learning from them.
  includeInLearning: z.boolean().default(true),
  createdAt: z.string(),
});

const remindersSchema = z.object({
  enabled: z.boolean(),
  morningOn: z.boolean(),
  morningTime: z.string(),
  eveningOn: z.boolean(),
  eveningTime: z.string(),
});

const dataSchema = z.object({
  units: z.enum(["imperial", "metric"]),
  feelTarget: z.enum(FEELS.map((f) => f.id) as [FeelTarget, ...FeelTarget[]]),
  garments: z.array(garmentSchema),
  outings: z.array(outingSchema),
  reminders: remindersSchema,
  aiEnabled: z.boolean().default(false),
  // Missing on exports from before the mode existed: keep the algorithm in charge.
  recommendationMode: z
    .enum(RECOMMENDATION_MODES.map((m) => m.id) as [RecommendationMode, ...RecommendationMode[]])
    .default(DEFAULT_RECOMMENDATION_MODE),
});

const backupSchema = z.object({
  app: z.literal("felt"),
  schema: z.number().int(),
  exportedAt: z.string(),
  data: dataSchema,
});

export function buildBackup(data: BackupData, now: Date = new Date()): Backup {
  return {
    app: "felt",
    schema: BACKUP_SCHEMA,
    exportedAt: now.toISOString(),
    data,
  };
}

export function backupFilename(now: Date = new Date()): string {
  return `felt-${now.toISOString().slice(0, 10)}.json`;
}

export type ParseResult =
  { ok: true; backup: Backup; from: "backup" | "browser-store" } | { ok: false; error: string };

/**
 * Accepts both a Felt export and a raw `felt-journal-v1` blob lifted out of a
 * browser's localStorage, which is how someone moves a year of entries from the
 * web app into the installed one.
 */
export function parseBackup(text: string): ParseResult {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file is not JSON. Pick a Felt export." };
  }

  const fromBrowserStore = isBrowserStore(json);
  const candidate = fromBrowserStore ? browserStoreToBackup(json) : json;

  const parsed = backupSchema.safeParse(candidate);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.join(".") || "data";
    return {
      ok: false,
      error: `That does not look like a Felt export (${where}: ${issue?.message ?? "unexpected shape"}).`,
    };
  }
  if (parsed.data.schema > BACKUP_SCHEMA) {
    return {
      ok: false,
      error: "That export comes from a newer Felt. Update the app, then import again.",
    };
  }

  return {
    ok: true,
    from: fromBrowserStore ? "browser-store" : "backup",
    backup: {
      ...parsed.data,
      schema: BACKUP_SCHEMA,
      data: {
        ...parsed.data.data,
        reminders: { ...DEFAULT_REMINDERS, ...parsed.data.data.reminders },
      },
    },
  };
}

function isBrowserStore(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const state = (value as { state?: unknown }).state;
  const keys = ["outings", "garments", "units"] as const;
  return Boolean(
    state && typeof state === "object" && keys.some((key) => key in (state as object)),
  );
}

function browserStoreToBackup(value: unknown): unknown {
  const state = (value as { state: Record<string, unknown> }).state;
  return {
    app: "felt",
    schema: BACKUP_SCHEMA,
    exportedAt: new Date().toISOString(),
    data: {
      units: state.units ?? "imperial",
      feelTarget: state.feelTarget ?? "right",
      garments: state.garments ?? [],
      outings: state.outings ?? [],
      reminders: state.reminders ?? DEFAULT_REMINDERS,
      aiEnabled: false,
      recommendationMode: state.recommendationMode ?? DEFAULT_RECOMMENDATION_MODE,
    },
  };
}

/** How much is in a backup, for a sentence the user can check before importing. */
export function describeBackup(backup: Backup): string {
  const { outings, garments } = backup.data;
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return `${plural(outings.length, "entry", "entries")} and ${plural(garments.length, "garment", "garments")}`;
}

/** Garment ids an imported journal refers to but that are not in the file. */
export function missingGarments(backup: Backup): string[] {
  const known = new Set(backup.data.garments.map((g) => g.id));
  const referenced = new Set(backup.data.outings.flatMap((o) => o.garmentIds));
  return [...referenced].filter((id) => !known.has(id));
}
