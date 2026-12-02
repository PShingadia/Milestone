# Plan rebuild · Phase 3: setup screen

Behind **Try the new planner** (under Plan your trip; off by default, remembered on the phone). Code:
`src/setup.ts`, built into `js/planner.js` as `Planner`.

## How it works

The new screen uses the existing controls, moved into the new order, plus three new parts. Search, routing, the
options and saving are unchanged. Switching off puts every element back exactly where it was (an invisible marker is
left at each original spot); the test compares the old screen before and after.

1. **How long**: Single day / Two days. Two days: where Day 1 ends (About half way, or I'll set the miles; Half way &
   back and There and back stay at the turnaround / destination).
2. **Start**, **Activity**
3. **Setting off**: date (new; not remembered, so an old date is never reused) and time
4. **Trip type**, then where to / finish at, then **Distance** (the total for both days)
5. **More options**: difficulty, countryside, direction
6. **At the finish**: Home the same day / Stay at the finish, only when the route ends away from the start
   (otherwise "You finish back at the start, so there's no journey home to plan."); **Setting off next morning** when
   there is a night.

## Until the itinerary (phase 4)

The choices are passed to the current planner in its own terms (`toLegacy`), so Plan my route works end to end:

| New choice | Current planner |
| --- | --- |
| Two days, Half way & back / There and back | Stay the night |
| Two days, To a place one way | Stay the night, on the way (Day 1 miles if set) |
| Single day, Stay at the finish (Full distance, To a place one way) | Stay the night (at the finish) |
| Two days, Round or Full distance; two nights | no equivalent yet: plans one route (phase 4 adds the itinerary) |

## Tests

`new planner: setup screen` (22 checks): off by default and the old screen unchanged; the new order; what shows for
9 combinations of trip type, days and finish; the mapping above; planning two days with Day 1 at 6 miles on a chosen
date and time; choices kept, date not kept; Reset all options; switching off restores the old screen exactly.
(Screenshots were removed in the clean-up; they are in the git history up to commit 9541862.)
