# Felt

An outfit-and-weather journal. Felt looks at the air outside, suggests what to
wear from your own closet, and remembers how each day actually felt so the next
suggestion is better.

## What it does

- **Today** — live weather for your location (Open-Meteo forecast + BigDataCloud
  reverse geocoding), plus a weather panel with wind, humidity, UV, dew point,
  pressure, high/low, and a plain-language air summary. You can search a city or
  enter numbers by hand.
- **Closet** — your garments, each with a category (base, midlayer, shell, bottom,
  footwear, head, hands, extra) and a warmth level from airy to heavy. Ships with
  starter items you can edit, rename, re-categorize, or delete.
- **Journal** — every outfit you actually wore, with period (morning, afternoon,
  evening, all day), a comfort rating (freezing to sweltering), and a short note.
- **Reminders** — a morning nudge to log what you have on and an evening one to
  rate how it felt, both at times you set. They arrive as notifications when the
  app is closed, and as an in-app bell when a tab is open.
- **Advice** — ranks past outings by how close their weather was to today's
  (temperature, wind, humidity, UV, rain), weights them by how comfortable you
  felt and how far off your preferred feel they landed, then proposes a starting
  outfit with one or two concrete adjustments ("Added the light fleece, because
  that day was colder than you want"). It also reports gaps when the closet has
  nothing to offer.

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
download it and install it without a toolchain. It is a debug build: installable,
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
