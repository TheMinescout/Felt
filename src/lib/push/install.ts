import { useEffect, useState } from "react";
import { isIos, isInstalled } from "./client";

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

let deferredPrompt: InstallPrompt | null = null;
const listeners = new Set<() => void>();

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event as InstallPrompt;
    for (const listener of listeners) listener();
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    for (const listener of listeners) listener();
  });
}

/** The browser's install prompt, once it has offered one. */
export function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  if (!deferredPrompt) return Promise.resolve("unavailable");
  const prompt = deferredPrompt;
  deferredPrompt = null;
  return prompt
    .prompt()
    .then(() => prompt.userChoice)
    .then((choice) => (choice.outcome === "accepted" ? "accepted" : "dismissed"))
    .catch(() => "unavailable");
}

export type InstallState = {
  installed: boolean;
  canPrompt: boolean;
  ios: boolean;
};

export function useInstallState(): InstallState & {
  prompt: () => Promise<"accepted" | "dismissed" | "unavailable">;
} {
  const [state, setState] = useState<InstallState>({
    installed: false,
    canPrompt: false,
    ios: false,
  });

  useEffect(() => {
    const update = () =>
      setState({ installed: isInstalled(), canPrompt: deferredPrompt != null, ios: isIos() });
    update();
    listeners.add(update);
    window.addEventListener("appinstalled", update);
    return () => {
      listeners.delete(update);
      window.removeEventListener("appinstalled", update);
    };
  }, []);

  return { ...state, prompt: promptInstall };
}
