import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  aiStatusFromNative,
  detectOnDeviceAi,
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
    assert.match(downloadable.reason, /not ready/);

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
