import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { Comfort, Period } from "@/lib/felt/types";
import { COMFORTS, PERIODS } from "@/lib/felt/types";

export const controlClass =
  "focus-ring h-11 w-full rounded-md border border-line bg-surface-2 px-3 text-base text-fg outline-none";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
      {children}
    </label>
  );
}

export function Chip({
  on,
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { on?: boolean }) {
  return (
    <button
      type={type}
      aria-pressed={on}
      className={cn(
        "press focus-ring min-h-11 rounded-full border px-3 text-sm font-medium",
        on ? "border-accent bg-accent text-accent-fg" : "border-line bg-surface text-fg",
        className,
      )}
      {...props}
    />
  );
}

export function ChoiceRow<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { id: T; label: string }[];
  onChange: (id: T) => void;
}) {
  return (
    <div>
      <p className="mb-2 text-xs font-medium text-muted">{label}</p>
      <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {options.map((option) => {
          const selected = option.id === value;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(option.id)}
              className={cn(
                "press focus-ring min-h-11 rounded-md border px-2 text-sm font-medium",
                selected ? "border-accent bg-accent text-accent-fg" : "border-line bg-surface text-fg",
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function PeriodPicker({ value, onChange }: { value: Period; onChange: (period: Period) => void }) {
  return <ChoiceRow label="Part of the day" value={value} options={[...PERIODS]} onChange={onChange} />;
}

export function ComfortPicker({
  value,
  onChange,
}: {
  value: Comfort | null;
  onChange: (comfort: Comfort | null) => void;
}) {
  return (
    <div role="radiogroup" aria-label="How it felt" className="flex flex-wrap gap-2">
      {COMFORTS.map((comfort) => {
        const selected = value === comfort.id;
        return (
          <button
            key={comfort.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(selected ? null : comfort.id)}
            className={cn(
              "press focus-ring min-h-11 rounded-full border px-3 text-sm font-medium",
              selected ? "border-accent bg-accent text-accent-fg" : "border-line bg-surface text-fg",
            )}
          >
            {comfort.label}
          </button>
        );
      })}
    </div>
  );
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn("rounded-xl border border-line bg-surface p-4", className)}>{children}</section>;
}
