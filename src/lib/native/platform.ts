import { Capacitor } from "@capacitor/core";

/** True inside the Android/iOS shell; false in a browser and during SSR. */
export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

export function nativePlatform(): "android" | "ios" | "web" {
  const platform = Capacitor.getPlatform();
  return platform === "android" || platform === "ios" ? platform : "web";
}
