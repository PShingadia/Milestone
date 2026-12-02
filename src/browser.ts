/* Browser entry: puts the trip model on the page as the global TripModel, for the plain scripts in js/.
   Built into js/trip-model.js by `npm run build`; don't edit that file by hand. */
import * as TripModel from './trip';

(globalThis as unknown as {TripModel: typeof TripModel}).TripModel = TripModel;
