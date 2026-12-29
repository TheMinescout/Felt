import type { Advice } from "../felt/recommend.ts";
import type { NoteInterpretation } from "../felt/notes.ts";
import {
  adviceReviewPrompt,
  noteSummaryPrompt,
  parseAdviceReview,
  type AdviceReview,
} from "./prompts.ts";
import { isNativeApp, nativePlatform } from "../native/platform.ts";
import { OnDeviceAi, type NativeAi, type NativeAiAvailability } from "../native/ai.ts";

/**
 * Capability, not assumption.
 *
 * `status` comes from ML Kit's FeatureStatus: 3 available, 1 downloadable (the
 * model is supported but not installed), 0 unavailable (no suitable AICore on
 * this device). Only `available` is treated as usable.
 */
export type AiStatus = {
  usable: boolean;
  state: "available" | "downloadable" | "unavailable" | "unsupported" | "error";
  engine: string | null;
  /** Plain sentence for Settings, always honest about where it would run. */
  reason: string;
  onDevice: boolean;
};

const ENGINE = "Gemini Nano (Android AICore)";

export function aiStatusFromNative(
  result: NativeAiAvailability | null,
  platform: "android" | "ios" | "web",
): AiStatus {
  if (platform === "web") {
    return {
      usable: false,
      state: "unsupported",
      engine: null,
      reason: "On-device AI needs the installed Android app.",
      onDevice: false,
    };
  }
  if (platform === "ios") {
    return {
      usable: false,
      state: "unsupported",
      engine: null,
      reason: "On-device AI is not wired up for iOS yet.",
      onDevice: false,
    };
  }
  if (!result) {
    return {
      usable: false,
      state: "error",
      engine: null,
      reason: "The on-device AI check did not answer.",
      onDevice: true,
    };
  }
  if (result.available) {
    return {
      usable: true,
      state: "available",
      engine: result.engine ?? ENGINE,
      reason: `Available on this device via ${result.engine ?? ENGINE}.`,
      onDevice: true,
    };
  }
  if (result.status === 1 || result.status === 2) {
    return {
      usable: false,
      state: "downloadable",
      engine: ENGINE,
      reason: `${ENGINE} can be installed on this device, but is not ready yet.`,
      onDevice: true,
    };
  }
  return {
    usable: false,
    state: "unavailable",
    engine: null,
    reason: result.reason ?? "This device does not offer a suitable on-device model.",
    onDevice: true,
  };
}

type Deps = {
  platform: "android" | "ios" | "web";
  native: Pick<NativeAi, "availability" | "generate"> | null;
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
      usable: false,
      state: "error",
      engine: null,
      reason: error instanceof Error ? error.message : "The on-device AI check failed.",
      onDevice: true,
    };
  }
}

export type AiTextResult =
  { ok: true; text: string; engine: string; onDevice: boolean } | { ok: false; reason: string };

export type AiDeps = {
  enabled: boolean;
  platform?: "android" | "ios" | "web";
  native?: Pick<NativeAi, "availability" | "generate"> | null;
};

async function generate(prompt: string, overrides: AiDeps): Promise<AiTextResult> {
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
    return { ok: true, text: clean, engine: engine ?? status.engine ?? ENGINE, onDevice: true };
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
  return generate(noteSummaryPrompt(note, interpretation), overrides);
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
  const result = await generate(adviceReviewPrompt(input), overrides);
  if (!result.ok) return result;
  const review = parseAdviceReview(result.text);
  if (!review) return { ok: false, reason: "The on-device check gave no readable answer." };
  return { ok: true, review, engine: result.engine, onDevice: result.onDevice };
}
