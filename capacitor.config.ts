import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Android shell around the same React app.
 *
 * `webDir` is the client-only build (`npm run build:android` → `vite.config.native.ts`),
 * because the APK has no server: data lives in the app's own storage and no
 * request leaves the device unless the user asks for weather.
 */
const config: CapacitorConfig = {
  appId: "app.felt.journal",
  appName: "Felt",
  webDir: "dist-native/client",
  android: {
    backgroundColor: "#10110f",
  },
  plugins: {
    StatusBar: {
      style: "LIGHT",
      backgroundColor: "#10110f",
      overlaysWebView: false,
    },
  },
};

export default config;
