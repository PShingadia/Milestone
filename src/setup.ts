/* Plan your trip (step 1 of 3): the choices, and what follows from them.

   The page (index.html) asks three things, then everything else is folded under More choices:
     Start             search, My location
     Walk or ride      Hike / Road bike / Trail bike
     How far           total for the whole trip (To a place: set by the destination)
     More choices      folded; its closed line says what's chosen, e.g. "Round · 1 day · leaving now"
       Trip type       Round / Half way & back / Full distance / To a place (+ where to, getting home)
       How long        Single day / Two days (two days: where Day 1 ends)
       Setting off     date and time; setting off next morning, when there's a night
       At the finish   Home the same day / Stay at the finish (only when the route ends away from the start)
       Difficulty, countryside, direction

   This module reads those choices (prefs), keeps the new ones on the phone, shows only what applies (ui), tells the
   planner in plan.js which nights it routes itself (overnightPlanned, nightOnWay), and keeps the route on screen when
   only the days, nights or times change (keepRoute). */

import {DEFAULT_PREFS, endsAtStart, fromLegacy, M_PER_MILE, nights, staysAtFinish, type Activity, type TripPrefs, type TripType} from './trip';

const q = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const input = (id: string) => q<HTMLInputElement>('#' + id);

/* ---------------------------------------------------------------- the choices */

/* The choices on the screen as trip preferences (leave is filled in at planning time). */
export function prefs(): TripPrefs {
  const mi = +(input('day1Mi')?.value || 0),
    own = val('day1') === 'own' && mi > 0;
  return {
    act: (val('act') || 'hike') as Activity,
    trip: (val('trip') || 'round') as TripType,
    back: val('toback') === 'back',
    days: val('days') === '2' ? 2 : 1,
    finishStay: val('finish') === 'stay',
    day1: own ? mi * M_PER_MILE : 'auto',
    leave: null,
    nextLeave: input('leave2In')?.value || '09:00',
    returnTo: null
  };
}

/* the setting-off date, if one is chosen ('' for today): used by leaveDate() in stops.js */
export const leaveDay = (): string => input('leaveDay')?.value || '';

/* The nights plan.js routes itself: a two-day Half way & back (the night at the turnaround) or To a place (at the
   destination, or on the way for one way). Round and Full distance nights and nights at the finish are added by the
   itinerary after planning. */
export const overnightPlanned = (): boolean => {
  const p = prefs();
  return p.days === 2 && (p.trip === 'half' || p.trip === 'to');
};
export const nightOnWay = (): boolean => {
  const p = prefs();
  return p.days === 2 && p.trip === 'to' && !p.back;
};

/* Sets choices (Ask Claude, a saved route): only the ones given. */
export function setChoices(c: {days?: 1 | 2; finishStay?: boolean; day1Mi?: number | null; nextLeave?: string}): void {
  if (c.days) setRadio('days', String(c.days));
  if (c.finishStay != null) setRadio('finish', c.finishStay ? 'stay' : 'home');
  if (c.day1Mi !== undefined) {
    setRadio('day1', c.day1Mi ? 'own' : 'auto');
    (input('day1Mi') as HTMLInputElement).value = c.day1Mi ? String(c.day1Mi) : '';
    STAYWAY = null; // a different Day 1 means a different place to stop
  }
  if (c.nextLeave) (input('leave2In') as HTMLInputElement).value = c.nextLeave;
  keep();
}

/* The choices a route was planned with. Routes saved before this version carry the old overnight option instead,
   which converts with the same meaning (fromLegacy). */
export function fromRoute(d: {trip: string; back?: boolean; act?: string; stay?: boolean; stayWay?: boolean; leave2?: string}): TripPrefs {
  return {
    ...DEFAULT_PREFS,
    ...fromLegacy({
      trip: d.trip,
      toback: d.back ? 'back' : 'one',
      stay: !!d.stay,
      stayWhere: d.stayWay ? 'way' : 'there',
      act: d.act,
      leave2: d.leave2
    })
  };
}

/* ---------------------------------------------------------------- kept on the phone */

const KEY = 'milestone-np';
interface Saved {
  days: '1' | '2';
  finish: 'home' | 'stay';
  day1: 'auto' | 'own';
  day1Mi: string;
}
function keep(): void {
  const s: Saved = {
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
/* The choices from last time; on the first run after the update, converted from the old overnight option. (The
   setting-off date is never kept, so an old date is never reused.) */
function restore(): void {
  let s: Partial<Saved> = {};
  try {
    s = JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {
    s = {};
  }
  if (!s.days) {
    let old: Record<string, string> = {};
    try {
      old = JSON.parse(localStorage.getItem('milestone') || '{}');
    } catch {
      old = {};
    }
    const p = fromLegacy(old);
    s = {days: p.days === 2 ? '2' : '1', finish: p.finishStay ? 'stay' : 'home', day1: 'auto', day1Mi: ''};
  }
  setRadio('days', s.days || '1');
  setRadio('finish', s.finish || 'home');
  setRadio('day1', s.day1 || 'auto');
  (input('day1Mi') as HTMLInputElement).value = s.day1Mi || '';
}

/* ---------------------------------------------------------------- showing what applies */

const TRIP_NAME: Record<TripType, string> = {round: 'Round', half: 'Half way & back', full: 'Full distance', to: 'To a place'};
const ACT_LABEL: Record<Activity, string> = {hike: 'Hike', road: 'Road bike', trail: 'Trail bike'};
const show = (id: string, on: boolean) => {
  const e = q('#' + id);
  if (e) e.hidden = !on;
};
const text = (id: string, t: string) => {
  const e = q('#' + id);
  if (e) e.textContent = t;
};

/* Shows and words the choices that apply, and the two one-line summaries; called by summary() in js/form.js after every
   change. */
export function ui(): void {
  keep();
  const p = prefs(),
    two = p.days === 2,
    ends = endsAtStart(p),
    half = p.trip === 'half',
    there = p.trip === 'to' && p.back,
    dest = DEST ? DEST.name : 'your destination';
  // How long, and where Day 1 ends (fixed for Half way & back and There and back)
  // the distance is chosen above, so say what two days makes of it (To a place says so under its distance)
  const mi = Number(input('miles')?.value) || 0,
    perDay = two && p.trip !== 'to' && mi ? ` ${mi} mi is about ${Math.round(mi / 2)} a day.` : '';
  text('daysHint', two ? 'Walk or ride over two days, with a night in between.' + perDay : 'One day of walking or riding.');
  show('day1Blk', two);
  show('day1Pick', !half && !there);
  show('day1Own', !half && !there && val('day1') === 'own');
  text(
    'day1Hint',
    half
      ? 'You stay at the turnaround and come back on Day 2.'
      : there
        ? `You stay at ${dest} and come back on Day 2.`
        : val('day1') === 'own'
          ? 'Day 1 ends about this far along. After planning, you choose where to stay there.'
          : 'Day 1 ends about half way by time, so a hilly start makes it shorter. After planning, you choose where to stay there.'
  );
  // At the finish: a choice only when the route ends away from the start
  show('finishPick', !ends);
  text(
    'finishHint',
    ends
      ? 'You finish back at the start, so there’s no journey home to plan.'
      : p.finishStay
        ? 'Stay near the finish and head home the next morning. After planning, you choose where.'
        : 'Trains, buses and taxis home from the finish are shown after planning.'
  );
  show('leave2Row', nights(p) > 0);
  text('distToHint', roughly(p));
  text('distLbl', two ? 'How far (both days)' : 'How far');
  // More choices' closed line: what's chosen there, so nothing applies unseen
  const diff: Record<string, string> = {easy: 'Easy', mod: 'Moderate', hard: 'Challenging'},
    dirs: Record<string, string> = {0: 'Head north', 90: 'Head east', 180: 'Head south', 270: 'Head west'},
    leaveAt = input('leaveIn')?.value,
    leaveDay = input('leaveDay')?.value,
    now = new Date(),
    today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
    dayTxt = leaveDay && leaveDay !== today ? new Date(leaveDay + 'T12:00').toLocaleDateString('en-GB', {weekday: 'short', day: 'numeric', month: 'short'}) + ' ' : '';
  text(
    'moreSum',
    [
      p.trip === 'to' ? 'To ' + (DEST ? DEST.name : 'a place') + (p.back ? ' and back' : '') : TRIP_NAME[p.trip],
      two ? '2 days' : '1 day',
      leaveAt || dayTxt ? 'leaving ' + dayTxt + (leaveAt || '') : 'leaving now',
      staysAtFinish(p) ? 'stay at the finish' : '',
      diff[val('diff')] || '',
      (input('country') as HTMLInputElement).checked ? 'Countryside' : '',
      dirs[val('dir')] || ''
    ]
      .filter(Boolean)
      .join(' · ')
  );
  // the folded card's summary, in the order of the card
  const TO = p.trip === 'to',
    from = (input('startIn')?.value || 'pinned start').split(',')[0],
    miles = input('miles')?.value;
  text(
    'planSum',
    [
      start ? 'From ' + from : 'Set your start',
      ACT_LABEL[p.act],
      TO ? 'To ' + (DEST ? DEST.name : 'a place') + (p.back ? ' and back' : '') : TRIP_NAME[p.trip],
      TO ? '' : miles ? miles + ' mi' : 'Distance not set',
      two ? 'Two days' : 'Single day',
      staysAtFinish(p) ? 'Stay at the finish' : ''
    ]
      .filter(Boolean)
      .join(' · ')
  );
}

/* To a place: roughly how far it is, before planning. Paths and roads are about a quarter longer than a straight
   line; the scenic way can be up to a third longer again. The planned route gives the real figure. */
export const ROAD = 1.25,
  SCENIC = 1.33;
function roughly(p: TripPrefs): string {
  if (!start && !DEST) return 'Choose your start and where you’re going to see roughly how far it is.';
  if (!start) return 'Choose your start to see roughly how far it is.';
  if (!DEST) return 'Choose where you’re going to see roughly how far it is.';
  const from = (input('startIn')?.value || '').split(',')[0],
    each = (hav(start, DEST) * ROAD) / 1.609344,
    scenic = val('tostyle') === 'scenic',
    whole = each * (p.back ? 2 : 1),
    r = (x: number) => (x < 20 ? Math.round(x) : Math.round(x / 5) * 5),
    range = (x: number) => (scenic ? `${r(x)}–${r(x * SCENIC)}` : String(r(x)));
  let t = `${/my location|pinned/i.test(from) || !from ? 'From here' : from} to ${DEST.name} is about ${range(each)} miles`;
  if (p.back) t += ` each way, ${range(whole)} there and back`;
  if (p.days === 2) t += `: about ${range(whole / 2)} a day over two days`;
  return t + '. You’ll get the exact distance when you plan.';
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

/* the route on screen: `last`, a top-level let in js/core.js set by plan() in js/plan.js (not a property of
   window, so reached by name) */
declare let last: {data: Shown} | null;
/* the route on screen, as plan() in plan.js stores it (only what's used here) */
interface Shown {
  shape?: string;
  np?: {days: number; day1: unknown} | null;
  night?: unknown;
  stayAt?: unknown;
  preNight?: Shown;
  vias?: Array<{name: string; night?: boolean}>;
  km: number;
  [k: string]: unknown;
}

/* Redraws the route on screen with the new days, nights and times, if nothing that shapes the route has changed.
   A change that takes away a chosen place to stay (back to a single day, or a different Day 1):
   - Round and Full distance: the route goes back to how it was before the place was chosen (it was only detoured
     through it), and you choose again near the new end of Day 1;
   - Half way & back, To a place and back: the place is where the route turns, so that needs a new plan, and the
     Re-plan button says so. */
export function keepRoute(): boolean {
  const d = last && last.data;
  if (!d || PLANNING || d.shape !== shapeSig() || optSig() === d.sig) return false;
  const p = prefs(),
    throughNight = !!(d.night || d.stayAt),
    sameDay1 = !!d.np && d.np.days === 2 && JSON.stringify(d.np.day1) === JSON.stringify(p.day1);
  let base: Shown = d;
  if (throughNight && !(p.days === 2 && sameDay1)) {
    // only a detour through the place can be undone, and only if no stops were added after it
    const pre = d.night ? d.preNight : undefined,
      names = (v?: Shown['vias']) => (v || []).filter(x => !x.night).map(x => x.name).join('|');
    if (!pre || names(pre.vias) !== names(d.vias)) return false;
    base = {...pre, night: null, preNight: undefined};
    statusMsg('Day 1 changed, so choose where to stay again near the new end of Day 1.');
  }
  const nd: Shown = {
    ...base,
    np: p,
    stay: nights(p) > 0,
    stayWay: STAYWAYON(),
    leave2: input('leave2In')?.value || '09:00',
    leave: +leaveDate(),
    sig: optSig()
  };
  if (p.days === 1) nd.night = null;
  if (!staysAtFinish(p)) nd.finStay = null;
  render(nd, false, true);
  return true;
}

/* ---------------------------------------------------------------- start-up */

/* A later day with no time chosen would quietly plan for 9:00, so the time box shows 9:00 to change. */
function laterDayTime(): void {
  const day = input('leaveDay') as HTMLInputElement,
    time = input('leaveIn') as HTMLInputElement,
    now = new Date(),
    today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (day.value > today && !time.value) time.value = '09:00';
}

function init(): void {
  restore();
  (input('leaveDay') as HTMLInputElement).min = new Date().toISOString().slice(0, 10);
  // the new choices: keep them, redraw the card, and keep the route if only days, nights or times changed
  document.addEventListener('change', e => {
    const t = e.target as HTMLElement;
    if (!t.closest || !t.closest('#planCard')) return;
    if (STAYWAY && ['days', 'day1'].includes((t as HTMLInputElement).name)) STAYWAY = null;
    if (t.id === 'leaveDay') laterDayTime();
    syncUI();
    setTimeout(keepRoute, 0);
  });
  input('day1Mi')?.addEventListener('input', () => {
    STAYWAY = null;
    syncUI();
  });
  input('leaveNow')?.addEventListener('click', () => setTimeout(keepRoute, 0));
  // after choosing a start from the search or My location, show the start and the next question (on a phone the
  // keyboard closing can otherwise leave the panel scrolled somewhere else)
  let startTouched = 0;
  const touch = () => (startTouched = Date.now());
  input('startIn')?.addEventListener('focus', touch);
  input('locBtn')?.addEventListener('click', touch);
  const w = window as unknown as Record<string, unknown>,
    oldMoved = w.startMoved as (prev: unknown) => boolean;
  w.startMoved = (prev: unknown) => {
    const r = oldMoved(prev);
    if (Date.now() - startTouched < 120e3)
      setTimeout(() => q('#startBlk')?.scrollIntoView({block: 'start', behavior: 'smooth'}), 350);
    return r;
  };
  syncUI();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
