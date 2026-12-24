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
- **Advice** — ranks past outings by how close their weather was to today's
  (temperature, wind, humidity, UV, rain), weights them by how comfortable you
  felt and how far off your preferred feel they landed, then proposes a starting
  outfit with one or two concrete adjustments ("Added the light fleece, because
  that day was colder than you want"). It also reports gaps when the closet has
  nothing to offer.

Everything is local: closet, journal, units, and feel preference live in
`localStorage` through a Zustand persisted store. No accounts, no server-side
user data.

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
