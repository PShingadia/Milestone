# Plan rebuild · Phase 4: itinerary

With **Try the new planner** on, one **Your trip** card replaces Your night away and Trip summary. Code:
`src/itinerary.ts` (built into `js/planner.js`), drawn after every redraw of the route.

## What it shows

Day 1 → Night 1 (between the days) → Day 2 → Night (at the finish, if chosen) → Getting home, each with its date.
Days: from → to, miles, climbing (or "climbing unknown"), moving time, sets off / arrives, the weather for that day
and place (or "the forecast doesn't reach this day yet"), "finishes after dark", and "too long for one day" with
**Make it two days**. Nights: your chosen place ("chosen, not booked") or places to stay near where Day 1 ends / the
finish. Getting home: "No transport needed", or from where and when, with a link to Getting home. Track my
progress, Find a bed near me and Reset all options are at the bottom.

All figures come from the trip model applied to the planned route (Half way & back doubled back on itself), so the
days add up to the total in Your route.

## Choosing a place to stay

| Trip | Night between the days | Night at the finish |
| --- | --- | --- |
| Half way & back | the turnaround moves to it (existing overnight planner) | n/a (ends at the start) |
| To a place, and back | the destination's place for the night (existing) | n/a |
| To a place, one way | the night on the way (existing) | chosen; route unchanged |
| Round | **new**: re-routed through it, like adding a pub stop | n/a |
| Full distance | **new**: re-routed through it | chosen; route unchanged |

Choosing another place for a Round or Full distance night starts again from the route without the first choice.

## Keeping the route

Changing only the days, Day 1, at the finish, the next-morning time or the setting-off date/time redraws the route
on screen with the new days and nights (`keepRoute` in `src/setup.ts`); nothing is re-planned. Changing anything
that shapes the route (start, activity, trip type, distance, destination, difficulty, direction, countryside, finish
at) shows "Your options have changed" and Re-plan. A route through a chosen place to stay is re-planned if the change
takes that place away (back to a single day, or a different Day 1).

## Also fixed (from testing on the phone)

- The start box turned yellow: Safari's autofill colour; the app's own colours are kept.
- After choosing a start the panel jumped down the screen: it now shows the start and the next question.
- "Two days:" appeared on single-day trips with a night at the finish; headings follow the new choices.
- Choosing Stay at the finish planned a different route: the route is now kept (see above).

## Tests

`new planner: itinerary`: single-day loop; two-day loop before and after choosing a place (re-routed, days add up);
single day + stay at the finish (route kept, home next morning); two days to Windsor + stay at the finish (two
nights, home on Friday); two-day Half way & back; out-of-date flag; switching off brings the old sections back; Find
a bed near me; keeping the route when only days, nights or times change. (Screenshots were removed in the clean-up; they are in the git history up to commit 9541862.)
