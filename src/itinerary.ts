/* Your trip (step 2 of 3): one dated card for the whole trip.

     Day 1      date, from → to, miles, climbing, moving time, sets off / arrives, weather, warnings
     Night 1    between the days: your place to stay, or places to choose from near where Day 1 ends
     Day 2      the same as Day 1
     Night      at the finish, if chosen: a place near the finish, then home the next morning
     Home       when and from where, or "No transport needed"

   Every figure comes from the trip model (src/trip.ts) applied to the planned route, so the days always add up and
   agree with Your route. Choosing a place to stay between the days re-plans so Day 1 ends at its door:
     Half way & back        the turnaround moves to it (stayReplan in js/stay.js)
     To a place, and back   your destination's stop for the night (existing)
     To a place, one way    the night on the way (existing)
     Round, Full distance   the route is re-routed through it (new, like adding a pub stop)
   A place at the finish doesn't change the route: you walk or ride to the finish, then to your bed. */

import {buildTrip, hm, indexAt, miles, profileOf, splitMiles, staysAtFinish, type Profile, type Trip, type TripPrefs} from './trip';
import {fromRoute, prefs as screenPrefs} from './setup';

/* ---------------------------------------------------------------- the existing app (js/) */

interface Place {
  name: string;
  lat: number;
  lon: number;
  kind?: string;
  label?: string;
  [k: string]: unknown;
}
/* last.data, as plan() in plan.js builds it (only what's used here) */
interface RouteData {
  c: Array<[number, number, number | null]>;
  km: number;
  asc: number | null;
  act: 'hike' | 'road' | 'trail';
  trip: 'round' | 'half' | 'full' | 'to';
  back?: boolean;
  outKm?: number;
  dest?: Place;
  place?: Place | null;
  label?: string;
  /* the start, with its name for headings (the place searched for, or the town it's in) */
  start?: {lat: number; lon: number; name?: string};
  stay?: boolean;
  stayWay?: boolean;
  stayAt?: Place | null;
  day1Km?: number;
  leave?: number;
  leave2?: string;
  vias?: Place[];
  np?: TripPrefs | null;
  /* the place to stay between the days on a Round or Full distance trip (routed through) */
  night?: Place | null;
  /* the route before that place was added, so choosing another starts from the original */
  preNight?: RouteData;
  /* the place to stay at the finish (not routed) */
  finStay?: Place | null;
  t?: number;
  [k: string]: unknown;
}
declare let last: {data: RouteData; km: number; hours?: number; coords: Array<[number, number, number | null]>} | null;
declare let followId: number | null;
declare function staySearch(pts: Place[], r: number, ref: Place): Promise<Place[]>;
declare function stayRow(p: Place, i: number, opt?: {pick?: string; btn?: string; dist?: string}): string;
declare function stayReplan(opt?: {stayPick?: Place}): Promise<void>;
declare function setDest(p: Place & {stay?: Place}): void;
declare function poiInsert(d: RouteData, v: Place): Promise<RouteData>;
declare function poiApply(d: RouteData): void;
declare function weatherFor(p: {lat: number; lon: number}): Promise<unknown>;
declare function wxSummary(
  j: unknown,
  from: number,
  hours: number
): {tMin: number; tMax: number; rain: number; wind: number; sunset: number | null} | null;
declare function statusMsg(t: string, kind?: string): void;
declare function follow(): void;
declare function setGo(s: string): void;
declare function resetOpts(): void;
declare function bedNear(): void;
declare const L: any; // eslint-disable-line @typescript-eslint/no-explicit-any
declare const map: any; // eslint-disable-line @typescript-eslint/no-explicit-any
declare function stopPin(k: string): unknown;
declare function stopKind(v: Place): string;
declare function stopDot(k: string): string;
declare function hav(a: {lat: number; lon: number}, b: {lat: number; lon: number}): number;

const q = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const ACT_VERB: Record<string, string> = {hike: 'walking', road: 'riding', trail: 'riding'};

/* ---------------------------------------------------------------- from the planned route to the trip */

export interface View {
  d: RouteData;
  p: TripPrefs;
  pr: Profile;
  trip: Trip;
  /* where Day 1 ends (the night in between), and where the route finishes; `along` says how far in when the
     place has no name of its own */
  nightAt: {lat: number; lon: number; name: string; along?: string} | null;
  finishAt: {lat: number; lon: number; name: string};
  startName: string;
}

/* The route's points as walked or ridden: Half way & back is stored one way, so it's doubled back on itself. */
function walked(d: RouteData): {coords: RouteData['c']; totalM: number; ascM: number | null} {
  if (d.trip !== 'half') return {coords: d.c, totalM: d.km * 1000, ascM: d.asc};
  return {coords: d.c.concat(d.c.slice(0, -1).reverse()), totalM: d.km * 2000, ascM: d.asc == null ? null : d.asc * 2};
}

const pt = (pr: Profile, coords: RouteData['c'], m: number) => {
  const c = coords[indexAt(pr, m)];
  return {lat: c[0], lon: c[1]};
};

/* Where Day 1 ends, when the route itself fixes it (metres along the walked route); undefined to let the model
   split by time or by your Day 1 miles. */
function fixedSplit(d: RouteData, pr: Profile, coords: RouteData['c']): number | undefined {
  if (d.trip === 'half') return d.km * 1000; // the turnaround
  if (d.trip === 'to' && d.back) return (d.outKm || d.km / 2) * 1000; // the destination
  if (d.trip === 'to' && d.stayWay && d.day1Km) return d.day1Km * 1000; // the night on the way
  const n = d.night;
  if (n) {
    // the place routed through: the nearest point of the route to it
    let best = 0,
      bd = Infinity;
    coords.forEach((c, i) => {
      const g = hav({lat: c[0], lon: c[1]}, n);
      if (g < bd) {
        bd = g;
        best = i;
      }
    });
    return pr.at[best];
  }
  return undefined;
}

export function view(d: RouteData): View {
  const p: TripPrefs = {...(d.np || fromRoute(d)), leave: d.leave ?? null, act: d.act, trip: d.trip, back: !!d.back},
    w = walked(d),
    pr = profileOf(w.coords, w.totalM),
    trip = buildTrip(p, pr, {now: Date.now(), ascentM: w.ascM, splitM: p.days === 2 ? fixedSplit(d, pr, w.coords) : undefined}),
    // the start's name: the town it's in for My location or a pin on the map
    label = (d.label || '').split(',')[0],
    startName = (/my location|pinned/i.test(label) || !label ? d.start?.name : label) || label || 'your start',
    end = w.coords[w.coords.length - 1],
    finishName =
      d.trip === 'to' && !d.back && d.dest
        ? d.dest.name
        : d.trip === 'full'
          ? (d.place && d.place.name) || 'the finish'
          : startName;
  let nightAt: View['nightAt'] = null;
  if (p.days === 2) {
    // a chosen place, or the destination of a there-and-back trip, or else the point where Day 1 ends
    const named = nightStayOf(d) || (d.trip === 'to' && d.back ? d.dest || null : null),
      at = pt(pr, w.coords, trip.days[0].toM);
    nightAt = named
      ? {lat: named.lat, lon: named.lon, name: named.name}
      : {...at, name: d.trip === 'half' ? 'the turnaround' : 'the end of Day 1', along: `about ${miles(trip.days[0].toM)} mi along`};
  }
  return {d, p, pr, trip, nightAt, finishAt: {lat: end[0], lon: end[1], name: finishName}, startName};
}

/* the views of routes already worked out (a route's points don't change once planned) */
const VIEWS = new WeakMap<RouteData, View>();
const viewOf = (d: RouteData): View => {
  let v = VIEWS.get(d);
  if (!v || v.p.days !== (d.np?.days ?? v.p.days)) VIEWS.set(d, (v = view(d)));
  return v;
};

/* Each day of the trip, for logging it (Done it in js/activity.js): miles, feet of climbing (0 if unknown), moving
   hours and the local date it starts. One entry for a single day. */
export function daysOf(d: RouteData): Array<{n: number; mi: number; ft: number; h: number; date: string}> {
  const t = viewOf(d).trip,
    mi = t.days.length === 2 ? splitMiles(t.days[0].toM, t.totalM) : [miles(t.totalM)];
  return t.days.map((day, i) => {
    const s = new Date(day.departs);
    return {
      n: day.n,
      mi: +mi[i],
      ft: day.ascentM == null ? 0 : Math.round(day.ascentM * 3.281),
      h: day.movingS / 3600,
      date: `${s.getFullYear()}-${String(s.getMonth() + 1).padStart(2, '0')}-${String(s.getDate()).padStart(2, '0')}`
    };
  });
}

/* How much of the route is Day 1 (0–1; 1 for a single day): for the timing in stay.js. */
export const day1Share = (d: RouteData): number => {
  const t = viewOf(d).trip;
  return t.days.length === 2 ? t.days[0].toM / t.totalM : 1;
};
/* Where the first night is spent, for the next day's weather: the place to stay between the days (or where Day 1
   ends), else at the finish; null with no night away. */
export function nightOf(d: RouteData): {lat: number; lon: number; name: string} | null {
  const v = viewOf(d);
  if (v.trip.days.length === 2) {
    const s = nightStay(v);
    return s ? {lat: s.lat, lon: s.lon, name: s.name} : v.nightAt;
  }
  if (!v.trip.nights.length) return null;
  const f = d.finStay;
  return f ? {lat: f.lat, lon: f.lon, name: f.name} : v.finishAt;
}

/* ---------------------------------------------------------------- drawing */

const dateTxt = (t: number) => new Date(t).toLocaleDateString('en-GB', {weekday: 'short', day: 'numeric', month: 'short'});
const timeTxt = (t: number) => new Date(t).toTimeString().slice(0, 5);
const feet = (m: number | null) => (m == null ? 'climbing unknown' : Math.round(m * 3.281).toLocaleString('en-GB') + ' ft');

/* the place to stay between the days, if one is chosen */
const nightStay = (v: View) => nightStayOf(v.d);
/* the chosen place to stay between the days, by name (null if none chosen yet) */
export const nightLabel = (v: View): string | null => nightStay(v)?.name || null;
/* tells Ready to go (src/ready.ts) that Your trip has changed */
const drawn = () => document.dispatchEvent(new Event('tripdrawn'));
function nightStayOf(d: RouteData): Place | null {
  if (d.night) return d.night; // Round, Full distance: routed through
  if (d.stayWay || d.trip === 'half' || (d.trip === 'to' && d.back)) return d.stayAt || null; // routed by stayReplan (js/stay.js)
  return null;
}

/* the lists of places shown in the night cards, by kind (the buttons give their index) */
const LISTS: {night: Place[]; final: Place[]; gen: number} = {night: [], final: [], gen: 0};
/* a choice of place at the finish, kept across re-plans of the same trip */
let FIN: Place | null = null;

function section(): HTMLElement {
  let s = q('#itinSec');
  if (!s) {
    (q('#resCard') as HTMLElement).insertAdjacentHTML(
      'afterend',
      `<section id="itinSec" hidden><div class="card"><div class="sechead"><p class="seclbl">${ic('flag')}Your trip</p><p class="secdesc" id="itinDesc"></p></div><div id="itinBody"></div></div></section>`
    );
    (q('#resCard') as HTMLElement).insertAdjacentHTML(
      'beforebegin',
      '<p class="npstep np2" id="npStep2" hidden>Step 2 of 3 · Your trip</p>'
    );
    s = q('#itinSec') as HTMLElement;
  }
  return s;
}

/* where each day starts and ends, in words */
const endsAtHome = (d: RouteData) => d.trip === 'round' || d.trip === 'half' || (d.trip === 'to' && !!d.back);
function dayEnds(v: View, i: number): {from: string; to: string} {
  const night = nightStay(v)?.name || v.nightAt?.along || v.nightAt?.name,
    last = i === v.trip.days.length - 1,
    finish = endsAtHome(v.d) ? 'back to ' + v.startName : v.finishAt.name;
  return {
    from: i ? night || 'where you stayed' : v.startName,
    to: last ? finish : night || 'the end of Day 1'
  };
}

/* a day that's too long: two days offered for a single day; a different Day 1 for a two-day trip */
function tooLongHtml(v: View, i: number): string {
  const day = v.trip.days[i];
  if (!day.tooLong) return '';
  const fix =
    v.trip.advice === 'try-two-days'
      ? `<button type="button" class="pill" data-make-two>${ic('bed')}Make it two days</button>`
      : 'Set Day 1 nearer half way under Plan your trip, then re-plan.';
  return `<p class="iwarn"><b>That’s about ${hm(day.movingS)} of ${ACT_VERB[v.p.act]}</b>, more than one day should be. ${fix}</p>`;
}

function dayHtml(v: View, i: number): string {
  const day = v.trip.days[i],
    [m1, m2] = splitMiles(v.trip.days[0].toM, v.trip.totalM),
    mi = v.trip.days.length === 2 ? (i ? m2 : m1) : miles(v.trip.totalM),
    {from, to} = dayEnds(v, i),
    nextDay = new Date(day.arrives).toDateString() !== new Date(day.departs).toDateString();
  return `<div class="iday" data-day="${i}">
    <p class="ihead">Day ${day.n} · ${dateTxt(day.departs)}</p>
    <b class="iroute">${esc(from)} → ${esc(to)}</b>
    <p class="imet">${mi} mi · ${feet(day.ascentM)} · ${hm(day.movingS)} moving</p>
    <p class="itime">Sets off ${timeTxt(day.departs)} · arrives about ${timeTxt(day.arrives)}${nextDay ? ' the next day' : ''}</p>
    ${stopsHtml(v, i)}<p class="iwx" id="iwx${i}">Weather: checking…</p>${tooLongHtml(v, i)}</div>`;
}

/* Where a place is along the walked route (metres in) and how far off the route it is (km). */
function alongOf(v: View, p: {lat: number; lon: number}): {m: number; offKm: number} {
  const co = walked(v.d).coords;
  let best = 0,
    bd = Infinity;
  co.forEach((c, k) => {
    const g = hav({lat: c[0], lon: c[1]}, p);
    if (g < bd) {
      bd = g;
      best = k;
    }
  });
  return {m: v.pr.at[best], offKm: bd};
}
/* "12.4 mi in · 0.3 mi off the route" (or "on the route" within about 150 m) */
function whereTxt(v: View, p: {lat: number; lon: number}): string {
  const a = alongOf(v, p),
    off = a.offKm / 1.609344;
  return `${miles(a.m)} mi in · ${off < 0.1 ? 'on the route' : off.toFixed(1) + ' mi off the route'}`;
}

/* for a place to stay at the finish: how far from where the route ends */
function finishTxt(v: View, p: {lat: number; lon: number}): string {
  const off = hav(v.finishAt, p) / 1.609344;
  return off < 0.1 ? 'at the finish' : off.toFixed(1) + ' mi from the finish';
}

/* The pubs and cafés you've added that fall on this day, in order, with how far into the day each is. */
function stopsHtml(v: View, i: number): string {
  const day = v.trip.days[i],
    fromM = i ? v.trip.days[0].toM : 0;
  const on = (v.d.vias || [])
    .filter(s => !s.night)
    .map(s => ({s, m: alongOf(v, s).m}))
    .filter(x => x.m >= fromM && x.m <= day.toM)
    .sort((a, b) => a.m - b.m);
  if (!on.length) return '';
  return `<p class="istops">${on
    .map(x => `${stopDot(stopKind(x.s))}${esc(x.s.name)} · ${miles(x.m - fromM)} mi in`)
    .join('<br>')}</p>`;
}

/* Gold H pins on the map for the places chosen to stay (one routed through is already pinned by plan.js). */
let HOTELS: any = null; // eslint-disable-line @typescript-eslint/no-explicit-any
function hotelPins(d: RouteData | null): void {
  if (!HOTELS) HOTELS = L.layerGroup().addTo(map);
  HOTELS.clearLayers();
  if (!d || !d.c) return;
  const vias = d.vias || [];
  [nightStayOf(d), d.finStay || null].forEach(p => {
    if (!p || vias.some(x => hav(x, p) < 0.05)) return;
    L.marker([p.lat, p.lon], {icon: stopPin('stay'), title: p.name, zIndexOffset: 400})
      .addTo(HOTELS)
      .bindPopup(`<div class="poipop"><b>${esc(p.name)}</b><div class="ppsub">Your place to stay</div></div>`);
  });
}

function nightHtml(v: View, kind: 'between' | 'finish', n: number): string {
  const night = v.trip.nights.find(x => x.kind === kind);
  if (!night) return '';
  const chosen = kind === 'between' ? nightStay(v) : v.d.finStay || null,
    where = kind === 'between' ? v.nightAt?.name || 'the end of Day 1' : v.finishAt.name,
    head = `Night ${n} · ${dateTxt(night.date)} · ${kind === 'between' ? 'between the days' : 'at the finish'}`;
  return `<div class="inight" data-kind="${kind}">
    <p class="ihead">${head}</p>
    ${
      chosen
        ? `<div class="stayyours">${stayRow(chosen as Place, 0, {
            dist: `Your stay tonight · ${kind === 'between' ? whereTxt(v, chosen) : finishTxt(v, chosen)} · chosen, not booked`
          })}</div>
           <button type="button" class="pill" data-stay-change="${kind}">${ic('search')}Choose another place</button>`
        : `<b class="iroute">Choose where to stay near ${esc(where)}</b>${
            kind === 'between' && v.nightAt?.along ? `<p class="imet">Day 1 ends ${esc(v.nightAt.along)}.</p>` : ''
          }`
    }
    <div class="ilist" id="ilist-${kind}"${chosen ? ' hidden' : ''}><div class="status"><span class="spin"></span><span>Finding places to stay…</span></div></div>
  </div>`;
}

function homeHtml(v: View): string {
  const h = v.trip.home;
  if (!h.needed)
    return `<div class="ihome"><p class="ihead">Getting home</p><b class="iroute">No transport needed</b><p class="imet">You finish back at ${esc(v.startName)}.</p></div>`;
  const from = h.from === 'stay' ? v.d.finStay?.name || 'where you stay' : v.finishAt.name;
  return `<div class="ihome"><p class="ihead">Getting home · ${dateTxt(h.leaves)}</p><b class="iroute">From ${esc(from)}, from about ${timeTxt(h.leaves)}</b>
    <p class="imet">Trains, buses and taxis are under Getting home below.</p>
    <button type="button" class="pill" data-see-home>${ic('train')}See Getting home</button></div>`;
}

let CUR: View | null = null;

/* "Find a bed near me" writes its results into a box in Trip summary (bedNear in trip.js). While the itinerary is
   shown the box is lent to it, and it's put back (to a marker at its own spot) before every redraw, so the box is
   never lost with the old content. */
let BEDS: {box: HTMLElement; mark: Comment} | null = null;
function bedsHome(): void {
  if (BEDS) BEDS.mark.after(BEDS.box);
}
function bedsLend(to: HTMLElement): void {
  if (!BEDS) {
    const box = q('#tripBeds');
    if (!box) return;
    const mark = document.createComment('tripBeds');
    box.before(mark);
    BEDS = {box, mark};
  }
  to.appendChild(BEDS.box);
}

/* Draws the itinerary for the route on screen (called after every redraw of the route). */
export function render(d: RouteData): void {
  const s = section();
  bedsHome();
  hotelPins(d);
  if (!d || !d.c) {
    s.hidden = true;
    (q('#npStep2') as HTMLElement).hidden = true;
    drawn();
    return;
  }
  // a place at the finish chosen for this trip stays chosen when the route is re-planned
  if (!d.finStay && FIN && staysAtFinish({...(d.np || screenPrefs()), trip: d.trip, back: !!d.back})) {
    const end = d.c[d.c.length - 1];
    if (hav({lat: end[0], lon: end[1]}, FIN) < 5) d.finStay = FIN;
  }
  const v = (CUR = view(d)),
    t = v.trip,
    nNights = t.nights.length;
  (q('#itinDesc') as HTMLElement).textContent = [
    t.days.length === 2 ? 'Two days' : 'Single day',
    nNights ? nNights + (nNights === 1 ? ' night' : ' nights') : 'no nights away',
    t.calendarDays > 1 ? `${dateTxt(t.days[0].departs)} – ${dateTxt(t.home.leaves)}` : dateTxt(t.days[0].departs)
  ].join(' · ');
  let n = 0;
  const parts = [dayHtml(v, 0)];
  if (t.days.length === 2) parts.push(nightHtml(v, 'between', ++n), dayHtml(v, 1));
  if (t.nights.some(x => x.kind === 'finish')) parts.push(nightHtml(v, 'finish', ++n));
  parts.push(homeHtml(v));
  (q('#itinBody') as HTMLElement).innerHTML =
    parts.join('') +
    `<div class="pills" style="margin-top:14px">${
      followId == null ? `<button type="button" class="pill hot" data-track>${ic('nav')}Track my progress</button>` : ''
    }<button type="button" class="pill" data-bed-near>${ic('bed')}Find a bed near me</button><button type="button" class="pill" data-reset-all>${ic('reset')}Reset all options</button></div>`;
  bedsLend(q('#itinBody') as HTMLElement);
  drawn();
  s.hidden = false;
  (q('#npStep2') as HTMLElement).hidden = false;
  fill(v);
}

/* the slower parts: weather for each day, and places to stay */
async function fill(v: View): Promise<void> {
  const gen = ++LISTS.gen,
    w = walked(v.d);
  v.trip.days.forEach(async (day, i) => {
    const el = () => q('#iwx' + i);
    try {
      const at = pt(v.pr, w.coords, day.fromM),
        j = await weatherFor(at),
        s = wxSummary(j, day.departs, day.movingS / 3600);
      if (gen !== LISTS.gen || !el()) return;
      const dark = s && s.sunset && day.arrives > s.sunset;
      (el() as HTMLElement).innerHTML = s
        ? `${s.tMin === s.tMax ? s.tMin : s.tMin + '–' + s.tMax}°C · rain ${s.rain ?? 0}% · wind ${s.wind} mph${
            s.sunset ? ' · sunset ' + timeTxt(s.sunset) : ''
          }${dark ? ' · <b class="iwarn2">finishes after dark</b>' : ''}`
        : 'Weather: the forecast doesn’t reach this day yet.';
      drawn();
    } catch {
      if (gen === LISTS.gen && el()) (el() as HTMLElement).textContent = 'Weather: couldn’t load the forecast.';
    }
  });
  for (const kind of ['between', 'finish'] as const) {
    const box = () => q('#ilist-' + kind);
    if (!box() || (box() as HTMLElement).hidden) continue;
    const at = kind === 'between' ? v.nightAt : v.finishAt;
    if (!at) continue;
    // the map data service can take a while: say so, rather than leave a spinner with no explanation
    const slow = setTimeout(() => {
      const t = box()?.querySelector('.status span:last-child');
      if (gen === LISTS.gen && t) t.textContent = 'Still looking: the map data service is slow today…';
    }, 8000);
    try {
      const ref = {...at},
        rows = await staySearch([ref], kind === 'between' && !nightStay(v) ? 5000 : 2500, ref);
      let list = rows;
      if (!list.length) list = await staySearch([ref], 10000, ref);
      if (gen !== LISTS.gen || !box()) return;
      // the place already chosen isn't offered again
      const mine = kind === 'between' ? nightStay(v) : v.d.finStay || null;
      if (mine) list = list.filter(p => !(p.name === mine.name && hav(p, mine) < 0.1));
      // between the days: the nearest few, then in the order you reach them along the route
      if (kind === 'between')
        list = list
          .slice(0, 8)
          .map(p => ({p, m: alongOf(v, p).m}))
          .sort((x, y) => x.m - y.m)
          .map(x => x.p);
      LISTS[kind === 'between' ? 'night' : 'final'] = list;
      (box() as HTMLElement).innerHTML = list.length
        ? list
            .slice(0, 8)
            .map((p, i) =>
              stayRow(p, i, {
                pick: kind === 'between' ? 'night' : 'final',
                btn: 'Stay here',
                dist: kind === 'between' ? whereTxt(v, p) : finishTxt(v, p)
              })
            )
            .join('')
        : `<p class="note">No places to stay on the map near ${esc(at.name)}. ${
            kind === 'between' ? 'Try a different Day 1 distance under Plan your trip.' : 'Try Booking.com or Google for the area.'
          }</p>`;
    } catch {
      if (gen === LISTS.gen && box())
        (box() as HTMLElement).innerHTML =
          '<p class="note">Places to stay didn’t load: the map data services are busy. <button type="button" class="pill" data-stay-retry>Try again</button></p>';
    } finally {
      clearTimeout(slow);
    }
  }
}

/* ---------------------------------------------------------------- choosing */

const keepPlace = (p: Place): Place => ({
  name: p.name,
  lat: p.lat,
  lon: p.lon,
  kind: p.kind,
  label: p.label,
  phone: p.phone,
  web: p.web,
  addr: p.addr,
  town: p.town,
  food: p.food
});

/* A place to stay between the days: re-plan so Day 1 ends at its door. */
async function pickNight(p: Place): Promise<void> {
  if (!last || !last.data) return;
  const d = last.data,
    k = keepPlace(p);
  statusMsg('Planning your route via ' + k.name + '…', 'busy');
  if (d.trip === 'half') return stayReplan({stayPick: k});
  if (d.trip === 'to' && d.back && DEST) {
    setDest({lat: k.lat, lon: k.lon, name: DEST.name, stay: k});
    return stayReplan();
  }
  if (d.trip === 'to') {
    STAYWAY = k;
    return stayReplan();
  }
  // Round and Full distance: route through it, starting again from the route without an earlier choice
  const base = d.preNight || d;
  try {
    const nd = await poiInsert(base, {...k, night: true} as Place);
    nd.night = k;
    nd.preNight = base;
    poiApply(nd);
    statusMsg(k.name + ' is your stop for the night. Day 1 ends there.');
  } catch {
    statusMsg('Couldn’t re-route through ' + k.name + '. Try another place.', 'err');
  }
}

/* A place at the finish: chosen for the night; the route doesn't change. */
function pickFinal(p: Place): void {
  if (!last || !last.data) return;
  FIN = keepPlace(p);
  last.data.finStay = FIN;
  render(last.data);
  statusMsg(FIN.name + ' is where you stay at the finish.');
}

document.addEventListener(
  'click',
  e => {
    const t = e.target as HTMLElement;
    if (!t.closest) return;
    const b = t.closest('[data-stay]') as HTMLElement | null;
    if (b && (b.dataset.stay === 'night' || b.dataset.stay === 'final')) {
      const list = b.dataset.stay === 'night' ? LISTS.night : LISTS.final,
        p = list[+(b.dataset.i || 0)];
      if (p) {
        if (b.dataset.stay === 'night') pickNight(p);
        else pickFinal(p);
      }
      return;
    }
    const c = t.closest('[data-stay-change]') as HTMLElement | null;
    if (c) {
      const box = q('#ilist-' + c.dataset.stayChange);
      if (box) box.hidden = false;
      c.hidden = true;
      if (CUR) fill(CUR);
      return;
    }
    if (t.closest('[data-stay-retry]') && CUR) return void fill(CUR);
    if (t.closest('[data-see-home]')) return void q('#homeSec')?.scrollIntoView({block: 'start', behavior: 'smooth'});
    if (t.closest('[data-track]')) {
      if (followId == null) follow();
      setGo('going');
      q('#map')?.scrollIntoView({behavior: 'smooth', block: 'start'});
      return;
    }
    if (t.closest('[data-bed-near]')) return void bedNear();
    if (t.closest('[data-reset-all]')) return void resetOpts();
    // a day too long: the same route over two days (the change keeps the route on screen; see keepRoute)
    if (t.closest('[data-make-two]')) (document.querySelector('input[name=days][value="2"]') as HTMLInputElement | null)?.click();
  },
  true
);

/* Hooks into the existing drawing: after every redraw, draw the itinerary; hide it while a new plan is made. */
export function hook(): void {
  const w = window as unknown as Record<string, unknown>,
    oldRender = w.render as (d: RouteData, fresh?: boolean, keep?: boolean) => void,
    oldPlan = w.plan as (opt?: unknown) => Promise<void>,
    oldClear = w.clearRoute as () => void;
  w.render = (d: RouteData, fresh?: boolean, keep?: boolean) => {
    oldRender(d, fresh, keep);
    render(d);
  };
  w.plan = (opt?: unknown) => {
    // while a new plan is made, the sections drawn from the old one go
    for (const id of ['itinSec', 'npStep2', 'readySec', 'readyStep']) {
      const e = q('#' + id);
      if (e) e.hidden = true;
    }
    if (!last) FIN = null;
    return oldPlan(opt);
  };
  w.clearRoute = () => {
    oldClear();
    FIN = null;
    render(null as unknown as RouteData);
  };
}
