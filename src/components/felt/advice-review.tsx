import { useEffect, useState } from "react";
import type { AiStatus } from "@/lib/ai/ondevice";
import { reviewAdviceOnDevice, type AiAdviceReviewResult } from "@/lib/ai/ondevice";
import type { RecommendationMode } from "@/lib/ai/modes";
import type { Advice } from "@/lib/felt/recommend";
import { useFelt } from "@/lib/felt/store";
import { onDeviceAiStatus } from "./ai-status";

/**
 * The optional second opinion. It sits below the deterministic advice and can
 * only agree or flag; it never edits the picks, the feel target, or the
 * algorithm's output.
 */
export function AdviceReviewCard({
  mode,
  advice,
  feel,
  period,
  weatherLine,
  learnedDays,
  excludedDays,
}: {
  /** Only algorithm-led needs a second opinion; AI modes already chose the outfit. */
  mode: RecommendationMode;
  advice: Advice;
  feel: string;
  period: string;
  weatherLine: string;
  learnedDays: number;
  excludedDays: number;
}) {
  const aiEnabled = useFelt((s) => s.aiEnabled);
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [result, setResult] = useState<AiAdviceReviewResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [shownFor, setShownFor] = useState("");

  const key = `${advice.detail}|${period}|${feel}`;
  useEffect(() => {
    if (shownFor !== key) {
      setResult(null);
      setShownFor(key);
    }
  }, [key, shownFor]);

  useEffect(() => {
    if (!aiEnabled) {
      setStatus(null);
      return;
    }
    let alive = true;
    void onDeviceAiStatus().then((next) => {
      if (alive) setStatus(next);
    });
    return () => {
      alive = false;
    };
  }, [aiEnabled]);

  if (mode !== "algorithm" || !aiEnabled || !status) return null;

  async function review() {
    setBusy(true);
    const next = await reviewAdviceOnDevice(
      { advice, feel, period, weatherLine, learnedDays, excludedDays },
      { enabled: aiEnabled },
    );
    setBusy(false);
    setResult(next);
  }

  return (
    <div className="border-t border-line pt-3">
      {status.usable ? (
        result?.ok ? (
          <p className="text-sm text-muted">
            <span className="text-subtle">On-device check · {result.engine}: </span>
            {result.review.verdict === "agrees" ? "agrees. " : "flags a possible mismatch. "}
            {result.review.comment}
          </p>
        ) : (
          <button
            type="button"
            className="press focus-ring min-h-11 text-sm font-medium text-accent disabled:opacity-50"
            disabled={busy}
            onClick={() => void review()}
          >
            {busy ? "Checking on this device" : "Double-check this on the device"}
          </button>
        )
      ) : (
        <p className="text-xs text-subtle">{status.reason}</p>
      )}
      {result && !result.ok ? <p className="text-xs text-warn">{result.reason}</p> : null}
      <p className="mt-1 text-xs text-subtle">
        The suggestion above comes from Felt&apos;s own algorithm either way.
      </p>
    </div>
  );
}
