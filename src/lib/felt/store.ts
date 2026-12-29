import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import { appStorage } from "@/lib/native/storage";
import type {
  Comfort,
  Draft,
  FeelTarget,
  Garment,
  Outing,
  Period,
  Units,
  Warmth,
  Weather,
} from "./types.ts";
import { localDate } from "./units.ts";
import { DEFAULT_REMINDERS, type ReminderPrefs } from "./reminders.ts";
import { normalizeOutings } from "./learning.ts";
import { migrateFeltState } from "./persist.ts";
import { DEFAULT_RECOMMENDATION_MODE, type RecommendationMode } from "../ai/modes.ts";
import {
  DEFAULT_UPDATE_STATE,
  type UpdateOutcome,
  type UpdateState,
  type VersionManifest,
} from "../updates/version.ts";

type NewGarment = {
  name: string;
  category: Garment["category"];
  warmth: Warmth;
};

type FeltStore = {
  units: Units;
  feelTarget: FeelTarget;
  garments: Garment[];
  outings: Outing[];
  lastWeather: Weather | null;
  draft: Draft;
  reminders: ReminderPrefs;
  /** Off by default: on-device AI is opt-in and never required. */
  aiEnabled: boolean;
  /** Who chooses the outfit: the algorithm (default), or on-device AI. */
  recommendationMode: RecommendationMode;
  updates: UpdateState;
  setReminders: (patch: Partial<ReminderPrefs>) => void;
  setAiEnabled: (enabled: boolean) => void;
  setRecommendationMode: (mode: RecommendationMode) => void;
  recordUpdateCheck: (input: {
    outcome: UpdateOutcome;
    latest: VersionManifest | null;
    at: string;
  }) => void;
  dismissUpdate: (version: string) => void;
  setUnits: (units: Units) => void;
  setFeelTarget: (feel: FeelTarget) => void;
  setLastWeather: (weather: Weather | null) => void;
  setDraftPeriod: (period: Period) => void;
  toggleDraftGarment: (id: string) => void;
  setDraftGarments: (ids: string[]) => void;
  setDraftComfort: (comfort: Comfort | null) => void;
  setDraftNote: (note: string) => void;
  addGarment: (input: NewGarment) => Garment | null;
  renameGarment: (id: string, name: string) => void;
  setGarmentWarmth: (id: string, warmth: Warmth) => void;
  setGarmentCategory: (id: string, category: Garment["category"]) => void;
  removeGarment: (id: string) => void;
  addOuting: () => string | null;
  editOuting: (
    id: string,
    patch: Partial<
      Pick<Outing, "period" | "garmentIds" | "comfort" | "note" | "includeInLearning">
    >,
  ) => void;
  removeOuting: (id: string) => void;
  restoreOuting: (outing: Outing) => void;
  replaceData: (data: {
    units: Units;
    feelTarget: FeelTarget;
    garments: Garment[];
    outings: Outing[];
    reminders: ReminderPrefs;
    aiEnabled?: boolean;
    recommendationMode?: RecommendationMode;
  }) => void;
};

const emptyDraft = (): Draft => ({
  period: "all-day",
  garmentIds: [],
  comfort: null,
  note: "",
});

function uid(): string {
  return crypto.randomUUID();
}

const serverStorage: StateStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

/** Server render has no storage; the app itself keeps data on the device. */
function storage(): StateStorage {
  if (typeof window === "undefined") return serverStorage;
  return appStorage;
}

export const useFelt = create<FeltStore>()(
  persist(
    (set, get) => ({
      units: "imperial",
      feelTarget: "right",
      garments: [],
      outings: [],
      lastWeather: null,
      draft: emptyDraft(),
      reminders: DEFAULT_REMINDERS,
      aiEnabled: false,
      recommendationMode: DEFAULT_RECOMMENDATION_MODE,
      updates: DEFAULT_UPDATE_STATE,
      setReminders: (patch) => set((s) => ({ reminders: { ...s.reminders, ...patch } })),
      setAiEnabled: (aiEnabled) => set({ aiEnabled }),
      setRecommendationMode: (recommendationMode) => set({ recommendationMode }),
      recordUpdateCheck: ({ outcome, latest, at }) =>
        set((s) => ({
          updates: {
            ...s.updates,
            lastCheckedAt: at,
            lastOutcome: outcome,
            latest: latest ?? s.updates.latest,
          },
        })),
      dismissUpdate: (version) =>
        set((s) => ({ updates: { ...s.updates, dismissedVersion: version } })),
      setUnits: (units) => set({ units }),
      setFeelTarget: (feelTarget) => set({ feelTarget }),
      setLastWeather: (lastWeather) => set({ lastWeather }),
      setDraftPeriod: (period) => set((s) => ({ draft: { ...s.draft, period } })),
      toggleDraftGarment: (id) =>
        set((s) => {
          const has = s.draft.garmentIds.includes(id);
          return {
            draft: {
              ...s.draft,
              garmentIds: has
                ? s.draft.garmentIds.filter((x) => x !== id)
                : [...s.draft.garmentIds, id],
            },
          };
        }),
      setDraftGarments: (garmentIds) => set((s) => ({ draft: { ...s.draft, garmentIds } })),
      setDraftComfort: (comfort) => set((s) => ({ draft: { ...s.draft, comfort } })),
      setDraftNote: (note) => set((s) => ({ draft: { ...s.draft, note: note.slice(0, 180) } })),
      addGarment: (input) => {
        const name = input.name.trim().slice(0, 40);
        if (!name) return null;
        const garment: Garment = {
          id: uid(),
          name,
          category: input.category,
          warmth: input.warmth,
          createdAt: new Date().toISOString(),
        };
        set((s) => ({ garments: [...s.garments, garment] }));
        return garment;
      },
      renameGarment: (id, name) => {
        const next = name.trim().slice(0, 40);
        if (!next) return;
        set((s) => ({
          garments: s.garments.map((g) => (g.id === id ? { ...g, name: next } : g)),
        }));
      },
      setGarmentWarmth: (id, warmth) =>
        set((s) => ({
          garments: s.garments.map((g) => (g.id === id ? { ...g, warmth } : g)),
        })),
      setGarmentCategory: (id, category) =>
        set((s) => ({
          garments: s.garments.map((g) => (g.id === id ? { ...g, category } : g)),
        })),
      removeGarment: (id) =>
        set((s) => ({
          garments: s.garments.filter((g) => g.id !== id),
          draft: { ...s.draft, garmentIds: s.draft.garmentIds.filter((x) => x !== id) },
        })),
      addOuting: () => {
        const s = get();
        if (s.draft.garmentIds.length === 0) return null;
        const outing: Outing = {
          id: uid(),
          date: localDate(),
          period: s.draft.period,
          garmentIds: [...s.draft.garmentIds],
          weather: s.lastWeather ? { ...s.lastWeather } : null,
          comfort: s.draft.comfort,
          note: s.draft.note.trim(),
          includeInLearning: true,
          createdAt: new Date().toISOString(),
        };
        set({
          outings: [outing, ...s.outings],
          draft: { ...s.draft, garmentIds: [], comfort: null, note: "" },
        });
        return outing.id;
      },
      editOuting: (id, patch) =>
        set((s) => ({
          outings: s.outings.map((o) =>
            o.id === id
              ? { ...o, ...patch, note: patch.note != null ? patch.note.slice(0, 180) : o.note }
              : o,
          ),
        })),
      restoreOuting: (outing) =>
        set((s) => ({
          outings: [...s.outings, outing].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        })),
      replaceData: (data) =>
        set((s) => ({
          units: data.units,
          feelTarget: data.feelTarget,
          garments: data.garments,
          outings: normalizeOutings(data.outings),
          reminders: data.reminders,
          aiEnabled: data.aiEnabled ?? s.aiEnabled,
          recommendationMode: data.recommendationMode ?? s.recommendationMode,
        })),
      removeOuting: (id) => set((s) => ({ outings: s.outings.filter((o) => o.id !== id) })),
    }),
    {
      name: "felt-journal-v1",
      version: 4,
      skipHydration: true,
      storage: createJSONStorage(storage),
      partialize: (s) => ({
        units: s.units,
        feelTarget: s.feelTarget,
        garments: s.garments,
        outings: s.outings,
        lastWeather: s.lastWeather,
        draft: s.draft,
        reminders: s.reminders,
        aiEnabled: s.aiEnabled,
        recommendationMode: s.recommendationMode,
        updates: s.updates,
      }),
      migrate: (persisted, version) => migrateFeltState(persisted, version) as FeltStore,
    },
  ),
);
