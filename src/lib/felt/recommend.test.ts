import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { recommend, summarize } from "./recommend.ts";
import type { Garment, Outing, Weather } from "./types.ts";

const garment = (
  id: string,
  name: string,
  category: Garment["category"],
  warmth: Garment["warmth"],
): Garment => ({
  id,
  name,
  category,
  warmth,
  createdAt: "2026-11-01T09:00:00.000Z",
});

const closet: Garment[] = [
  garment("tee", "Cotton tee", "base", 2),
  garment("merino", "Merino crew", "mid", 4),
  garment("coat", "Wool coat", "shell", 5),
  garment("chinos", "Chinos", "bottom", 3),
  garment("sneakers", "Sneakers", "feet", 2),
  garment("beanie", "Beanie", "head", 4),
];

const air = (tempC: number, windKmh = 8, uv = 1): Weather => ({
  source: "manual",
  place: "Orlando",
  observedAt: "2026-12-20T14:00:00.000Z",
  tempC,
  feelsC: tempC,
  humidity: 55,
  windKmh,
  gustKmh: null,
  windDeg: 180,
  uv,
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

const outing = (
  id: string,
  weather: Weather | null,
  comfort: Outing["comfort"],
  createdAt: string,
): Outing => ({
  id,
  date: createdAt.slice(0, 10),
  period: "all-day",
  garmentIds: ["tee", "chinos", "sneakers"],
  weather,
  comfort,
  note: "",
  includeInLearning: true,
  createdAt,
});

const today = air(11, 10);

describe("recommend", () => {
  it("falls back to a first guess when every outing was logged without air", () => {
    const advice = recommend({
      garments: closet,
      outings: [outing("a", null, "cold", "2026-12-19T08:00:00.000Z")],
      weather: today,
      feel: "right",
      units: "imperial",
      period: "all-day",
    });
    assert.equal(advice.confidence, "early");
    assert.equal(advice.title, "A first guess");
    assert.ok(
      advice.picks.some((pick) => pick.id === "merino"),
      "a cold day picks a midlayer",
    );
  });

  it("skips airless outings when looking for a day like this one", () => {
    const advice = recommend({
      garments: closet,
      outings: [
        outing("airless", null, "freezing", "2026-12-18T08:00:00.000Z"),
        outing("mild", air(11, 10), "right", "2026-12-19T08:00:00.000Z"),
      ],
      weather: today,
      feel: "right",
      units: "imperial",
      period: "all-day",
    });
    assert.doesNotMatch(advice.detail, /no logged day/i);
    assert.match(advice.detail, /Closest day felt just right/);
  });
});

describe("summarize", () => {
  it("counts a rating from an airless outing but does not invent temperatures from it", () => {
    const { lines } = summarize(
      closet,
      [
        outing("a", null, "cold", "2026-12-18T08:00:00.000Z"),
        outing("b", null, "cold", "2026-12-19T08:00:00.000Z"),
        outing("c", null, "cold", "2026-12-20T08:00:00.000Z"),
      ],
      "imperial",
    );
    const text = lines.join(" ");
    assert.match(text, /You marked cold or freezing on 3 outings/);
    assert.doesNotMatch(text, /NaN|undefined/);
  });

  it("never reports NaN when the only outings have no air", () => {
    const { lines } = summarize(
      closet,
      [outing("a", null, null, "2026-12-20T08:00:00.000Z")],
      "metric",
    );
    assert.doesNotMatch(lines.join(" "), /NaN|undefined/);
  });
});
