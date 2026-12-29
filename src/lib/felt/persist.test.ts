import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { migrateFeltState } from "./persist.ts";
import { DEFAULT_REMINDERS } from "./reminders.ts";
import { DEFAULT_UPDATE_STATE } from "../updates/version.ts";
import type { Outing } from "./types.ts";

const olderOuting = {
  id: "o-1",
  date: "2026-12-20",
  period: "all-day",
  garmentIds: ["tee"],
  weather: null,
  comfort: "right",
  note: "",
  createdAt: "2026-12-20T15:00:00.000Z",
} as unknown as Outing;

describe("migrateFeltState", () => {
  it("gives a very old store the defaults this release expects", () => {
    const state = migrateFeltState({ outings: [olderOuting], garments: [] }, 1);
    assert.deepEqual(state.reminders, DEFAULT_REMINDERS);
    assert.deepEqual(state.updates, DEFAULT_UPDATE_STATE);
    assert.equal(state.aiEnabled, false);
    assert.equal(state.recommendationMode, "algorithm");
    assert.equal((state.outings as Outing[])[0]?.includeInLearning, true);
  });

  it("keeps a choice made on the previous release", () => {
    const state = migrateFeltState(
      {
        aiEnabled: true,
        outings: [{ ...olderOuting, includeInLearning: false }],
        recommendationMode: "led",
      },
      4,
    );
    assert.equal(state.aiEnabled, true);
    assert.equal(state.recommendationMode, "led");
    assert.equal((state.outings as Outing[])[0]?.includeInLearning, false);
  });

  it("adds the algorithm default to a store saved before modes existed", () => {
    const state = migrateFeltState({ aiEnabled: true, outings: [] }, 3);
    assert.equal(state.aiEnabled, true);
    assert.equal(state.recommendationMode, "algorithm");
  });

  it("repairs a mode that is not one of the three", () => {
    assert.equal(
      migrateFeltState({ recommendationMode: "robot" }, 4).recommendationMode,
      "algorithm",
    );
    assert.equal(migrateFeltState({}, 4).recommendationMode, "algorithm");
  });

  it("does not mutate the saved object", () => {
    const saved = { outings: [olderOuting], recommendationMode: "assisted" };
    migrateFeltState(saved, 1);
    assert.equal(saved.recommendationMode, "assisted");
    assert.equal("aiEnabled" in saved, false);
  });
});
