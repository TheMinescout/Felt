import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isInLearning, learningOutings, normalizeOutings } from "./learning.ts";
import { recommend, summarize } from "./recommend.ts";
import type { Garment, Outing, Weather } from "./types.ts";

const garment = (
  id: string,
  name: string,
  category: Garment["category"],
  warmth: Garment["warmth"],
): Garment => ({ id, name, category, warmth, createdAt: "2026-11-01T09:00:00.000Z" });

const closet: Garment[] = [
  garment("tee", "Cotton tee", "base", 2),
  garment("merino", "Merino crew", "mid", 4),
  garment("coat", "Wool coat", "shell", 5),
  garment("chinos", "Chinos", "bottom", 3),
  garment("sneakers", "Sneakers", "feet", 2),
];

const air = (tempC: number): Weather => ({
  source: "manual",
  place: "Orlando",
  observedAt: "2026-12-20T14:00:00.000Z",
  tempC,
  feelsC: tempC,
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
});

const outfit = ["tee", "chinos", "sneakers"];

const outing = (
  id: string,
  comfort: Outing["comfort"],
  includeInLearning: boolean,
  createdAt = "2026-12-19T08:00:00.000Z",
): Outing => ({
  id,
  date: createdAt.slice(0, 10),
  period: "all-day",
  garmentIds: outfit,
  weather: air(11),
  comfort,
  note: "",
  includeInLearning,
  createdAt,
});

const adviceFor = (outings: Outing[]) =>
  recommend({
    garments: closet,
    outings,
    weather: air(11),
    feel: "right",
    units: "imperial",
    period: "all-day",
  });

describe("journal learning eligibility", () => {
  it("treats a missing flag as included, so older entries keep teaching", () => {
    const legacy = { ...outing("old", "right", true) } as Partial<Outing>;
    delete legacy.includeInLearning;
    const [normalized] = normalizeOutings([legacy as Outing]);
    assert.equal(normalized?.includeInLearning, true);
    assert.equal(isInLearning(legacy as Outing), true);
  });

  it("keeps an explicit exclusion through normalization", () => {
    const [normalized] = normalizeOutings([outing("kept", "right", false)]);
    assert.equal(normalized?.includeInLearning, false);
    assert.equal(isInLearning(normalized as Outing), false);
  });

  it("does not change the outing objects it normalizes", () => {
    const legacy = { ...outing("old", "right", true) } as Partial<Outing>;
    delete legacy.includeInLearning;
    normalizeOutings([legacy as Outing]);
    assert.equal("includeInLearning" in legacy, false);
  });

  it("filters excluded outings out of learning without dropping them from the list", () => {
    const all = [outing("a", "right", true), outing("b", "cold", false)];
    assert.deepEqual(
      learningOutings(all).map((o) => o.id),
      ["a"],
    );
    assert.equal(all.length, 2);
  });

  it("uses an included outing for matching", () => {
    const advice = adviceFor([outing("a", "right", true)]);
    assert.match(advice.detail, /Closest day felt just right/);
  });

  it("ignores an excluded outing, so the advice falls back to the closet", () => {
    const advice = adviceFor([outing("a", "right", false)]);
    assert.match(advice.detail, /No logged day is close/);
    assert.equal(advice.confidence, "early");
    assert.ok(advice.picks.length > 0, "the algorithm still suggests from the closet");
  });

  it("does not learn comfort patterns from excluded outings", () => {
    const excluded = [
      outing("a", "cold", false, "2026-12-17T08:00:00.000Z"),
      outing("b", "cold", false, "2026-12-18T08:00:00.000Z"),
      outing("c", "cold", false, "2026-12-19T08:00:00.000Z"),
    ];
    const text = summarize(closet, excluded, "imperial").lines.join(" ");
    assert.doesNotMatch(text, /You marked cold or freezing on 3 outings/);
  });
});
