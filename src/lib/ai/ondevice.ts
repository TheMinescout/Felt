import type { Advice } from "../felt/recommend.ts";
import type { NoteInterpretation } from "../felt/notes.ts";
import {
  adviceReviewPrompt,
  noteSummaryPrompt,
  parseAdviceReview,
  type AdviceReview,
} from "./prompts.ts";
import { isNativeApp, nativePlatform } from "../native/platform.ts";
import {
  OnDeviceAi,
  type NativeAi,
  type NativeAiAvailability,
  type NativeAiConfig,
  type NativeAiProbe,
} from "../native/ai.ts";

/**
 * Capability, not assumption.
 *
 * Felt asks Android for the Gemini Nano 4 Fast client first
 * (`ModelReleaseStage.PREVIEW` + `ModelPreference.FAST`), because that is the
 * model an AICore Developer Preview install provides. The stable/default client
 * is checked separately and reported as its own capability, so a preview model
 * is never claimed from a different client, and an exception never becomes a
 * misleading "not installed".
 *
 * `status` comes from ML Kit's FeatureStatus: 3 available, 2 downloading,
 * 1 downloadable (supported but not installed), 0 unavailable (no suitable
 * AICore on this device). Only `available` is treated as usable.
 */
export type AiState =
  "available" | "downloadable" | "downloading" | "unavailable" | "unsupported" | "error";

export type AiStatus = {
  usable: boolean;
  state: AiState;
  engine: string | null;
  /** The configured client that answered; the preview-fast one is first choice. */
  config: NativeAiConfig | null;
  /** Active runtime variant reported by the SDK, e.g. `nano-v4-fast`. */
  model: string | null;
  /** True only when the PREVIEW + FAST client itself answered available. */
  previewFast: boolean;
  /** The stable/default client answered available, as its own capability. */
  stableAvailable: boolean;
  /** The model is supported but not downloaded: only a tap starts a download. */
  canDownload: boolean;
  /** Plain sentence for Settings, always honest about where it would run. */
  reason: string;
  onDevice: boolean;
};

const ENGINE = "Gemini Nano (Android AICore)";
const PREVIEW_FAST = "Gemini Nano 4 Fast (preview)";

function stateFromStatus(status: number | undefined): AiState {
  if (status === 3) return "available";
  if (status === 2) return "downloading";
  if (status === 1) return "downloadable";
  if (status === 0) return "unavailable";
  return "error";
}

function probeState(probe: NativeAiProbe | null | undefined): AiState | null {
  if (!probe) return null;
  return probe.state ?? stateFromStatus(probe.status);
}

function unsupportedStatus(reason: string): AiStatus {
  return {
    usable: false,
    state: "unsupported",
    engine: null,
    config: null,
    model: null,
    previewFast: false,
    stableAvailable: false,
    canDownload: false,
    reason,
    onDevice: false,
  };
}

export function aiStatusFromNative(
  result: NativeAiAvailability | null,
  platform: "android" | "ios" | "web",
): AiStatus {
  if (platform === "web") return unsupportedStatus("On-device AI needs the installed Android app.");
  if (platform === "ios") return unsupportedStatus("On-device AI is not wired up for iOS yet.");
  if (!result) {
    return {
      usable: false,
      state: "error",
      engine: null,
      config: null,
      model: null,
      previewFast: false,
      stableAvailable: false,
      canDownload: false,
      reason: "The on-device AI check did not answer.",
      onDevice: true,
    };
  }

  const state = result.state ?? stateFromStatus(result.status);
  const config = result.config ?? null;
  const model = result.model ?? null;
  const previewState = probeState(result.previewFast);
  const stableState = probeState(result.stable);
  const stableAvailable = stableState === "available";
  const canDownload =
    result.downloadable === true ||
    previewState === "downloadable" ||
    stableState === "downloadable";
  const common = {
    config,
    model,
    stableAvailable,
    canDownload,
    onDevice: true,
  };

  if (result.available && state === "available") {
    if (config === "stable-default") {
      return {
        ...common,
        usable: true,
        state: "available",
        engine: result.engine ?? ENGINE,
        previewFast: false,
        reason:
          `The stable Gemini Nano model is ready on this device${model ? ` (${model})` : ""}. ` +
          (previewState === "downloadable"
            ? "The Gemini Nano 4 Fast preview is not installed; you can download it from Settings."
            : "The Gemini Nano 4 Fast preview is not available here."),
      };
    }
    if (config === "preview-fast") {
      return {
        ...common,
        usable: true,
        state: "available",
        engine: result.engine ?? PREVIEW_FAST,
        previewFast: true,
        reason: `Gemini Nano 4 Fast (preview) is ready on this device${model ? ` (${model})` : ""}.`,
      };
    }
    // An older bridge that does not say which client answered: usable, but the
    // preview model is not claimed on its behalf.
    return {
      ...common,
      usable: true,
      state: "available",
      engine: result.engine ?? ENGINE,
      previewFast: false,
      reason: `On-device AI is ready on this device via ${result.engine ?? ENGINE}${model ? ` (${model})` : ""}.`,
    };
  }

  if (state === "downloadable" || state === "downloading") {
    const label = config === "stable-default" ? ENGINE : PREVIEW_FAST;
    return {
      ...common,
      usable: false,
      state,
      engine: label,
      previewFast: false,
      canDownload: state === "downloadable",
      reason:
        state === "downloading"
          ? `${label} is downloading on this device. AI stays off until it is ready.`
          : `${label} is supported on this device but not downloaded yet. Download it from Settings when you want to use it.`,
    };
  }

  if (state === "unavailable") {
    return {
      ...common,
      usable: false,
      state: "unavailable",
      engine: null,
      previewFast: false,
      reason:
        result.reason ??
        `This device does not offer the Gemini Nano 4 Fast preview, and no stable Gemini Nano model is ready.`,
    };
  }

  return {
    ...common,
    usable: false,
    state: "error",
    engine: null,
    previewFast: false,
    canDownload: false,
    reason: result.reason ?? "The on-device AI check failed.",
  };
}

type Deps = {
  platform: "android" | "ios" | "web";
  native: Pick<NativeAi, "availability" | "generate" | "download"> | null;
};

function deps(): Deps {
  try {
    const platform = nativePlatform();
    const native = platform === "android" && isNativeApp() ? OnDeviceAi : null;
    return { platform, native };
  } catch {
    // Server render and plain Node have no Capacitor bridge.
    return { platform: "web", native: null };
  }
}

export async function detectOnDeviceAi(overrides?: Partial<Deps>): Promise<AiStatus> {
  const base = deps();
  const { platform, native } = { ...base, ...overrides };
  if (platform !== "android" || !native) return aiStatusFromNative(null, platform);
  try {
    return aiStatusFromNative(await native.availability(), platform);
  } catch (error) {
    return {
      ...unsupportedStatus(""),
      onDevice: true,
      state: "error",
      reason: error instanceof Error ? error.message : "The on-device AI check failed.",
    };
  }
}

/**
 * Starts the model download the user asked for. Nothing calls this on its own:
 * a DOWNLOADABLE status only ever offers the action.
 */
export async function downloadOnDeviceModel(
  overrides?: Partial<Pick<Deps, "platform" | "native">>,
): Promise<{ ok: boolean; reason: string }> {
  const base = deps();
  const platform = overrides?.platform ?? base.platform;
  const native = overrides && "native" in overrides ? overrides.native : base.native;
  if (platform !== "android" || !native) {
    return { ok: false, reason: "On-device AI needs the installed Android app." };
  }
  if (!native.download) {
    return { ok: false, reason: "Use the AICore app to download the model on this build." };
  }
  try {
    const result = await native.download();
    return result.started
      ? { ok: true, reason: "The download has started. Check again in a moment." }
      : { ok: false, reason: result.reason ?? "The download did not start." };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : "The download did not start.",
    };
  }
}

export type AiTextResult =
  { ok: true; text: string; engine: string; onDevice: boolean } | { ok: false; reason: string };

export type AiDeps = {
  enabled: boolean;
  platform?: "android" | "ios" | "web";
  native?: Pick<NativeAi, "availability" | "generate" | "download"> | null;
};

export async function generateOnDevice(prompt: string, overrides: AiDeps): Promise<AiTextResult> {
  if (!overrides.enabled) return { ok: false, reason: "On-device AI is turned off." };
  const base = deps();
  const platform = overrides.platform ?? base.platform;
  const native = overrides.native !== undefined ? overrides.native : base.native;
  if (platform !== "android" || !native) {
    return {
      ok: false,
      reason:
        platform === "web"
          ? "On-device AI needs the installed Android app. Keyword notes still work."
          : "On-device AI is not available on this platform.",
    };
  }
  try {
    const status = aiStatusFromNative(await native.availability(), platform);
    if (!status.usable) return { ok: false, reason: status.reason };
    const { text, engine } = await native.generate({ prompt });
    const clean = text.trim();
    if (!clean) return { ok: false, reason: "The on-device model returned nothing." };
    return {
      ok: true,
      text: clean,
      engine: engine ?? status.engine ?? ENGINE,
      onDevice: true,
    };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : "The on-device model failed.",
    };
  }
}

export async function summarizeNoteOnDevice(
  note: string,
  interpretation: NoteInterpretation,
  overrides: AiDeps,
): Promise<AiTextResult> {
  if (!note.trim()) return { ok: false, reason: "There is no note to summarize." };
  return generateOnDevice(noteSummaryPrompt(note, interpretation), overrides);
}

export type AiAdviceReviewResult =
  | { ok: true; review: AdviceReview; engine: string; onDevice: boolean }
  | { ok: false; reason: string };

export async function reviewAdviceOnDevice(
  input: {
    advice: Advice;
    feel: string;
    period: string;
    weatherLine: string;
    learnedDays: number;
    excludedDays: number;
  },
  overrides: AiDeps,
): Promise<AiAdviceReviewResult> {
  const result = await generateOnDevice(adviceReviewPrompt(input), overrides);
  if (!result.ok) return result;
  const review = parseAdviceReview(result.text);
  if (!review) return { ok: false, reason: "The on-device check gave no readable answer." };
  return { ok: true, review, engine: result.engine, onDevice: result.onDevice };
}
