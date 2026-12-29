import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  aiStatusFromNative,
  detectOnDeviceAi,
  downloadOnDeviceModel,
  reviewAdviceOnDevice,
  summarizeNoteOnDevice,
  type AiDeps,
} from "./ondevice.ts";
import type { NativeAi } from "../native/ai.ts";
import { interpretNote } from "../felt/notes.ts";
import type { Advice } from "../felt/recommend.ts";

const fakeNative = (overrides: Partial<NativeAi> = {}): NativeAi => ({
  availability: async () => ({ available: true, status: 3, engine: "Gemini Nano" }),
  generate: async () => ({ text: "Cold, windy, and the merino held up.", engine: "Gemini Nano" }),
  ...overrides,
});

const advice: Advice = {
  confidence: "early",
  title: "A first guess",
  detail: "Aiming to feel just right. Chosen from the warmth you set on each piece.",
  picks: [{ id: "tee", name: "Cotton tee", category: "Base" }],
  gaps: [],
};

const note = "Wore the merino crew, still cold in the wind.";

describe("aiStatusFromNative", () => {
  it("is unsupported in a browser", () => {
    const status = aiStatusFromNative(null, "web");
    assert.equal(status.usable, false);
    assert.equal(status.state, "unsupported");
    assert.match(status.reason, /Android app/);
  });

  it("uses a ready on-device model", () => {
    const status = aiStatusFromNative({ available: true, status: 3 }, "android");
    assert.equal(status.usable, true);
    assert.equal(status.state, "available");
    assert.equal(status.onDevice, true);
  });

  it("treats a downloadable or missing model as not usable, with a reason", () => {
    const downloadable = aiStatusFromNative({ available: false, status: 1 }, "android");
    assert.equal(downloadable.usable, false);
    assert.equal(downloadable.state, "downloadable");
    assert.match(downloadable.reason, /not downloaded yet/);

    const missing = aiStatusFromNative({ available: false, status: 0 }, "android");
    assert.equal(missing.state, "unavailable");
    assert.ok(missing.reason.length > 0);
  });

  it("survives a bridge that never answered", () => {
    assert.equal(aiStatusFromNative(null, "android").state, "error");
  });
});

describe("detectOnDeviceAi", () => {
  it("answers unsupported on the web without touching the native plugin", async () => {
    const status = await detectOnDeviceAi({ platform: "web", native: null });
    assert.equal(status.usable, false);
    assert.equal(status.state, "unsupported");
  });

  it("reports an unavailable device honestly", async () => {
    const status = await detectOnDeviceAi({
      platform: "android",
      native: fakeNative({ availability: async () => ({ available: false, status: 0 }) }),
    });
    assert.equal(status.usable, false);
    assert.equal(status.state, "unavailable");
  });
});

describe("summarizeNoteOnDevice", () => {
  it("does nothing when the user has not opted in", async () => {
    const result = await summarizeNoteOnDevice(note, interpretNote(note), {
      enabled: false,
      platform: "android",
      native: fakeNative(),
    });
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.reason, /turned off/);
  });

  it("falls back with an explanation when there is no on-device model", async () => {
    const result = await summarizeNoteOnDevice(note, interpretNote(note), {
      enabled: true,
      platform: "web",
      native: null,
    });
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.reason, /Android app/);
  });

  it("uses the device model when it is available", async () => {
    const result = await summarizeNoteOnDevice(note, interpretNote(note), {
      enabled: true,
      platform: "android",
      native: fakeNative(),
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.match(result.text, /merino/);
      assert.equal(result.onDevice, true);
    }
  });

  it("keeps working when the model errors", async () => {
    const result = await summarizeNoteOnDevice(note, interpretNote(note), {
      enabled: true,
      platform: "android",
      native: fakeNative({
        generate: async () => {
          throw new Error("model busy");
        },
      }),
    });
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.reason, /model busy/);
  });
});

describe("reviewAdviceOnDevice", () => {
  const input = {
    advice,
    feel: "right",
    period: "afternoon",
    weatherLine: "14°, 10 km/h, Clear",
    learnedDays: 3,
    excludedDays: 1,
  };
  const overrides: AiDeps = { enabled: true, platform: "android", native: fakeNative() };

  it("accepts agreement", async () => {
    const result = await reviewAdviceOnDevice(input, {
      ...overrides,
      native: fakeNative({
        generate: async () => ({ text: "AGREE: matches the cool afternoon." }),
      }),
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.review.verdict, "agrees");
      assert.match(result.review.comment, /matches/);
    }
  });

  it("surfaces a flag without changing the advice", async () => {
    const result = await reviewAdviceOnDevice(input, {
      ...overrides,
      native: fakeNative({ generate: async () => ({ text: "FLAG: no shell for the 55% rain." }) }),
    });
    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.review.verdict, "flags");
    assert.deepEqual(
      advice.picks.map((pick) => pick.id),
      ["tee"],
    );
  });

  it("treats an unreadable answer as a flag, never as silent agreement", async () => {
    const result = await reviewAdviceOnDevice(input, {
      ...overrides,
      native: fakeNative({ generate: async () => ({ text: "I am not sure." }) }),
    });
    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.review.verdict, "flags");
  });

  it("reports an error instead of pretending", async () => {
    const result = await reviewAdviceOnDevice(input, {
      ...overrides,
      native: fakeNative({ availability: async () => ({ available: false, status: 0 }) }),
    });
    assert.equal(result.ok, false);
  });
});

describe("Gemini Nano 4 Fast (PREVIEW + FAST)", () => {
  const previewFast = (overrides: Partial<Parameters<typeof aiStatusFromNative>[0]> = {}) => {
    const base = {
      available: true,
      status: 3,
      state: "available" as const,
      config: "preview-fast" as const,
      model: "nano-v4-fast",
      engine: "Gemini Nano 4 Fast (preview)",
      previewFast: { status: 3, state: "available" as const, model: "nano-v4-fast" },
      stable: { status: 0, state: "unavailable" as const, model: null },
      ...overrides,
    };
    return aiStatusFromNative(base, "android");
  };

  it("reports the configured client and the SDK's base model name", () => {
    const status = previewFast();
    assert.equal(status.usable, true);
    assert.equal(status.state, "available");
    assert.equal(status.config, "preview-fast");
    assert.equal(status.previewFast, true);
    assert.equal(status.model, "nano-v4-fast");
    assert.equal(status.stableAvailable, false);
    assert.match(status.reason, /Gemini Nano 4 Fast/);
    assert.match(status.reason, /nano-v4-fast/);
  });

  it("never claims the preview model from the stable client", () => {
    const status = previewFast({
      config: "stable-default",
      model: "nano-v3",
      engine: "Gemini Nano (Android AICore)",
      previewFast: { status: 0, state: "unavailable", model: null },
      stable: { status: 3, state: "available", model: "nano-v3" },
    });
    assert.equal(status.usable, true);
    assert.equal(status.config, "stable-default");
    assert.equal(status.previewFast, false);
    assert.equal(status.stableAvailable, true);
    assert.equal(status.model, "nano-v3");
    assert.match(status.reason, /preview is not available/);
  });

  it("offers a download when the preview model is supported but absent", () => {
    const status = previewFast({
      available: false,
      status: 1,
      state: "downloadable",
      model: null,
      previewFast: { status: 1, state: "downloadable", model: null },
      stable: { status: 0, state: "unavailable", model: null },
    });
    assert.equal(status.usable, false);
    assert.equal(status.state, "downloadable");
    assert.equal(status.canDownload, true);
    assert.match(status.reason, /not downloaded yet/);
  });

  it("reports a download in progress without using it", () => {
    const status = previewFast({
      available: false,
      status: 2,
      state: "downloading",
      previewFast: { status: 2, state: "downloading" },
    });
    assert.equal(status.usable, false);
    assert.equal(status.state, "downloading");
    assert.equal(status.canDownload, false);
    assert.match(status.reason, /downloading/);
  });

  it("keeps an exception distinct from a missing model", () => {
    const failed = aiStatusFromNative(
      { available: false, status: -1, state: "error", reason: "AICore is busy." },
      "android",
    );
    assert.equal(failed.state, "error");
    assert.equal(failed.usable, false);
    assert.match(failed.reason, /AICore is busy/);

    const noAnswer = aiStatusFromNative({ available: false }, "android");
    assert.equal(noAnswer.state, "error");
  });

  it("maps every ML Kit status, and keeps an explicit state when given", () => {
    const stateOf = (status: number) =>
      aiStatusFromNative({ available: status === 3, status, config: "preview-fast" }, "android").state;
    assert.equal(stateOf(3), "available");
    assert.equal(stateOf(2), "downloading");
    assert.equal(stateOf(1), "downloadable");
    assert.equal(stateOf(0), "unavailable");
    assert.equal(
      aiStatusFromNative(
        { available: false, status: 0, state: "unavailable", reason: "No AICore here." },
        "android",
      ).reason,
      "No AICore here.",
    );
  });

  it("reports a device with neither client as unavailable, not as an error", () => {
    const status = previewFast({
      available: false,
      status: 0,
      state: "unavailable",
      reason: undefined,
      previewFast: { status: 0, state: "unavailable" },
      stable: { status: 0, state: "unavailable" },
    });
    assert.equal(status.state, "unavailable");
    assert.match(status.reason, /does not offer/);
  });
});

describe("detectOnDeviceAi on a preview device", () => {
  it("passes the whole native answer through", async () => {
    const status = await detectOnDeviceAi({
      platform: "android",
      native: fakeNative({
        availability: async () => ({
          available: true,
          status: 3,
          state: "available",
          config: "preview-fast",
          model: "nano-v4-fast",
          engine: "Gemini Nano 4 Fast (preview)",
        }),
      }),
    });
    assert.equal(status.usable, true);
    assert.equal(status.previewFast, true);
    assert.equal(status.model, "nano-v4-fast");
  });

  it("keeps a bridge exception as an error with its own message", async () => {
    const status = await detectOnDeviceAi({
      platform: "android",
      native: fakeNative({
        availability: async () => {
          throw new Error("AICore is not ready");
        },
      }),
    });
    assert.equal(status.state, "error");
    assert.match(status.reason, /AICore is not ready/);
  });
});

describe("downloadOnDeviceModel", () => {
  it("starts only on an explicit call, and reports what happened", async () => {
    let called = 0;
    const result = await downloadOnDeviceModel({
      platform: "android",
      native: fakeNative({
        download: async () => {
          called += 1;
          return { started: true };
        },
      }),
    });
    assert.equal(result.ok, true);
    assert.equal(called, 1);
    assert.match(result.reason, /started/);
  });

  it("explains a bridge without a download action", async () => {
    const result = await downloadOnDeviceModel({ platform: "android", native: fakeNative() });
    assert.equal(result.ok, false);
    assert.match(result.reason, /AICore app/);
  });

  it("surfaces a failed download", async () => {
    const result = await downloadOnDeviceModel({
      platform: "android",
      native: fakeNative({
        download: async () => {
          throw new Error("no network");
        },
      }),
    });
    assert.equal(result.ok, false);
    assert.match(result.reason, /no network/);
  });

  it("does nothing outside the Android app", async () => {
    const result = await downloadOnDeviceModel({ platform: "web", native: null });
    assert.equal(result.ok, false);
    assert.match(result.reason, /Android app/);
  });
});
