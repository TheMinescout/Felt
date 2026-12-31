# Felt

An outfit-and-weather journal. Felt looks at the air outside, suggests what to
wear from your own closet, and remembers how each day actually felt so the next
suggestion is better.

[Click here to see current issue ideas](https://github.com/TheMinescout/Felt/issues/15)

[Click here to see current to-do items](https://github.com/TheMinescout/Felt/issues/12)

## What it does

- **Today** — live weather for your location (Open-Meteo forecast + BigDataCloud
  reverse geocoding), plus a weather panel with wind, humidity, UV, dew point,
  pressure, high/low, and a plain-language air summary. You can search a city or
  enter numbers by hand.
- **Closet** — your garments, each with a category (base, midlayer, shell, bottom,
  footwear, head, hands, extra) and a warmth level from airy to heavy. Ships with
  starter items you can edit, rename, re-categorize, or delete.
- **Journal** — every outfit you actually wore, with period (morning, midday,
  afternoon, evening, all day), a comfort rating (freezing to sweltering), and a
  short note. Notes get keyword tags and a one-line reading on every device; an
  optional on-device model can rewrite that sentence. Any single outfit can be
  excluded from recommendations without removing it from the journal.
- **Reminders** — a morning nudge to log what you have on and an evening one to
  rate how it felt, both at times you set. They arrive as notifications when the
  app is closed, and as an in-app bell when a tab is open.
- **Wear-time range** — pick any start and end between 7:00 AM and 10:00 PM on
  a two-handle slider, in quarter hours, and see it written out
  (`8:30 AM – 6:00 PM`). The hours of the whole interval are judged together —
  feels-like temperature, chance and amount of rain, wind and gusts, humidity,
  and the worst sky. The active interval starts now, a future one keeps its
  full span, and one that has passed says so. Morning, midday, afternoon,
  evening, and all day are still one tap away as shortcuts.
- **Advice** — ranks past outings by how close their weather was to today's
  (temperature, wind, humidity, UV, rain), weights them by how comfortable you
  felt and how far off your preferred feel they landed, then proposes a starting
  outfit with one or two concrete adjustments ("Added the light fleece, because
  that day was colder than you want"). It also reports gaps when the closet has
  nothing to offer.

- **Updates** — on launch (at most every twelve hours) the installed app compares
  itself with `public/version.json` in the repository, and offers a non-blocking
  What's New prompt with a download link when a newer APK exists. Nothing is
  installed silently, and a failed check changes nothing.
- **Your data** — export the journal, closet and settings as one JSON file, and
  import it back on another device or after a reinstall.

Everything is local: closet, journal, units, and feel preference live in a
Zustand persisted store — `localStorage` in a browser, the app's own
`SharedPreferences` in the Android build. No accounts, no server-side user data.

## Reminders

The bell in the header opens reminder settings: turn notifications on for this
device, pick a morning and an evening time, and send a test. Times are stored per
device in `localStorage`; the subscription that lets the server reach you is kept
in Postgres (`migrations/0002_push.sql`), keyed by push endpoint.

Delivery has two halves, because neither alone covers every browser:

- **An open tab** fires the reminder itself (`src/lib/push/local.ts`), so the
  nudge works with no server and no configuration at all.
- **A closed app** needs `/api/push/tick`, which `vercel.json` runs every ten
  minutes. It sends Web Push for any device whose local time has reached its
  reminder, remembers which day it already sent (`morning_sent_on`), and skips
  devices that are not due.

Setup for the server half:

```sh
npm run push:keys            # once: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY
```

Set `DATABASE_URL` (Neon) in the deployment, plus a `CRON_SECRET`. Vercel sends
`Authorization: Bearer $CRON_SECRET` with cron requests, and the route rejects
everything else; without the variable the route is only open on a local build.
No `DATABASE_URL` means no scheduled delivery — the tick endpoint says so
instead of pretending it sent something, because the PGlite fallback lives
inside a single invocation.

On iOS, notifications require installing Felt to the home screen (Share → Add to
Home Screen); the settings sheet explains this when it applies.

## Notes, on-device AI, and recommendation checks

Journal notes are handled deterministically first: `src/lib/felt/notes.ts` pulls
keywords (stopwords and filler dropped) and reads simple signals like cold, wet,
windy, or comfortable into one sentence. That path needs no AI, no network, and
no permission, and it is what every screen shows.

Settings → **On-device AI** is off by default. Turning it on makes Felt ask the
device whether it has a suitable model — on Android that is Gemini Nano served by
AICore, reached through ML Kit's GenAI Prompt API (`android/app/src/main/java/app/felt/journal/OnDeviceAiPlugin.java`).
There is no cloud call, no API key, and no fallback to a server. If the device
answers "unavailable" (which is normal for many phones), Felt says why and keeps
using the keyword path.

### Gemini Nano 4 Fast and model selection

Gemini Nano 4 Fast is a preview model. Google's model-selection guide describes
it as the client configured with `ModelReleaseStage.PREVIEW` and
`ModelPreference.FAST`; the no-argument `Generation.INSTANCE.getClient()` targets
the stable/full default instead. Felt therefore builds both clients explicitly:

| Felt asks for        | ML Kit configuration          | What it means                                |
| -------------------- | ----------------------------- | -------------------------------------------- |
| `preview-fast` first | `PREVIEW` + `FAST`            | Gemini Nano 4 Fast, the AICore preview model |
| `stable-default`     | `STABLE` + `FULL` (the default) | the production Gemini Nano model             |

`availability` calls `checkStatus()` on the preview-fast client and, separately,
on the stable one. The answer says which client replied, and the SDK's own
`getBaseModelName()` value (for example `nano-v4-fast`) is shown in Settings.
A preview model is never claimed from the stable client, and an exception is
reported as a check failure, not as "not installed".

Settings reports the status it actually got:

- **Ready** — the configured client answers `AVAILABLE`.
- **Supported, not downloaded** — `DOWNLOADABLE`. Felt does not download by
  itself; the sheet offers a **Download the on-device model** button, which calls
  the ML Kit download.
- **Downloading** — `DOWNLOADING`; AI stays off until it finishes.
- **Not available** — `UNAVAILABLE` for both clients.
- **The check did not finish** — the bridge or AICore threw. The message is shown
  as-is; the deterministic path keeps working.

Requirements: an Android device with AICore, the ML Kit GenAI Prompt API
(`com.google.mlkit:genai-prompt`), and — for Gemini Nano 4 Fast — the device must
be enrolled in the AICore Developer Preview, as listed in Google's
[select a model](https://developers.google.com/ml-kit/genai/prompt/android/select-model)
guide. `nano-v4-fast` is the base model name the SDK reports for that variant.

The plugin's status logic is covered by `src/lib/ai/ondevice.test.ts`: status
mapping, preview-fast availability, stable fallback, downloadable/downloading,
and error reporting. Those tests use an injected bridge; they do not prove that a
particular phone downloads or runs the model.

When a model is available, it can rewrite a journal note as one shorter sentence
and, depending on the recommendation mode, take a larger part in the outfit.

### Who chooses the outfit

Settings → **On-device AI** also has a three-way selector, saved on the device:

| Mode                | What runs                       | AI can change the outfit?                    |
| ------------------- | ------------------------------- | -------------------------------------------- |
| Algorithm-led       | `recommend()`                   | No. AI may only comment ("AGREE"/"FLAG").    |
| AI-assisted         | `recommend()` first, then Gemini Nano | Yes, with a validated revision.         |
| AI-led              | Gemini Nano chooses, Felt validates | Yes, it is the chooser.                  |

`src/lib/ai/outfit.ts` builds the prompt from the closet, the forecast across the
selected wear window, the learned summary, and only the journal notes that
resemble the air. The reply is parsed as `{"ids": [...], "reason": "..."}` and
checked before it is shown: unknown or duplicate ids, an uncovered torso, bottom,
or feet, and a missing shell, head, or hands the conditions call for are all
rejected. A rejection, an unavailable model, or an error leaves `recommend()`'s
outfit on screen with a plain explanation. The mode lives in the Zustand store
and is carried by export/import.

## The Android app

Felt is also a real installable app: a Capacitor shell around the same React
code, with the journal in the app's own storage, Android alarms for reminders,
and no server in the loop.

```sh
npm run android:apk     # builds dist-native/client, syncs, assembles the APK
```

The APK lands at `android/app/build/outputs/apk/debug/app-debug.apk`; install it
with `adb install -r android/app/build/outputs/apk/debug/app-debug.apk` (or by
opening the file on the phone with "install unknown apps" allowed).

A built copy is committed as [`apk/felt-debug.apk`](apk/felt-debug.apk) so you can
download it and install it without a toolchain. The current file is **version
1.1.0 (versionCode 10100)**, 7.4 MB, signed with the debug key and not for a
store. It is a debug build: installable,
but signed with the debug key and not for a store. Rebuild it after changing the
app so the file matches the source.

Building from source needs:

- JDK 21 and an Android SDK with `platforms;android-37.0` and
  `build-tools;37.0.0`, plus `ANDROID_HOME` pointing at it.
- Nothing else: no `DATABASE_URL`, no VAPID keys, no Vercel.

What the shell adds over the web app:

| Concern                    | Browser                             | Installed app                                                                              |
| -------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------ |
| Storage                    | `localStorage`                      | `@capacitor/preferences` (`src/lib/native/storage.ts`)                                     |
| Reminders                  | Web Push via a cron, or an open tab | `@capacitor/local-notifications`: two daily alarms the system fires, even with Felt closed |
| Install prompt             | "Add to Home Screen"                | Home-screen icon, no browser chrome                                                        |
| Back button                | —                                   | Android back returns to Today, then leaves                                                 |
| Navigation from a reminder | URL parameter                       | notification payload, `src/lib/native/shell.ts`                                            |

Useful pieces:

- `capacitor.config.ts` — app id `app.felt.journal`, dark background, `webDir`
  `dist-native/client`.
- `vite.config.native.ts` — client-only (SPA) build; `scripts/spa-index.mjs`
  turns the shell document into the `index.html` Capacitor expects.
- `scripts/make-android-icons.mjs` — launcher icon, adaptive foreground,
  notification glyph and splash, all from the same mark as the web icons
  (`node scripts/make-icons.mjs`). Run it after `npx cap add android`.
- `android/` — the generated project, committed. Change the app name, icon, or
  permissions there; `android/app/src/main/res/values/styles.xml` holds the
  splash theme.

Reminders on Android need notification permission on first enable, and the
system may deliver them a few minutes late under Doze unless "Alarms &
reminders" is allowed for Felt in Android settings.

## Versions and updates

`package.json` holds the version. It is the only place to bump it:

```sh
npm run version:sync   # writes android/app/build.gradle versionName + versionCode
```

The builds inject the same value as `__APP_VERSION__`
(`src/lib/app-version.ts`), which is what the running app compares against.

A release touches three files:

- `package.json` — the version.
- `public/version.json` — what the update check downloads: `version`, `notes`,
  `apkUrl`, and `releaseUrl`. It is served from GitHub's raw host, so it must be
  committed to the default branch.
- `CHANGELOG.md` — the human-readable notes for that version.

`scripts/version-sync.test.mjs` fails when those drift apart, so a release cannot
half-happen. To publish: bump `package.json`, run `version:sync`, rebuild the APK
(`npm run android:apk`, then copy it to `apk/felt-debug.apk`), update
`public/version.json` and `CHANGELOG.md`, and commit all of it.

Installed Felt checks the manifest on launch, at most once every twelve hours,
and shows a dismissible What's New card when `version.json` is newer. Dismissing
it records that version, so it does not nag again; Settings → **Check for
updates** and **What's new** are always available. Offline, a 404, malformed
JSON, or missing notes all leave the app working and say what happened. The APK
is installed by the user from the download link — Felt cannot install updates by
itself, and the prompt never implies it can.

## Export and import

Settings → Your data → **Export journal** writes `felt-YYYY-MM-DD.json` with the
outings, the closet those outings point at, and your settings (units, feel
preference, reminder times). In the app it is written to Documents and the share
sheet opens, so a copy can go to Drive or mail; in a browser it downloads.

**Import journal** accepts that file, or a raw `felt-journal-v1` blob copied from
a browser's `localStorage`, so a browser journal can move into the app. The file
is validated with Zod (`src/lib/data/backup.ts`) and the sheet says exactly how
much is in it — "12 entries and 9 garments" — before it replaces what is on the
device.

## Stack

TanStack Start + React 19 + TanStack Router, Tailwind CSS v4, Zustand, Radix
primitives, and `node --test` suites for the scripts.

## Development

```sh
npm install
npm run dev        # vite dev on 0.0.0.0:8080
npm run build
npm run typecheck
npm test
npm run lint
```

`startup.sh` restarts the dev server after a sandbox hibernate/revive.
