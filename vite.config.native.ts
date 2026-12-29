import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
// @ts-expect-error JS plugin alongside the TS vite config
import { appEnvPlugin } from "./scripts/app-env-plugin.mjs";

/**
 * Client-only build for the Android shell.
 *
 * Same app code, no server: SPA mode emits static HTML plus assets, which
 * `npx cap sync` copies into the APK. The web deployment keeps using
 * `vite.config.ts` (Nitro, cron routes, server functions).
 */
const { version } = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
) as { version: string };

export default defineConfig({
  resolve: { tsconfigPaths: true },
  // One version source for the web build and the APK shell: package.json.
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [appEnvPlugin(), tailwindcss(), tanstackStart({ spa: { enabled: true } }), viteReact()],
  build: {
    outDir: "dist-native",
    // Assets are absolute (`/assets/...`): the WebView serves the bundle from
    // `https://localhost`, so the root is the app itself.
    emptyOutDir: true,
  },
});
