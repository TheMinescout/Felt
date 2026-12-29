export const CATEGORIES = [
  { id: "base", label: "Base" },
  { id: "mid", label: "Midlayer" },
  { id: "shell", label: "Shell" },
  { id: "bottom", label: "Bottom" },
  { id: "feet", label: "Footwear" },
  { id: "head", label: "Head" },
  { id: "hands", label: "Hands" },
  { id: "extra", label: "Extra" },
] as const;

export type Category = (typeof CATEGORIES)[number]["id"];

export const WARMTHS = [
  { id: 1, label: "Airy" },
  { id: 2, label: "Light" },
  { id: 3, label: "Medium" },
  { id: 4, label: "Warm" },
  { id: 5, label: "Heavy" },
] as const;

export type Warmth = (typeof WARMTHS)[number]["id"];

export const PERIODS = [
  { id: "morning", label: "Morning" },
  { id: "midday", label: "Midday" },
  { id: "afternoon", label: "Afternoon" },
  { id: "evening", label: "Evening" },
  { id: "all-day", label: "All day" },
] as const;

export type Period = (typeof PERIODS)[number]["id"];

export const COMFORTS = [
  { id: "freezing", label: "Freezing", value: -2 },
  { id: "cold", label: "Cold", value: -1.2 },
  { id: "cool", label: "Cool", value: -0.45 },
  { id: "right", label: "Just right", value: 0 },
  { id: "warm", label: "Warm", value: 0.55 },
  { id: "hot", label: "Hot", value: 1.25 },
  { id: "sweltering", label: "Sweltering", value: 2 },
] as const;

export type Comfort = (typeof COMFORTS)[number]["id"];

export const FEELS = [
  { id: "cooler", label: "A bit cool", value: -0.45 },
  { id: "right", label: "Just right", value: 0 },
  { id: "warmer", label: "A bit warm", value: 0.55 },
] as const;

export type FeelTarget = (typeof FEELS)[number]["id"];

export type Units = "imperial" | "metric";

export type Garment = {
  id: string;
  name: string;
  category: Category;
  warmth: Warmth;
  createdAt: string;
};

/** One hour of the forecast, kept so a window can be judged across its hours. */
export type HourlyPoint = {
  /** ISO instant. Local clock time is derived from it, never stored as text. */
  at: string;
  tempC: number | null;
  feelsC: number | null;
  humidity: number | null;
  precipMm: number | null;
  precipChance: number | null;
  windKmh: number | null;
  gustKmh: number | null;
  uv: number | null;
  cloud: number | null;
  code: number | null;
};

export type Weather = {
  source: "location" | "city" | "manual";
  place: string;
  observedAt: string;
  tempC: number;
  feelsC: number;
  humidity: number;
  windKmh: number;
  gustKmh: number | null;
  windDeg: number | null;
  uv: number;
  uvMax: number | null;
  precipMm: number | null;
  precipChance: number | null;
  cloud: number | null;
  dewC: number | null;
  pressureHpa: number | null;
  tempMinC: number | null;
  tempMaxC: number | null;
  code: number | null;
  condition: string;
  /** Absent on hand-entered readings and on readings stored before windows existed. */
  hourly?: HourlyPoint[];
  timezone?: string | null;
};

export type Outing = {
  id: string;
  date: string;
  period: Period;
  garmentIds: string[];
  /** Null when it was logged before anyone read the air: the clothes still count. */
  weather: Weather | null;
  comfort: Comfort | null;
  note: string;
  /**
   * Whether this outing is evidence for recommendations. Independent from the
   * journal entry itself: excluding never deletes or hides the record.
   */
  includeInLearning: boolean;
  createdAt: string;
};

export type Draft = {
  period: Period;
  garmentIds: string[];
  comfort: Comfort | null;
  note: string;
};

export function categoryLabel(id: Category): string {
  return CATEGORIES.find((c) => c.id === id)?.label ?? id;
}

export function periodLabel(id: Period): string {
  return PERIODS.find((p) => p.id === id)?.label ?? id;
}

export function comfortLabel(id: Comfort): string {
  return COMFORTS.find((c) => c.id === id)?.label ?? id;
}

export function comfortValue(id: Comfort): number {
  return COMFORTS.find((c) => c.id === id)?.value ?? 0;
}

export function feelValue(id: FeelTarget): number {
  return FEELS.find((f) => f.id === id)?.value ?? 0;
}

export function warmthLabel(id: Warmth): string {
  return WARMTHS.find((w) => w.id === id)?.label ?? String(id);
}

export const STARTERS: { name: string; category: Category; warmth: Warmth }[] = [
  { name: "Cotton tee", category: "base", warmth: 2 },
  { name: "Oxford shirt", category: "base", warmth: 2 },
  { name: "Merino crew", category: "mid", warmth: 4 },
  { name: "Light fleece", category: "mid", warmth: 4 },
  { name: "Rain shell", category: "shell", warmth: 3 },
  { name: "Wool coat", category: "shell", warmth: 5 },
  { name: "Chinos", category: "bottom", warmth: 3 },
  { name: "Denim", category: "bottom", warmth: 3 },
  { name: "Shorts", category: "bottom", warmth: 1 },
  { name: "Sneakers", category: "feet", warmth: 2 },
  { name: "Boots", category: "feet", warmth: 4 },
  { name: "Cap", category: "head", warmth: 1 },
  { name: "Beanie", category: "head", warmth: 4 },
  { name: "Gloves", category: "hands", warmth: 4 },
];
