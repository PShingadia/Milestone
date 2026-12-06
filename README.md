# Milestone

Plan walks and rides from where you are: round trips, half way & back, a full distance ending somewhere you can get home from, or to a place. It adds pubs and cafés that are open when you get there, places to stay for two-day trips, the weather for your hours, and trains, buses and taxis home.

It's a web app (installable on the home screen) with no build step: open `index.html` or serve the folder.

## How the code is organised

All scripts share one global scope and load in the order listed at the bottom of `index.html`. Later files can use anything defined in earlier ones.

| File | What it does |
| --- | --- |
| `js/errors.js` | Catches errors and keeps a short log (loaded first). |
| `js/core.js` | Shared helpers, the map, map data and routing requests, and the route planners (round, line, to a station or town). Speeds, trip-shape checks (`tripLoops`, `tripOneWay`), `estHours`, and the stop key (P pub, C café, H place to stay: `STOPKEY`). |
| `js/record.js` | Being out on a route: keeps the route, that you're out and what you've recorded (while Follow me is on) on the phone, so a reload mid-walk loses nothing. Loaded early. |
| `js/planner.js` | **Built, don't edit**: everything in `src/` (see below). |
| `js/stops.js` | Opening hours, and the café/pub stops Ask Claude asks for. |
| `js/home.js` | Getting home: live trains, buses and taxis; the elevation chart. |
| `js/check.js` | Before you go (surfaces, safety, weather for your hours, what to take) and the Weather card. |
| `js/to.js` | To a place: destination search and different-way-back routing. |
| `js/weather.js` | Rain radar, wind along the route, sunset on the map. |
| `js/form.js` | Plan your trip: the choices, their hints, saving and restoring them. (Days, nights and Day 1 are in `src/setup.ts`.) |
| `js/plan.js` | `plan()` plans a route from the choices; `render()` draws it and fills every section; routing via named places. |
| `js/go.js` | The bottom button (Plan my route → Review & continue → Let's go → Done it), the Let's go sheet, Stop, New route. |
| `js/pocket.js` | Pocket mode while following: a black screen with miles done, time out, time to finish and the next stop, to save battery; on from its button or after a minute without a touch; a tap brings the map back. |
| `js/export.js` | GPX (whole route, Day 1 or Day 2), sharing to Komoot and other apps, Follow me (light on battery: the map moves only near the edge of the view, nothing redraws while hidden). |
| `js/saved.js` | Clearing the route or start, resetting options, the start prompt, saved routes. |
| `js/search.js` | Finding your start: My location, the search box and its suggestions. |
| `js/startup.js` | Wires up the Plan card's buttons, then restores your last choices and draws. |
| `js/ai.js` | Ask Claude (through the Supabase `coach` function); the trip details it sends are in `src/askClaude.ts`. |
| `js/activity.js` | Activity screen: Done it (recorded or planned figures; two-day trips a day at a time), GPX import, history, goals, Do it again, sending to Momentum, backup and Restore from Momentum. |
| `js/phone.js` | The draggable bottom sheet on phones, and the full-screen map while you're out (with Stop). |
| `js/where.js` | Where am I (grid reference, address, what3words). |
| `js/car.js` | Park here and Back to car: one tap keeps where you parked (street, postcode, grid reference, coordinates, a note) with a car on the map; mid-walk, Google Maps walking directions back to it, the quickest way or back along the planned route. Forgotten after 24 hours; Done it asks to clear it. |
| `js/pubs.js` | Pubs and cafés along the route; add them as stops. |
| `js/trip.js` | Your progress while tracking (miles done and to go, next stop), and Find a bed near me. |
| `js/stay.js` | Places to stay (OpenStreetMap, with a Photon backup) for the nights in Your trip, and Day 1 / Day 2 timing taken from it. |
| `js/fold.js` | Folding sections and their one-line summaries. |
| `js/tips.js` | One-time tips (where the map buttons went, dragging the panel, Activity), remembered on the phone; add one in `TIPS`. |
| `css/app.css` | All styles. |
| `sw.js` | Offline support. **Bump `VERSION` when you change any file**, or phones keep the old copy. Lists every script. |
| `supabase/functions/coach/index.ts` | Ask Claude's instructions and reply filter (deployed by hand, see below). |
| `milestone-ai-setup.sql` | One-off Supabase setup for Ask Claude (tables and limits). |

A change usually touches one row of this table. Where something lives, by what you see on screen:
Plan your trip → `js/form.js` + `src/setup.ts`; Car (Park here, Back to car) → `js/car.js`; Your route and the map → `js/plan.js`; Your trip (days, nights,
hotels) → `src/itinerary.ts`; Ready to go → `src/ready.ts`; the bottom button and Let's go → `js/go.js`.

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
- `src/glance.ts`: Trip at a glance: the route as a timeline (S start, P pub, C café, H the night, F finish) with a
  solid arrow, miles and time between each, and whether pubs and cafés are open when you get there. Ready to go shows
  it; the Stops section shows the same timeline with an ✕ on each stop you added.
- `src/bin.ts`: Recently deleted: deleted saved routes and walks kept 30 days (newest first, at most 50), with Restore.
  Storage, the account copy and the lists are in `js/saved.js`; "Are you sure?" is `confirmBox()` in `js/core.js`.
- `src/loop.ts`: Round-route checks: how much of a loop is walked twice, and the dead-end branches at turning points
  (where the planner moves a turning point onto the junction and plans again; `js/core.js` routeLoop).
- `src/askClaude.ts`: Ask Claude: what Claude is told about the trip, checking its reply, and whether a change is
  shown first with Apply/Cancel (a new trip, or the trip changed while Claude was answering) or applied at once.
- `src/browser.ts`: puts them on the page as `TripModel`, `Planner`, `Itinerary`, `Ready`, `AskClaude` and `Glance`.

The rebuild's plan and progress are in `docs/rebuild/` (01–07), the clean-up in `08-cleanup.md` and the Activity
work in `09-activity.md`.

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
- **two-day trips**: Day 1 and Day 2 everywhere, nights on the way and at the finish, choosing a hotel, changing
  Day 1 after choosing one, places to stay when map data is busy or slow
- **stops**: P/C/H marks, stops listed under their day, a pub kept when a hotel is chosen
- **Ready to go**, **Stop** (leaving a route without logging it), **Ask Claude** (Apply/Cancel, malformed replies)
- **Activity**: recording while out and surviving a reload, Done it from the recording, two-day trips a day at a time
  or both, Stop discarding the recording, Do it again, a goal, backup and Restore from Momentum
- **snapshot of planned trips**: the text of every section for 16 trips, compared with `tests/snapshot.json`

`node --experimental-strip-types tests/loops.js [out.json]` plans 16 loops on a stand-in path network with dead ends and
reports how much of each is walked twice and how many route requests it took; run it before and after a change to
round-route planning.

`node tests/baseline.js <dir>` saves timings and screenshots of four trips; run it before and after a change to the
look (identical screenshots prove a style clean-up changed nothing).

`node tests/run.js "Your trip"` runs only tests whose name contains "Your trip". After an intended change to what the app shows, `node tests/run.js snapshot --update` re-records the snapshot: check the diff of `tests/snapshot.json` before committing it. Set `CHROME_PATH` to use an installed Chrome.

## Conventions

- Distances are kept in kilometres and shown in miles (`KM` = 1.609344).
- Formatting: Prettier, with settings in `.prettierrc.json` (`npm run format`).
