/* The new planner's setup screen (Plan rebuild, phase 3), shown when "Try the new planner" is on.

   It doesn't replace the existing controls: it moves the same elements into the new order and adds the new choices,
   so search, routing, options and saving keep working exactly as before. Turned off, every element goes back to
   where it was.

   New order (step 1 of 3):
     How long          Single day / Two days (Two days: where Day 1 ends)
     Start             search, My location
     Activity          Hike / Road bike / Trail bike
     Setting off       date and time
     Trip type         Round / Half way & back / Full distance / To a place (+ where to, finish at)
     Distance          total for the whole trip (To a place: set by the destination)
     More options      difficulty, countryside, direction
     At the finish     Home the same day / Stay at the finish (only when the route ends away from the start);
                       setting off next morning, when there's a night

   Until the new itinerary arrives (phase 4) the choices are passed to the existing planner in its own terms
   (toLegacy), so planning works end to end. */

import {endsAtStart, fromLegacy, M_PER_MILE, nights, staysAtFinish, type TripPrefs, type TripType, type Activity} from './trip';

const KEY = 'milestone-np';

interface Saved {
  on: boolean;
  days: '1' | '2';
  finish: 'home' | 'stay';
  day1: 'auto' | 'own';
  day1Mi: string;
}

/* ---------------------------------------------------------------- reading and keeping the choices */

const q = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const input = (id: string) => q<HTMLInputElement>('#' + id);

function load(): Partial<Saved> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<Saved>;
  } catch {
    return {};
  }
}
function keep(): void {
  const s: Saved = {
    on: isOn(),
    days: val('days') === '2' ? '2' : '1',
    finish: val('finish') === 'stay' ? 'stay' : 'home',
    day1: val('day1') === 'own' ? 'own' : 'auto',
    day1Mi: input('day1Mi')?.value || ''
  };
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private browsing: the choices last until the page closes */
  }
}

export const isOn = (): boolean => document.body.classList.contains('np');

/* The choices on the screen as trip preferences. */
export function prefs(): TripPrefs {
  const own = val('day1') === 'own' && +(input('day1Mi')?.value || 0) > 0;
  return {
    act: (val('act') || 'hike') as Activity,
    trip: (val('trip') || 'round') as TripType,
    back: val('toback') === 'back',
    days: val('days') === '2' ? 2 : 1,
    finishStay: val('finish') === 'stay',
    day1: own ? +(input('day1Mi') as HTMLInputElement).value * M_PER_MILE : 'auto',
    leave: null,
    nextLeave: input('leave2In')?.value || '09:00',
    returnTo: null
  };
}

/* ---------------------------------------------------------------- the existing planner's terms */

/* Sets the existing planner's overnight options to match, for the nights it can plan itself: the night between
   the days on Half way & back, To a place there and back, and To a place one way (a night on the way). Round and
   Full distance two-day trips, and every night at the finish, are handled by the itinerary (src/itinerary.ts). */
export function toLegacy(p: TripPrefs): void {
  let stay = 'no',
    where = 'there';
  if (p.days === 2 && (p.trip === 'half' || (p.trip === 'to' && p.back))) stay = 'yes';
  else if (p.days === 2 && p.trip === 'to') {
    stay = 'yes';
    where = 'way';
  }
  const changed = val('stay') !== stay || val('stayWhere') !== where;
  setRadio('stay', stay);
  setRadio('stayWhere', where);
  const mi = input('stayMi');
  if (mi) {
    const own = where === 'way' && p.day1 !== 'auto';
    if (own) mi.value = String(Math.round(((p.day1 as number) / M_PER_MILE) * 10) / 10);
    if (own || mi.dataset.own === '1') STAYWAY = null; // a different Day 1 means a different place to stop
    mi.dataset.own = own ? '1' : '';
  }
  if (changed) STAYWAY = null;
}

/* The new choices from the existing planner's options (on start-up, and after Ask Claude changes them). */
function fromOld(): void {
  const mi = input('stayMi'),
    p = fromLegacy({
      trip: val('trip'),
      toback: val('toback'),
      stay: val('stay'),
      stayWhere: val('stayWhere'),
      stayMi: mi ? mi.value : null,
      stayMiOwn: !!mi && mi.dataset.own === '1'
    });
  setRadio('days', String(p.days || 1));
  setRadio('finish', p.finishStay ? 'stay' : 'home');
  if (typeof p.day1 === 'number') {
    setRadio('day1', 'own');
    (input('day1Mi') as HTMLInputElement).value = String(Math.round((p.day1 / M_PER_MILE) * 10) / 10);
  }
}

/* ---------------------------------------------------------------- the new blocks */

const radio = (name: string, value: string, label: string, icon: string, checked = false) =>
  `<label class="opt row"><input type="radio" name="${name}" value="${value}"${checked ? ' checked' : ''}><span>${ic(icon)}${label}</span></label>`;

function build(): void {
  const body = q('#planCard .pbody') as HTMLElement;
  body.insertAdjacentHTML(
    'afterbegin',
    `<p class="npstep" id="npStep" hidden>Step 1 of 3 · Set up</p>
    <div class="blk" id="daysBlk" hidden>
      <p class="lbl">How long</p>
      <div class="opts two">${radio('days', '1', 'Single day', 'clock', true)}${radio('days', '2', 'Two days', 'bed')}</div>
      <p class="hint" id="daysHint"></p>
      <div id="day1Blk" hidden>
        <p class="lbl" style="margin-top:14px">Where Day 1 ends</p>
        <div class="opts two" id="day1Pick">${radio('day1', 'auto', 'About half way', 'route', true)}${radio('day1', 'own', 'I’ll set the miles', 'flag')}</div>
        <div class="stayday" id="day1Own" hidden><span>Day 1 about</span><input type="number" id="day1Mi" min="1" max="150" step="0.5" inputmode="decimal" aria-label="Day 1 miles"><span>miles</span></div>
        <p class="hint" id="day1Hint"></p>
      </div>
    </div>`
  );
  body.insertAdjacentHTML(
    'beforeend',
    `<div class="blk" id="finishBlk" hidden>
      <p class="lbl">At the finish</p>
      <div class="opts two" id="finishPick">${radio('finish', 'home', 'Home the same day', 'home', true)}${radio('finish', 'stay', 'Stay at the finish', 'bed')}</div>
      <p class="hint" id="finishHint"></p>
    </div>`
  );
  // the date beside the setting-off time (new planner only)
  const leaveIn = input('leaveIn') as HTMLInputElement;
  leaveIn.insertAdjacentHTML('beforebegin', '<input type="date" id="leaveDay" aria-label="Setting off date" hidden>');
  // name the blocks the new order moves that had no id
  const tripBlk = (q('input[name=trip]') as HTMLElement).closest('.blk') as HTMLElement,
    countryBlk = (input('country') as HTMLElement).closest('.blk') as HTMLElement;
  tripBlk.id ||= 'tripBlk';
  countryBlk.id ||= 'countryBlk';
}

/* the new order, by id; anything not listed stays where it is */
const ORDER = [
  'npStep',
  'daysBlk',
  'startBlk',
  'actBlk',
  'leaveBlk',
  'tripBlk',
  'toBlk',
  'retBox',
  'distToBlk',
  'distBlk',
  'moreBlk',
  'finishBlk'
];
const MORE = ['diffBlk', 'countryBlk', 'dirBlk', 'stayBlk'];
/* where each moved element was: an invisible marker left in its place, so turning the new planner off puts every
   element back exactly where it came from */
const marks = new Map<HTMLElement, Comment>();

function arrange(on: boolean): void {
  const body = q('#planCard .pbody') as HTMLElement,
    more = q('#moreBody') as HTMLElement;
  if (!marks.size)
    [...ORDER, ...MORE, 'leave2Row'].forEach(id => {
      const e = q('#' + id);
      if (!e) return;
      const m = document.createComment(id);
      e.before(m);
      marks.set(e, m);
    });
  if (on) {
    ORDER.forEach(id => {
      const e = q('#' + id);
      if (e) body.appendChild(e);
    });
    MORE.forEach(id => {
      const e = q('#' + id);
      if (e) more.appendChild(e);
    });
    // the next-morning time sits under At the finish
    const l2 = q('#leave2Row');
    if (l2) (q('#finishBlk') as HTMLElement).appendChild(l2);
  } else marks.forEach((m, e) => m.after(e));
}

/* ---------------------------------------------------------------- showing what applies */

const TRIP_NAME: Record<TripType, string> = {round: 'Round', half: 'Half way & back', full: 'Full distance', to: 'To a place'};

/* Shows and words the new blocks for the current choices; runs after the existing summary() on every change. */
export function ui(): void {
  if (!isOn()) return;
  keep();
  const p = prefs(),
    two = p.days === 2,
    ends = endsAtStart(p);
  // the old overnight block is replaced by How long and At the finish
  (q('#stayBlk') as HTMLElement).hidden = true;
  (q('#daysHint') as HTMLElement).textContent = two
    ? 'Walk or ride over two days, with a night in between.'
    : 'One day of walking or riding.';
  (q('#day1Blk') as HTMLElement).hidden = !two;
  const half = p.trip === 'half',
    there = p.trip === 'to' && p.back;
  (q('#day1Pick') as HTMLElement).hidden = half || there;
  (q('#day1Own') as HTMLElement).hidden = half || there || val('day1') !== 'own';
  (q('#day1Hint') as HTMLElement).textContent = half
    ? 'You stay at the turnaround and come back on Day 2.'
    : there
      ? `You stay at ${DEST ? DEST.name : 'your destination'} and come back on Day 2.`
      : val('day1') === 'own'
        ? 'Day 1 ends about this far along. After planning, you choose where to stay there.'
        : 'Day 1 ends about half way by time, so a hilly start makes it shorter. After planning, you choose where to stay there.';
  // At the finish: only a choice when the route ends away from the start
  (q('#finishPick') as HTMLElement).hidden = ends;
  (q('#finishHint') as HTMLElement).textContent = ends
    ? 'You finish back at the start, so there’s no journey home to plan.'
    : p.finishStay
      ? 'Stay near the finish and head home the next morning. After planning, you choose where.'
      : 'Trains, buses and taxis home from the finish are shown after planning.';
  const l2 = q('#leave2Row'),
    l2l = q('#leave2Lbl');
  if (l2) l2.hidden = nights(p) === 0;
  if (l2l) l2l.textContent = 'Setting off next morning';
  // the date shows with the time
  (input('leaveDay') as HTMLInputElement).hidden = false;
  // the distance is for the whole trip
  const lbl = q('#distBlk .lbl');
  if (lbl) lbl.textContent = two ? 'Total distance (both days)' : 'Total distance';
  // the one-line summaries: the trip type is no longer under More options
  const sum = q('#moreSum');
  if (sum) {
    const d: Record<string, string> = {easy: 'Easy', mod: 'Moderate', hard: 'Challenging'},
      dirs: Record<string, string> = {0: 'Head north', 90: 'Head east', 180: 'Head south', 270: 'Head west'};
    sum.textContent =
      [d[val('diff')] || '', (input('country') as HTMLInputElement).checked ? 'Countryside' : '', dirs[val('dir')] || '']
        .filter(Boolean)
        .join(' · ') || 'Difficulty, countryside and direction';
  }
  const ps = q('#planSum');
  if (ps) {
    const s = input('startIn')?.value || '',
      TO = p.trip === 'to';
    ps.textContent = [
      two ? 'Two days' : 'Single day',
      start ? 'From ' + (s || 'pinned start').split(',')[0] : 'Set your start',
      ({hike: 'Hike', road: 'Road bike', trail: 'Trail bike'} as Record<string, string>)[p.act],
      TO ? 'To ' + (DEST ? DEST.name : 'a place') + (p.back ? ' and back' : '') : TRIP_NAME[p.trip],
      TO ? '' : input('miles')?.value ? input('miles')?.value + ' mi' : 'Distance not set',
      !ends && p.finishStay ? 'Stay at the finish' : ''
    ]
      .filter(Boolean)
      .join(' · ');
  }
}

/* ---------------------------------------------------------------- keeping the route */

/* The options that shape the route itself. When only the others change (two days, the night, at the finish, the
   setting-off date and times), the route on screen is kept and redrawn with them, rather than planning a new one. */
export function shapeSig(): string {
  const at = (p: {lat: number; lon: number} | null) => (p ? p.lat.toFixed(4) + ',' + p.lon.toFixed(4) : '');
  return JSON.stringify([
    at(start),
    val('act'),
    val('trip'),
    val('trip') === 'to' ? [at(DEST), val('toback'), val('tostyle')] : input('miles')?.value,
    val('diff'),
    (input('country') as HTMLInputElement).checked,
    val('dir'),
    val('ret'),
    wantedStops()
  ]);
}

/* the route on screen: plan.js's `last` (a top-level let, so not a property of window: reached by name) */
declare let last: {data: Shown} | null;
/* the route on screen, as plan() in plan.js stores it (only what's used here) */
interface Shown {
  shape?: string;
  np?: {days: number; day1: unknown} | null;
  night?: unknown;
  stayAt?: unknown;
  stayWay?: boolean;
  km: number;
  [k: string]: unknown;
}

/* Redraws the route on screen with the new days, nights and times, if nothing that shapes the route has changed.
   Not when the route goes through a chosen place to stay that the change takes away (back to a single day, or a
   different Day 1): that needs a new plan, and the Re-plan button says so. */
export function keepRoute(): boolean {
  const d = last && last.data;
  if (!isOn() || !d || PLANNING || d.shape !== shapeSig() || optSig() === d.sig) return false;
  const p = prefs(),
    throughNight = !!(d.night || d.stayAt),
    sameDay1 = !!d.np && d.np.days === 2 && JSON.stringify(d.np.day1) === JSON.stringify(p.day1);
  if (throughNight && !(p.days === 2 && sameDay1)) return false;
  const nd: Shown = {
    ...d,
    np: p,
    stay: STAYON(),
    stayWay: STAYWAYON(),
    leave2: input('leave2In')?.value || '09:00',
    leave: +leaveDate(),
    sig: optSig()
  };
  if (p.days === 1) nd.night = null;
  if (!staysAtFinish(p)) nd.finStay = null;
  // a night on the way not chosen yet: Day 1 ends at the Day 1 distance (as plan() does)
  if (nd.stayWay && !nd.stayAt)
    nd.day1Km = Math.min(d.km * 0.95, Math.max(0.5, (+(input('stayMi')?.value || 0) || 12) * KM));
  render(nd, false, true);
  return true;
}

/* ---------------------------------------------------------------- the switch */

export function setOn(on: boolean): void {
  document.body.classList.toggle('np', on);
  ['npStep', 'daysBlk', 'finishBlk'].forEach(id => ((q('#' + id) as HTMLElement).hidden = !on));
  const day = input('leaveDay') as HTMLInputElement;
  day.hidden = !on;
  if (!on) {
    day.value = '';
    // the old screen shows trip type under More options again
    const lbl = q('#distBlk .lbl');
    if (lbl) lbl.textContent = 'Total distance';
  }
  arrange(on);
  const sw = input('npOn');
  if (sw) sw.checked = on;
  if (on) toLegacy(prefs());
  else (q('#stayBlk') as HTMLElement).hidden = false;
  syncUI();
  keep();
}

/* the setting-off date, if one is chosen (new planner only): used by leaveDate() in stops.js */
export function leaveDay(): string {
  return isOn() ? input('leaveDay')?.value || '' : '';
}

function init(): void {
  build();
  const s = load();
  if (s.days || s.finish) {
    setRadio('days', s.days || '1');
    setRadio('finish', s.finish || 'home');
    setRadio('day1', s.day1 || 'auto');
    (input('day1Mi') as HTMLInputElement).value = s.day1Mi || '';
  } else fromOld();
  const today = new Date();
  (input('leaveDay') as HTMLInputElement).min = today.toISOString().slice(0, 10);
  // run after the existing summaries on every change
  const w = window as unknown as Record<string, unknown>,
    oldSummary = w.summary as () => void,
    oldAi = w.aiApply as ((p: unknown) => Promise<void>) | undefined;
  w.summary = () => {
    oldSummary();
    ui();
  };
  // the old overnight options also redraw on their own (stay.js); the new screen has the last word
  const oldStayUi = w.stayFindUi as () => void;
  w.stayFindUi = () => {
    oldStayUi();
    ui();
  };
  if (oldAi)
    w.aiApply = async (p: unknown) => {
      await oldAi(p);
      if (isOn()) {
        fromOld();
        ui();
      }
    };
  // the new choices change the existing planner's options before its own handlers run (capture phase)
  document.addEventListener(
    'change',
    e => {
      const t = e.target as HTMLInputElement;
      if (!isOn() || !t.closest || !t.closest('#planCard')) return;
      if (['days', 'finish', 'day1', 'trip', 'toback'].includes(t.name) || t.id === 'day1Mi') toLegacy(prefs());
      if (['days', 'finish', 'day1'].includes(t.name) || t.id === 'day1Mi' || t.id === 'leaveDay') {
        keep();
        syncUI();
      }
    },
    true
  );
  // after the existing handlers have updated everything: keep the route if only the days, nights or times changed
  document.addEventListener('change', e => {
    const t = e.target as HTMLElement;
    if (isOn() && t.closest && t.closest('#planCard')) setTimeout(keepRoute, 0);
  });
  input('leaveNow')?.addEventListener('click', () => setTimeout(keepRoute, 0));
  // after choosing a start from the search or My location, show the start and the next question (on a phone the
  // keyboard closing can otherwise leave the panel scrolled somewhere else)
  let startTouched = 0;
  const touch = () => (startTouched = Date.now());
  input('startIn')?.addEventListener('focus', touch);
  input('locBtn')?.addEventListener('click', touch);
  const w2 = window as unknown as Record<string, unknown>,
    oldMoved = w2.startMoved as (prev: unknown) => boolean;
  w2.startMoved = (prev: unknown) => {
    const r = oldMoved(prev);
    if (isOn() && Date.now() - startTouched < 120e3)
      setTimeout(() => q('#startBlk')?.scrollIntoView({block: 'start', behavior: 'smooth'}), 350);
    return r;
  };
  input('day1Mi')?.addEventListener('input', () => {
    if (!isOn()) return;
    toLegacy(prefs());
    keep();
    syncUI();
  });
  // the switch, under Plan your trip
  (q('#planCard') as HTMLElement).insertAdjacentHTML(
    'afterend',
    `<label class="switch npswitch"><span><b>Try the new planner</b><small>A simpler way to plan, still being built. Turn off to go back.</small></span><input type="checkbox" id="npOn" role="switch"><i></i></label>`
  );
  (input('npOn') as HTMLInputElement).addEventListener('change', e => setOn((e.target as HTMLInputElement).checked));
  if (s.on) setOn(true);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
