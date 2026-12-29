import type { AiOutfitState } from "./use-outfit";

/**
 * Says exactly what happened to the outfit. Nothing here appears when the mode
 * is algorithm-led or AI is off, and an unchanged answer is never dressed up as
 * a change.
 */
export function AiOutfitNote({ ai, compact }: { ai: AiOutfitState; compact?: boolean }) {
  if (ai.state === "off") return null;
  if (ai.state === "running") {
    return (
      <p className="text-xs text-subtle">
        {ai.mode === "led" ? "Asking on-device AI to choose" : "Asking on-device AI to revise"}…
      </p>
    );
  }
  if (ai.state === "failed") {
    return (
      <p className={compact ? "text-xs text-warn" : "text-sm text-warn"}>
        AI help was unavailable, so the algorithm&apos;s outfit stands. {ai.reason}
      </p>
    );
  }
  if (ai.state === "kept") {
    return (
      <p className={compact ? "text-xs text-subtle" : "text-sm text-muted"}>
        <span className="text-subtle">On-device AI · {ai.engine}: </span>
        checked this and kept the algorithm&apos;s outfit.
        {ai.rationale ? ` ${ai.rationale}` : ""}
      </p>
    );
  }
  const lead = ai.mode === "led" ? "chose this outfit" : "revised the algorithm's outfit";
  return (
    <p className={compact ? "text-xs text-muted" : "text-sm text-muted"}>
      <span className="text-subtle">On-device AI · {ai.engine}: </span>
      {lead}.{ai.rationale ? ` ${ai.rationale}` : ""}
      {ai.changes.length ? ` ${ai.changes.join(" ")}` : ""}
    </p>
  );
}
