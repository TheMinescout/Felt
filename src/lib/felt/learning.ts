import type { Outing } from "./types.ts";

/**
 * Journal presence and recommendation eligibility are separate things.
 *
 * Every outing is a record of what was worn. Only outings the user has not
 * excluded are evidence for the recommendation algorithm, comfort learning, and
 * the pattern summary. The flag is opt-out, so a missing value (older entries,
 * older exports) means "learn from this one".
 */
export function isInLearning(outing: Outing): boolean {
  return outing.includeInLearning !== false;
}

export function learningOutings(outings: Outing[]): Outing[] {
  return outings.filter(isInLearning);
}

/** Older entries had no flag at all; they keep their existing behaviour. */
export function normalizeOutings(outings: Outing[]): Outing[] {
  return outings.map((outing) =>
    typeof outing.includeInLearning === "boolean" ? outing : { ...outing, includeInLearning: true },
  );
}
