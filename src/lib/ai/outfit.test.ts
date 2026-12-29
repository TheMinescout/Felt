import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildOutfitPrompt,
  describeChanges,
  generateOutfitWithAi,
  outfitRequestKey,
  relevantNotes,
  validateAiOutfit,
  type OutfitRequest,
} from "./outfit.ts";
import { parseOutfitReply } from "./prompts.ts";
import {
  DEFAULT_RECOMMENDATION_MODE,
  isAiMode,
  modeLabel,
  normalizeRecommendationMode,
} from "./modes.ts";
import { recommend } from "../felt/recommend.ts";
import type { Garment, Outing, Weather } from "../felt/types.ts";
import type { NativeAi } from "../native/ai.ts";

const garment = (
  id: string,
  name: string,
  category: Garment["category"],
  warmth: Garment["warmth"],
): Garment => ({ id, name, category, warmth, createdAt: "2026-11-01T09:00:00.000Z" });

const closet: Garment[] = [
  garment("tee", "Cotton tee", "base", 2),
  garment("merino", "Merino crew", "mid", 4),
  garment("coat", "Rain shell", "shell", 4),
  garment("chinos", "Chinos", "bottom", 3),
  garment("sneakers", "Sneakers", "feet", 2),
  garment("beanie", "Beanie", "head", 4),
];

const air = (overrides: Partial<Weather> = {}): Weather => ({
  source: "manual",
  place: "Portland",
  observedAt: "2026-12-24T15:00:00.000Z",
  tempC: 18,
  feelsC: 18,
  humidity: 55,
  windKmh: 8,
  gustKmh: null,
  windDeg: 180,
  uv: 1,
  uvMax: null,
  precipMm: null,
  precipChance: null,
  cloud: null,
  dewC: null,
  pressureHpa: null,
  tempMinC: null,
  tempMaxC: null,
  code: null,
  condition: "Clear",
  ...overrides,
});

const mild = air();
const coldWet = air({
  tempC: 4,
  feelsC: 1,
  windKmh: 32,
  gustKmh: 48,
  precipMm: 1.4,
  precipChance: 80,
  uv: 0.5,
  uvMax: 1,
  condition: "Rain",
});

const outing = (id: string, note: string, weather: Weather, createdAt: string): Outing => ({
  id,
  date: createdAt.slice(0, 10),
  period: "all-day",
  garmentIds: ["tee", "chinos", "sneakers"],
  weather,
  comfort: "right",
  note,
  includeInLearning: true,
  createdAt,
});

const base = recommend({
  garments: closet,
  outings: [],
  weather: mild,
  feel: "right",
  units: "metric",
  period: "all-day",
});

const request = (overrides: Partial<OutfitRequest> = {}): OutfitRequest => ({
  mode: "assisted",
  garments: closet,
  outings: [],
  weather: mild,
  feel: "right",
  units: "metric",
  period: "all-day",
  base,
  forecast: null,
  ...overrides,
});

const fakeNative = (overrides: Partial<NativeAi> = {}): NativeAi => ({
  availability: async () => ({ available: true, status: 3, engine: "Gemini Nano" }),
  generate: async () => ({ text: '{"ids":["tee","chinos","sneakers"]}', engine: "Gemini Nano" }),
  ...overrides,
});

const reply = (ids: string[], reason = "Kept it light for the mild air.") =>
  fakeNative({ generate: async () => ({ text: JSON.stringify({ ids, reason }) }) });

const deps = (native: NativeAi) => ({ enabled: true, platform: "android", native }) as const;

describe("recommendation modes", () => {
  it("defaults to the algorithm and keeps a stored choice", () => {
    assert.equal(DEFAULT_RECOMMENDATION_MODE, "algorithm");
    assert.equal(normalizeRecommendationMode(undefined), "algorithm");
    assert.equal(normalizeRecommendationMode("nonsense"), "algorithm");
    assert.equal(normalizeRecommendationMode("assisted"), "assisted");
    assert.equal(normalizeRecommendationMode("led"), "led");
  });

  it("knows which modes hand the outfit to AI", () => {
    assert.equal(isAiMode("algorithm"), false);
    assert.equal(isAiMode("assisted"), true);
    assert.equal(isAiMode("led"), true);
    assert.equal(modeLabel("assisted"), "AI-assisted");
  });
});

describe("parseOutfitReply", () => {
  it("reads the documented JSON shape", () => {
    const parsed = parseOutfitReply('{"ids":["tee","coat"],"reason":"Rain later."}');
    assert.deepEqual(parsed, { ids: ["tee", "coat"], reason: "Rain later." });
  });

  it("tolerates a fenced block and a sentence around it", () => {
    const text = 'Here you go:\n```json\n{"ids":["tee","coat"]}\n```\nStay dry.';
    assert.deepEqual(parseOutfitReply(text)?.ids, ["tee", "coat"]);
  });

  it("drops duplicate ids and keeps the reason short", () => {
    const parsed = parseOutfitReply(
      JSON.stringify({ ids: ["tee", "tee", "coat"], reason: "x".repeat(400) }),
    );
    assert.deepEqual(parsed?.ids, ["tee", "coat"]);
    assert.equal(parsed?.reason.length, 200);
  });

  it("rejects anything it cannot use", () => {
    assert.equal(parseOutfitReply(""), null);
    assert.equal(parseOutfitReply("I would wear the coat."), null);
    assert.equal(parseOutfitReply('{"ids":[]}'), null);
    assert.equal(parseOutfitReply('{"ids":["tee",7]}'), null);
    assert.equal(parseOutfitReply('{"ids":"tee"}'), null);
    assert.equal(parseOutfitReply("{not json}"), null);
    assert.equal(
      parseOutfitReply(JSON.stringify({ ids: Array.from({ length: 13 }, (_, i) => `g-${i}`) })),
      null,
    );
  });
});

describe("validateAiOutfit", () => {
  const check = (ids: string[], weather: Weather = mild) =>
    validateAiOutfit(ids, { garments: closet, weather, feel: "right", period: "all-day" });

  it("accepts a complete outfit for the air", () => {
    const result = check(["tee", "merino", "coat", "chinos", "sneakers", "beanie"], coldWet);
    assert.equal(result.ok, true);
  });

  it("rejects a piece the user does not own", () => {
    const result = check(["tee", "chinos", "sneakers", "ghost"]);
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.reason, /not in your closet/);
  });

  it("rejects the same piece twice", () => {
    const result = check(["tee", "tee", "chinos", "sneakers"]);
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.reason, /twice/);
  });

  it("rejects an empty selection", () => {
    const result = check([]);
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.reason, /chose nothing/);
  });

  it("rejects an outfit that leaves the body uncovered", () => {
    const torso = check(["chinos", "sneakers"]);
    assert.equal(torso.ok, false);
    if (!torso.ok) assert.match(torso.reason, /torso/);

    const bottom = check(["tee", "sneakers"]);
    assert.equal(bottom.ok, false);
    if (!bottom.ok) assert.match(bottom.reason, /bottom/);

    const feet = check(["tee", "chinos"]);
    assert.equal(feet.ok, false);
    if (!feet.ok) assert.match(feet.reason, /footwear/);
  });

  it("rejects skipping protection the air calls for", () => {
    const noShell = check(["tee", "merino", "chinos", "sneakers", "beanie"], coldWet);
    assert.equal(noShell.ok, false);
    if (!noShell.ok) assert.match(noShell.reason, /shell/);

    const noHead = check(["tee", "merino", "coat", "chinos", "sneakers"], coldWet);
    assert.equal(noHead.ok, false);
    if (!noHead.ok) assert.match(noHead.reason, /head/);
  });

  it("allows a lighter outfit when the air does not call for a shell", () => {
    assert.equal(check(["tee", "chinos", "sneakers"]).ok, true);
  });
});

describe("journal context", () => {
  const similar = air({ tempC: 17, windKmh: 9 });
  const far = air({ tempC: -8, windKmh: 45, humidity: 90, uv: 8 });
  const outings = [
    outing("far", "Froze in the wind", far, "2026-12-24T09:00:00.000Z"),
    outing("empty", "   ", far, "2026-12-23T09:00:00.000Z"),
    outing("similar", "Tee was right in this air", similar, "2026-12-20T09:00:00.000Z"),
  ];

  it("keeps notes that resemble the air and drops the blank one", () => {
    const lines = relevantNotes(outings, mild, "metric");
    assert.equal(lines.length, 2);
    assert.match(lines[0] ?? "", /Tee was right/);
    assert.match(lines[1] ?? "", /Froze/);
  });

  it("leaves out the least relevant notes when the journal is long", () => {
    const many = Array.from({ length: 5 }, (_, index) =>
      outing(
        `far-${index}`,
        `far note ${index}`,
        far,
        `2026-12-${String(index + 10).padStart(2, "0")}T09:00:00.000Z`,
      ),
    );
    const close = outing("close", "close note", similar, "2026-01-01T09:00:00.000Z");
    const lines = relevantNotes([...many, close], mild, "metric");
    assert.equal(lines.length, 4);
    assert.match(lines[0] ?? "", /close note/);
    assert.ok(lines.every((line) => !line.includes("far note 0")));
  });
});

describe("buildOutfitPrompt", () => {
  const journal = [outing("rain", "Rain shell was worth it", coldWet, "2026-12-24T09:00:00.000Z")];

  it("hands the model the closet ids, the air, and the observed notes", () => {
    const prompt = buildOutfitPrompt(request({ weather: coldWet, outings: journal }));
    assert.match(prompt, /tee \| Cotton tee/);
    assert.match(prompt, /Only use ids from the closet list/);
    assert.match(prompt, /Rain shell was worth it/);
    assert.match(prompt, /4°|Rain/);
    assert.match(prompt, /algorithm's outfit/);
    assert.match(prompt, /Do not assume anything the journal does not show/);
    assert.match(prompt, /"ids"/);
  });

  it("asks AI-led to choose rather than revise", () => {
    const prompt = buildOutfitPrompt(request({ mode: "led", weather: coldWet }));
    assert.match(prompt, /Choose the outfit yourself/);
    assert.doesNotMatch(prompt, /algorithm's outfit:/);
  });
});

describe("generateOutfitWithAi", () => {
  it("falls back with a reason when AI is turned off", async () => {
    const result = await generateOutfitWithAi(request(), { enabled: false });
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.reason, /turned off/);
  });

  it("falls back when the device has no model", async () => {
    const result = await generateOutfitWithAi(request(), {
      enabled: true,
      platform: "web",
      native: null,
    });
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.reason, /Android app/);
  });

  it("falls back when the model is not ready", async () => {
    const result = await generateOutfitWithAi(
      request(),
      deps(fakeNative({ availability: async () => ({ available: false, status: 0 }) })),
    );
    assert.equal(result.ok, false);
  });

  it("rejects an unreadable answer and leaves the algorithm's outfit", async () => {
    const result = await generateOutfitWithAi(
      request(),
      deps(fakeNative({ generate: async () => ({ text: "Wear the coat." }) })),
    );
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.reason, /not usable/);
    assert.deepEqual(
      base.picks.map((pick) => pick.id),
      ["tee", "chinos", "sneakers"],
    );
  });

  it("rejects invented closet items", async () => {
    const result = await generateOutfitWithAi(
      request(),
      deps(reply(["tee", "chinos", "sneakers", "poncho"])),
    );
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.reason, /not in your closet/);
  });

  it("survives a model that throws", async () => {
    const result = await generateOutfitWithAi(
      request(),
      deps(
        fakeNative({
          generate: async () => {
            throw new Error("model busy");
          },
        }),
      ),
    );
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.reason, /model busy/);
  });

  it("applies a validated AI-assisted revision", async () => {
    const result = await generateOutfitWithAi(
      request(),
      deps(reply(["tee", "merino", "chinos", "sneakers"], "Added the merino for the breeze.")),
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.changed, true);
    assert.deepEqual(result.advice.picks.map((pick) => pick.id).sort(), [
      "chinos",
      "merino",
      "sneakers",
      "tee",
    ]);
    assert.equal(result.advice.title, "AI revised this");
    assert.match(result.advice.detail, /revised/);
    assert.match(result.advice.detail, /Added the Merino crew/);
    assert.equal(result.engine, "Gemini Nano");
  });

  it("lets AI-led select the outfit", async () => {
    const result = await generateOutfitWithAi(
      request({ mode: "led" }),
      deps(reply(["tee", "chinos", "sneakers"], "The mild air needs no layers.")),
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.advice.title, "AI picked this");
    assert.equal(result.changed, false);
    assert.deepEqual(result.advice.picks.map((pick) => pick.id).sort(), [
      "chinos",
      "sneakers",
      "tee",
    ]);
  });

  it("reports an unchanged outfit honestly instead of inventing a change", async () => {
    const result = await generateOutfitWithAi(
      request(),
      deps(reply(["tee", "chinos", "sneakers"], "This is already right.")),
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.changed, false);
    assert.deepEqual(result.changes, []);
  });
});

describe("describeChanges", () => {
  it("names what was added and left off", () => {
    const changes = describeChanges(
      [
        { id: "tee", name: "Cotton tee", category: "Base" },
        { id: "chinos", name: "Chinos", category: "Bottom" },
      ],
      [
        { id: "tee", name: "Cotton tee", category: "Base" },
        { id: "coat", name: "Rain shell", category: "Shell" },
        { id: "chinos", name: "Chinos", category: "Bottom" },
      ],
    );
    assert.deepEqual(changes, ["Added the Rain shell."]);
  });
});

describe("outfitRequestKey", () => {
  it("changes with the mode, the closet, and the journal", () => {
    const input = { ...request() };
    const key = outfitRequestKey("assisted", true, input);
    assert.equal(key, outfitRequestKey("assisted", true, input));
    assert.notEqual(key, outfitRequestKey("led", true, input));
    assert.notEqual(key, outfitRequestKey("assisted", false, input));
    assert.notEqual(
      key,
      outfitRequestKey("assisted", true, { ...input, garments: closet.slice(0, 2) }),
    );
    assert.notEqual(
      key,
      outfitRequestKey("assisted", true, {
        ...input,
        outings: [outing("o", "cold", coldWet, "2026-12-24T09:00:00.000Z")],
      }),
    );
  });
});
