import {
  type Category,
  type Comfort,
  type FeelTarget,
  type Garment,
  type Outing,
  type Period,
  type Units,
  type Weather,
  categoryLabel,
  comfortLabel,
  comfortValue,
  feelValue,
  periodLabel,
} from "./types.ts";
import { formatShortDay, formatTemp, formatWind } from "./units.ts";
import { likelyWet } from "./weather.ts";
import { learningOutings } from "./learning.ts";

export type AdvicePick = {
  id: string;
  name: string;
  category: string;
};

export type Advice = {
  confidence: "early" | "fair" | "solid";
  title: string;
  detail: string;
  picks: AdvicePick[];
  gaps: string[];
};

const ORDER: Category[] = ["base", "mid", "shell", "bottom", "feet", "head", "hands", "extra"];

/** An outing logged before the air was read keeps its clothes, but not a comparison. */
type WithAir = Outing & { weather: Weather };

function withAir(outings: Outing[]): WithAir[] {
  return outings.filter((o): o is WithAir => o.weather != null);
}

function feelPhrase(feel: FeelTarget): string {
  if (feel === "cooler") return "a bit cool";
  if (feel === "warmer") return "a bit warm";
  return "just right";
}

/** How much a logged day resembles the air being judged, from 0 to 1. */
export function weatherSimilarity(a: Weather, b: Weather): number {
  const dt = (a.tempC - b.tempC) / 5.5;
  const dw = (a.windKmh - b.windKmh) / 14;
  const dh = (a.humidity - b.humidity) / 28;
  const du = ((a.uvMax ?? a.uv) - (b.uvMax ?? b.uv)) / 3.5;
  const dp = ((a.precipMm ?? 0) - (b.precipMm ?? 0)) / 2.5;
  const d = Math.sqrt(dt * dt + dw * dw + 0.35 * dh * dh + 0.25 * du * du + 0.4 * dp * dp);
  return Math.exp(-d * d);
}

function comfortMatch(comfort: Comfort, feel: FeelTarget): number {
  const diff = Math.abs(comfortValue(comfort) - feelValue(feel));
  return Math.exp(-(diff * diff) / 0.55);
}

function byCategory(ids: string[], garments: Garment[], category: Category): Garment[] {
  const set = new Set(ids);
  return garments.filter((g) => g.category === category && set.has(g.id));
}

function warmest(garments: Garment[], category: Category, exclude: string[]): Garment | null {
  return (
    garments
      .filter((g) => g.category === category && !exclude.includes(g.id))
      .sort((a, b) => b.warmth - a.warmth || a.name.localeCompare(b.name))[0] ?? null
  );
}

function upgradeCategory(
  list: Garment[],
  garments: Garment[],
  category: Category,
): { ids: string[]; note: string } | null {
  const worn = list.filter((g) => g.category === category).sort((a, b) => a.warmth - b.warmth);
  const current = worn[0];
  if (!current) return null;
  const candidate = garments
    .filter(
      (g) =>
        g.category === category &&
        !list.some((w) => w.id === g.id) &&
        g.warmth >= current.warmth + 1,
    )
    .sort((a, b) => b.warmth - a.warmth)[0];
  if (!candidate) return null;
  return {
    ids: list.map((g) => (g.id === current.id ? candidate.id : g.id)),
    note: `Swapped the ${current.name} for the ${candidate.name}.`,
  };
}

function downgradeCategory(
  list: Garment[],
  garments: Garment[],
  category: Category,
): { ids: string[]; note: string } | null {
  const worn = list.filter((g) => g.category === category).sort((a, b) => b.warmth - a.warmth);
  const current = worn[0];
  if (!current) return null;
  const candidate = garments
    .filter(
      (g) =>
        g.category === category &&
        !list.some((w) => w.id === g.id) &&
        g.warmth <= current.warmth - 1,
    )
    .sort((a, b) => a.warmth - b.warmth)[0];
  if (!candidate) return null;
  return {
    ids: list.map((g) => (g.id === current.id ? candidate.id : g.id)),
    note: `Swapped the ${current.name} for the ${candidate.name}.`,
  };
}

function adjust(
  ids: string[],
  garments: Garment[],
  weather: Weather,
  gap: number,
): { ids: string[]; note: string } {
  const alive = new Set(garments.map((g) => g.id));
  const kept = ids.filter((id) => alive.has(id));
  const current = () => garments.filter((g) => kept.includes(g.id));

  if (gap <= -0.5) {
    if (byCategory(kept, garments, "mid").length === 0) {
      const add = warmest(garments, "mid", kept);
      if (add) {
        return {
          ids: [...kept, add.id],
          note: `Added the ${add.name}, because that day was colder than you want.`,
        };
      }
    }
    if (
      byCategory(kept, garments, "shell").length === 0 &&
      (weather.tempC < 14 || weather.windKmh >= 18 || likelyWet(weather))
    ) {
      const add = warmest(garments, "shell", kept);
      if (add) {
        return {
          ids: [...kept, add.id],
          note: `Added the ${add.name}, because that day was colder than you want.`,
        };
      }
    }
    const present = current();
    const swapped =
      upgradeCategory(present, garments, "shell") ||
      upgradeCategory(present, garments, "mid") ||
      upgradeCategory(present, garments, "base");
    if (swapped) return swapped;
    return {
      ids: kept,
      note: "That day was colder than you want, and the closet has nothing warmer in these layers.",
    };
  }

  if (gap >= 0.5) {
    const shells = byCategory(kept, garments, "shell");
    if (shells.length && !likelyWet(weather) && weather.windKmh < 30) {
      const drop = shells.sort((a, b) => b.warmth - a.warmth)[0];
      if (drop) {
        return {
          ids: kept.filter((id) => id !== drop.id),
          note: `Left off the ${drop.name} so you run cooler.`,
        };
      }
    }
    const mids = byCategory(kept, garments, "mid");
    const bases = byCategory(kept, garments, "base");
    if (mids.length && (bases.length > 0 || mids.length > 1)) {
      const drop = mids.sort((a, b) => b.warmth - a.warmth)[0];
      if (drop) {
        return {
          ids: kept.filter((id) => id !== drop.id),
          note: `Left off the ${drop.name} so you run cooler.`,
        };
      }
    }
    const present = current();
    const swapped =
      downgradeCategory(present, garments, "base") || downgradeCategory(present, garments, "mid");
    if (swapped) return swapped;
    return {
      ids: kept,
      note: "That day was warmer than you want, and this is already the lighter side of the closet.",
    };
  }

  return { ids: kept, note: "" };
}

function adjustedTemp(weather: Weather, feel: FeelTarget): number {
  let t = weather.tempC;
  if (feel === "warmer") t -= 3.5;
  if (feel === "cooler") t += 3.5;
  if (weather.windKmh > 18) t -= Math.min(4, (weather.windKmh - 18) / 10);
  if (weather.humidity > 72 && weather.tempC > 22) t += 1.5;
  return t;
}

function idealWarmth(tempC: number): number {
  return Math.min(5, Math.max(1, 1 + (28 - tempC) / 7));
}

/**
 * The categories an outfit must cover for this air. AI modes are validated
 * against the same list, so a model can never hand back something the
 * deterministic engine would call incomplete for the conditions.
 */
export function requiredCategories(weather: Weather, feel: FeelTarget, period: Period): Category[] {
  const temp = adjustedTemp(weather, feel);
  const cats: Category[] = ["base", "bottom", "feet"];
  if (temp < 17) cats.push("mid");
  if (temp < 8 || weather.windKmh >= 28 || likelyWet(weather)) cats.push("shell");
  const uv = uvFor(weather, period);
  if (temp < 6 || weather.windKmh >= 36 || uv >= 6) cats.push("head");
  if (temp < 5 || weather.windKmh >= 34) cats.push("hands");
  return cats;
}

function closestWarmth(
  garments: Garment[],
  category: Category,
  target: number,
  feel: FeelTarget,
): Garment | null {
  const pool = garments.filter((g) => g.category === category);
  if (!pool.length) return null;
  return (
    pool.slice().sort((a, b) => {
      const d = Math.abs(a.warmth - target) - Math.abs(b.warmth - target);
      if (Math.abs(d) > 0.01) return d;
      if (feel === "warmer") return b.warmth - a.warmth;
      if (feel === "cooler") return a.warmth - b.warmth;
      return a.name.localeCompare(b.name);
    })[0] ?? null
  );
}

function uvFor(weather: Weather, period: Period): number {
  if (period === "evening") return weather.uv;
  return Math.max(weather.uv, weather.uvMax ?? 0);
}

export function toPicks(ids: string[], garments: Garment[]): AdvicePick[] {
  const byId = new Map(garments.map((g) => [g.id, g]));
  return ids
    .map((id) => byId.get(id))
    .filter((g): g is Garment => Boolean(g))
    .sort(
      (a, b) =>
        ORDER.indexOf(a.category) - ORDER.indexOf(b.category) || a.name.localeCompare(b.name),
    )
    .map((g) => ({ id: g.id, name: g.name, category: categoryLabel(g.category) }));
}

export function gapsFor(
  ids: string[],
  garments: Garment[],
  weather: Weather,
  feel: FeelTarget,
  period: Period,
): string[] {
  const picks = garments.filter((g) => ids.includes(g.id));
  const has = (category: Category) => picks.some((g) => g.category === category);
  const owns = (category: Category) => garments.some((g) => g.category === category);
  const gaps: string[] = [];
  if (!has("base") && !has("mid") && !has("shell"))
    gaps.push("Nothing in the closet covers your torso.");
  if (!has("bottom")) gaps.push("No bottoms in the closet.");
  if (!has("feet")) gaps.push("No footwear in the closet.");
  const t = adjustedTemp(weather, feel);
  if ((t < 8 || weather.windKmh >= 28 || likelyWet(weather)) && !owns("shell")) {
    gaps.push("No shell for wind or rain.");
  }
  if (t < 17 && !owns("mid") && !has("shell")) gaps.push("No midlayer for a cool day.");
  const uv = uvFor(weather, period);
  if ((uv >= 6 || t < 6) && !owns("head"))
    gaps.push("Nothing for your head, and the sun or the cold may want one.");
  return gaps;
}

function confidenceOf(usedHistory: boolean, near: number, rated: number): Advice["confidence"] {
  if (usedHistory && near >= 0.55 && rated >= 4) return "solid";
  if (usedHistory && rated >= 3) return "fair";
  return "early";
}

export function recommend(input: {
  garments: Garment[];
  outings: Outing[];
  weather: Weather;
  feel: FeelTarget;
  units: Units;
  period: Period;
}): Advice {
  const { garments, outings, weather, feel, units, period } = input;
  if (garments.length === 0) {
    return {
      confidence: "early",
      title: "Nothing to suggest yet",
      detail: "Add the pieces you own. Felt will not invent a wardrobe.",
      picks: [],
      gaps: [],
    };
  }

  // Excluded outings stay in the journal but are not evidence for advice.
  const rated = withAir(learningOutings(outings)).filter(
    (o): o is WithAir & { comfort: Comfort } => o.comfort != null,
  );
  const scored = rated
    .map((outing) => {
      const near = weatherSimilarity(weather, outing.weather);
      const score = near * (0.25 + 0.75 * comfortMatch(outing.comfort, feel));
      return { outing, near, score };
    })
    .sort((a, b) => b.score - a.score || b.outing.date.localeCompare(a.outing.date));

  const best = scored[0];
  const useHistory = Boolean(best && best.near >= 0.22 && best.score >= 0.2);

  if (useHistory && best) {
    const gap = comfortValue(best.outing.comfort) - feelValue(feel);
    const adjusted = adjust(best.outing.garmentIds, garments, weather, gap);
    const missing = best.outing.garmentIds.some((id) => !garments.some((g) => g.id === id));
    const bits = [
      `Aiming to feel ${feelPhrase(feel)}.`,
      `Closest day felt ${comfortLabel(best.outing.comfort).toLowerCase()} ${formatShortDay(best.outing.date)} ${periodLabel(best.outing.period).toLowerCase()}, ${formatTemp(best.outing.weather.tempC, units)} and ${formatWind(best.outing.weather.windKmh, units)}.`,
    ];
    if (missing) bits.push("Some pieces from that day are no longer in the closet.");
    if (adjusted.note) bits.push(adjusted.note);
    const confidence = confidenceOf(true, best.near, rated.length);
    if (confidence !== "solid") bits.push("This gets sharper as you rate more days like this one.");
    const ids = adjusted.ids;
    return {
      confidence,
      title: ids.length ? "Wear this" : "The closet can't cover that day",
      detail: bits.join(" "),
      picks: toPicks(ids, garments),
      gaps: gapsFor(ids, garments, weather, feel, period),
    };
  }

  const target = idealWarmth(adjustedTemp(weather, feel));
  const cats = requiredCategories(weather, feel, period);
  const ids = cats
    .map((category) => closestWarmth(garments, category, target, feel)?.id)
    .filter((id): id is string => Boolean(id));
  const detail = `Aiming to feel ${feelPhrase(feel)}. No logged day is close to ${formatTemp(weather.tempC, units)} and ${formatWind(weather.windKmh, units)}. Chosen from the warmth you set on each piece.`;
  return {
    confidence: "early",
    title: ids.length ? "A first guess" : "The closet can't cover this yet",
    detail,
    picks: toPicks(ids, garments),
    gaps: gapsFor(ids, garments, weather, feel, period),
  };
}

function pluralCategory(n: number, label: string): string {
  const word = label.toLowerCase();
  if (n === 1 || word === "footwear") return `${n} ${word}`;
  return `${n} ${word}s`;
}

function inventoryLine(garments: Garment[]): string {
  const bits = ORDER.flatMap((id) => {
    const n = garments.filter((g) => g.category === id).length;
    if (!n) return [];
    return [pluralCategory(n, categoryLabel(id))];
  });
  const noun = garments.length === 1 ? "piece" : "pieces";
  return `${garments.length} ${noun}: ${bits.join(", ")}.`;
}

function unusedLine(garments: Garment[], outings: Outing[]): string | null {
  if (outings.length === 0) return null;
  const unused = garments.filter((g) => !outings.some((o) => o.garmentIds.includes(g.id)));
  if (!unused.length) return null;
  const names = unused.slice(0, 4).map((g) => g.name);
  const extra = unused.length > 4 ? `, and ${unused.length - 4} more` : "";
  return `Never logged: ${names.join(", ")}${extra}.`;
}

function bestPiece(garments: Garment[], rated: Outing[]): string | null {
  let winner: { name: string; right: number; n: number } | null = null;
  for (const garment of garments) {
    const worn = rated.filter((o) => o.garmentIds.includes(garment.id) && o.comfort);
    if (worn.length < 2) continue;
    const right = worn.filter((o) => o.comfort === "right").length;
    if (right / worn.length < 0.6) continue;
    if (!winner || right > winner.right || (right === winner.right && worn.length > winner.n)) {
      winner = { name: garment.name, right, n: worn.length };
    }
  }
  if (!winner) return null;
  return `${winner.name} was just right ${winner.right} of ${winner.n} times you logged it.`;
}

function coldOrHot(comfort: Comfort | null): "cold" | "hot" | null {
  if (comfort === "freezing" || comfort === "cold") return "cold";
  if (comfort === "hot" || comfort === "sweltering") return "hot";
  return null;
}

function thermalLine(outings: Outing[], units: Units): string | null {
  const cold = outings.filter((o) => coldOrHot(o.comfort) === "cold");
  const hot = outings.filter((o) => coldOrHot(o.comfort) === "hot");
  const parts: string[] = [];
  if (cold.length >= 3) {
    const known = withAir(cold).map((o) => o.weather.tempC);
    const tail = known.length
      ? ` The warmest of them was ${formatTemp(Math.max(...known), units)}.`
      : "";
    parts.push(`You marked cold or freezing on ${cold.length} outings.${tail}`);
  }
  if (hot.length >= 3) {
    const known = withAir(hot).map((o) => o.weather.tempC);
    const tail = known.length
      ? ` The coolest of them was ${formatTemp(Math.min(...known), units)}.`
      : "";
    parts.push(`Hot or sweltering on ${hot.length} outings.${tail}`);
  }
  return parts.length ? parts.join(" ") : null;
}

function windLine(garments: Garment[], outings: Outing[]): string | null {
  const shells = new Set(garments.filter((g) => g.category === "shell").map((g) => g.id));
  const windy = withAir(outings).filter((o) => o.weather.windKmh >= 30);
  if (windy.length < 2) return null;
  const cool = (o: Outing) =>
    o.comfort === "freezing" || o.comfort === "cold" || o.comfort === "cool";
  const withShell = windy.filter((o) => o.garmentIds.some((id) => shells.has(id)));
  const noShell = windy.filter((o) => !o.garmentIds.some((id) => shells.has(id)));
  if (noShell.length < 2) return null;
  const coldNo = noShell.filter(cool).length;
  const coldWith = withShell.filter(cool).length;
  const rateNo = coldNo / noShell.length;
  const rateWith = withShell.length ? coldWith / withShell.length : 0;
  if (withShell.length && rateNo < rateWith + 0.25) return null;
  if (!withShell.length && rateNo < 0.5) return null;
  const against = withShell.length
    ? `, against ${coldWith} of ${withShell.length} with a shell`
    : "";
  return `On windy outings without a shell you ran cool or cold ${coldNo} of ${noShell.length} times${against}.`;
}

function sunLine(garments: Garment[], outings: Outing[]): string | null {
  const sunny = withAir(outings).filter((o) => Math.max(o.weather.uv, o.weather.uvMax ?? 0) >= 6);
  if (sunny.length < 2) return null;
  const heads = new Set(garments.filter((g) => g.category === "head").map((g) => g.id));
  if (heads.size === 0) {
    return `UV was high on ${sunny.length} logged days, and the closet has nothing for your head.`;
  }
  const withHead = sunny.filter((o) => o.garmentIds.some((id) => heads.has(id))).length;
  if (withHead / sunny.length >= 0.75) return null;
  return `UV was high on ${sunny.length} logged days. A hat or head piece was on for ${withHead} of them.`;
}

export function summarize(
  garments: Garment[],
  outings: Outing[],
  units: Units,
): { title: string; lines: string[] } {
  if (garments.length === 0) {
    return {
      title: "What you have",
      lines: [
        "The closet is empty. Add pieces you own and Felt will summarize how they actually wear.",
      ],
    };
  }
  const lines = [inventoryLine(garments)];
  const learned = learningOutings(outings);
  const rated = learned.filter((o) => o.comfort);
  if (rated.length < 3) {
    lines.push(
      rated.length === 0
        ? "No outing has a feeling yet. Rate a few once you know if you were cold or warm."
        : `${rated.length} rated ${rated.length === 1 ? "outing" : "outings"} so far. Patterns start after three.`,
    );
    const unused = unusedLine(garments, learned);
    if (unused) lines.push(unused);
    return { title: "What you have", lines };
  }
  const best = bestPiece(garments, rated);
  if (best) lines.push(best);
  const thermal = thermalLine(rated, units);
  if (thermal) lines.push(thermal);
  const wind = windLine(garments, rated);
  if (wind) lines.push(wind);
  const sun = sunLine(garments, learned);
  if (sun) lines.push(sun);
  const unused = unusedLine(garments, learned);
  if (unused) lines.push(unused);
  return { title: "What you have", lines: lines.slice(0, 6) };
}
