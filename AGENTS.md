# Notes for agents working in this repo

## Commands

```sh
npm run dev         # vite dev on 0.0.0.0:8080 (the sandbox maps it to :12000)
npm run build       # vite build + scripts/migrate.mjs (a no-op without DATABASE_URL)
npm run preview     # serve the Nitro build (cron routes only exist here)
npm run typecheck
npm test
npm run lint

npm run android:apk   # SPA build + cap sync + assembleDebug (needs JDK 21, ANDROID_HOME)
npm run icons:android # repaint the launcher/splash/notification images in android/
```

`npm test` runs the TypeScript suites first, then `scripts/**/*.test.mjs`. Some
script suites (`brand-check`, `write-atomic`, parts of `with-app-env` and
`grok-pwa-plugin`) read `.grok/skills/...` and `.grok/app-env.json`, which are
not part of this repository, so they fail with `ENOENT` here while the app's own
suites pass. Do not "fix" them by deleting the assertions; run the app suites
directly when you need a green signal:

```sh
node --experimental-strip-types --test src/lib/push/*.test.ts src/lib/felt/*.test.ts
```

## Android shell

- The app ships as a Capacitor app too (`capacitor.config.ts`, `android/`). Same
  source; `src/lib/native/*` is the only platform-specific code, and every branch
  is guarded by `isNativeApp()` so the browser build is unaffected.
- Storage: `src/lib/native/storage.ts` gives Zustand `@capacitor/preferences` in
  the app and `localStorage` in a browser. Anything that must persist therefore
  goes through the store, not through `localStorage` directly.
- Reminders: `src/lib/reminders/runtime.ts` is the single entry point used by the
  UI. Native schedules two repeating alarms with
  `@capacitor/local-notifications`; the web path keeps Web Push and the in-tab
  timer, which is disabled on native so nothing fires twice.
- The APK has no server: never call a `createServerFn` (or `/api/*`) from code
  that can run natively — there is nothing to answer. Weather is fetched straight
  from Open-Meteo, which is why that still works offline-of-our-server.
- Build chain: `npm run build:android` (SPA via `vite.config.native.ts`) →
  `scripts/spa-index.mjs` (Capacitor needs `index.html`, TanStack emits
  `_shell.html`) → `npx cap sync android` → `./gradlew assembleDebug`.
- Icons and splash are generated, not hand-drawn: `scripts/icon-render.mjs` holds
  the mark, `make-icons.mjs` writes `public/`, `make-android-icons.mjs` writes
  `android/.../res/`. Touch the renderer, then re-run both.
- `apk/felt-debug.apk` is a committed debug build so the app can be installed
  without a toolchain. It is a generated artifact: re-run `npm run android:apk`
  and copy the result there whenever the web source changes, otherwise the file
  in the repo drifts from the code.
- `android/` is committed. The installed SDK is `platforms;android-37.0` /
  `build-tools;37.0.0` (Capacitor 9 templates target SDK 37); `sdkmanager` calls
  it `android-37.0`, and `android/local.properties` holds the SDK path on this
  machine.

## Database

- `migrations/*.sql` is the only schema source, auto-applied by both appliers
  (`src/lib/db.ts` for the PGLite preview, `scripts/migrate.mjs` for Neon).
  `migrations/auth/` is opt-in and must not be globbed.
- Without `DATABASE_URL` the app runs on **in-memory** PGLite: fast, zero setup,
  and gone on restart. Anything that must outlive one request (push
  subscriptions, reminders already sent) is therefore meaningless without
  `DATABASE_URL`.
- `src/lib/db.ts` boots PGlite at import time when it is on the fallback path.
  A Nitro route that merely needs to know _whether_ a database exists should read
  `process.env.DATABASE_URL` instead of importing that module — importing it in a
  built deployment starts the WASM database before the handler can decide.
- Built output quirk: `@electric-sql/pglite` is inlined into
  `.vercel/output/functions/__server.func/_libs/`, but its `pglite.data` is not
  copied there, so the bundled server throws `ENOENT ... pglite.data` the moment
  anything touches the DB without `DATABASE_URL`. `npm run dev` and
  `vite preview` from source are fine; a real deployment sets `DATABASE_URL`.

## Reminders (Web Push)

- `src/lib/push/schedule.ts` — pure time-zone maths (`dueReminder`, `localClock`,
  grace window). Tested without I/O.
- `src/lib/push/store.server.ts` — subscription rows; `vapid.server.ts` — keys
  (auto-generated into `.data/vapid.json` in dev, `VAPID_*` env in production);
  `webpush.server.ts` — the `web-push` client; `deliver.server.ts` —
  `runPushTick()` with every dependency injectable, which is what makes the
  delivery logic testable without a push service.
- `server/routes/api/push/tick.get.ts` — the Nitro cron route, gated by
  `CRON_SECRET`. It returns `{ skipped: "no-database" }` when `DATABASE_URL` is
  unset rather than reporting a fake zero.
- `src/lib/push/local.ts` — the open-tab runtime, a second delivery path so the
  feature still works with no server at all.
- The service worker (`public/sw.js`) is hand-written and cache-conservative:
  documents are network-first, only static assets are cached. Bump `VERSION`
  when its caching behaviour changes.

## Platform chrome

The Nitro middleware (`server/middleware/grok-pwa.ts`) injects the platform PWA
and OG tags into every HTML document, and dedupes only `apple-touch-icon`. Felt
declares its own `manifest.webmanifest` (richer: 192/512/maskable icons,
shortcuts, its own colours), so a deployed page carries both manifest links —
the app's first, which is the one browsers use.
