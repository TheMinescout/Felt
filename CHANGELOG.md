# Changelog

Felt publishes one entry per released version. The machine-readable summary
that the in-app update check reads lives in [`public/version.json`](public/version.json);
this file is the longer, human-readable version.

`package.json` holds the version number. `npm run version:sync` copies it into
the Android `versionName`, and `scripts/version-sync.test.mjs` fails when
`public/version.json` or this changelog falls behind it.

## 1.1.0 — 2026-12-29

- **Journal, with an opt-out.** Every logged outfit still teaches Felt by
  default. Each journal entry has an **Exclude from recommendations** switch:
  the entry stays visible and editable, but matching, comfort learning, and the
  pattern summary ignore it. Entries from older installs are included, exactly
  as before.
- **Notes that explain themselves.** Notes now show keyword tags and a short
  deterministic reading on every device. An optional, off-by-default
  **On-device AI** switch uses Android's own model (Gemini Nano via ML Kit's
  GenAI Prompt API) for a one-sentence rewrite and for a second opinion on the
  suggestion. It never replaces the algorithm, never changes preferences, and
  never sends a note anywhere.
- **Weather windows that track the clock.** All day, morning, midday, afternoon,
  and evening are judged from the hourly forecast. The active window runs from
  now to its end, future windows use their full span, and a window that has
  passed is marked as past instead of shown as upcoming.
- **Update checking.** The installed app compares itself with
  `public/version.json` on GitHub and offers a non-blocking What's New prompt
  once per version, linking to the downloadable APK. Offline or malformed
  metadata leaves the app untouched, and Settings can check again at any time.

## 1.0.0 — 2026-12-20

- First installable Felt: closet, outfit journal, weather readings, advice from
  your own logged days, reminders, and export/import.
