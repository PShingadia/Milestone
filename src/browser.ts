/* Browser entry: puts the trip model (TripModel), Plan your trip (Planner), Your trip (Itinerary), Ready to go (Ready),
   Ask Claude's logic (AskClaude), the trip-at-a-glance timeline (Glance), the round-route checks (Loop) and Recently deleted (Bin) on the page as globals, for the plain scripts in js/.
   Built into js/planner.js by `npm run build`; don't edit that file by hand. */
import * as TripModel from './trip';
import * as Planner from './setup';
import * as Itinerary from './itinerary';
import * as Ready from './ready';
import * as AskClaude from './askClaude';
import * as Glance from './glance';
import * as Loop from './loop';
import * as Bin from './bin';

const g = globalThis as unknown as {
  TripModel: typeof TripModel;
  Planner: typeof Planner;
  Itinerary: typeof Itinerary;
  Ready: typeof Ready;
  AskClaude: typeof AskClaude;
  Glance: typeof Glance;
  Loop: typeof Loop;
  Bin: typeof Bin;
};
g.TripModel = TripModel;
g.Planner = Planner;
g.Itinerary = Itinerary;
g.Ready = Ready;
g.AskClaude = AskClaude;
g.Glance = Glance;
g.Loop = Loop;
g.Bin = Bin;
// the itinerary wraps the existing drawing functions, which exist once every script has loaded
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', Itinerary.hook);
else Itinerary.hook();
