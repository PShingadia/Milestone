# Plan rebuild · Phase 2: trip model

The logic behind the new planner, in `src/trip.ts` (built into `js/trip-model.js` as `TripModel`). No screen
changes in this phase: the model is loaded by the app but not used by the screens yet.

## What it decides

| | Home the same day | Stay at the finish |
| --- | --- | --- |
| **Single day** | Day 1 → home | Day 1 → night → home next morning |
| **Two days** | Day 1 → night → Day 2 → home | Day 1 → night → Day 2 → night → home next morning |

- Stay at the finish only applies when the route ends away from the start (Full distance, To a place one way). A
  leftover choice from another trip type is ignored, not deleted.
- Two days: Day 1 ends at your Day 1 distance, or by default at half the moving time (a hilly first half gives a
  shorter Day 1); Half way & back turns round at the halfway point. Both days are at least 5% of the route.
- Getting home: not needed when the trip ends where home is (the start, unless changed).
- Day 2, and heading home after a night at the finish, set off at the "next morning" time (default 09:00), on the
  next calendar day, keeping the clock time across clock changes.
- Moving time is the app's existing rule: km ÷ speed + climbing ÷ climb rate (hike 4.8 km/h and 600 m/h, road
  24 km/h and 1,000 m/h, trail 14 km/h and 700 m/h). A day over 10 h (9 h trail) is too long: a single day is offered
  two days; a two-day trip is told that one day is too long.
- Distances come from one place: the route's points measured along the line, scaled to the router's total. Day 1 +
  Day 2 equals the total exactly; shown miles use one rounding rule and always add up.
- Climbing that isn't known stays unknown (never zero).
- Older saved options convert to the new model with the same meaning (see `fromLegacy`).

## Tests

`npm run test:model`: 17 tests, including every combination (4 trip types, there-and-back and one way, 3 activities,
1 or 2 days, home or stay), the clocks going forward, a finish after midnight, missing heights, and 2,000 random
splits adding up. Deliberately broken versions of the model (wrong next day, unscaled distances, finish stay on a
loop, unrounded Day 2, no climbing in the split) were each caught. In the app, a check confirms the model gives the
same moving time and total distance as the current planner for a real planned route.
