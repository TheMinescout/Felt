import { App as CapacitorApp } from "@capacitor/app";
import { StatusBar, Style } from "@capacitor/status-bar";
import { useEffect } from "react";
import { onNotificationTap } from "./notifications";
import { isNativeApp } from "./platform";

export type ShellTab = "today" | "journal" | "closet" | "advice";

/**
 * Native chrome the WebView does not provide: a dark status bar, Android's back
 * button behaving like a phone app (back to Today, then out), and a reminder tap
 * landing on the section it is about.
 */
export function useNativeShell(options: {
  tab: ShellTab;
  onSelectTab: (tab: ShellTab) => void;
  canGoBack: boolean;
}): void {
  const { tab, onSelectTab, canGoBack } = options;

  useEffect(() => {
    if (!isNativeApp()) return;
    void StatusBar.setStyle({ style: Style.Light }).catch(() => undefined);
    void StatusBar.setBackgroundColor({ color: "#10110f" }).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!isNativeApp()) return;
    let dispose: (() => void) | undefined;
    void onNotificationTap((tap) => {
      if (tap.tab) onSelectTab(tap.tab);
    }).then((off) => {
      dispose = off;
    });
    return () => dispose?.();
  }, [onSelectTab]);

  useEffect(() => {
    if (!isNativeApp()) return;
    const handle = CapacitorApp.addListener("backButton", () => {
      if (canGoBack) {
        onSelectTab("today");
        return;
      }
      void CapacitorApp.exitApp();
    });
    return () => void handle.then((listener) => listener.remove());
  }, [canGoBack, onSelectTab, tab]);
}
