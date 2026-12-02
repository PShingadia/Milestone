/* Milestone · Trip at a glance: the route as a timeline, top to bottom. The start, each stop (P pub, C café), the
   night (H), the turnaround and the finish, with a solid arrow between each showing the miles and the time for that
   stretch. On two-day trips, Day 1 and Day 2 have their own headings and the night sits between them.
   Used by Ready to go (src/ready.ts) and by the Stops section (js/pubs.js), so the route reads the same everywhere.
   Pubs and cafés say whether they're open when you get there, from OpenStreetMap opening hours. */

import {indexAt, miles, splitMiles, timeline} from './trip';
import {view, type View} from './itinerary';

declare function esc(s: unknown): string;
declare function hav(a: {lat: number; lon: number}, b: {lat: number; lon: number}): number;
declare function ohState(oh: string, t: Date): {st: 'open' | 'closed' | 'unknown'; txt?: string};
declare function poiRows(p: unknown): Array<[string, string]>;

interface Stop {
  name: string;
  lat: number;
  lon: number;
  type?: string;
  kind?: string;
  hours?: string;
  poi?: boolean;
  night?: boolean;
}
/* one point on the timeline */
interface Point {
  k: 'start' | 'stop' | 'night' | 'turn' | 'end';
  name: string;
  m: number; // metres along the route as walked or ridden
  sub: string;
  type?: 'pub' | 'cafe';
  stop?: Stop; // a stop you added (removable in the Stops section)
}

const DOT = {start: ['S', 'start'], night: ['H', 'stay'], turn: ['↺', 'turn'], end: ['F', 'end']} as const;
const KIND = {pub: 'Pub', cafe: 'Café'};

/* metres as tenths of a mile, rounded as miles() rounds them */
const tenths = (m: number) => Math.round(m / 160.9344);
/* '1h 20m', '55m' */
const dur = (s: number) => {
  const m = Math.max(1, Math.round(s / 60));
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
};
const hhmm = (t: number) => new Date(t).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'});
const dayTxt = (t: number) =>
  new Date(t).toLocaleDateString('en-GB', {weekday: 'short', day: 'numeric', month: 'short'}).toUpperCase();

/* metres along the route at the point nearest a place */
function along(v: View, coords: View['d']['c'], p: {lat: number; lon: number}): number {
  let best = 0,
    bd = Infinity;
  coords.forEach((c, k) => {
    const g = hav({lat: c[0], lon: c[1]}, p);
    if (g < bd) {
      bd = g;
      best = k;
    }
  });
  return v.pr.at[best];
}

/* the route as walked: Half way & back is stored one way, so it's doubled back on itself */
const walkedCoords = (d: View['d']) => (d.trip === 'half' ? d.c.concat(d.c.slice(0, -1).reverse()) : d.c);

/* The points along the route, in order, and when you'd reach each (to say whether a pub is open then). */
function points(v: View): {pts: Point[]; when: (m: number) => number; secs: (a: number, b: number) => number} {
  const d = v.d,
    t = v.trip,
    co = walkedCoords(d),
    T = timeline(v.pr, v.p.act),
    sAt = (m: number) => T[indexAt(v.pr, m)],
    two = t.days.length === 2,
    split = t.days[0].toM;
  // the time you'd reach a point: Day 2's stops count from Day 2's setting off
  const when = (m: number) =>
    two && m > split + 1 ? t.days[1].departs + (sAt(m) - sAt(split)) * 1000 : t.days[0].departs + sAt(m) * 1000;
  const pts: Point[] = [{k: 'start', name: v.startName, m: 0, sub: `Sets off ${hhmm(t.days[0].departs)}`}];
  const stops: Stop[] = ((d.vias || []) as Stop[]).filter(s => !s.night);
  // stops planned from Ask Claude's "a pub at the end" and the like
  for (const s of (d.stopRes || []) as Array<{pick?: Stop; via?: boolean; where?: string; kind?: string}>)
    if (s.pick && (s.via || s.where === 'end') && !stops.some(x => x.name === s.pick!.name))
      stops.push({...s.pick, type: s.kind});
  for (const s of stops) {
    const m = along(v, co, s),
      type = s.type === 'pub' || s.type === 'cafe' ? s.type : undefined,
      o = s.hours ? ohState(s.hours, new Date(when(m))) : {st: 'unknown' as const};
    const open =
      o.st === 'open'
        ? `open ${o.txt === 'Open 24 hours' ? 'all day' : o.txt}`
        : o.st === 'closed'
          ? `closed when you get there${o.txt && o.txt.startsWith('opens') ? ` (${o.txt})` : ''}`
          : 'opening hours not listed';
    pts.push({k: 'stop', name: s.name, m, type, sub: `${type ? KIND[type] : 'Stop'} · ${open}`, stop: s.poi ? s : undefined});
  }
  if (two) {
    const at = v.nightAt,
      chosen = nightName(v);
    pts.push({
      k: 'night',
      name: chosen || (at ? at.name : 'The end of Day 1'),
      m: split,
      sub: chosen ? 'Your stay · chosen, not booked' : 'Choose where to stay in Your trip'
    });
  } else if (d.trip === 'half') pts.push({k: 'turn', name: 'Turn round', m: t.totalM / 2, sub: 'Head back the same way'});
  else if (d.trip === 'to' && d.back && d.dest)
    pts.push({k: 'turn', name: d.dest.name, m: along(v, co, d.dest), sub: 'Your destination · head back'});
  const loop = d.trip === 'round' || d.trip === 'half' || (d.trip === 'to' && d.back);
  pts.push({
    k: 'end',
    name: loop ? `Back at ${v.startName}` : v.finishAt.name,
    m: t.totalM,
    sub: t.nights.some(n => n.kind === 'finish')
      ? d.finStay
        ? `Night at ${d.finStay.name} · chosen, not booked`
        : 'Stay the night: choose where in Your trip'
      : t.home.needed
        ? 'Trains, buses and taxis home under Getting home'
        : 'Finish'
  });
  pts.sort((a, b) => a.m - b.m || order(a) - order(b));
  // a stretch's moving time, scaled so each day's stretches add up to that day's moving time in the trip model
  const scale = t.days.map(dd => {
    const raw = sAt(dd.toM) - sAt(dd.fromM);
    return raw > 0 ? dd.movingS / raw : 1;
  });
  return {pts, when, secs: (a, b) => (sAt(b) - sAt(a)) * scale[two && b > split + 1 ? 1 : 0]};
}
const order = (p: Point) => ({start: 0, stop: 1, turn: 2, night: 3, end: 4})[p.k];
/* the chosen place to stay between the days, if any */
function nightName(v: View): string | null {
  const d = v.d as View['d'] & {night?: Stop | null; stayAt?: Stop | null; stayWay?: boolean};
  if (d.night) return d.night.name;
  if (d.stayWay || d.trip === 'half' || (d.trip === 'to' && d.back)) return d.stayAt ? d.stayAt.name : null;
  return null;
}

function dot(p: Point): string {
  const [l, c] = p.k === 'stop' ? (p.type === 'pub' ? ['P', 'pub'] : p.type === 'cafe' ? ['C', 'cafe'] : ['★', '']) : DOT[p.k];
  return `<span class="gldot ${c}" aria-hidden="true">${l}</span>`;
}
function row(p: Point, opt: {removable?: boolean}, sub = p.sub): string {
  const links =
    opt.removable && p.stop
      ? `<p class="gllinks">${poiRows(p.stop)
          .map(r => r[1])
          .filter(Boolean)
          .join(' · ')}</p>`
      : '';
  const right =
    opt.removable && p.stop
      ? `<button type="button" class="srm" data-poirm="${esc(p.name)}" aria-label="Remove ${esc(p.name)}">✕</button>`
      : `<span class="glmi">${miles(p.m)}<small> mi</small></span>`;
  return `<div class="glrow ${p.k}">${dot(p)}<div class="glinfo"><b>${esc(p.name)}</b><small>${esc(sub)}${
    opt.removable && p.stop ? ` · ${miles(p.m)} mi in` : ''
  }</small>${links}</div>${right}</div>`;
}
const ARROW =
  '<svg width="32" height="34" viewBox="0 0 32 34" aria-hidden="true"><line x1="16" y1="3" x2="16" y2="28" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"></line><path d="M10.5 23 L16 29.5 L21.5 23" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"></path></svg>';
const leg = (mi: string, s: number) => `<div class="glleg">${ARROW}<span>${mi} mi · ${dur(s)}</span></div>`;

/* The timeline for a planned route. removable: the Stops section's version, where the stops you added carry their
   phone, website and reviews and an ✕ to remove them. */
export function html(d: View['d'], opt: {removable?: boolean} = {}): string {
  const v = view(d),
    t = v.trip,
    {pts, secs} = points(v),
    two = t.days.length === 2,
    ni = pts.findIndex(p => p.k === 'night');
  let out = '';
  const dm = splitMiles(t.days[0].toM, t.totalM), // the same rounding as everywhere else, so the days add up
    day = (i: 0 | 1) =>
      `<p class="glday"><span>DAY ${i + 1} · ${dayTxt(t.days[i].departs)}</span><span>${dm[i]} MI</span></p>`;
  if (two) out += day(0);
  pts.forEach((p, i) => {
    // each stretch from the rounded running totals, so the arrows add up to the miles shown on the right
    if (i) out += leg(((tenths(p.m) - tenths(pts[i - 1].m)) / 10).toFixed(1), secs(pts[i - 1].m, p.m));
    out += row(p, opt);
    if (i === ni) {
      out += `<p class="glnight">Night 1 · ${esc(p.name)}</p>` + day(1);
      out += row(p, opt, `Sets off ${hhmm(t.days[1].departs)}`);
    }
  });
  return `<div class="glance">${out}</div>`;
}
