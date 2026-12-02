/* Ask Claude: what Claude is told, what it may change, and how a change is checked and applied.

   The chat panel, sign-in and voice are in js/ai.js; Claude itself runs in the Supabase `coach` function
   (supabase/functions/coach/index.ts), which holds the API key and the instructions, and filters every reply with the
   same rules as clean() below. This module:
     state()        the trip as Claude sees it: the choices, the start, and the planned route day by day
     clean()        checks a proposed change field by field; anything unknown or out of range is dropped
     choicesFrom()  the days, nights and times in a change, as Plan your trip's choices
     needsOk()      whether a change should be shown first (Apply / Cancel) rather than applied straight away
     describe()     a change in plain words, for that preview
     summary()      the planned trip in a few sentences, read aloud after planning

   Claude never books, pays, changes Activity or sets coordinates, routes or times itself: it proposes choices, and
   the planner works out the trip from them. */

import {fromLegacy, hm, miles, M_PER_MILE, splitMiles, staysAtFinish} from './trip';
import {prefs} from './setup';
import {view, nightLabel} from './itinerary';

/* ---------------------------------------------------------------- the app (js/) */

declare let last: {data: Parameters<typeof view>[0] & {place?: {name: string} | null; vias?: {name: string}[]; stopRes?: Array<{kind: string; pick?: {name: string}}>}; km: number; asc: number | null; hours?: number} | null;
declare let AIVIA: Array<{name: string}>;

const q = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const input = (id: string) => q('#' + id) as HTMLInputElement | null;
const DIR: Record<string, string> = {any: 'any', 0: 'N', 90: 'E', 180: 'S', 270: 'W'};

/* ---------------------------------------------------------------- what Claude is told */

export interface Revision {
  /* when the route on screen was planned (0 if none) */
  planned: number;
  /* the options fingerprint (optSig in plan.js) */
  options: string;
}
export const revision = (): Revision => ({planned: (last && (last.data.t as number)) || 0, options: optSig()});

/* The trip as Claude sees it. Only what it needs: no account details, and the start rounded to about 10 m. */
export function state() {
  const p = prefs(),
    TO = p.trip === 'to';
  const settings = {
    act: p.act,
    trip: p.trip,
    days: p.days,
    finish_stay: staysAtFinish(p),
    day1_miles: p.days === 2 && p.day1 !== 'auto' ? +(p.day1 / M_PER_MILE).toFixed(1) : null,
    next_leave: p.nextLeave,
    date: input('leaveDay')?.value || 'today',
    leave: input('leaveIn')?.value || 'now',
    miles: +(input('miles')?.value || 0) || null,
    finish: val('ret'),
    difficulty: val('diff'),
    direction: DIR[val('dir')],
    countryside: !!input('country')?.checked,
    cafe: input('wantCafe')?.checked ? {on: true, where: val('cafeWhere')} : {on: false},
    pub: input('wantPub')?.checked ? {on: true, where: val('pubWhere')} : {on: false},
    destination: TO && DEST ? DEST.name : null,
    back: TO ? p.back : null,
    style: TO ? val('tostyle') : null
  };
  let route = null;
  if (last && last.data) {
    const d = last.data,
      v = view(d),
      t = v.trip,
      [m1, m2] = splitMiles(t.days[0].toM, t.totalM);
    route = {
      title: q('#resTitle')?.textContent || '',
      miles: +miles(t.totalM),
      climb_ft: last.asc == null ? null : Math.round(last.asc * 3.281),
      hours: +(t.movingS / 3600).toFixed(1),
      finish: d.place ? d.place.name : null,
      via: (d.vias || []).map(x => x.name),
      stops: (d.stopRes || []).filter(o => o.pick).map(o => ({kind: o.kind, name: (o.pick as {name: string}).name})),
      days: t.days.map((x, i) => ({
        day: x.n,
        miles: t.days.length === 2 ? +(i ? m2 : m1) : +miles(t.totalM),
        hours: +(x.movingS / 3600).toFixed(1),
        sets_off: new Date(x.departs).toString().slice(0, 21),
        too_long: x.tooLong
      })),
      nights: t.nights.map(n => ({
        kind: n.kind,
        place_to_stay: (n.kind === 'between' ? nightLabel(v) : d.finStay?.name) || null,
        near: n.kind === 'between' ? v.nightAt?.name || null : v.finishAt.name
      })),
      home: t.home.needed ? {from: t.home.from, leaves: new Date(t.home.leaves).toString().slice(0, 21)} : 'no transport needed'
    };
  }
  return {
    settings,
    start: start
      ? {label: input('startIn')?.value || 'set on map', lat: +start.lat.toFixed(4), lon: +start.lon.toFixed(4)}
      : null,
    via: AIVIA.map(v => v.name),
    last_route: route,
    location_available: !!navigator.geolocation
  };
}

/* ---------------------------------------------------------------- what Claude may change */

export interface Change {
  fresh?: boolean;
  start?: {use: 'here'} | {use: 'query'; query: string};
  activity?: 'hike' | 'road' | 'trail';
  miles?: number;
  trip?: 'round' | 'half' | 'full' | 'to';
  destination?: {name: string; query: string};
  back?: boolean;
  style?: 'direct' | 'scenic';
  finish?: 'train' | 'town';
  difficulty?: 'any' | 'easy' | 'mod' | 'hard';
  countryside?: boolean;
  direction?: 'any' | 'N' | 'E' | 'S' | 'W';
  cafe?: {on: boolean; where?: 'half' | 'end'};
  pub?: {on: boolean; where?: 'half' | 'end'};
  via?: Array<{name: string; query: string}>;
  leave?: string;
  /* the trip's days and nights */
  days?: 1 | 2;
  finish_stay?: boolean;
  day1_miles?: number | null;
  next_leave?: string;
  date?: string;
  /* older terms, still understood (a coach function from before this version) */
  stay?: boolean;
  stay_where?: 'there' | 'way';
  leave2?: string;
  go: boolean;
  help?: 'rejoin' | 'back' | 'finish';
}

const HHMM = /^([01]?\d|2[0-3]):[0-5]\d$/,
  isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)),
  str = (s: unknown, n: number) => (typeof s === 'string' ? s.trim().slice(0, n) : ''),
  oneOf = <T extends string>(v: unknown, a: readonly T[]): T | undefined => (a.includes(v as T) ? (v as T) : undefined),
  num = (v: unknown, lo: number, hi: number) => {
    const n = Number(v);
    return v != null && Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n * 10) / 10)) : undefined;
  };

/* Checks a proposed change field by field (the same rules as the coach function's cleanPlan): unknown fields and
   values out of range are dropped; null if it isn't a change at all. */
export function clean(raw: unknown): Change | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const x = raw as Record<string, unknown>,
    help = oneOf(x.help, ['rejoin', 'back', 'finish'] as const);
  if (help) return {help, go: false};
  const c: Change = {go: x.go !== false};
  if (x.fresh === true) c.fresh = true;
  const st = x.start as Record<string, unknown> | undefined;
  if (st && st.use === 'here') c.start = {use: 'here'};
  else if (st && st.use === 'query' && str(st.query, 120)) c.start = {use: 'query', query: str(st.query, 120)};
  c.activity = oneOf(x.activity, ['hike', 'road', 'trail'] as const);
  c.miles = num(x.miles, 1, 150);
  c.trip = oneOf(x.trip, ['round', 'half', 'full', 'to'] as const);
  const dn = x.destination as Record<string, unknown> | undefined;
  if (dn && str(dn.query, 120)) c.destination = {name: str(dn.name, 80) || str(dn.query, 80), query: str(dn.query, 120)};
  if (typeof x.back === 'boolean') c.back = x.back;
  c.style = oneOf(x.style, ['direct', 'scenic'] as const);
  c.finish = oneOf(x.finish, ['train', 'town'] as const);
  c.difficulty = oneOf(x.difficulty, ['any', 'easy', 'mod', 'hard'] as const);
  if (typeof x.countryside === 'boolean') c.countryside = x.countryside;
  c.direction = oneOf(x.direction, ['any', 'N', 'E', 'S', 'W'] as const);
  for (const k of ['cafe', 'pub'] as const) {
    const v = x[k] as Record<string, unknown> | undefined;
    if (v && typeof v.on === 'boolean') c[k] = v.on ? {on: true, where: v.where === 'end' ? 'end' : 'half'} : {on: false};
  }
  if (Array.isArray(x.via))
    c.via = x.via
      .slice(0, 2)
      .map(v => ({name: str((v as Record<string, unknown>)?.name, 80), query: str((v as Record<string, unknown>)?.query, 120)}))
      .filter(v => v.name)
      .map(v => ({name: v.name, query: v.query || v.name}));
  if (typeof x.leave === 'string' && HHMM.test(x.leave)) c.leave = x.leave.padStart(5, '0');
  if (x.days === 1 || x.days === 2) c.days = x.days;
  if (typeof x.finish_stay === 'boolean') c.finish_stay = x.finish_stay;
  if (x.day1_miles === null) c.day1_miles = null;
  else c.day1_miles = num(x.day1_miles, 1, 120);
  if (typeof x.next_leave === 'string' && HHMM.test(x.next_leave)) c.next_leave = x.next_leave.padStart(5, '0');
  if (isDate(x.date)) c.date = x.date;
  if (typeof x.stay === 'boolean') c.stay = x.stay;
  c.stay_where = oneOf(x.stay_where, ['there', 'way'] as const);
  if (typeof x.leave2 === 'string' && HHMM.test(x.leave2)) c.leave2 = x.leave2.padStart(5, '0');
  // drop the fields left undefined, so the change says only what it changes
  for (const k of Object.keys(c) as Array<keyof Change>) if (c[k] === undefined) delete c[k];
  return c;
}

/* The days, nights and times in a change, as Plan your trip's choices (for Planner.setChoices). A new trip starts as
   a single day, home the same day. The older overnight terms convert with the same meaning as an old saved trip. */
export function choicesFrom(c: Change, trip: string, back: boolean) {
  const out: {days?: 1 | 2; finishStay?: boolean; day1Mi?: number | null; nextLeave?: string} = c.fresh
    ? {days: 1, finishStay: false, day1Mi: null, nextLeave: '09:00'}
    : {};
  if (c.stay !== undefined || c.stay_where) {
    const l = fromLegacy({trip, toback: back ? 'back' : 'one', stay: c.stay !== false, stayWhere: c.stay_where || 'there'});
    out.days = l.days;
    out.finishStay = l.finishStay;
  }
  if (c.days) out.days = c.days;
  if (c.finish_stay !== undefined) out.finishStay = c.finish_stay;
  if (c.day1_miles !== undefined) {
    out.day1Mi = c.day1_miles;
    if (c.day1_miles) out.days = 2;
  }
  if (c.next_leave || c.leave2) out.nextLeave = c.next_leave || c.leave2;
  return out;
}

/* Whether to show a change first, with Apply and Cancel, rather than applying it straight away: when it would replace
   the route on screen with a different trip (a new trip, start, trip type, destination or activity), or when the
   trip has changed since the question was asked (the answer may no longer fit). Small changes (a pub, the miles,
   two days, a time) apply at once. */
export function needsOk(c: Change, asked: Revision): boolean {
  if (c.help || c.go === false) return false;
  const now = revision(),
    hasRoute = now.planned > 0;
  if (hasRoute && (now.planned !== asked.planned || now.options !== asked.options)) return true;
  if (!hasRoute) return false;
  return !!(c.fresh || c.start || (c.trip && c.trip !== val('trip')) || c.destination || (c.activity && c.activity !== val('act')));
}

/* A change in plain words, one line each, for the Apply / Cancel preview. */
export function describe(c: Change): string[] {
  const t: string[] = [],
    trip = {round: 'a round route', half: 'half way & back', full: 'full distance, one way', to: 'to a place'};
  if (c.fresh) t.push('A new trip (your current route is replaced)');
  if (c.start) t.push('Start: ' + (c.start.use === 'here' ? 'where you are now' : c.start.query));
  if (c.activity) t.push('Activity: ' + {hike: 'hike', road: 'road bike', trail: 'trail bike'}[c.activity]);
  if (c.trip) t.push('Trip: ' + trip[c.trip]);
  if (c.destination) t.push('To: ' + c.destination.name + (c.back ? ' and back' : ''));
  if (c.miles) t.push('Distance: ' + c.miles + ' miles');
  if (c.days) t.push(c.days === 2 ? 'Two days' : 'A single day');
  if (c.finish_stay !== undefined) t.push(c.finish_stay ? 'Stay at the finish' : 'Home the same day');
  if (c.day1_miles) t.push('Day 1 about ' + c.day1_miles + ' miles');
  if (c.date) t.push('Setting off ' + new Date(c.date).toLocaleDateString('en-GB', {weekday: 'short', day: 'numeric', month: 'short'}));
  if (c.leave) t.push('Leaving at ' + c.leave);
  if (c.next_leave) t.push('Next morning at ' + c.next_leave);
  if (c.via && c.via.length) t.push('Via ' + c.via.map(v => v.name).join(' and '));
  return t.length ? t : ['A change to your trip'];
}

/* ---------------------------------------------------------------- after planning */

/* The planned trip in a few sentences (shown and read aloud): distance, climbing, time, stops, and for two days the
   night and each day's miles, or where to choose a place to stay. */
export function summary(): string {
  if (!last || !last.data) return '';
  const d = last.data,
    v = view(d),
    t = v.trip,
    ft = last.asc == null ? null : Math.round(last.asc * 3.281),
    stops = (d.stopRes || []).filter(o => o.pick).map(o => (o.kind === 'pub' ? 'Pub: ' : 'Café: ') + (o.pick as {name: string}).name);
  let s =
    `${q('#resTitle')?.textContent || 'Your route'}: ${miles(t.totalM)} miles` +
    (ft != null ? `, ${ft.toLocaleString('en-GB')} ft of climbing` : '') +
    `, about ${hm(t.movingS)}.` +
    ((d.vias || []).length ? ' Via ' + (d.vias || []).map(x => x.name).join(' and ') + '.' : '') +
    (stops.length ? ' ' + stops.join('. ') + '.' : '');
  if (t.days.length === 2) {
    const [m1, m2] = splitMiles(t.days[0].toM, t.totalM),
      at = nightLabel(v);
    s += (at ? ` Night at ${at}.` : ` Pick where to stay at ${v.nightAt?.name || 'the end of Day 1'} in Your trip.`) + ` Day 1 is ${m1} miles, Day 2 is ${m2} miles.`;
  }
  return s;
}
