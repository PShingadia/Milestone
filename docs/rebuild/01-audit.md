# Plan rebuild · Phase 1: audit and baseline

2 December 2026 · Milestone `0f31936` (service worker `milestone-v40`) · restore point for the rebuild.

## Scope (agreed with Pravin)

The rebuild is about **how a trip is set up and laid out**, because the overnight / two-day logic became hard to
follow. Everything else works and keeps working the way it does now. It is shown where it belongs in the new layout,
but how it behaves is not changed.

- **In scope:** the setup screen (Single day / Two days first, At the finish), the trip model (activity days, nights,
  getting home kept separate), one dated itinerary (Day 1 → night → Day 2 → getting home), Ready to go, out-of-date
  checks, one source for every distance and time, and Ask Claude for the new options (`askClaude.ts`).
- **Limits:** at most **2 activity days**. Nights: up to one between the days, plus an optional stay at the finish.
- **Not changed:** the Activity tab and tracking, trains/buses/taxis, weather and radar, pub and café stops, Before
  you go, saved routes, GPX/Komoot/Google exports, Where am I?, sending to Momentum. No new paid services.

## How the app is built

A no-build web app: `index.html` loads plain scripts in order and they share globals. About 7,800 lines of
JavaScript, 3,700 of CSS. A test suite (`tests/run.js`, 118 checks) runs the real app in Chrome against stand-in
services (`tests/fakes.js`).

| File | Lines | Role | Rebuild |
| --- | --- | --- | --- |
| `js/core.js` | 608 | map, routing (BRouter), geocoding, Overpass/Photon, route building for round/half/full | unchanged |
| `js/plan.js` | 1,596 | the Plan card, planning, drawing the result, save/load, saved routes, GPX, start search | **rebuilt in part** (setup, plan flow, result) |
| `js/to.js` | 217 | To a place: destination search, routing | small changes |
| `js/stay.js` | 491 | places to stay, Your night away, Day 1/Day 2 maths | **rebuilt** (becomes the night cards) |
| `js/trip.js` | 316 | Trip summary, Track my progress, Find a bed near me | **rebuilt** (becomes the itinerary; tracking kept) |
| `js/stops.js` | 360 | café/pub stops chosen before planning | unchanged |
| `js/pubs.js` | 656 | add a pub or café after planning | unchanged; shown in the day card |
| `js/check.js` | 627 | Before you go, weather card, Day 2 weather | logic unchanged; Day 2 parts move to the day cards |
| `js/home.js` | 464 | Getting home: trains, buses, taxis, elevation chart | unchanged; starts from the right place and day |
| `js/weather.js` | 257 | radar, wind, sunset marker | unchanged |
| `js/ai.js` | 674 | Ask Claude panel, voice, applying Claude's plan | panel kept; planning logic moves to `askClaude.ts` |
| `js/activity.js` | 589 | Activity tab, Done it, Momentum | **not touched** |
| `js/where.js` | 307 | Where am I? (grid ref, what3words) | unchanged |
| `js/fold.js` | 198 | fold/unfold sections and their one-line summaries | adapted to the new sections |
| `js/phone.js` | 361 | the bottom sheet on phones | unchanged |
| `js/errors.js` | 101 | error reporting | unchanged |

### Services (unchanged)

BRouter (routing), routing.openstreetmap.de (backup routing), Overpass (3 mirrors), Photon and maps.mail.ru
(search and backup), Nominatim, postcodes.io, Open-Meteo, RainViewer, Huxley (live trains), bustimes.org,
National Rail and Trainline links, Booking.com and Google links, Supabase (`coach` function: Ask Claude and
what3words; the function's code is in `supabase/functions/coach/index.ts`).

## Contracts that must not break

- **Activity tab** reads the global `last` (`data`, `act`, `km`, `asc`, `hours`) and `#resTitle` for Done it and
  tracking. The new itinerary keeps `last` with the same fields and meaning.
- **Saved data** (on the phone): `milestone` (current options), `milestone-saved` (saved routes), `milestone-done`
  (activities), `milestone-ai`, `-auth`, `-fold`, `-view`, `-radar`, `-nre`, `-weight`, `-act-period`. Saved routes
  and the current options carry the old overnight fields (`stay`, `stayWhere`, `stayWay`, `leave2`) and are
  converted on load to the new model; nothing is lost.
- **Ask Claude** (`coach` function) accepts `stay`, `stay_where`, `day1_miles`, `leave2` today. The new fields are
  added alongside, and the old ones are still understood, so the app and the function can be updated in any order.

## Why the overnight part became confusing

One switch, **Stay the night**, means different things depending on the trip type:

| Trip type | "Stay the night" means today | Activity days | Nights |
| --- | --- | --- | --- |
| Round | not allowed | 1 | 0 |
| Half way & back | night at the turnaround, walk back on Day 2 | 2 | 1 |
| Full distance | night at the end, home by transport next day | 1 | 1 |
| To a place, there and back | night at the destination, back on Day 2 | 2 | 1 |
| To a place, one way, "At …" | night at the destination, home next day | 1 | 1 |
| To a place, one way, "On the way" | night part way, on to the destination Day 2 | 2 | 1 |

So it mixes up **"walk or ride for two days"** with **"stay where I finish"**, and it needs an extra question
("Where do you stay?") for one case only. About 155 places in 7 files and 15 in the page test for these cases.

### The new model

Two independent choices, as in the spec:

1. **How long:** Single day, or Two days (one night in between).
2. **At the finish:** Home the same day, or Stay at the finish (only offered when the route ends away from the start).

| | Home the same day | Stay at the finish |
| --- | --- | --- |
| **Single day** | Day 1 → getting home | Day 1 → night at the finish → getting home next morning |
| **Two days** | Day 1 → night → Day 2 → getting home | Day 1 → night → Day 2 → night at the finish → getting home next morning |

**One way of splitting for every trip type:** a two-day trip is planned as one whole route, and Day 1 ends at the
Day 1 distance (Auto: about half, by time). You pick a place to stay near there, and the route is re-planned
through it. For Half way & back the halfway point is the natural split; for To a place it is a night on the way; for
Round it is a two-day loop with a night part way round (new, and it falls out of the same rule). The "Where do you
stay?" question disappears.

**Getting home** comes from where the trip really ends: the finish, or the place you stayed at the finish the next
morning. If you finish where you started, it says "No transport needed".

## One source for distances and times

The Your route total uses the router's distance; the Trip summary measures along the drawn line, so they can
disagree (seen: 93.9 mi vs 48.8 + 44.9 = 93.7 mi). The new itinerary takes every distance from one place: the
distance along the route, scaled so the total equals the router's total, kept unrounded until it is shown, and
rounded the same way everywhere. Day 1 + Day 2 will always add up to the total.

## Baseline (stand-in services)

`node tests/baseline.js` plans four trips and records time to the drawn route and requests by service. The stand-in
services answer at once, so this measures the app's own work, not real network speed; real timings are taken on a
phone.

| Trip | Time to route | Requests | By service |
| --- | --- | --- | --- |
| Round, 10 mi hike | 59 ms | 2 | BRouter 2 |
| Half way & back, 20 mi, overnight | 75 ms | 8 | BRouter 2, Open-Meteo 2, Overpass 3, backup search 1 |
| Full distance, 40 mi ride, overnight | 182 ms | 32 | BRouter 12, routing backup 1, trains 1, Open-Meteo 2, Overpass 12, backup search 4 |
| To Edinburgh, night on the way | 80 ms | 21 | BRouter 1, routing backup 1, trains 1, Open-Meteo 2, Overpass 12, backup search 4 |

Observation for later: each Overpass search is sent to all 3 mirrors at once (the fastest answer wins), so one search
for places to stay is 3 requests. That is deliberate (the mirrors are often busy) and outside this rebuild; noted
only.

Screenshots of today's screens are in `docs/rebuild/before/` (setup empty and with an overnight, the four trips
above, and the Activity tab, for the no-change check at the end).

Noticed, not changed (outside the rebuild): the Plan status line ("Start set…") also shows under the Activity tab.

## Change plan by phase

Each phase ends with tests, screenshots and a check-in with Pravin before the next.

1. **Audit and baseline** (this document, `tests/baseline.js`). No app change.
2. **Trip model** (`src/trip.ts`, compiled to `js/trip-model.js`): activity days, nights, getting home; the split;
   dates and times; distances from one source; converting old saved options and routes. Tests for every
   combination before any screen changes.
3. **Setup screen**, behind a **Try the new planner** switch (off by default): Single day / Two days first, start
   and activity, setting off (date and time), distance and trip type, more options, At the finish.
4. **Itinerary**: Your route summary, Day cards (weather, stops), Night cards (places to stay), Getting home card;
   the old Your night away and Trip summary are replaced, not duplicated. Out-of-date checks.
5. **Ready to go**: one summary, Before you go, save and exports, Let's go into the unchanged Activity tab.
6. **Ask Claude**: `src/askClaude.ts` (the request, the reply's planned changes, checking them, applying them) and
   the `coach` function updated for the new options; big changes are previewed before applying.
7. **Full test grid and switch-over**: 4 trip types × 3 activities × Single/Two days × home/stay, saved-route
   conversion, failures, dates; then the new planner becomes the default and the old code is removed.

## Decisions taken (left to Claude by Pravin)

- New code in TypeScript (`src/`), compiled to plain JavaScript in `js/` before each push; existing files converted
  only when reworked.
- Built behind a switch until approved.
- Trains: existing live departures and booking links, unchanged; no journey-planner service.
- To a place: no distance target.
- Return destination: the start by default, with a Change option; "No transport needed" when the trip ends there.
- Three steps, with a quick path when nothing needs choosing; only big edits are previewed, small ones apply at once.
- "Stay at the finish" is only offered when the route ends away from the start (Full distance, To a place one way).

## Assumptions to check in Phase 2

- Auto Day 1 split by time (not distance), so a hilly first half gives a shorter Day 1.
- Departure date: forecasts reach about 16 days ahead; later dates show "forecast not available yet".
- Old saved routes with an overnight open as their new equivalent (for example Half way & back + Stay the night →
  Two days, home the same day).
