import { normalizeRecommendationMode } from "../ai/modes.ts";
import { DEFAULT_UPDATE_STATE } from "../updates/version.ts";
import { normalizeOutings } from "./learning.ts";
import { DEFAULT_REMINDERS } from "./reminders.ts";
import type { Outing } from "./types.ts";

/**
 * Turning an older saved journal into the shape this release expects.
 *
 * Kept apart from the Zustand store so the upgrade path can be tested in plain
 * Node: no storage, no React, no `@/` alias. A field this release added is
 * filled in here rather than assumed to exist, which is what makes an update
 * keep working without a reinstall or a reset.
 */
export function migrateFeltState(persisted: unknown, version: number): Record<string, unknown> {
  const state = { ...(persisted as Record<string, unknown> | null) } as Record<string, unknown>;
  if (version < 2) state.reminders = DEFAULT_REMINDERS;
  if (version < 3) {
    // Journal entries written before this release are included in learning.
    state.outings = normalizeOutings((state.outings as Outing[] | undefined) ?? []);
    state.aiEnabled = false;
    state.updates = DEFAULT_UPDATE_STATE;
  }
  // Present on every save from this release on; older saves and hand-edited
  // stores keep the deterministic default.
  state.recommendationMode = normalizeRecommendationMode(state.recommendationMode);
  return state;
}
