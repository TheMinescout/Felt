#!/usr/bin/env node
/**
 * Capacitor's WebView loads `index.html`; TanStack Start's SPA build emits the
 * same document as `_shell.html` (and writes it during prerender, after Vite's
 * own hooks have run). So this runs as a post-build step.
 */
import { copyFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const client = join(dirname(fileURLToPath(import.meta.url)), "..", "dist-native/client");
const shell = join(client, "_shell.html");

if (!existsSync(shell)) {
  console.error(`No ${shell} — did the SPA build run?`);
  process.exit(1);
}

copyFileSync(shell, join(client, "index.html"));
console.log("wrote dist-native/client/index.html");
