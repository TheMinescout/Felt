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
node --experimental-strip-types --test src/lib/push/*.test.ts src/lib/felt/*.test.ts src/lib/ai/*.test.ts src/lib/updates/*.test.ts
```

Modules that the `node --test` suites import must use relative imports with an
explicit `.ts` extension (`../felt/notes.ts`); the `@/` alias is Vite-only.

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
- On-device AI: `android/app/src/main/java/app/felt/journal/OnDeviceAiPlugin.java`
  wraps ML Kit's GenAI Prompt API (`com.google.mlkit:genai-prompt`, Gemini Nano
  through AICore) and is registered in `MainActivity` before the WebView loads.
  It builds two clients explicitly: PREVIEW + FAST first (`ModelReleaseStage` /
  `ModelPreference`, the documented Gemini Nano 4 Fast configuration, whose
  `getBaseModelName()` is `nano-v4-fast`), then STABLE + FULL. Never replace the
  configured client with the no-argument `Generation.INSTANCE.getClient()`: that
  is the stable default and cannot stand in for an installed preview model.
  `availability` reports the status of both probes plus the base model name; a
  throw is `state: "error"`, not `UNAVAILABLE`. `src/lib/ai/ondevice.ts` is the
  only caller and maps those states (`src/lib/ai/ondevice.test.ts` covers the
  mapping, stable fallback, download states, and errors); the deterministic path
  is used when AI is unusable. This is the only native dependency that is not a
  Capacitor plugin; it makes no network call and needs no key, and the model
  download is only ever started by the Settings button.
- Icons and splash are generated, not hand-drawn: `scripts/icon-render.mjs` holds
  the mark, `make-icons.mjs` writes `public/`, `make-android-icons.mjs` writes
  `android/.../res/`. Touch the renderer, then re-run both.
- `apk/felt-debug.apk` is a committed debug build so the app can be installed
  without a toolchain. It is a generated artifact: re-run `npm run android:apk`
  and copy the result there whenever the web source changes, otherwise the file
  in the repo drifts from the code.
- `android/local.properties` points Gradle at the SDK and is gitignored: it is a
  machine path, not project configuration.
- `android/` is committed. The installed SDK is `platforms;android-37.0` /
  `build-tools;37.0.0` (Capacitor 9 templates target SDK 37); `sdkmanager` calls
  it `android-37.0`, and `android/local.properties` holds the SDK path on this
  machine.

## Notes, weather windows, versions

- `src/lib/felt/learning.ts` is the one rule for "does this outing count?": a
  missing `includeInLearning` means yes, so entries from older installs keep
  their behaviour. Journal presence and learning eligibility are separate;
  nothing in `recommend()` or `summarize()` reads raw `outings` any more.
- `src/lib/felt/notes.ts` — deterministic keywords and a one-line reading.
  `src/lib/ai/*` — prompt text, response parsing, and the injectable
  on-device bridge, so the fallbacks are tested without a model or a device.
- `src/lib/ai/modes.ts` — the three recommendation authorities (`algorithm`,
  default; `assisted`; `led`). `src/lib/ai/outfit.ts` builds the outfit prompt
  from the closet, the wear-window forecast, the learned summary, and only the
  journal notes that resemble the air, then parses and validates the reply
  against the same hard constraints `recommend()` uses. A rejection, an
  unavailable model, or an error leaves the deterministic outfit on screen with
  a reason. `src/lib/felt/persist.ts` is the tested upgrade path that keeps the
  mode across restarts.
- `src/lib/felt/windows.ts` — wall-clock windows (7–10, 10–12, 12–17, 17–22, all
  day 7–22) and custom `WearRange`s (quarter hours inside 7–22). Active windows
  start at the current time, future ones use their full span, past ones return
  `null`. `forecastOverSpan` is the one aggregation for both; the UI's slider and
  the named-period chips both produce a `WearRange`, and `windowOfRange` decides
  which chip looks selected. Hourly points are matched by absolute instant
  (`timeformat=unixtime` from Open-Meteo), which is what keeps DST correct.
- `package.json` is the version source: `vite.config*.ts` injects it as
  `__APP_VERSION__`, `npm run version:sync` writes the Android versionName, and
  `scripts/version-sync.test.mjs` checks `public/version.json` and `CHANGELOG.md`
  agree. The app checks that manifest on GitHub at most every twelve hours and
  stores the dismissed version in the Zustand store.

- **Mandatory version bump for every app change.** Any change to shipped app
  source, UI, behaviour, native Android code/configuration, or shipped assets
  MUST increment the semantic app version in `package.json` before the change
  is considered complete, even when the change seems small or is described as
  a bug fix. Use a patch bump for backward-compatible fixes, a minor bump for
  backward-compatible features, and a major bump for breaking changes. Do not
  reuse an already-published version. A documentation-only or CI-only change
  that cannot affect the app or its packaged assets does not need an app version
  bump; if it changes release instructions or release automation, update and
  verify those instructions/automation.
- **Keep every version surface synchronized.** After changing
  `package.json`, run `npm run version:sync` and verify the Android
  `versionName` and monotonically increasing `versionCode` in
  `android/app/build.gradle`. Update `public/version.json` to the exact same
  version and current release date, with concise user-facing notes and the
  correct APK URL and version-specific `releaseUrl`. Add a matching entry at
  the top of `CHANGELOG.md`. Never leave these files for a later PR.
- **The GitHub release page is part of every APK release.** When an APK is
  produced for a new app version, create or update the GitHub Release for the
  matching tag `vX.Y.Z` at the `releaseUrl` in `public/version.json`.
  Publish release notes consistent with `CHANGELOG.md` and
  `public/version.json`, attach the newly built `apk/felt-debug.apk` as a
  downloadable release asset, and verify the tag, asset, release notes, and
  manifest URLs all point to that same version. The in-app update prompt links
  to both `apkUrl` and `releaseUrl`, so a stale or missing release page is a
  release-blocking defect.
- **Build and verify before calling a release complete.** Run
  `npm run android:apk`, copy the generated APK to `apk/felt-debug.apk`,
  verify its embedded `versionName`/`versionCode`, and record its byte size
  and SHA-256 in the PR description. Run the version-sync tests plus the
  relevant app tests, typecheck, lint, and production build. Confirm
  `package.json`, Android Gradle metadata, `public/version.json`,
  `CHANGELOG.md`, the GitHub release tag/page, and attached APK asset agree.
  Do not claim a release is complete if any check or publication step is
  outstanding.
- If the credentials, permissions, or environment needed to publish the GitHub
  Release or upload its APK asset are unavailable, do not silently skip the
  step or claim success. Clearly mark the release as blocked, state exactly
  what remains unpublished, and provide the built APK and release notes for
  an authorized maintainer to publish.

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
