import { Preferences } from "@capacitor/preferences";
import type { StateStorage } from "zustand/middleware";
import { isNativeApp } from "./platform";

/**
 * The journal lives in the app's own storage, not the WebView's.
 *
 * On Android that is `SharedPreferences` (survives the WebView cache being
 * cleared, and comes along with a device backup). In a browser it stays
 * `localStorage`: synchronous, so the web app hydrates on the first paint
 * instead of flashing an empty journal.
 */
export const appStorage: StateStorage = {
  getItem: (name) =>
    isNativeApp()
      ? Preferences.get({ key: name }).then(({ value }) => value ?? null)
      : localStorage.getItem(name),
  setItem: (name, value) => {
    if (isNativeApp()) {
      void Preferences.set({ key: name, value });
      return;
    }
    localStorage.setItem(name, value);
  },
  removeItem: (name) => {
    if (isNativeApp()) {
      void Preferences.remove({ key: name });
      return;
    }
    localStorage.removeItem(name);
  },
};
