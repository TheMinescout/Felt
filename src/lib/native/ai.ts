import { registerPlugin } from "@capacitor/core";

/**
 * Android's on-device model (Gemini Nano, served by AICore), through ML Kit's
 * GenAI Prompt API. The plugin is only present in the Android shell; every
 * caller checks `isNativeApp()` first, so the browser and the server render
 * never touch it.
 *
 * `config` names the client that produced the answer: Felt asks for
 * PREVIEW + FAST first (Gemini Nano 4 Fast) and reports the stable/default
 * client separately. `model` is the SDK's own `getBaseModelName()` value, such
 * as `nano-v4-fast`.
 */
export type NativeAiState =
  | "available"
  | "downloadable"
  | "downloading"
  | "unavailable"
  | "error";

export type NativeAiConfig = "preview-fast" | "stable-default";

export type NativeAiProbe = {
  /** ML Kit FeatureStatus: 0 unavailable, 1 downloadable, 2 downloading, 3 available. */
  status?: number;
  state?: NativeAiState;
  model?: string | null;
  reason?: string;
};

export type NativeAiAvailability = {
  available: boolean;
  /** The status of the client that answered (preview-fast, else stable). */
  status?: number;
  state?: NativeAiState;
  config?: NativeAiConfig;
  /** Active runtime variant from getBaseModelName(), e.g. "nano-v4-fast". */
  model?: string | null;
  engine?: string;
  reason?: string;
  /** True when the model is supported here but not downloaded yet. */
  downloadable?: boolean;
  /** The PREVIEW + FAST probe, reported on its own. */
  previewFast?: NativeAiProbe | null;
  /** The stable/default probe, checked separately. */
  stable?: NativeAiProbe | null;
};

export type NativeAi = {
  availability: () => Promise<NativeAiAvailability>;
  generate: (options: { prompt: string }) => Promise<{
    text: string;
    engine?: string;
    model?: string | null;
  }>;
  /** User-initiated download; never called without tapping the Settings action. */
  download?: () => Promise<{ started: boolean; reason?: string }>;
};

export const OnDeviceAi = registerPlugin<NativeAi>("FeltOnDeviceAi");
