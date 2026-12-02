/* Browser entry: puts the trip model (TripModel), Plan your trip (Planner) and Your trip (Itinerary) on the page as
   globals, for the plain scripts in js/.
   Built into js/trip-model.js by `npm run build`; don't edit that file by hand. */
import * as TripModel from './trip';
import * as Planner from './setup';
import * as Itinerary from './itinerary';

const g = globalThis as unknown as {TripModel: typeof TripModel; Planner: typeof Planner; Itinerary: typeof Itinerary};
g.TripModel = TripModel;
g.Planner = Planner;
g.Itinerary = Itinerary;
// the itinerary wraps the existing drawing functions, which exist once every script has loaded
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', Itinerary.hook);
else Itinerary.hook();
