# Phase 7: Ask Claude

Ask Claude now speaks the new trip model.

## What Claude is told
`AskClaude.state()` sends the current choices, including `days`, `finish_stay`, `day1_miles`, `next_leave` and `date`,
plus the planned route: each day's miles, climbing and times, each night and its chosen place, and getting home. It
never sends keys or passwords.

## What Claude can change
The coach function (`supabase/functions/coach/index.ts`) checks Claude's reply before it reaches the app
(`cleanPlan`). It allows only known fields and keeps them in range: `days` is 1 or 2, `next_leave` is HH:MM, and
`date` is YYYY-MM-DD. The older `stay`, `stay_where` and `leave2` are still accepted and are converted through
`TripModel.fromLegacy`. In the app, `AskClaude.clean()` runs the same check again.

## Apply or Cancel
A change is shown first, with Apply and Cancel, when a route is already planned and the change would start a new
trip (a new start, trip type, destination or activity), or when the trip was changed while Claude was answering.
Smaller changes apply at once. Cancel leaves everything as it was.

## Deploy
The coach function must be redeployed in Supabase (Edge Functions → coach → Code → paste → Deploy).

## Tests
The `Ask Claude` test in `tests/run.js` covers: new fields passing through the real filter, unknown fields dropped,
nothing secret sent, two days with a 25-mile Day 1 and an 08:30 start, the spoken summary, Apply and Cancel, a small
change applied at once, a stale answer, and malformed or out-of-range replies.
