/* Tests for the trip model (src/trip.ts): days, nights, getting home, the Day 1 split, dates and distances.
   Pure logic, no browser. Run: npm run test:model (UK time zone, so dates and clock changes are checked as in use). */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../src/trip.ts';

const MI = T.M_PER_MILE;
/* a straight route due north from Farnborough, n points, total metres, with heights from fn(fraction) */
function line(totalM, n = 201, height = () => 100) {
  const c = [];
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1);
    c.push([51.29 + (totalM * f) / 111195, -0.75, height == null ? null : height(f)]);
  }
  return c;
}
const prefs = o => ({...T.DEFAULT_PREFS, ...o});
// Wednesday 2 December 2026, 08:00 in London (GMT)
const NOW = new Date(2026, 11, 2, 8, 0).getTime();
const hhmm = t => new Date(t).toTimeString().slice(0, 5);
const ymd = t => new Date(t).toDateString();

test('trip shape: where the route ends, and when a night at the finish is possible', () => {
  for (const [trip, back, ends] of [
    ['round', false, true],
    ['half', false, true],
    ['to', true, true],
    ['full', false, false],
    ['to', false, false]
  ]) {
    assert.equal(T.endsAtStart({trip, back}), ends, `${trip} back=${back}`);
    assert.equal(T.canStayAtFinish({trip, back}), !ends);
  }
});

test('nights: days − 1, plus a night at the finish only where it applies', () => {
  assert.equal(T.nights(prefs({trip: 'full', days: 1})), 0);
  assert.equal(T.nights(prefs({trip: 'full', days: 1, finishStay: true})), 1);
  assert.equal(T.nights(prefs({trip: 'full', days: 2})), 1);
  assert.equal(T.nights(prefs({trip: 'full', days: 2, finishStay: true})), 2);
  // a leftover finish stay on a trip that ends at the start counts for nothing
  assert.equal(T.nights(prefs({trip: 'round', days: 1, finishStay: true})), 0);
  assert.equal(T.nights(prefs({trip: 'half', days: 2, finishStay: true})), 1);
});

test('profile: distances are scaled to the router total, and only one source is used', () => {
  const pr = T.profileOf(line(16000), 16500);
  assert.equal(pr.at[pr.at.length - 1], 16500);
  assert.equal(pr.total, 16500);
  assert.ok(pr.at.every((x, i) => !i || x >= pr.at[i - 1]), 'distances only increase');
  assert.ok(pr.hasEle);
  const noEle = T.profileOf(line(10000, 50, null));
  assert.equal(noEle.hasEle, false);
  assert.equal(T.ascentBetween(noEle, 0, noEle.total), null, 'missing heights are unknown, not zero');
});

test('split: single day is the whole route; two days split by time, or as you set it', () => {
  const flat = T.profileOf(line(40000));
  assert.equal(T.splitAt(prefs({days: 1}), flat), flat.total);
  const auto = T.splitAt(prefs({days: 2}), flat);
  assert.ok(Math.abs(auto - 20000) < 300, `flat route splits about half way (${auto})`);
  // a climb in the first half: the time-based split comes earlier than half the distance
  const hilly = T.profileOf(line(40000, 401, f => (f < 0.5 ? 1500 * f * 2 : 1500)));
  const h = T.splitAt(prefs({days: 2}), hilly);
  assert.ok(h < 18000, `hilly first half gives a shorter Day 1 (${h})`);
  assert.equal(T.splitAt(prefs({days: 2, day1: 12000}), flat), 12000);
  assert.equal(T.splitAt(prefs({days: 2, day1: 999999}), flat), flat.total * 0.95, 'kept inside the route');
  assert.equal(T.splitAt(prefs({days: 2, day1: 1}), flat), flat.total * 0.05);
  assert.equal(T.splitAt(prefs({days: 2, trip: 'half'}), flat, 21000), 21000, 'Half way & back turns round');
});

test('A01 single day, home the same day: one day, no nights, no transport when it ends at the start', () => {
  const t = T.buildTrip(prefs({trip: 'round'}), T.profileOf(line(16093)), {now: NOW});
  assert.equal(t.days.length, 1);
  assert.equal(t.nights.length, 0);
  assert.equal(t.home.needed, false);
  assert.equal(t.calendarDays, 1);
  assert.equal(t.home.leaves, t.days[0].arrives);
});

test('A02 single day + stay at the finish: one activity day, one night, home the next morning', () => {
  const t = T.buildTrip(prefs({trip: 'full', act: 'road', finishStay: true, nextLeave: '09:30'}), T.profileOf(line(73800)), {now: NOW});
  assert.equal(t.days.length, 1, 'never two activity days');
  assert.deepEqual(t.nights.map(n => n.kind), ['finish']);
  assert.equal(t.home.from, 'stay');
  assert.equal(t.home.needed, true);
  assert.equal(hhmm(t.home.leaves), '09:30');
  assert.equal(ymd(t.home.leaves), ymd(new Date(2026, 11, 3)));
  assert.equal(t.calendarDays, 2);
});

test('A03 two days, home the same day: two days that join, one night between, home after Day 2', () => {
  const pr = T.profileOf(line(80000), 80467);
  const t = T.buildTrip(prefs({trip: 'to', days: 2}), pr, {now: NOW});
  assert.equal(t.days.length, 2);
  assert.deepEqual(t.nights.map(n => n.kind), ['between']);
  assert.equal(t.days[0].toM, t.days[1].fromM, 'Day 2 starts where Day 1 ends');
  assert.equal(t.days[0].distM + t.days[1].distM, t.totalM, 'days add up to the total exactly');
  assert.equal(t.totalM, 80467);
  assert.equal(hhmm(t.days[1].departs), '09:00');
  assert.equal(ymd(t.days[1].departs), ymd(new Date(2026, 11, 3)));
  assert.equal(t.home.leaves, t.days[1].arrives);
  assert.equal(t.calendarDays, 2);
});

test('A04 two days + stay at the finish: two days, two nights, home the morning after Day 2', () => {
  const t = T.buildTrip(prefs({trip: 'full', days: 2, finishStay: true}), T.profileOf(line(80000)), {now: NOW});
  assert.equal(t.days.length, 2);
  assert.deepEqual(t.nights.map(n => n.kind), ['between', 'finish']);
  assert.equal(ymd(t.home.leaves), ymd(new Date(2026, 11, 4)));
  assert.equal(t.calendarDays, 3);
});

test('two-day loops and there-and-back trips come home without transport', () => {
  for (const p of [prefs({trip: 'round', days: 2}), prefs({trip: 'half', days: 2}), prefs({trip: 'to', back: true, days: 2})]) {
    const t = T.buildTrip(p, T.profileOf(line(50000)), {now: NOW, turnM: 25000});
    assert.equal(t.home.needed, false, p.trip);
    assert.equal(t.nights.length, 1);
  }
  // ...unless home is somewhere else
  const t = T.buildTrip(prefs({trip: 'round', returnTo: {lat: 51.5, lon: -0.1}}), T.profileOf(line(10000)), {now: NOW});
  assert.equal(t.home.needed, true);
});

test('A05 long single day: flagged, with two days offered; a two-day split of it is fine', () => {
  const pr = T.profileOf(line(48.3 * MI));
  const one = T.buildTrip(prefs({act: 'hike', trip: 'full'}), pr, {now: NOW});
  assert.equal(one.days[0].tooLong, true);
  assert.equal(one.advice, 'try-two-days');
  const two = T.buildTrip(prefs({act: 'hike', trip: 'full', days: 2}), pr, {now: NOW});
  assert.equal(two.advice, 'ok');
  const lopsided = T.buildTrip(prefs({act: 'hike', trip: 'full', days: 2, day1: 45 * MI}), pr, {now: NOW});
  assert.equal(lopsided.advice, 'day-too-long');
});

test('A06 missing climbing stays unknown, and the router figure is used when given', () => {
  const pr = T.profileOf(line(45.9 * MI, 100, null));
  const t = T.buildTrip(prefs({act: 'trail', trip: 'full'}), pr, {now: NOW});
  assert.equal(t.ascentM, null);
  assert.equal(t.days[0].ascentM, null);
  const r = T.buildTrip(prefs({act: 'trail', trip: 'full'}), pr, {now: NOW, ascentM: 640});
  assert.equal(r.days[0].ascentM, 640);
  // two days without heights: each day unknown, the total still the router's
  const r2 = T.buildTrip(prefs({act: 'trail', trip: 'full', days: 2}), pr, {now: NOW, ascentM: 640});
  assert.deepEqual(r2.days.map(d => d.ascentM), [null, null]);
  assert.equal(r2.ascentM, 640);
  // with heights, the router figure is shared between the days in proportion
  const hp = T.profileOf(line(40000, 401, f => 100 + 300 * f));
  const r3 = T.buildTrip(prefs({act: 'trail', trip: 'full', days: 2}), hp, {now: NOW, ascentM: 600});
  assert.ok(Math.abs(r3.days[0].ascentM + r3.days[1].ascentM - 600) < 1e-6);
});

test('times: moving time is the app rule (km/speed + ascent/climb), departures and arrivals follow', () => {
  assert.equal(T.movingSeconds('hike', 4800, 0), 3600);
  assert.equal(T.movingSeconds('hike', 0, 600), 3600);
  assert.equal(T.movingSeconds('road', 24000, null), 3600);
  const leave = new Date(2026, 11, 2, 9, 25).getTime();
  const t = T.buildTrip(prefs({trip: 'full', act: 'road', leave}), T.profileOf(line(126000)), {now: NOW, ascentM: 0});
  assert.equal(hhmm(t.days[0].departs), '09:25');
  assert.equal(hhmm(t.days[0].arrives), '14:40', '5h 15m moving from 09:25');
  // setting off in the past means now
  const p = T.buildTrip(prefs({leave: NOW - 3600e3}), T.profileOf(line(5000)), {now: NOW});
  assert.equal(p.days[0].departs, NOW);
});

test('dates: Day 2 keeps its clock time across the clocks going forward, and late finishes', () => {
  // Saturday 27 March 2027; clocks go forward early on Sunday 28 March
  const sat = new Date(2027, 2, 27, 8, 0).getTime();
  const t = T.buildTrip(prefs({trip: 'to', days: 2, leave: sat}), T.profileOf(line(40000)), {now: sat});
  assert.equal(hhmm(t.days[1].departs), '09:00');
  assert.equal(ymd(t.days[1].departs), ymd(new Date(2027, 2, 28)));
  // a single day that runs past midnight: the night at the finish is still followed by the next morning's date
  const late = new Date(2026, 11, 2, 18, 0).getTime();
  const l = T.buildTrip(prefs({trip: 'full', finishStay: true, leave: late}), T.profileOf(line(40000)), {now: NOW});
  assert.ok(ymd(l.days[0].arrives) === ymd(new Date(2026, 11, 3)), 'arrives after midnight');
  assert.equal(ymd(l.home.leaves), ymd(new Date(2026, 11, 3)), 'home the next morning, not the day after');
});

test('miles: one rounding rule, and Day 1 + Day 2 always add up to the total shown', () => {
  assert.equal(T.miles(T.M_PER_MILE * 45.85), '45.9');
  for (let i = 0; i < 2000; i++) {
    const tot = 1000 + Math.random() * 200000,
      d1 = Math.random() * tot;
    const [a, b, c] = T.splitMiles(d1, tot);
    assert.equal((Math.round(+a * 10) + Math.round(+b * 10)) / 10, +c, `${a} + ${b} = ${c}`);
  }
  assert.equal(T.hm(3600 * 5.25), '5h 15m');
});

test('what is missing before planning, in order', () => {
  assert.deepEqual(T.missing(prefs({trip: 'round'}), {start: false, miles: null, destination: false}), {
    start: true,
    miles: true,
    destination: false
  });
  assert.deepEqual(T.missing(prefs({trip: 'to'}), {start: true, miles: null, destination: false}), {
    start: false,
    miles: false,
    destination: true
  });
});

test('older saved options keep their meaning in the new model', () => {
  const c = o => {
    const p = T.fromLegacy(o);
    return [p.trip, p.days, p.finishStay].join(' ');
  };
  assert.equal(c({trip: 'half', stay: 'yes'}), 'half 2 false');
  assert.equal(c({trip: 'to', toback: 'back', stay: 'yes'}), 'to 2 false');
  assert.equal(c({trip: 'to', toback: 'one', stay: 'yes', stayWhere: 'way'}), 'to 2 false');
  assert.equal(c({trip: 'to', toback: 'one', stay: 'yes', stayWhere: 'there'}), 'to 1 true');
  assert.equal(c({trip: 'full', stay: 'yes'}), 'full 1 true');
  assert.equal(c({trip: 'round', stay: 'yes'}), 'round 1 false');
  assert.equal(c({trip: 'full', stay: 'no'}), 'full 1 false');
  assert.equal(c({}), 'round 1 false');
  assert.equal(T.fromLegacy({trip: 'to', stay: 'yes', stayWhere: 'way', stayMi: 25, stayMiOwn: true}).day1, 25 * MI);
  assert.equal(T.fromLegacy({trip: 'to', stay: 'yes', stayWhere: 'way', stayMi: 25}).day1, 'auto', 'a suggested Day 1 stays automatic');
  assert.equal(T.fromLegacy({leave2: '8:30'}).nextLeave, '08:30');
  assert.equal(T.fromLegacy({act: 'road'}).act, 'road');
});

test('every combination builds a sensible trip (4 trip types × 3 activities × 1–2 days × home/stay)', () => {
  for (const trip of ['round', 'half', 'full', 'to'])
    for (const back of trip === 'to' ? [false, true] : [false])
      for (const act of ['hike', 'road', 'trail'])
        for (const days of [1, 2])
          for (const finishStay of [false, true]) {
            const p = prefs({trip, back, act, days, finishStay}),
              t = T.buildTrip(p, T.profileOf(line(act === 'hike' ? 30000 : 90000)), {now: NOW, turnM: undefined}),
              id = JSON.stringify({trip, back, act, days, finishStay});
            assert.equal(t.days.length, days, id);
            assert.equal(t.nights.length, T.nights(p), id);
            assert.equal(t.nights.some(n => n.kind === 'finish'), finishStay && T.canStayAtFinish(p), id);
            assert.equal(t.home.needed, !T.endsAtStart(p), id);
            assert.ok(Math.abs(t.days.reduce((s, d) => s + d.distM, 0) - t.totalM) < 1e-6, id);
            assert.ok(t.days.every((d, i) => !i || d.departs > t.days[i - 1].arrives), id + ' days in order');
            assert.ok(t.home.leaves >= t.days[t.days.length - 1].arrives, id + ' home after the last day');
            assert.equal(t.calendarDays, days + (finishStay && T.canStayAtFinish(p) ? 1 : 0), id);
          }
});
