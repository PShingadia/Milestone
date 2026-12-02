/* Browser entry: puts the trip model (TripModel) and the new planner screens (Planner) on the page as globals, for
   the plain scripts in js/.
   Built into js/trip-model.js by `npm run build`; don't edit that file by hand. */
import * as TripModel from './trip';
import * as Planner from './setup';

const g = globalThis as unknown as {TripModel: typeof TripModel; Planner: typeof Planner};
g.TripModel = TripModel;
g.Planner = Planner;
