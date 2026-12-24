import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  describeReminder,
  nextReminderAt,
  parseClock,
  type ReminderPrefs,
} from "@/lib/felt/reminders";
import { useFelt } from "@/lib/felt/store";
import {
  deviceTimeZone,
  disablePush,
  enablePush,
  notificationPermission,
  pushAvailability,
  syncSchedule,
} from "@/lib/push/client";
import { useInstallState } from "@/lib/push/install";
import { useTestNotification } from "@/lib/push/local";
import { controlClass } from "./ui";

function BellIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none">
      <path
        d="M6.5 9.5a5.5 5.5 0 1 1 11 0c0 3.1.7 4.6 1.6 5.6.4.4.1 1.1-.4 1.1H5.3c-.5 0-.8-.7-.4-1.1.9-1 1.6-2.5 1.6-5.6Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M10 19a2 2 0 0 0 4 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

/** Header bell: the way into reminder settings, and a quiet dot when they are off. */
export function ReminderBell() {
  const [open, setOpen] = useState(false);
  const enabled = useFelt((s) => s.reminders.enabled);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          aria-label={enabled ? "Reminders" : "Reminders, off"}
          className="press focus-ring relative flex min-h-11 min-w-11 items-center justify-center rounded-md border border-line text-fg"
        >
          <BellIcon className="h-5 w-5" />
          {enabled ? null : (
            <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-accent" />
          )}
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm" />
        <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 max-h-[92dvh] overflow-y-auto rounded-t-2xl border border-line bg-bg p-5 sm:left-1/2 sm:bottom-auto sm:top-1/2 sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl">
          <ReminderSheet onClose={() => setOpen(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "press focus-ring h-11 w-16 shrink-0 rounded-full border text-xs font-medium disabled:opacity-50",
        checked ? "border-accent bg-accent text-accent-fg" : "border-line bg-surface-2 text-muted",
      )}
    >
      {checked ? "On" : "Off"}
    </button>
  );
}

function TimeField({
  value,
  onChange,
  label,
  disabled,
}: {
  value: string;
  onChange: (next: string) => void;
  label: string;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <input
      type="time"
      aria-label={label}
      value={draft}
      disabled={disabled}
      onChange={(event) => {
        const next = event.target.value;
        setDraft(next);
        if (parseClock(next) != null) onChange(next);
      }}
      className={cn(controlClass, "disabled:opacity-50")}
    />
  );
}

function ReminderSheet({ onClose }: { onClose: () => void }) {
  const prefs = useFelt((s) => s.reminders);
  const setReminders = useFelt((s) => s.setReminders);
  const install = useInstallState();
  const test = useTestNotification();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [permission, setPermission] = useState(() => notificationPermission());
  const timeZone = deviceTimeZone();

  useEffect(() => setPermission(notificationPermission()), [prefs.enabled]);

  const availability = pushAvailability();
  const next = useMemo(() => {
    const at = nextReminderAt(new Date(), prefs);
    return at ? `${at.slot === "morning" ? "Morning" : "Evening"} — ${describeReminder(at.at, new Date())}` : null;
  }, [prefs]);

  async function toggleMaster(on: boolean) {
    setBusy(true);
    setProblem(null);
    try {
      if (!on) {
        setReminders({ enabled: false });
        await disablePush().catch(() => undefined);
        return;
      }
      const result = await enablePush({ ...prefs, enabled: true }, timeZone);
      if (result.ok) {
        setReminders({ enabled: true });
        setPermission(notificationPermission());
        test.send().catch(() => undefined);
      } else {
        setProblem(
          result.state === "blocked"
            ? "This browser is blocking notifications. Allow them for this site, then try again."
            : result.state === "needs-install"
              ? "On iPhone and iPad, add Felt to your Home Screen first — then notifications can be turned on."
              : (result.reason ??
                "Notifications are not available in this browser."),
        );
      }
    } finally {
      setBusy(false);
    }
  }

  async function update(patch: Partial<ReminderPrefs>) {
    setReminders(patch);
    if (prefs.enabled) {
      await syncSchedule({ ...prefs, ...patch }, timeZone).catch(() => undefined);
    }
  }

  const blocked = permission === "denied";
  const unsupported = availability === "unsupported";

  return (
    <div className="space-y-5 pb-2">
      <div className="flex items-start justify-between gap-3">
        <div>
          <Dialog.Title className="font-display text-xl tracking-tight">Reminders</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-muted">
            Twice a day, nothing more: once to log what you have on, once to say how it felt.
          </Dialog.Description>
        </div>
        <Dialog.Close asChild>
          <button
            type="button"
            aria-label="Close"
            className="press focus-ring min-h-11 min-w-11 rounded-md border border-line text-muted"
          >
            ✕
          </button>
        </Dialog.Close>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface p-3">
        <div>
          <p className="text-sm font-medium">Notifications</p>
          <p className="text-xs text-subtle">
            {blocked
              ? "Blocked in this browser’s site settings"
              : unsupported
                ? "This browser cannot show them"
                : prefs.enabled
                  ? "On for this device"
                  : "Off"}
          </p>
        </div>
        <Switch
          label="Notifications"
          checked={prefs.enabled}
          disabled={busy || blocked || unsupported}
          onChange={(next) => void toggleMaster(next)}
        />
      </div>

      {problem ? (
        <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm text-fg">
          {problem}
        </p>
      ) : null}

      <div className="divide-y divide-line rounded-lg border border-line bg-surface">
        <SlotRow
          title="Morning"
          hint="Only if nothing is logged yet"
          time={prefs.morningTime}
          on={prefs.morningOn}
          disabled={!prefs.enabled}
          onTime={(morningTime) => void update({ morningTime })}
          onToggle={(morningOn) => void update({ morningOn })}
        />
        <SlotRow
          title="Evening"
          hint="Only if the day is unrated"
          time={prefs.eveningTime}
          on={prefs.eveningOn}
          disabled={!prefs.enabled}
          onTime={(eveningTime) => void update({ eveningTime })}
          onToggle={(eveningOn) => void update({ eveningOn })}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-subtle">
        <span>{next && prefs.enabled ? `Next: ${next}` : "No reminder scheduled"}</span>
        <span>{timeZone.replace(/_/g, " ")}</span>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={busy || permission !== "granted"}
            onClick={() => void test.send()}
          >
            {test.sent ? "Notification sent" : "Send a test"}
          </Button>
          {permission === "default" && !prefs.enabled ? (
            <Button variant="ghost" onClick={() => void toggleMaster(true)} disabled={busy}>
              Allow notifications
            </Button>
          ) : null}
        </div>
        {test.problem ? (
          <p role="status" className="text-xs text-danger">
            {test.problem}
          </p>
        ) : null}
      </div>

      <div className="rounded-lg border border-line bg-surface p-3">
        <p className="text-sm font-medium">On your home screen</p>
        {install.installed ? (
          <p className="mt-1 text-xs text-subtle">Felt is installed on this device.</p>
        ) : install.canPrompt ? (
          <>
            <p className="mt-1 text-xs text-subtle">
              Once installed, Felt opens full screen and can reach you when it is
              closed.
            </p>
            <Button className="mt-2" variant="secondary" onClick={() => void install.prompt()}>
              Install Felt
            </Button>
          </>
        ) : install.ios ? (
          <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs text-subtle">
            <li>Tap Share in Safari.</li>
            <li>Choose “Add to Home Screen”.</li>
            <li>Open Felt from the Home Screen, then turn reminders on.</li>
          </ol>
        ) : (
          <p className="mt-1 text-xs text-subtle">
            Use your browser’s “Install app” or “Add to Home Screen” action. Installed, Felt opens
            without browser chrome.
          </p>
        )}
      </div>

      <Button variant="ghost" className="w-full" onClick={onClose}>
        Done
      </Button>
    </div>
  );
}

function SlotRow({
  title,
  hint,
  time,
  on,
  disabled,
  onTime,
  onToggle,
}: {
  title: string;
  hint: string;
  time: string;
  on: boolean;
  disabled: boolean;
  onTime: (time: string) => void;
  onToggle: (on: boolean) => void;
}) {
  return (
    <div className="space-y-3 p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium">{title}</p>
          <p className="text-xs text-subtle">{hint}</p>
        </div>
        <Switch
          label={`${title} reminder`}
          checked={on && !disabled}
          disabled={disabled}
          onChange={onToggle}
        />
      </div>
      <TimeField
        label={`${title} reminder time`}
        value={time}
        disabled={disabled || !on}
        onChange={onTime}
      />
    </div>
  );
}
