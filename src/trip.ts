/* Milestone trip model: how a planned route becomes a dated trip of activity days, nights and getting home.

   Pure functions only: no page, no map, no network. The Plan screens call these and draw what they return, so every
   place that shows a day, a night, a distance or a time agrees.

   The model, in one sentence: a trip is ONE route, walked or ridden over 1 or 2 days; a two-day trip splits it at one
   point (the night in between); you can also stay at the finish; then you get home.

     Single day, home the same day   Day 1 → home
     Single day, stay at the finish  Day 1 → night → home next morning
     Two days, home the same day     Day 1 → night → Day 2 → home
     Two days, stay at the finish    Day 1 → night → Day 2 → night → home next morning

   Units: distances in metres, climbing in metres, durations in seconds, times as epoch milliseconds. Miles and
   hours exist only when something is shown (see miles(), splitMiles()). Times are the phone's local time (the UK). */

export type Activity = 'hike' | 'road' | 'trail';
export type TripType = 'round' | 'half' | 'full' | 'to';
export type Days = 1 | 2;

export interface Point {
  lat: number;
  lon: number;
  name?: string;
}

/* What you choose on the setup screen. */
export interface TripPrefs {
  act: Activity;
  trip: TripType;
  /* To a place only: there and back (true) or one way (false) */
  back: boolean;
  days: Days;
  /* stay the night where the route ends, then go home the next morning; only kept when the route ends away from
     the start (see canStayAtFinish) */
  finishStay: boolean;
  /* Two days only: how far Day 1 goes, in metres, or 'auto' for about half the time (the turnaround on Half way &
     back) */
  day1: 'auto' | number;
  /* setting off, epoch ms; null means now */
  leave: number | null;
  /* setting off on Day 2, and heading home after a night at the finish: 'HH:MM' */
  nextLeave: string;
  /* where home is, if not the start */
  returnTo: Point | null;
}

export const DEFAULT_PREFS: TripPrefs = {
  act: 'hike',
  trip: 'round',
  back: false,
  days: 1,
  finishStay: false,
  day1: 'auto',
  leave: null,
  nextLeave: '09:00',
  returnTo: null
};

/* ---------------------------------------------------------------- the shape of the trip */

/* Does the route finish where it started? Round, Half way & back, and To a place there and back do. */
export const endsAtStart = (p: Pick<TripPrefs, 'trip' | 'back'>): boolean =>
  p.trip === 'round' || p.trip === 'half' || (p.trip === 'to' && p.back);

/* A night at the finish only makes sense when the finish isn't where you started. */
export const canStayAtFinish = (p: Pick<TripPrefs, 'trip' | 'back'>): boolean => !endsAtStart(p);

/* The finish stay that actually applies (a stale choice from another trip type is ignored, not deleted). */
export const staysAtFinish = (p: TripPrefs): boolean => p.finishStay && canStayAtFinish(p);

export const nights = (p: TripPrefs): number => p.days - 1 + (staysAtFinish(p) ? 1 : 0);

/* ---------------------------------------------------------------- distance and time along the route */

/* Moving speed (km/h) and climbing allowance (metres of ascent per extra hour), the same rule the app has always
   used: hours = km / speed + ascent / climb. */
export const SPEED_KMH: Record<Activity, number> = {hike: 4.8, road: 24, trail: 14};
export const CLIMB_MPH: Record<Activity, number> = {hike: 600, road: 1000, trail: 700};
/* More moving time than this in one day is flagged as too long. */
export const LONG_DAY_H: Record<Activity, number> = {hike: 10, road: 10, trail: 9};

export const movingSeconds = (act: Activity, distM: number, ascentM: number | null): number =>
  ((distM / 1000) / SPEED_KMH[act] + (ascentM ?? 0) / CLIMB_MPH[act]) * 3600;

/* A route as distance and height at each point: the one source every distance comes from. */
export interface Profile {
  /* distance from the start to each point, metres, scaled so the last value is the router's total */
  at: number[];
  /* height at each point in metres, or null where unknown */
  ele: (number | null)[];
  /* the router's total, metres */
  total: number;
  /* true if every point has a height */
  hasEle: boolean;
}

const R = 6371008.8;
const rad = (d: number) => (d * Math.PI) / 180;
/* straight-line distance between two points, metres */
export function haversine(a: [number, number], b: [number, number]): number {
  const dLat = rad(b[0] - a[0]),
    dLon = rad(b[1] - a[1]),
    h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/* Builds the profile from the route's points ([lat, lon, height?]) and the router's total distance. Measuring along
   the line comes out slightly different from the router's own figure, so the measured distances are scaled to the
   router's total: then Day 1 + Day 2 always equals the total shown. */
export function profileOf(coords: ReadonlyArray<readonly [number, number, (number | null)?]>, totalM?: number): Profile {
  const at: number[] = [0],
    ele: (number | null)[] = [];
  let run = 0;
  for (let i = 0; i < coords.length; i++) {
    const h = coords[i][2];
    ele.push(typeof h === 'number' && Number.isFinite(h) ? h : null);
    if (i) {
      run += haversine([coords[i - 1][0], coords[i - 1][1]], [coords[i][0], coords[i][1]]);
      at.push(run);
    }
  }
  const total = totalM && totalM > 0 ? totalM : run,
    k = run > 0 ? total / run : 1;
  return {at: at.map(x => x * k), ele, total, hasEle: ele.length > 0 && ele.every(e => e !== null)};
}

/* The index of the point at or just past a distance along the route. */
export function indexAt(pr: Profile, m: number): number {
  let lo = 0,
    hi = pr.at.length - 1;
  if (m <= 0) return 0;
  if (m >= pr.at[hi]) return hi;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (pr.at[mid] < m) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/* Total ascent between two distances along the route, metres, or null when heights are missing. Small wobbles in
   the height data are counted as they are; the router's own ascent figure, where given, is preferred for the whole
   route (see buildTrip). */
export function ascentBetween(pr: Profile, fromM: number, toM: number): number | null {
  if (!pr.hasEle) return null;
  const a = indexAt(pr, fromM),
    b = indexAt(pr, toM);
  let up = 0;
  for (let i = a + 1; i <= b; i++) {
    const d = (pr.ele[i] as number) - (pr.ele[i - 1] as number);
    if (d > 0) up += d;
  }
  return up;
}

/* Moving time from the start to each point, seconds: the basis for splitting by time rather than by distance. */
export function timeline(pr: Profile, act: Activity): number[] {
  const t: number[] = [0];
  for (let i = 1; i < pr.at.length; i++) {
    const climb = pr.hasEle ? Math.max(0, (pr.ele[i] as number) - (pr.ele[i - 1] as number)) : 0;
    t.push(t[i - 1] + movingSeconds(act, pr.at[i] - pr.at[i - 1], climb));
  }
  return t;
}

/* ---------------------------------------------------------------- the Day 1 / Day 2 split */

/* Day 1 is never shorter than this share of the route, nor longer than 1 minus it, so both days are real days. */
export const MIN_DAY_SHARE = 0.05;

/* Where Day 1 ends, metres along the route.
   - Single day: the whole route.
   - Two days, your own Day 1 distance: that, kept inside the route.
   - Two days, Auto: Half way & back turns round at the halfway point (turnM, if known); otherwise at half the moving
     time, so a hilly first half gives a shorter Day 1. */
export function splitAt(p: TripPrefs, pr: Profile, turnM?: number): number {
  if (p.days === 1) return pr.total;
  const lo = pr.total * MIN_DAY_SHARE,
    hi = pr.total * (1 - MIN_DAY_SHARE),
    clamp = (m: number) => Math.min(hi, Math.max(lo, m));
  if (p.day1 !== 'auto') return clamp(p.day1);
  if (p.trip === 'half') return clamp(turnM ?? pr.total / 2);
  const t = timeline(pr, p.act),
    half = t[t.length - 1] / 2,
    i = t.findIndex(x => x >= half);
  return clamp(i <= 0 ? pr.total / 2 : pr.at[i]);
}

/* ---------------------------------------------------------------- dates */

/* the same day as t, at 'HH:MM' local time (bad input falls back to 09:00) */
export function atTime(t: number, hhmm: string): number {
  const [h, m] = String(hhmm).split(':').map(Number),
    d = new Date(t);
  d.setHours(Number.isFinite(h) ? h : 9, Number.isFinite(m) ? m : 0, 0, 0);
  return +d;
}
/* the next calendar day after t, at 'HH:MM' local time (setDate keeps the clock time across a clock change) */
export function nextDayAt(t: number, hhmm: string): number {
  const d = new Date(t);
  d.setDate(d.getDate() + 1);
  return atTime(+d, hhmm);
}
/* midnight at the start of t's day, local time */
const dayStart = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return +d;
};
/* how many calendar days from a to b, counting both: same day = 1 */
export const calendarDays = (a: number, b: number): number => Math.round((dayStart(b) - dayStart(a)) / 864e5) + 1;

/* ---------------------------------------------------------------- the trip */

export interface Day {
  n: 1 | 2;
  /* metres along the route where the day starts and ends */
  fromM: number;
  toM: number;
  distM: number;
  /* metres of climbing, or null when unknown (never treated as zero) */
  ascentM: number | null;
  movingS: number;
  departs: number;
  arrives: number;
  /* moving time is more than LONG_DAY_H for the activity */
  tooLong: boolean;
}
export interface Night {
  /* the night after this day */
  after: 1 | 2;
  /* between the two days, or at the finish before going home */
  kind: 'between' | 'finish';
  /* the evening of the night */
  date: number;
}
export interface Home {
  /* false when the trip ends where home is: nothing to arrange */
  needed: boolean;
  /* setting off for home: the last arrival, or the next morning after a night at the finish */
  leaves: number;
  /* from the route's finish, or from where you stayed */
  from: 'finish' | 'stay';
}
export interface Trip {
  days: Day[];
  nights: Night[];
  home: Home;
  totalM: number;
  ascentM: number | null;
  movingS: number;
  /* from setting off on Day 1 to setting off for home */
  calendarDays: number;
  /* a single day that's too long could be two days; a two-day trip with a day too long needs a different split */
  advice: 'ok' | 'try-two-days' | 'day-too-long';
}

export interface BuildOptions {
  /* now, epoch ms: the setting-off time when prefs.leave is null or in the past */
  now: number;
  /* Half way & back: metres along the route where it turns round */
  turnM?: number;
  /* the router's ascent for the whole route, when it gives one (preferred over adding up heights) */
  ascentM?: number | null;
  /* the trip ends at home even though it doesn't end at the start (returnTo set to the finish) */
  homeAtFinish?: boolean;
  /* two days: where Day 1 ends when the route itself fixes it (a turnaround, a destination, a chosen place to
     stay), metres along the route; overrides splitAt */
  splitM?: number;
}

/* Turns the preferences and a planned route into the dated trip: days, nights and getting home. */
export function buildTrip(p: TripPrefs, pr: Profile, o: BuildOptions): Trip {
  const split = o.splitM != null && p.days === 2 ? o.splitM : splitAt(p, pr, o.turnM),
    bounds: Array<[number, number]> = p.days === 2 ? [[0, split], [split, pr.total]] : [[0, pr.total]],
    // climbing for each day from the heights; scaled to the router's figure when it gives one, so days add up
    rawAsc = bounds.map(([a, b]) => ascentBetween(pr, a, b)),
    rawSum = rawAsc.every(x => x !== null) ? (rawAsc as number[]).reduce((s, x) => s + x, 0) : null,
    asc = rawAsc.map(x => {
      if (o.ascentM == null) return x;
      if (x === null || !rawSum) return p.days === 1 ? o.ascentM : null;
      return (x / rawSum) * o.ascentM;
    });
  const days: Day[] = [];
  let departs = Math.max(o.now, p.leave ?? o.now);
  bounds.forEach(([a, b], i) => {
    const movingS = movingSeconds(p.act, b - a, asc[i]);
    if (i) departs = nextDayAt(days[0].departs, p.nextLeave);
    days.push({
      n: (i + 1) as 1 | 2,
      fromM: a,
      toM: b,
      distM: b - a,
      ascentM: asc[i],
      movingS,
      departs,
      arrives: departs + movingS * 1000,
      tooLong: movingS / 3600 > LONG_DAY_H[p.act]
    });
  });
  const lastDay = days[days.length - 1],
    nightsOut: Night[] = [];
  if (p.days === 2) nightsOut.push({after: 1, kind: 'between', date: days[0].arrives});
  const fin = staysAtFinish(p);
  if (fin) nightsOut.push({after: lastDay.n, kind: 'finish', date: lastDay.arrives});
  const home: Home = {
    needed: !(endsAtStart(p) && !p.returnTo) && !o.homeAtFinish,
    // the morning after the last day (counted from when it set off, so a finish after midnight doesn't skip a day)
    leaves: fin ? nextDayAt(lastDay.departs, p.nextLeave) : lastDay.arrives,
    from: fin ? 'stay' : 'finish'
  };
  const ascentM = asc.every(x => x !== null) ? (asc as number[]).reduce((s, x) => s + x, 0) : (o.ascentM ?? null);
  return {
    days,
    nights: nightsOut,
    home,
    totalM: pr.total,
    ascentM,
    movingS: days.reduce((s, d) => s + d.movingS, 0),
    calendarDays: calendarDays(days[0].departs, home.leaves),
    advice: !days.some(d => d.tooLong) ? 'ok' : p.days === 1 ? 'try-two-days' : 'day-too-long'
  };
}

/* ---------------------------------------------------------------- showing numbers */

export const M_PER_MILE = 1609.344;
/* the one rounding rule for miles: one decimal place */
export const miles = (m: number): string => (m / M_PER_MILE).toFixed(1);
/* Day 1, Day 2 and the total in miles, rounded so the two days always add up to the total shown: Day 2 is the
   rounded total minus the rounded Day 1 (out by at most 0.05 mi, never visibly wrong). */
export function splitMiles(day1M: number, totalM: number): [string, string, string] {
  const t = Math.round((totalM / M_PER_MILE) * 10),
    a = Math.min(t, Math.round((day1M / M_PER_MILE) * 10));
  return [(a / 10).toFixed(1), ((t - a) / 10).toFixed(1), (t / 10).toFixed(1)];
}
/* '3h 05m' from seconds */
export function hm(s: number): string {
  const m = Math.round(s / 60);
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

/* ---------------------------------------------------------------- checking the choices */

export interface Needs {
  start: boolean;
  miles: boolean;
  destination: boolean;
}
/* What's still missing before a route can be planned, in the order the setup screen asks for it. */
export function missing(p: TripPrefs, have: {start: boolean; miles: number | null; destination: boolean}): Needs {
  return {
    start: !have.start,
    miles: p.trip !== 'to' && !(have.miles && have.miles > 0),
    destination: p.trip === 'to' && !have.destination
  };
}

/* ---------------------------------------------------------------- older saved options */

/* The options as the app stored them before the rebuild (the 'milestone' item and saved routes). */
export interface LegacyOptions {
  trip?: string;
  toback?: string;
  stay?: string | boolean;
  stayWhere?: string;
  stayMi?: number | string | null;
  stayMiOwn?: boolean;
  leave2?: string;
  act?: string;
}

/* Converts old options to the new model, keeping what they meant:
     Half way & back + Stay the night       → Two days (night at the turnaround), home the same day
     To a place there and back + Stay        → Two days (night at the destination), home the same day
     To a place one way + Stay "On the way"  → Two days, Day 1 as set, home the same day
     To a place one way + Stay "At …"        → Single day, stay at the finish
     Full distance + Stay                    → Single day, stay at the finish
     anything else                           → Single day, home the same day */
export function fromLegacy(o: LegacyOptions): Partial<TripPrefs> {
  const trip = (['round', 'half', 'full', 'to'].includes(String(o.trip)) ? o.trip : 'round') as TripType,
    back = trip === 'to' && o.toback === 'back',
    stay = o.stay === true || o.stay === 'yes',
    act = (['hike', 'road', 'trail'].includes(String(o.act)) ? o.act : undefined) as Activity | undefined,
    out: Partial<TripPrefs> = {trip, back, days: 1, finishStay: false, day1: 'auto'};
  if (act) out.act = act;
  if (o.leave2 && /^\d{1,2}:\d{2}$/.test(o.leave2)) out.nextLeave = o.leave2.padStart(5, '0');
  if (!stay || trip === 'round') return out;
  if (trip === 'half' || (trip === 'to' && back)) out.days = 2;
  else if (trip === 'to' && o.stayWhere === 'way') {
    out.days = 2;
    const mi = Number(o.stayMi);
    if (o.stayMiOwn && mi > 0) out.day1 = mi * M_PER_MILE;
  } else out.finishStay = true;
  return out;
}
