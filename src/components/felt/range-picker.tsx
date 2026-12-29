import * as Slider from "@radix-ui/react-slider";
import {
  PLAN_END_MIN,
  PLAN_START_MIN,
  RANGE_STEP_MIN,
  clampRange,
  clockLabel,
  rangeClock,
  rangeStateAt,
  type WearRange,
} from "@/lib/felt/windows";

const STATE_HINT: Record<"past" | "active" | "future", string> = {
  past: "Already passed",
  active: "Running now",
  future: "Later today",
};

/**
 * The two-handle wear-time range: the whole 7 AM–10 PM planning window with a
 * quarter-hour step. The thumbs cannot cross, so an inverted range is not
 * reachable by touch, by pointer, or by keyboard.
 */
export function WearRangePicker({
  value,
  onChange,
  now,
  label = "When you are out",
}: {
  value: WearRange;
  onChange: (range: WearRange) => void;
  now: Date | null;
  label?: string;
}) {
  const state = now ? rangeStateAt(value, now) : "future";

  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-xs font-medium text-muted">{label}</p>
        <p className="text-sm font-medium tabular-nums text-fg" aria-live="polite">
          {rangeClock(value)}
        </p>
      </div>
      <Slider.Root
        className="relative flex h-11 w-full touch-none select-none items-center"
        min={PLAN_START_MIN}
        max={PLAN_END_MIN}
        step={RANGE_STEP_MIN}
        minStepsBetweenThumbs={1}
        value={[value.startMin, value.endMin]}
        onValueChange={([startMin, endMin]) => {
          const next = clampRange({ startMin, endMin });
          if (next.startMin === value.startMin && next.endMin === value.endMin) return;
          onChange(next);
        }}
      >
        <Slider.Track className="relative h-1 grow overflow-hidden rounded-full bg-line">
          <Slider.Range className="absolute h-full rounded-full bg-accent" />
        </Slider.Track>
        <Slider.Thumb
          aria-label={`${label}: start`}
          aria-valuetext={clockLabel(value.startMin)}
          className="focus-ring block h-6 w-6 rounded-full border-2 border-accent bg-surface shadow"
        />
        <Slider.Thumb
          aria-label={`${label}: end`}
          aria-valuetext={clockLabel(value.endMin)}
          className="focus-ring block h-6 w-6 rounded-full border-2 border-accent bg-surface shadow"
        />
      </Slider.Root>
      <div className="flex items-baseline justify-between gap-3 text-xs tabular-nums text-subtle">
        <span>{clockLabel(PLAN_START_MIN)}</span>
        <span>{STATE_HINT[state]}</span>
        <span>{clockLabel(PLAN_END_MIN)}</span>
      </div>
    </div>
  );
}
