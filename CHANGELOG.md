# Changelog

Felt publishes one entry per released version. The machine-readable summary
that the in-app update check reads lives in [`public/version.json`](public/version.json);
this file is the longer, human-readable version.

`package.json` holds the version number. `npm run version:sync` copies it into
the Android `versionName`, and `scripts/version-sync.test.mjs` fails when
`public/version.json` or this changelog falls behind it.

## 1.2.0 — 2026-12-29

- **Choose who picks the outfit.** AI settings now has three modes:
  **Algorithm-led** (the default, and the behaviour of every earlier release),
  **AI-assisted** (the algorithm starts, Gemini Nano may revise), and
  **AI-led** (Gemini Nano chooses). The choice is saved on the device and
  switching it applies to the next recommendation, with no reset.
- **The AI sees the relevant context, not the whole journal.** It gets the
  hourly forecast across the selected wear window, the real closet with
  categories and warmth, the learned summary, and only the journal notes that
  resemble this air. It is told to treat those as observations, not
  assumptions.
- **Felt still has the final check.** Every AI answer is parsed as structured
  data and validated: no invented pieces, no duplicates, torso, bottoms, and
  footwear covered, and the shell, head, or hands the conditions call for. A
  rejected answer, an unavailable model, or an error leaves the algorithm's
  outfit on screen with a plain explanation.
- **Honest labelling.** When AI changed or chose the outfit, the card says so
  and names what changed. When it kept the algorithm's picks, it says that
  instead. Algorithm-led never claims AI touched the outfit.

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
