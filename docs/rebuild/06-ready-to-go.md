# Plan rebuild · Phase 5: Ready to go (step 3 of 3)

`src/ready.ts`. After planning, the bottom button says **Review & continue**; it shows the Ready to go card and
becomes **Let's go** (scrolling to the card counts too). The card:

- **At a glance:** single day / two days and nights; total miles (and each day's), climbing (or unknown) and moving
  time; setting off and getting home (or back) times; each night and where you stay (or "not chosen yet").
- **Still to sort:** options changed since planning (Re-plan), a place to stay not chosen for a night (Choose), a day
  too long, finishing after dark, a forecast that doesn't reach the trip yet; or "Nothing left to sort". Chosen
  places carry "chosen, not booked: book them before you go".
- **Before you go** link, and **Save, GPX, Google, Send to Komoot**, moved here from Your route (which keeps Another
  route and Follow me).

Its figures come from Your trip, which tells it when it has redrawn (the `tripdrawn` event), so they always agree.
Tests: `Ready to go` (8 checks); the snapshot includes the card for every trip.
