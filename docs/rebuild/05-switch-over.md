# Plan rebuild · switch-over

At Pravin's request the new planner is now the only planner: no switch, and the old screens and code are removed.

- **Plan your trip** is written in the page in its new order (no rearranging at start-up). The old Overnight block
  (Day trip / Stay the night, Where do you stay?, Day 1 finder), **Your night away**, Getting home's "Or stay the
  night" and Trip summary's late-finish / too-long / Stop on the way / Make it overnight extras are gone; **Your
  trip** covers all of them.
- plan.js reads the choices from `Planner` (`overnightPlanned`, `nightOnWay`, `prefs`); the Day 1 / Day 2 timing used
  by the weather, Getting home, the GPX split and Your progress comes from the itinerary (`Itinerary.day1Share`,
  `Itinerary.nightOf`), so every part of the app agrees.
- Trip summary is now **Your progress**, shown only while tracking.
- To a place: instead of "Set my own distance", the Distance line says roughly how far it is (each way, there and
  back, per day over two days; a range for the scenic way).
- **Make it two days** keeps the route and splits it, rather than planning a new one.
- Old saved options and routes convert on load with the same meaning (`fromLegacy`).
- stay.js is down from 491 to about 240 lines.

Tests rewritten for the new flow (no old controls): 129 app checks and 17 model tests; the snapshot covers 15
trips, including two-day Round, Full distance and To a place with places chosen.
