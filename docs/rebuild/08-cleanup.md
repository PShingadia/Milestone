# Clean-up

After the rebuild (phases 1–7) and the changes that followed testing, a clean-up with **no change in behaviour**.
Restore point before it: commit `9541862`.

## What changed

**plan.js split by job.** It had grown to about 1,500 lines covering the Plan card, planning, the bottom button,
export, saved routes and the start search. It is now seven files, loaded in the same order and in the same place, so
the code runs exactly as before:

| File | Lines | Job |
| --- | --- | --- |
| `js/form.js` | ~130 | Plan your trip: choices, hints, saving and restoring |
| `js/plan.js` | ~560 | `plan()` and `render()`, routing via named places, `optSig()` |
| `js/go.js` | ~240 | the bottom button, Let's go, Stop, New route |
| `js/export.js` | ~115 | GPX, sharing, Follow me |
| `js/saved.js` | ~200 | clear, reset, start prompt, saved routes |
| `js/search.js` | ~190 | finding your start |
| `js/startup.js` | ~50 | wiring the Plan card and the first draw |

Checked by a line-by-line comparison (no line of the old file is missing from the new ones), then the full tests and
the 16-trip snapshot (unchanged).

**Leftovers removed.**
- The hidden "Food & drink stops" form from before Stops existed. Ask Claude still adds a café or pub to the next plan
  through a small hidden hand-off (`#askStops` in `index.html`), which `plan()` uses once and clears. Its unused
  styling code (`$$stop`, the stop hint, the halfway/end toggles) and its saving went with it.
- `STAYON` (unused) and the old `s.stay` flag when reading options saved by older versions.
- 336 lines of CSS that no screen uses any more (old start row, search pill, overnight day cards, reset button,
  nearby buttons and others). Checked with screenshots of four trips before and after: pixel-identical.
- Old screenshots in `docs/rebuild/` (4 MB); they are in the git history.
- Comments that still referred to the old overnight screens.

**Fixed while there.** `tests/baseline.js` still used the old overnight options and stopped after the first trip; it
now uses Two days and Stay at the finish.

**Documented.** README: every file and what it does, in load order, and where to look by what you see on screen.

## Not changed (noted for later)
- Prettier wasn't run (it needs a download that isn't available here); the code keeps its existing formatting.
- `src/trip.ts` exports a few constants and helpers only it uses (speeds, `timeline`, `nextDayAt`). Left exported:
  they are the model's documented API and are on `TripModel` for checking figures by hand.
- The Plan status line also shows under the Activity tab (noted in the audit, outside this work).
