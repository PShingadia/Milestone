/* Ready to go (step 3 of 3): one look at the whole trip before setting off.

     The trip at a glance   days and nights, dates, distance, climbing, moving time, when you're home
     Still to sort          places to stay not chosen, a day too long, finishing after dark, no forecast yet,
                            options changed since planning; or "Nothing left to sort"
     Before you go          a link to the surface, safety, weather and kit checks
     Save and share         Save, GPX, Google, Send to Komoot or another app (the app's own buttons, kept here)

   After planning, the bottom button says "Review & continue": it brings you here, then becomes "Let's go". Seeing
   this card (scrolling to it) counts too. The figures come from Your trip (src/itinerary.ts), so they always agree. */

import {hm, splitMiles, miles} from './trip';
import {view, nightLabel} from './itinerary';

declare let last: {data: Parameters<typeof view>[0]; km: number} | null;
declare let PSIG: string;
declare function btnUi(): void;

const q = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const dateTxt = (t: number) => new Date(t).toLocaleDateString('en-GB', {weekday: 'short', day: 'numeric', month: 'short'});
const timeTxt = (t: number) => new Date(t).toTimeString().slice(0, 5);

/* ---------------------------------------------------------------- reviewed? */

/* The route (by when it was planned) whose Ready to go card has been seen: until then the bottom button says
   "Review & continue". */
let SEEN = 0;
export const seen = (): boolean => !!(last && last.data && last.data.t === SEEN);
function markSeen(): void {
  if (!last || !last.data || SEEN === last.data.t) return;
  SEEN = last.data.t as number;
  btnUi();
}
/* Review & continue: show the card (and count it as seen). */
export function show(): void {
  q('#readyStep')?.scrollIntoView({block: 'start', behavior: 'smooth'});
  markSeen();
}

/* ---------------------------------------------------------------- the card */

interface Todo {
  /* what needs doing, and the button that goes to it */
  text: string;
  go?: {label: string; to: string};
}

/* What's still to sort before setting off, in the order of the trip. */
function todos(v: ReturnType<typeof view>): Todo[] {
  const t = v.trip,
    out: Todo[] = [],
    trip = q('#itinSec');
  if (optSig() !== PSIG) out.push({text: 'Your options have changed since this route was planned: re-plan first.', go: {label: 'Re-plan', to: 'replan'}});
  for (const n of t.nights) {
    const chosen = n.kind === 'between' ? nightLabel(v) : v.d.finStay?.name;
    if (!chosen)
      out.push({
        text: `Choose where to stay on ${dateTxt(n.date)} night (${n.kind === 'between' ? 'between the days' : 'at the finish'}).`,
        go: {label: 'Choose', to: '#itinSec'}
      });
  }
  t.days.forEach(d => {
    if (d.tooLong)
      out.push({text: `Day ${d.n} is about ${hm(d.movingS)} of moving: more than one day should be.`, go: {label: 'See', to: '#itinSec'}});
  });
  // from the weather lines in Your trip, once they've loaded
  if (trip && trip.querySelector('.iwarn2')) out.push({text: 'You finish after dark on at least one day: take lights.'});
  if (trip && /forecast doesn’t reach/.test(trip.textContent || ''))
    out.push({text: 'The forecast doesn’t reach your trip yet: check the weather again nearer the day.'});
  return out;
}

/* Draws the card for the route on screen (after Your trip, and again when its weather has loaded). */
export function render(): void {
  const sec = q('#readySec'),
    step = q('#readyStep');
  if (!sec || !step) return;
  const d = last && last.data;
  sec.hidden = step.hidden = !d;
  if (!d) return;
  const v = view(d),
    t = v.trip,
    lastDay = t.days[t.days.length - 1],
    [m1, m2, tot] = splitMiles(t.days[0].toM, t.totalM),
    asc = t.ascentM == null ? 'climbing unknown' : Math.round(t.ascentM * 3.281).toLocaleString('en-GB') + ' ft',
    nN = t.nights.length;
  const glance = [
    `<b class="iroute">${t.days.length === 2 ? 'Two days' : 'Single day'} · ${nN ? nN + (nN === 1 ? ' night' : ' nights') : 'no nights away'}</b>`,
    `<p class="imet">${t.days.length === 2 ? `${tot} mi (Day 1 ${m1}, Day 2 ${m2})` : miles(t.totalM) + ' mi'} · ${asc} · ${hm(t.movingS)} moving</p>`,
    `<p class="imet">Sets off ${dateTxt(t.days[0].departs)} ${timeTxt(t.days[0].departs)} · ${
      t.home.needed
        ? `home from ${dateTxt(t.home.leaves)} ${timeTxt(t.home.leaves)}`
        : `back about ${timeTxt(lastDay.arrives)}${t.days.length === 2 ? ' on ' + dateTxt(lastDay.arrives) : ''}`
    }</p>`
  ]
    .concat(
      // each night, by where you stay
      t.nights.map((n, i) => {
        const at = n.kind === 'between' ? nightLabel(v) : v.d.finStay?.name;
        return `<p class="imet">Night ${i + 1}, ${dateTxt(n.date)}: ${at ? esc(at) : 'not chosen yet'}</p>`;
      })
    )
    .join('');
  const list = todos(v),
    booked = t.nights.some(n => (n.kind === 'between' ? nightLabel(v) : v.d.finStay));
  const sort = list.length
    ? list
        .map(
          x =>
            `<div class="rtodo"><span>${esc(x.text)}</span>${
              x.go ? `<button type="button" class="pill" data-ready-go="${x.go.to}">${x.go.label}</button>` : ''
            }</div>`
        )
        .join('')
    : '<p class="rdone">✓ Nothing left to sort.</p>';
  (q('#readyBody') as HTMLElement).innerHTML =
    `<div class="rglance">${glance}</div>` +
    `<p class="lbl" style="margin-top:14px">Still to sort</p>${sort}` +
    (booked ? '<p class="note">Places to stay are chosen, not booked: book them before you go.</p>' : '') +
    `<button type="button" class="pill" data-ready-go="#checkSec" style="margin-top:12px">${ic('up')}Before you go: surface, safety, weather and kit</button>`;
}

/* ---------------------------------------------------------------- wiring */

document.addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest?.('[data-ready-go]') as HTMLElement | null;
  if (!b) return;
  const to = b.dataset.readyGo as string;
  if (to === 'replan') return void (document.querySelector('#goBtn') as HTMLElement | null)?.click();
  q(to)?.scrollIntoView({block: 'start', behavior: 'smooth'});
});

/* redrawn whenever Your trip is */
document.addEventListener('tripdrawn', render);

/* seeing the card counts as reviewing it */
function watch(): void {
  const step = q('#readySec');
  if (!step || typeof IntersectionObserver === 'undefined') return;
  new IntersectionObserver(es => es.forEach(x => x.isIntersecting && markSeen()), {threshold: 0.4}).observe(step);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch);
else watch();
