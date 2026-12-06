# Milestone: briefing for Claude

Milestone is Pravin's personal walk-and-ride planner: a web app (PWA) on his iPhone, served from this repository
(GitHub `PShingadia/Milestone`). Its sister app is Momentum (`PShingadia/Momentum`), his fitness and food tracker.
Both are worked on in one chat, "App Development", for refinements and fixes.

## Working with Pravin
- Plain English, short answers; he reads on his phone. Lead with the answer. Screenshots are how he reports issues.
- Don't start building a larger change until he says "Go" (or clearly agrees). For anything bigger than a tweak,
  explain the idea first; offer a design mock-up (Design canvas) when it's about how a screen looks.
- Keep the code clean, small and documented so it's easy to audit and change. Remove old code rather than hide it.
- Before any big change, make a backup: note the current commit as the restore point and offer a zip of it.
- After a change: run the tests, bump the version (below), commit, push to `main`, and tell him to close and reopen
  the app to get it.

## How it's built
- No build step for the app itself: plain scripts in `js/` share one global scope, loaded in the order at the bottom
  of `index.html`. The README has a table of every file and what it does, and where to look by what's on screen.
- New logic is TypeScript in `src/`, bundled into `js/planner.js` by `npm run build` (never edit that file by hand).
- `sw.js`: **bump `VERSION` (`milestone-vNN`) on every change**, or phones keep the old copy. It lists every script.
- The design and history of the big rebuild (Dec 2026) is in `docs/rebuild/` (01–09).
- Pravin wants it to open clean: the panel lowered (`SHEET.state` 'peek' in `js/phone.js`) and the map buttons
  tucked under the tools button (`#mPanel.shut`). One-time tips (`js/tips.js`) say where things went; tests mark them
  as seen unless a test passes `{tips: true}`.
- Park here / Car (`js/car.js`), the third button beside Plan and Activity: Pravin plans here, sends the GPX to
  Komoot and follows it there, so Milestone isn't running on the walk. Park here takes one GPS fix and keeps the car
  on the phone (`milestone-car`, with a thinned copy of the planned route); Back to car opens Google Maps walking
  directions, the quickest way or "the way I came" (3 route points in reverse: a Google Maps link opened on a phone
  keeps at most 3 waypoints). No car saved: the route's start stands in. Forgotten after 24 hours; Done it asks to
  clear it (`carAfterWalk`). The street and postcode come from `placeOf()` in `js/where.js`, shared with Where am I.
- Plan your trip asks three things (start, walk or ride, how far); everything else is under More choices, whose
  folded line says what's chosen (`moreSum` in `src/setup.ts`). Keep new options in there, not on the card.

## After every update: the quality check (Pravin asked, 6 Dec 2026)
Before committing, go through the change and say in the reply that it was done:
- **Optimised:** nothing runs that doesn't need to (no polling, no work while hidden, nothing recomputed on every
  redraw that could be worked out once); no needless network calls; the battery tests pass.
- **Clean:** no duplicated logic (share a helper instead), no dead or commented-out code, no leftovers from the old
  way; names say what things are; one statement per line.
- **Documented:** each new file and function starts with a comment saying what it does and why; the README file
  table and "where to look" list, and this briefing, are up to date.
- **Checked:** the full tests pass with zero failures, a new check covers the new feature, and the screens were
  looked at at phone width (320–430 px).

## Battery
Pravin wants the least battery use possible. Follow me is the costly part: GPS is watched only while it's on
(`js/export.js`), every fix is recorded, but the map moves only when you near the edge of the view (`followMove`),
the trip panel redraws at most every 5 seconds and never while hidden (`tripDraw` in `js/trip.js`), there is no
frosted glass while following (`body.following`), and the rain radar loop pauses while hidden. Pocket mode
(`js/pocket.js`) is a black, still screen with dim grey numbers (redrawn at most every 30 seconds) that comes on from
its button or after a minute without a touch while following; the map and trip panel aren't touched while it's on. Every `setInterval`
checks `document.hidden` / `visibilityState` (or carries a `battery:` note). The "battery" tests check all of this
(the stand-in map counts moves in `window.__mapMoves`); keep them passing and extend them for anything new.

## Data safety
- Anything that deletes or replaces your data asks first (`confirmBox()` in `js/core.js`), offers Undo on the status
  line (`statusMsg(text, '', undo)`), and keeps what was deleted in Recently deleted for 30 days (`src/bin.ts`,
  `js/saved.js`). Saved routes and the bin are copied to the account (`docs` col `milestone`, id `saved`), and
  Restore from Momentum brings them back. Keep it that way for anything new.

## Tests
`CHROME_PATH=/usr/bin/google-chrome NODE_PATH=$(npm root -g) npm test` runs the type check and built-file check,
the trip-model tests and about 260 browser checks (stand-in map and services, so offline and repeatable), including
a snapshot of 16 planned trips. `node tests/run.js "<name>"` runs one test; after an intended change to what the app
shows, `node tests/run.js snapshot --update` re-records the snapshot (check the diff).

## The shared coach function (Ask Claude and Momentum's coach)
`supabase/functions/coach/index.ts` here is the **only copy** of the Supabase Edge Function `coach`, which serves
both Milestone's Ask Claude (mode `route`) and Momentum's AI coach (other modes). Edit it here, even for Momentum
changes. It can't be deployed from here: send Pravin the file and he pastes it into Supabase › Edge Functions ›
coach › Code › Deploy.

## Git
- Commit as `-c user.name=Claude -c user.email=noreply@anthropic.com`; push with `git -c push.negotiate=true push`.
- Tags and new branches are refused (403): use commit hashes as restore points.
- Restore points: `526b104` (before the Activity work), `82b6f7b` (v62, the finished app on 2 Dec 2026), `6d5ff5b`
  (v64, before the loop fix), `0819e46` (v65, round routes without dead-end branches, 4 Dec), `b648d48` (v66, before the delete safety net), `815d9e2` (v67, before the Undo fixes of 4 Dec),
  `703a422` (v70, before the one-time tips and tidy-up), `be77a42` (v71, before the simpler Plan your trip), `a4df1cc` (v72, before the setting-off and search fixes of 5 Dec), `f18b112` (v73, before the battery work), `7199d2b` (v74, before Pocket mode), `f96c983` (v76, before the one-time update of older walks to active calories), `0897488` (v77, before Park here and Back to car).
