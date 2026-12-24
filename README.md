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

Everything is local: closet, journal, units, and feel preference live in
`localStorage` through a Zustand persisted store. No accounts, no server-side
user data.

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
