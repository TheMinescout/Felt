import { registerPlugin } from "@capacitor/core";

/**
 * Android's on-device model (Gemini Nano, served by AICore), through ML Kit's
 * GenAI Prompt API. The plugin is only present in the Android shell; every
 * caller checks `isNativeApp()` first, so the browser and the server render
 * never touch it.
 */
export type NativeAiAvailability = {
  available: boolean;
  /** ML Kit FeatureStatus: 0 unavailable, 1 downloadable, 2 downloading, 3 available. */
  status?: number;
  engine?: string;
  reason?: string;
};

export type NativeAi = {
  availability: () => Promise<NativeAiAvailability>;
  generate: (options: { prompt: string }) => Promise<{ text: string; engine?: string }>;
};

export const OnDeviceAi = registerPlugin<NativeAi>("FeltOnDeviceAi");
