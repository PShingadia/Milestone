# Milestone

Plan walks and rides from where you are: round trips, half way & back, a full distance ending somewhere you can get home from, or to a place. It adds pubs and cafés that are open when you get there, places to stay for two-day trips, the weather for your hours, and trains, buses and taxis home.

It's a web app (installable on the home screen) with no build step: open `index.html` or serve the folder.

## How the code is organised

All scripts share one global scope and load in the order listed at the bottom of `index.html`. Later files can use anything defined in earlier ones.

| File | What it does |
| --- | --- |
| `js/errors.js` | Catches errors and keeps a short log (loaded first). |
| `js/planner.js` | **Built, don't edit**: the trip model from `src/trip.ts`, as the global `TripModel`. |
| `js/core.js` | Shared helpers, the map, map data and routing requests, and the route planners (round, line, to a station or town). Speeds, trip-shape checks (`tripLoops`, `tripOneWay`) and `estHours` live here. |
| `js/stops.js` | Opening hours, and the café/pub stops ticked in Plan your trip. |
| `js/plan.js` | `plan()` (plans a route) and `render()` (draws it and fills every section), saved routes, GPX export, Follow me. The choices themselves are read by `src/setup.ts`. |
| `js/to.js` | To a place: destination search and different-way-back routing. |
| `js/check.js` | Before you go (surfaces, safety, weather for your hours, what to take) and the Weather card. |
| `js/home.js` | Getting home: live trains, buses and taxis. |
| `js/pubs.js` | Pubs and cafés along the route; add them as stops. |
| `js/trip.js` | Your progress while tracking (miles done and to go, next stop), and Find a bed near me. |
| `js/stay.js` | Places to stay (OpenStreetMap, with a Photon backup) for the nights in Your trip, and Day 1 / Day 2 timing taken from it. |
| `js/weather.js` | Rain radar, wind along the route, sunset on the map. |
| `js/where.js` | Where am I (grid reference, address, what3words). |
| `js/activity.js` | Activity screen: log walks and rides, import GPX, send to Momentum. |
| `js/ai.js` | Ask Claude (through the Supabase `coach` function). |
| `js/fold.js` | Folding sections and their one-line summaries. |
| `js/phone.js` | The draggable bottom sheet on phones. |
| `css/app.css` | All styles. |
| `sw.js` | Offline support. **Bump `VERSION` when you change any file**, or phones keep the old copy. |

### TypeScript (`src/`)

New logic for the Plan rebuild is written in TypeScript in `src/` and built into `js/` with `npm run build` (a strict
type check with `tsc`, then `bun build` into one plain script). The built file is committed, so the app itself still
needs no build. `npm test` fails if the built file is out of date.

- `src/trip.ts`: the trip model. A trip is one route over 1 or 2 activity days, an optional night at the finish, then
  getting home. Splits Day 1 / Day 2 (by time, or as set), dates and times, distances from one source (the route
  scaled to the router's total, so days always add up), the one rounding rule for miles, and converting older saved
  options. Pure functions, no page or network. Units: metres, seconds, epoch ms.
- `src/setup.ts`: Plan your trip (step 1): the choices, what shows for them, the folded summaries, roughly how far a
  destination is, and keeping the route when only the days, nights or times change.
- `src/itinerary.ts`: Your trip (step 2): Day 1, the night, Day 2, a night at the finish, getting home; choosing
  places to stay.
- `src/ready.ts`: Ready to go (step 3): the overview of the whole trip, what's still to sort, then Let's go.
- `src/askClaude.ts`: Ask Claude: what Claude is told about the trip, checking its reply, and whether a change is
  shown first with Apply/Cancel (a new trip, or the trip changed while Claude was answering) or applied at once.
- `src/browser.ts`: puts them on the page as `TripModel`, `Planner`, `Itinerary`, `Ready` and `AskClaude`.

The rebuild's plan and progress are in `docs/rebuild/`.

## Outside services (all free, no keys in the app)

- **BRouter** for routing (OSRM as a fallback), **Overpass** for map data (pubs, stations, buses, places to stay), **Photon** for search and as a backup when Overpass is busy.
- **Open-Meteo** for weather, **RainViewer** for radar, **postcodes.io** for postcodes.
- **Supabase** (the same project as Momentum) for Ask Claude, what3words and sending activities to Momentum.
  Ask Claude's instructions live in the `coach` edge function, shared with Momentum. Its code is kept in
  `supabase/functions/coach/index.ts`. After changing it, paste it into Supabase → Edge Functions → coach → Code and
  click Deploy (the app can't deploy it). The tests run its reply filter (`splitRoute`) against fake Claude replies.

The Overpass servers turn away too many searches at once, so `overpassRace` and `overpass` in `core.js` run at most two at a time.

## Tests

Run these after every change, before pushing (`npm test` runs all three: the built-file check, the trip model
tests in `tests/model.test.mjs`, and the app tests):

```
npm install                    # once
npx playwright install chromium   # once
npm test
```

They open the real app in a headless browser at phone size, with a stand-in map (`tests/leaflet-stub.js`) and fake routing, map data and weather (`tests/fakes.js`), so they run offline and give the same result every time. They check what a person would see and do:

- **page structure**: every option sits in the right place (a missing closing tag once hid options on Round trips)
- **options shown for each trip type**
- **start, new start and reset**, and the **start search**
- **overnight journey**: add a pub, pick a stay, the pub is kept; the panel keeps your place
- **re-plan button and reset**, the **late finish offer**, **places to stay when map data is busy**
- **snapshot of planned trips**: the text of every section for 13 trips, compared with `tests/snapshot.json`

`npm test -- journey` runs only tests whose name contains "journey". After an intended change to what the app shows, `npm test -- --update` re-records the snapshot: check the diff of `tests/snapshot.json` before committing it. Set `CHROME_PATH` to use an installed Chrome.

## Conventions

- Distances are kept in kilometres and shown in miles (`KM` = 1.609344).
- Formatting: Prettier, with settings in `.prettierrc.json` (`npm run format`).
