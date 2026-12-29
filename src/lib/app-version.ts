/**
 * The installed version, from the build metadata `vite.config.*` injects out of
 * `package.json`. That file is the one place a release bumps; the Android
 * `versionName` and `public/version.json` are checked against it by
 * `scripts/version-sync.test.mjs`.
 */
declare const __APP_VERSION__: string | undefined;

export const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "1.1.0";
