import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readingAge } from "./freshness.ts";

const now = new Date(2026, 11, 24, 15, 0, 0); // Thursday 24 December, 3pm local
const at = (...parts: [number, number, number, number, number]) =>
  new Date(parts[0], parts[1], parts[2], parts[3], parts[4]).toISOString();

describe("readingAge", () => {
  it("calls a reading from a moment ago just now", () => {
    assert.deepEqual(readingAge(at(2026, 11, 24, 14, 59), now), {
      label: "just now",
      stale: false,
    });
  });

  it("counts minutes inside the hour", () => {
    assert.deepEqual(readingAge(at(2026, 11, 24, 14, 20), now), {
      label: "40 min ago",
      stale: false,
    });
  });

  it("switches to hours the same day", () => {
    assert.deepEqual(readingAge(at(2026, 11, 24, 11, 0), now), { label: "4 h ago", stale: true });
  });

  it("says yesterday rather than 26 h ago", () => {
    assert.deepEqual(readingAge(at(2026, 11, 23, 8, 0), now), { label: "yesterday", stale: true });
  });

  it("names the day once it is older than that", () => {
    assert.deepEqual(readingAge(at(2026, 11, 21, 8, 0), now), {
      label: "from Mon, Dec 21",
      stale: true,
    });
  });

  it("calls three hours old stale, and two hours old fresh", () => {
    assert.equal(readingAge(at(2026, 11, 24, 12, 0), now).stale, true);
    assert.equal(readingAge(at(2026, 11, 24, 13, 0), now).stale, false);
  });

  it("has nothing to say about a missing or broken timestamp", () => {
    assert.deepEqual(readingAge(null, now), { label: "", stale: false });
    assert.deepEqual(readingAge("not a date", now), { label: "", stale: false });
  });

  it("does not call a clock-skewed future reading stale", () => {
    assert.deepEqual(readingAge(at(2026, 11, 24, 15, 5), now), { label: "just now", stale: false });
  });
});
