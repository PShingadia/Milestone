/* Milestone tests: opens the real app in a headless browser at phone size, with a stand-in map and fake outside
   services (tests/fakes.js), and checks what a person would see and do.

   npm test                 run everything
   npm test -- journey      run only tests whose name contains "journey"
   npm test -- --update     re-record tests/snapshot.json after an intended change (check the diff before committing)

   Set CHROME_PATH to use an installed Chrome instead of Playwright's own browser. */
'use strict';
const path = require('path'),
  fs = require('fs');
const {chromium} = require('playwright');
const {useFakes} = require('./fakes');
const {execFileSync} = require('child_process');

/* Runs a reply through the real coach function's filter (splitRoute in supabase/functions/coach/index.ts). */
const COACH = path.resolve(__dirname, '..', 'supabase', 'functions', 'coach', 'index.ts');
const coachSplit = text =>
  JSON.parse(
    execFileSync(
      process.execPath,
      [
        '--experimental-strip-types',
        '--no-warnings',
        '--input-type=module',
        '-e',
        // a stand-in Deno (no secrets, no server) so the function's helpers load under Node
        `globalThis.Deno = {env: {get: () => undefined}}; const {splitRoute} = await import(${JSON.stringify('file://' + COACH)}); console.log(JSON.stringify(splitRoute(process.argv[1])))`,
        text
      ],
      {encoding: 'utf8'}
    )
  );

const APP = 'file://' + path.resolve(__dirname, '..', 'index.html');
const NOW = new Date('2026-12-02T08:00:00Z'); // a fixed clock, so times and forecasts never change
const SNAP = path.join(__dirname, 'snapshot.json');
const UPDATE = process.argv.includes('--update');
const ONLY = process.argv.slice(2).filter(a => !a.startsWith('--'));
const FARNBOROUGH = {label: 'Farnborough, Hampshire', lat: 51.29, lon: -0.75};

let failed = 0,
  passed = 0;
const check = (ok, what, detail) => {
  if (ok) passed++;
  else failed++;
  console.log(`  ${ok ? '✓' : '✗'} ${what}${ok || detail === undefined ? '' : '  →  ' + JSON.stringify(detail)}`);
};

/* A fresh app at phone size: fixed clock, fixed randomness, empty storage, GPS near Farnborough. */
async function openApp(browser, opts = {}) {
  const ctx = await browser.newContext({
    viewport: {width: 390, height: 844},
    geolocation: {latitude: 51.35, longitude: -0.72},
    permissions: ['geolocation']
  });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(() => {
    let s = 42;
    Math.random = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
    try {
      localStorage.clear();
    } catch (e) {}
  });
  const errors = [];
  // where.js looks for a button the real map library creates; the stand-in map doesn't, so ignore that one
  page.on('pageerror', e => {
    if (!/where\.js/.test(e.stack || '')) errors.push(e.message);
  });
  await useFakes(page, NOW, opts);
  await page.goto(APP);
  await page.waitForTimeout(1200);
  const run = async (fn, arg, wait = 300) => {
    const r = await page.evaluate(fn, arg);
    await page.waitForTimeout(wait);
    return r;
  };
  return {page, ctx, errors, run};
}

/* What the panel and plan look like right now. */
const state = page =>
  page.evaluate(() => ({
    sum: $('#planSum').textContent,
    btn: $('#goBtn').textContent.trim(),
    title: last ? $('#resTitle').textContent : null,
    route: !!last,
    stops: last ? (last.data.vias || []).filter(v => v.poi).map(v => v.name) : [],
    stayAt: last && last.data.stayAt ? last.data.stayAt.name : null,
    miles: $('#miles').value,
    sheet: window.__sheet ? window.__sheet.state : null,
    scroll: $('.side').scrollTop,
    mapmode: document.body.classList.contains('mapmode')
  }));
const shown = (page, id) =>
  page.evaluate(id => {
    const e = document.getElementById(id);
    return !!(e && e.getClientRects().length && !e.closest('[hidden]'));
  }, id);

const TESTS = [
  {
    name: 'page structure',
    async run(b) {
      const {page, errors, ctx} = await openApp(b);
      const r = await page.evaluate(() => {
        const parent = id => {
          const e = document.getElementById(id);
          return e ? (e.parentElement.closest('[id]') || {}).id : 'missing';
        };
        const ids = [...document.querySelectorAll('[id]')].map(e => e.id);
        return {
          top: ['startBlk', 'actBlk', 'distBlk', 'moreBlk'].map(id => [id, parent(id)]),
          more: ['toBlk', 'retBox', 'dirBlk', 'stayBlk', 'diffBlk', 'leaveBlk'].map(id => [id, parent(id)]),
          dupes: [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))]
        };
      });
      for (const [id, p] of r.top) check(p === 'planCard', `${id} sits directly in Plan your trip`, p);
      for (const [id, p] of r.more) check(p === 'moreBody', `${id} sits directly in More options`, p);
      check(!r.dupes.length, 'no duplicate ids on the page', r.dupes);
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'options shown for each trip type',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      await run(s => {
        pick(s);
        moreOpen(true);
      }, FARNBOROUGH);
      const blocks = [
        'distBlk',
        'toBlk',
        'retBox',
        'dirBlk',
        'stayBlk',
        'stayWhereBlk',
        'stayFind',
        'diffBlk',
        'leaveBlk'
      ];
      const expect = {
        round: 'distBlk dirBlk diffBlk leaveBlk',
        half: 'distBlk dirBlk stayBlk diffBlk leaveBlk',
        'half + overnight': 'distBlk dirBlk stayBlk diffBlk leaveBlk',
        full: 'distBlk retBox dirBlk stayBlk diffBlk leaveBlk',
        'full + overnight': 'distBlk retBox dirBlk stayBlk diffBlk leaveBlk',
        to: 'toBlk stayBlk leaveBlk',
        'to + overnight': 'toBlk stayBlk stayWhereBlk leaveBlk',
        'to + overnight + on the way': 'toBlk stayBlk stayWhereBlk stayFind leaveBlk',
        'to + back + overnight': 'toBlk stayBlk leaveBlk'
      };
      for (const [k, want] of Object.entries(expect)) {
        await run(k => {
          const t = k.split(' ')[0];
          $(`input[name=trip][value=${t}]`).click();
          $(`input[name=toback][value=${k.includes('back') ? 'back' : 'one'}]`).click();
          $(`input[name=stay][value=${k.includes('overnight') ? 'yes' : 'no'}]`).click();
          $(`input[name=stayWhere][value=${k.includes('on the way') ? 'way' : 'there'}]`).click();
          syncUI();
        }, k);
        const got = [];
        for (const id of blocks) if (await shown(page, id)) got.push(id);
        check(got.join(' ') === want, `${k}: ${want}`, got.join(' '));
      }
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'start, new start and reset',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      let s = await state(page);
      check(s.btn === 'Choose a start' && s.sum.startsWith('Set your start'), 'no start: asks for one', s);
      check(await page.evaluate(() => $('#startBlk').classList.contains('need')), 'no start: start box highlighted');
      await run(st => pick(st), FARNBOROUGH, 500);
      s = await state(page);
      check(s.btn === 'Plan my route' && s.sum.startsWith('From Farnborough'), 'start chosen: ready to plan', s);
      await run(() => {
        for (const [n, v] of [
          ['trip', 'full'],
          ['stay', 'yes'],
          ['diff', 'hard'],
          ['act', 'road']
        ])
          $(`input[name=${n}][value=${v}]`).click();
        $('#country').click();
        setMiles(34);
      });
      await run(() => plan(), null, 4500);
      check((await state(page)).route, 'planned a route');
      await run(() => pick({label: 'Lewes, East Sussex', lat: 50.873, lon: 0.009}), null, 500);
      s = await state(page);
      const opts = await page.evaluate(() =>
        [val('trip'), val('stay'), val('diff'), val('act'), $('#country').checked].join(' ')
      );
      check(opts === 'round no any hike false', 'new start: every option back to its default', opts);
      check(
        s.miles === '' && s.btn === 'Choose a distance' && !s.route,
        'new start: distance cleared, old route gone, asks for distance',
        s
      );
      await run(() => {
        setMiles(12);
        $('input[name=diff][value=hard]').click();
      });
      await run(() => pick({label: 'Lewes station', lat: 50.8705, lon: 0.0115}), null, 400);
      s = await state(page);
      check(s.miles === '12' && s.sum.includes('Challenging'), 'a move of a few hundred metres keeps options', s);
      await run(() => $('#locBtn').click(), null, 800);
      check((await state(page)).miles === '', 'My location far away also resets');
      // clearing the start with × and then choosing somewhere else is still a new start
      await run(() => {
        setMiles(12);
        moreOpen(true);
        $('input[name=trip][value=to]').click();
        setDest({lat: 50.5, lon: -3.9, name: 'Dartmoor Zoo'});
        $('input[name=stay][value=yes]').click();
      });
      const toNote = await page.evaluate(() => ({
        dist: !$('#distBlk').hidden,
        note: !$('#distToBlk').hidden && $('#distToHint').textContent
      }));
      check(
        !toNote.dist && /Set by where you’re going: Dartmoor Zoo/.test(toNote.note),
        'To a place: says the destination sets the distance, instead of the miles just vanishing',
        toNote
      );
      await run(() => $('#distToBtn').click());
      check(
        await page.evaluate(() => val('trip') === 'round' && !$('#distBlk').hidden),
        'Set my own distance switches back to a trip with miles'
      );
      await run(() => {
        $('input[name=trip][value=to]').click();
        $('#clrBtn').click();
      });
      await run(() => pick({label: 'Glasgow', lat: 55.8609, lon: -4.2514}), null, 500);
      const g = await page.evaluate(() => [val('trip'), val('stay'), DEST, $('#miles').value].join(' '));
      check(g === 'round no  ', 'clearing the start and choosing a new one resets everything too', g);
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'trip model: loads in the app and agrees with today’s numbers',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      check(
        await page.evaluate(() => typeof TripModel === 'object' && typeof TripModel.buildTrip === 'function'),
        'TripModel is on the page'
      );
      await run(s => {
        pick(s);
        $('input[name=act][value=road]').click();
        moreOpen(true);
        $('input[name=trip][value=full]').click();
        setMiles(40);
      }, FARNBOROUGH);
      await run(() => plan(), null, 4500);
      const r = await page.evaluate(() => {
        const pr = TripModel.profileOf(last.coords, last.km * 1000),
          t = TripModel.buildTrip({...TripModel.DEFAULT_PREFS, act: 'road', trip: 'full'}, pr, {
            now: Date.now(),
            ascentM: last.asc
          });
        return {model: t.movingS / 3600, app: last.hours, total: t.totalM, km: last.km};
      });
      check(Math.abs(r.model - r.app) < 0.01, 'same moving time as the app', r);
      check(Math.abs(r.total - r.km * 1000) < 1e-6, 'same total distance as the router', r);
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'new planner: setup screen',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      // what the current planner shows, to compare after switching the new one on and off again
      const visible = () =>
        page.evaluate(() =>
          [...document.querySelectorAll('#planCard [id]')]
            .filter(e => !e.closest('[hidden]') && e.offsetParent !== null)
            .map(e => e.id)
            // these depend on whether a start is set, not on the layout
            .filter(id => id !== 'clrBtn' && id !== 'startHint')
            .join(',')
        );
      await run(() => moreOpen(true));
      const before = await visible();
      check(await page.evaluate(() => !$('#npOn').checked && !document.body.classList.contains('np')), 'off by default');
      check(!(await shown(page, 'daysBlk')) && !(await shown(page, 'finishBlk')), 'the current planner looks as it did');
      await run(() => $('#npOn').click());
      const order = await page.evaluate(() =>
        [...$('#planCard .pbody').children].filter(e => e.id && !e.hidden).map(e => e.id)
      );
      check(
        order.join(',') === 'npStep,daysBlk,startBlk,actBlk,leaveBlk,tripBlk,distBlk,moreBlk,finishBlk',
        'new order: how long, start, activity, setting off, trip type, distance, more options, at the finish',
        order
      );
      check(
        await page.evaluate(() =>
          ['diffBlk', 'countryBlk', 'dirBlk'].every(id => $('#' + id).parentNode.id === 'moreBody')
        ),
        'More options holds difficulty, countryside and direction'
      );
      check(!(await shown(page, 'stayBlk')), 'the old overnight block is gone');
      // what shows for each trip type
      const look = (trip, back, days, finish) =>
        page.evaluate(
          ([trip, back, days, finish]) => {
            $(`input[name=trip][value=${trip}]`).click();
            if (trip === 'to') {
              setDest({lat: 51.45, lon: -0.6, name: 'Windsor'});
              $(`input[name=toback][value=${back ? 'back' : 'one'}]`).click();
            }
            $(`input[name=days][value="${days}"]`).click();
            $(`input[name=finish][value=${finish}]`).click();
            const sh = id => !$('#' + id).closest('[hidden]');
            return {
              finishPick: sh('finishPick'),
              day1Pick: sh('day1Pick'),
              day1Blk: sh('day1Blk'),
              next: sh('leave2Row'),
              stay: val('stay'),
              where: val('stayWhere')
            };
          },
          [trip, back, days, finish]
        );
      await run(s => pick(s), FARNBOROUGH);
      const cases = [
        // trip, back, days, finish → finish choice, Day 1 choice, next-morning time, old stay, old where
        ['round', false, 1, 'home', false, false, false, 'no', 'there'],
        ['round', false, 2, 'stay', false, true, true, 'no', 'there'],
        ['half', false, 2, 'home', false, false, true, 'yes', 'there'],
        ['full', false, 1, 'stay', true, false, true, 'no', 'there'],
        ['full', false, 2, 'home', true, true, true, 'no', 'there'],
        ['to', true, 2, 'home', false, false, true, 'yes', 'there'],
        ['to', false, 1, 'stay', true, false, true, 'no', 'there'],
        ['to', false, 2, 'home', true, true, true, 'yes', 'way'],
        ['to', false, 1, 'home', true, false, false, 'no', 'there']
      ];
      for (const [trip, back, days, finish, fp, d1, next, stay, where] of cases) {
        const r = await look(trip, back, days, finish),
          id = `${trip}${back ? ' and back' : ''}, ${days} day(s), ${finish}`;
        check(
          r.finishPick === fp && r.day1Pick === d1 && r.next === next && r.stay === stay && r.where === where,
          id,
          r
        );
      }
      // plan end to end: two days to Windsor, night on the way, Day 1 as set, a date
      await run(() => {
        $('input[name=trip][value=to]').click();
        setDest({lat: 51.45, lon: -0.6, name: 'Windsor'});
        $('input[name=toback][value=one]').click();
        $('input[name=days][value="2"]').click();
        $('input[name=finish][value=home]').click();
        $('input[name=day1][value=own]').click();
        $('#day1Mi').value = '6';
        $('#day1Mi').dispatchEvent(new Event('input', {bubbles: true}));
        $('#leaveDay').value = '2026-12-05';
        $('#leaveIn').value = '09:30';
        $('#leaveIn').dispatchEvent(new Event('change', {bubbles: true}));
      });
      const sum = await page.evaluate(() => $('#planSum').textContent);
      check(
        sum === 'Two days · From Farnborough · Hike · To Windsor',
        'the folded summary reads in the new order',
        sum
      );
      await run(() => plan(), null, 5000);
      const d = await page.evaluate(() => ({
        way: last && last.data.stayWay,
        day1: last && last.data.day1Km / KM,
        leave: last && new Date(last.data.leave).toString()
      }));
      check(d.way && Math.abs(d.day1 - 6) < 0.3, 'plans two days with the night 6 miles in', d);
      check(/Sat Dec 05 2026 09:30/.test(d.leave), 'sets off on the chosen date and time', d.leave);
      // kept for next time (the test browser clears storage on every load, so read what was saved), except the date
      const k = await page.evaluate(() => JSON.parse(localStorage.getItem('milestone-np') || '{}'));
      check(k.on && k.days === '2' && k.day1 === 'own' && k.day1Mi === '6', 'the new planner and its choices are kept', k);
      check(!('date' in k) && !JSON.stringify(k).includes('2026-12-05'), 'the date is not kept');
      // reset puts the new choices back too
      await run(() => resetOpts());
      check(
        await page.evaluate(() => val('days') === '1' && val('finish') === 'home' && val('day1') === 'auto'),
        'Reset all options: single day, home the same day'
      );
      // off again: the current planner exactly as it was
      await run(() => $('#npOn').click());
      await run(() => moreOpen(true));
      const after = await visible();
      check(after === before, 'switched off, the current planner is exactly as it was', {before, after});
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'new planner: itinerary',
    async run(b) {
      // one fresh page per trip; each plans, optionally picks the first place to stay, and reads the itinerary
      const trip = async (set, pick) => {
        const {page, errors, ctx, run} = await openApp(b);
        await run(s => {
          $('#npOn').click();
          pick(s);
        }, FARNBOROUGH);
        await run(set);
        await run(() => plan(), null, 5000);
        const read = () =>
          page.evaluate(() => {
            const t = s => (document.querySelector(s) || {}).textContent || '';
            return {
              desc: t('#itinDesc'),
              heads: [...document.querySelectorAll('#itinBody .ihead')].map(e => e.textContent),
              routes: [...document.querySelectorAll('#itinBody .iroute')].map(e => e.textContent),
              met: [...document.querySelectorAll('#itinBody .iday .imet')].map(e => e.textContent),
              list: {
                night: document.querySelectorAll('[data-stay=np-night]').length,
                final: document.querySelectorAll('[data-stay=np-final]').length
              },
              shown: {
                itin: !$('#itinSec').hidden,
                stay: !$('#staySec').hidden,
                trip: !$('#tripSec').hidden,
                step: !$('#npStep2').hidden
              },
              km: last && last.km,
              // last.km is the whole distance walked or ridden (Half way & back already doubled)
              total: last ? TripModel.miles(last.km * 1000) : null
            };
          });
        const before = await read();
        let after = null;
        if (pick) {
          await run(k => document.querySelector(`[data-stay=np-${k}]`).click(), pick, 5000);
          after = await read();
        }
        return {before, after, page, errors, ctx, run};
      };
      // days add up to the route total, as shown
      const adds = r => {
        const m = r.met.map(x => +x.split(' mi')[0]);
        return Math.abs(m.reduce((a, x) => a + x, 0) - +r.total) < 0.051;
      };

      let t = await trip(() => setMiles(10));
      check(
        t.before.shown.itin && t.before.shown.step && !t.before.shown.stay && !t.before.shown.trip,
        'the itinerary replaces Your night away and Trip summary',
        t.before.shown
      );
      check(
        t.before.desc.startsWith('Single day · no nights away') &&
          t.before.heads.join('|') === 'Day 1 · Wed 2 Dec|Getting home' &&
          t.before.routes.join('|') === 'Farnborough → back to Farnborough|No transport needed',
        'single-day loop: one day, no nights, no transport',
        t.before
      );
      check(adds(t.before), 'the day matches the route total', t.before);
      await t.run(() => document.querySelector('[data-np-bed]').click(), null, 2500);
      check(
        await t.page.evaluate(() => $('#tripBeds').closest('#itinBody') && $('#tripBeds').textContent.length > 0),
        'Find a bed near me shows its results in the itinerary'
      );
      check(!t.errors.length, 'no errors', t.errors);
      await t.ctx.close();

      t = await trip(() => {
        $('input[name=days][value="2"]').click();
        setMiles(30);
      }, 'night');
      check(
        /^Day 1.*Night 1 · Wed 2 Dec · between the days.*Day 2 · Thu 3 Dec.*Getting home$/.test(t.before.heads.join('|')) &&
          /^Farnborough → about [\d.]+ mi along$/.test(t.before.routes[0]) &&
          t.before.list.night > 0,
        'two-day loop: Day 1 ends about half way, with places to stay there',
        t.before
      );
      check(adds(t.before), 'Day 1 + Day 2 = the route total', t.before);
      check(
        /^Farnborough → .+/.test(t.after.routes[0]) &&
          !/mi along/.test(t.after.routes[0]) &&
          t.after.km > t.before.km &&
          t.after.routes.includes(t.after.routes[0].split(' → ')[1] + ' → back to Farnborough'),
        'picking a place re-routes through it: Day 1 ends there, Day 2 starts there',
        t.after
      );
      check(adds(t.after), 'and the days still add up', t.after);
      check(!t.errors.length, 'no errors', t.errors);
      await t.ctx.close();

      t = await trip(() => {
        $('input[name=act][value=road]').click();
        $('input[name=trip][value=full]').click();
        $('input[name=finish][value=stay]').click();
        setMiles(40);
      }, 'final');
      check(
        t.before.desc.startsWith('Single day · 1 night · Wed 2 Dec – Thu 3 Dec') &&
          t.before.heads.includes('Night 1 · Wed 2 Dec · at the finish') &&
          t.before.list.final > 0,
        'single day + stay at the finish: one day, one night, places near the finish',
        t.before
      );
      check(
        t.after.km === t.before.km &&
          /^From .+, from about 09:00$/.test(t.after.routes[t.after.routes.length - 1]) &&
          t.after.heads.includes('Getting home · Thu 3 Dec'),
        'picking it keeps the route; home is from there the next morning',
        t.after
      );
      check(!t.errors.length, 'no errors', t.errors);
      await t.ctx.close();

      t = await trip(() => {
        $('input[name=days][value="2"]').click();
        $('input[name=trip][value=to]').click();
        setDest({lat: 51.45, lon: -0.6, name: 'Windsor'});
        $('input[name=toback][value=one]').click();
        $('input[name=finish][value=stay]').click();
      }, 'night');
      check(
        t.after.desc.startsWith('Two days · 2 nights · Wed 2 Dec – Fri 4 Dec') &&
          t.after.routes[1] === t.after.routes[0].split(' → ')[1] + ' → Windsor',
        'two days to Windsor + stay at the finish: a night on the way, a night at Windsor, home on Friday',
        t.after
      );
      check(adds(t.after), 'the days add up', t.after);
      // changing an option flags the itinerary as out of date
      await t.run(() => $('input[name=days][value="1"]').click());
      check(
        await t.page.evaluate(() => !!$('#itinSec .stalenote')),
        'changing an option marks the itinerary out of date'
      );
      // the new planner off: the old sections come back with the next plan
      await t.run(() => $('#npOn').click());
      await t.run(() => plan(), null, 5000);
      check(
        await t.page.evaluate(() => $('#itinSec').hidden && $('#npStep2').hidden && !$('#tripSec').hidden),
        'switched off, the old sections are back'
      );
      check(!t.errors.length, 'no errors', t.errors);
      await t.ctx.close();

      // changing only the days, nights or times keeps the route on screen (no new plan)
      t = await trip(() => {
        $('input[name=act][value=road]').click();
        $('input[name=trip][value=full]').click();
        setMiles(40);
      });
      const route0 = await t.page.evaluate(() => ({km: last.km, t: last.data.t, title: $('#resTitle').textContent}));
      check(route0.title.startsWith('To ') && !route0.title.startsWith('Two days'), 'single day: no “Two days” heading', route0);
      await t.run(() => $('input[name=finish][value=stay]').click(), null, 800);
      let r = await t.page.evaluate(() => ({
        km: last.km,
        t: last.data.t,
        title: $('#resTitle').textContent,
        btn: $('#goBtn').textContent,
        stale: !!document.querySelector('.stalenote'),
        desc: $('#itinDesc').textContent
      }));
      check(
        r.km === route0.km && r.t === route0.t && !r.stale && /Let’s go/.test(r.btn) && r.desc.startsWith('Single day · 1 night'),
        'choosing to stay at the finish keeps the route and adds the night',
        r
      );
      check(!r.title.startsWith('Two days'), 'a single day with a night at the finish is not called two days', r.title);
      await t.run(() => $('input[name=days][value="2"]').click(), null, 800);
      r = await t.page.evaluate(() => ({km: last.km, t: last.data.t, title: $('#resTitle').textContent, desc: $('#itinDesc').textContent}));
      check(
        r.km === route0.km && r.t === route0.t && r.title.startsWith('Two days: ') && r.desc.startsWith('Two days · 2 nights'),
        'making it two days keeps the route; the heading and itinerary follow',
        r
      );
      await t.run(() => {
        $('#leaveIn').value = '07:15';
        $('#leaveIn').dispatchEvent(new Event('change', {bubbles: true}));
      }, null, 800);
      r = await t.page.evaluate(() => ({t: last.data.t, sets: $('#itinBody .itime').textContent}));
      check(r.t === route0.t && /^Sets off 07:15/.test(r.sets), 'a new setting-off time keeps the route too', r);
      await t.run(() => {
        setMiles(30);
        $('#miles').dispatchEvent(new Event('change', {bubbles: true}));
      }, null, 800);
      check(
        await t.page.evaluate(() => !!document.querySelector('.stalenote') && /Re-plan/.test($('#goBtn').textContent)),
        'a new distance does need a new route: it says so'
      );
      check(!t.errors.length, 'no errors', t.errors);
      await t.ctx.close();

      t = await trip(() => {
        $('input[name=days][value="2"]').click();
        $('input[name=trip][value=half]').click();
        setMiles(24);
      }, 'night');
      check(
        /^Farnborough → .+/.test(t.after.routes[0]) &&
          t.after.routes[1] === t.after.routes[0].split(' → ')[1] + ' → back to Farnborough',
        'two-day half way & back: the turnaround is the place you stay',
        t.after
      );
      check(adds(t.after), 'the days add up', t.after);
      check(!t.errors.length, 'no errors', t.errors);
      await t.ctx.close();
    }
  },
  {
    name: 'new planner: My location is named by its town',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      await run(() => {
        $('#npOn').click();
        $('#locBtn').click();
      }, null, 1500);
      await run(() => setMiles(8), null, 300);
      check(
        (await page.evaluate(() => $('#wxPlace').textContent)) === 'near Farnborough',
        'the weather says where: near Farnborough, not “where you start”'
      );
      await run(() => plan(), null, 5000);
      const r = await page.evaluate(() => $('#itinBody .iroute').textContent);
      check(r === 'Farnborough → back to Farnborough', 'the itinerary names it too', r);
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'start search',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      check(!(await page.evaluate(() => !!$('#mPanel #startIn'))), 'no search box on the map');
      check(await page.evaluate(() => !!$('#planCard #startIn')), 'search box is in Plan your trip');
      await page.click('#startIn');
      await page.keyboard.type('Lew', {delay: 60});
      await page.waitForTimeout(1500);
      const n = await page.evaluate(() => document.querySelectorAll('#sugg button[data-i]').length);
      check(n > 0, 'suggestions appear as you type', n);
      await run(() => $('#sugg button[data-i]').click(), null, 800);
      const s = await state(page);
      check(s.sum.startsWith('From Lewes'), 'picking a suggestion sets the start', s.sum);
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'overnight journey: stops, stay, panel',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      await run(s => {
        pick(s);
        setMiles(20);
        moreOpen(true);
        $('input[name=trip][value=half]').click();
        $('input[name=stay][value=yes]').click();
      }, FARNBOROUGH);
      await run(() => plan(), null, 5000);
      let s = await state(page);
      check(s.title === 'Two days: Half way & back', 'plans a two-day half way & back', s.title);
      check(await shown(page, 'staySec'), 'Your night away appears');
      await run(
        () => {
          window.__sheet.to('full');
          $('.side').scrollTop = 900;
        },
        null,
        400
      );
      await run(
        () => {
          setRadio('poi', 'both');
          poiRefresh();
        },
        null,
        3000
      );
      s = await state(page);
      check(
        s.sheet === 'full' && s.scroll === 900 && !s.mapmode,
        'choosing Pubs/Cafés leaves the panel where it was',
        s
      );
      await run(
        () => {
          const d = last.data;
          poiApply({
            ...d,
            preStops: {c: d.c, km: d.km, asc: d.asc, vias: d.vias || []},
            vias: (d.vias || []).concat([
              {name: 'The Exchequer', lat: d.c[30][0], lon: d.c[30][1], poi: true, type: 'pub'}
            ])
          });
          poiFocus();
        },
        null,
        1500
      );
      s = await state(page);
      check(s.sheet === 'full' && s.scroll === 900, 'adding a stop leaves the panel where it was', s);
      await run(() => $('#staySec [data-stay]').click(), null, 9000);
      s = await state(page);
      check(s.stayAt === 'Fox Inn', 'Stay here sets the stay', s.stayAt);
      check(s.stops.includes('The Exchequer'), 'the pub stop survives picking a stay', s.stops);
      check(
        await page.evaluate(() => /tonight/.test($('#stayCard').textContent)),
        'Your night away shows the stay tonight'
      );
      await run(() => {
        window.__sheet.to('full');
        $('.side').scrollTop = 700;
        mapMode(true);
      });
      await run(() => mapMode(false));
      await run(() => window.__sheet.to('full'), null, 500);
      s = await state(page);
      check(s.scroll === 700, 'back from the map, the panel returns to your place', s.scroll);
      await run(() => toggleSave());
      await run(() => {
        $('input[name=trip][value=round]').click();
        syncUI();
      });
      await run(() => $('#savedList [data-open]').click(), null, 1500);
      check((await state(page)).btn === 'Let’s go', 'opening a saved route is ready to go (no false re-plan)');
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 're-plan button and reset',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      await run(s => {
        pick(s);
        setMiles(20);
      }, FARNBOROUGH);
      await run(() => plan(), null, 4000);
      await run(() => {
        $('input[name=trip][value=full]').click();
        $('input[name=stay][value=yes]').click();
      });
      check((await state(page)).btn === 'Re-plan with new options', 'changing options asks to re-plan');
      await run(
        () => {
          const d = last.data;
          poiApply({
            ...d,
            vias: (d.vias || []).concat([
              {name: 'The Exchequer', lat: d.c[40][0], lon: d.c[40][1], poi: true, type: 'pub', on: true}
            ])
          });
        },
        null,
        1500
      );
      check((await state(page)).btn === 'Re-plan with new options', 'adding a stop still asks to re-plan');
      await run(() => $('#goBtn').click(), null, 6000);
      let s = await state(page);
      check(
        /^Two days: To /.test(s.title) && (await shown(page, 'staySec')),
        're-planned as a two-day trip with Your night away',
        s.title
      );
      check(await page.evaluate(() => !!$('#tripCard #resetBtn')), 'Reset all options is in the trip summary');
      await run(() => $('#resetBtn').click(), null, 800);
      s = await state(page);
      check(
        !s.route && s.miles === '' && s.btn === 'Choose a distance' && s.sum.startsWith('From Farnborough'),
        'Reset clears options, distance and route, keeps the start',
        s
      );
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'late finish offer',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      await run(s => {
        pick(s);
        setMiles(15);
        $('#leaveIn').value = '17:00';
        syncUI();
      }, FARNBOROUGH);
      await run(() => moreOpen(true));
      await run(() => {
        $('input[name=trip][value=half]').click();
      });
      await run(() => plan(), null, 4500);
      check(await page.evaluate(() => !!$('#tripStay')), 'a trip finishing late offers to make it overnight');
      const km = await page.evaluate(() => last.data.km);
      await run(() => $('#tripStay').click(), null, 3000);
      const s = await state(page);
      check(
        /^Two days/.test(s.title) && (await page.evaluate(() => last.data.km)) === km,
        'Make it overnight keeps the same route',
        s.title
      );
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'to a place: a night on the way',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      await run(() => {
        pick({label: 'Glasgow', lat: 55.8609, lon: -4.2514});
        moreOpen(true);
        $('input[name=trip][value=to]').click();
        setDest({lat: 55.9533, lon: -3.1883, name: 'Edinburgh'});
        $('input[name=toback][value=one]').click();
        $('input[name=stay][value=yes]').click();
        syncUI();
      });
      check(await shown(page, 'stayWhereBlk'), 'asks where you stay: at Edinburgh or on the way');
      check(!(await shown(page, 'stayFind')), 'no Day 1 finder while staying at the destination');
      await run(() => $('input[name=stayWhere][value=way]').click());
      check(await shown(page, 'stayFind'), 'the Day 1 distance appears for a night on the way');
      check(!(await page.evaluate(() => !!$('#stayGo'))), 'and no second place-to-stay finder in More options');
      const mi = +(await page.evaluate(() => $('#stayMi').value));
      check(mi >= 20 && mi <= 30, 'Day 1 starts at about half the way', mi);
      await run(() => plan(), null, 5000);
      const p0 = await page.evaluate(() => ({
        planned: !!last,
        day1: last && last.data.day1Km / KM,
        night: $('#stayCard').textContent,
        trip: $('#tripCard').textContent
      }));
      check(p0.planned, 'it plans straight away, before a place to stay is chosen');
      check(Math.abs(p0.day1 - mi) < 1, 'Day 1 ends at the Day 1 distance', [p0.day1, mi]);
      check(
        /Day 1.*Glasgow to about [\d.]+ mi along.*Tonight.*Pick a place to stay below.*Day 2.*On to Edinburgh/.test(p0.night),
        'Your night away shows Day 1, tonight (to choose) and Day 2',
        p0.night.slice(0, 220)
      );
      check(/End of Day 1/.test(p0.trip), 'the trip summary marks the end of Day 1', p0.trip.slice(0, 200));
      await run(() => $('#stayCard [data-stay]').click(), null, 5000);
      const chosen = await page.evaluate(() => ({dest: DEST && DEST.name, stop: STAYWAY && STAYWAY.name}));
      check(chosen.dest === 'Edinburgh' && !!chosen.stop, 'picking a place keeps Edinburgh as the destination', chosen);
      const r = await page.evaluate(() => ({
        title: $('#resTitle').textContent,
        day1: last.data.day1Km,
        km: last.data.km,
        trip: $('#tripCard').textContent.replace(/\s+/g, ' ')
      }));
      check(r.title === 'Two days: To Edinburgh', 'plans two days to Edinburgh', r.title);
      check(r.day1 > 0 && r.day1 < r.km * 0.8, 'Day 1 ends at the stop, part way', [r.day1, r.km]);
      check(
        r.trip.includes(chosen.stop) && /Day 2/.test(r.trip) && /Edinburgh/.test(r.trip),
        'trip summary: Day 1 to the stop, Day 2 on to Edinburgh',
        r.trip.slice(0, 200)
      );
      check(
        await page.evaluate(
          () => /Tonight/.test($('#stayCard .splan').textContent) && !!$('#stayCard .stayyours')
        ),
        'Your night away shows the stop as tonight'
      );
      await run(() => $('input[name=stay][value=no]').click());
      const st = await page.evaluate(() => ({
        n: document.querySelectorAll('.stalenote').length,
        btn: $('#goBtn').textContent
      }));
      check(st.n === 3 && /Re-plan/.test(st.btn), 'changing an option flags the route on screen as out of date', st);
      await run(() => $('input[name=stay][value=yes]').click());
      check(
        await page.evaluate(() => !document.querySelector('.stalenote')),
        'and the flag goes when the options match again'
      );
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'to a place: changing destination and a too-long Day 1',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      await run(() => {
        pick({label: 'Glasgow', lat: 55.8609, lon: -4.2514});
        moreOpen(true);
        $('input[name=trip][value=to]').click();
        $('input[name=stay][value=yes]').click();
        setDest({lat: 56.462, lon: -2.9707, name: 'Dundee'});
      });
      await run(() => setDest({lat: 55.9533, lon: -3.1883, name: 'Edinburgh'}));
      const r = await page.evaluate(() => ({
        lbl: $('#stayThereLbl').textContent,
        nested: !!$('#stayThereLbl span'),
        mi: +$('#stayMi').value,
        hint: $('#stayMiHint').textContent
      }));
      check(r.lbl === 'At Edinburgh', 'the button follows the new destination', r.lbl);
      const h1 = await page.evaluate(() => $('#stayHint').textContent);
      await run(() => $('input[name=stayWhere][value=way]').click());
      const h2 = await page.evaluate(() => $('#stayHint').textContent);
      await run(() => $('input[name=stayWhere][value=there]').click());
      check(
        /^Stay at Edinburgh/.test(h1) && /^Stop for the night on the way, then carry on to Edinburgh/.test(h2),
        'the explanation under the choice changes with it',
        [h1, h2]
      );
      check(
        await page.evaluate(() => {
          const a = $('#stayWhereBlk'),
            h = $('#stayHint');
          return !!(a.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING);
        }),
        'the explanation sits under the choice'
      );
      check(!r.nested, 'the button is one label like the others');
      check(
        r.mi >= 22 && r.mi <= 30 && /half way is about/.test(r.hint),
        'Day 1 miles follow the new destination and say they are half way',
        r
      );
      await run(() => plan(), null, 5000);
      check(await page.evaluate(() => !!$('#tripWay')), 'a Day 1 far too long to walk offers to stop on the way');
      await run(() => $('#tripWay').click(), null, 400);
      check(
        (await page.evaluate(() => val('stayWhere') === 'way')) && (await shown(page, 'stayFind')),
        'Stop on the way opens the Day 1 finder'
      );
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'Ask Claude: overnight trips',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      // stand-ins: Claude's reply goes through the real coach function's filter (supabase/functions/coach),
      // and place names resolve to fixed points
      await run(() => {
        const at = {
          glasgow: {lat: 55.8609, lon: -4.2514, label: 'Glasgow'},
          edinburgh: {lat: 55.9533, lon: -3.1883, label: 'Edinburgh'}
        };
        geocode = async q => at[q.split(',')[0].trim().toLowerCase()];
        placeSearch = async q => [at[q.split(',')[0].trim().toLowerCase()]];
        AI.client = {
          auth: {getSession: async () => ({data: {session: {user: {email: 'test@example.com'}}}})},
          functions: {invoke: async () => ({data: {...window.NEXT_REPLY, used: 1}})}
        };
      });
      const ask = async (text, reply, wait = 3000) => {
        const out = coachSplit(reply);
        await page.evaluate(r => (window.NEXT_REPLY = r), out);
        await run(t => aiSend(t), text, wait);
        return out;
      };
      const r1 = await ask(
        'Walk from Glasgow to Edinburgh over two days, stopping after about 25 miles, off at half eight on day 2',
        'Planning two days with the night about 25 miles in; pick where to stay in Your night away.<plan>{"fresh":true,"start":{"use":"query","query":"Glasgow"},"activity":"hike","trip":"to","destination":{"name":"Edinburgh","query":"Edinburgh"},"stay":true,"stay_where":"way","day1_miles":25,"leave2":"8:30","hotel":"made up"}</plan>',
        7000
      );
      check(
        r1.plan.stay === true &&
          r1.plan.stay_where === 'way' &&
          r1.plan.day1_miles === 25 &&
          r1.plan.leave2 === '08:30',
        'the coach function passes the overnight settings through',
        r1.plan
      );
      check(!('hotel' in r1.plan), 'and drops anything it doesn’t know');
      const a = await page.evaluate(() => ({
        way: STAYWAYON(),
        mi: $('#stayMi').value,
        leave2: $('#leave2In').value,
        planned: !!last,
        found: document.querySelectorAll('#stayCard [data-stay]').length,
        said: $('#aiOut').textContent
      }));
      check(
        a.way && a.mi === '25' && a.leave2 === '08:30',
        'the app sets a night on the way, Day 1 25 miles, Day 2 at 08:30',
        a
      );
      check(a.planned && a.found > 0, 'it plans both days and lists places to stay where Day 1 ends', a);
      check(/Pick where to stay at the end of Day 1 in Your night away/.test(a.said), 'and says where to pick one', a.said);
      await run(() => $('#stayCard [data-stay]').click(), null, 5000);
      const st = await page.evaluate(() => ({s: aiState(), sum: routeSummary()}));
      const n = st.s.last_route && st.s.last_route.overnight;
      check(
        st.s.settings.stay && st.s.settings.stay_where === 'way' && st.s.settings.destination === 'Edinburgh',
        'Claude is told the overnight settings',
        st.s.settings
      );
      check(
        n && n.day1.miles > 0 && n.day2.miles > 0 && n.day2.leave === '08:30' && !!n.place_to_stay,
        'and both days of the planned route',
        n
      );
      check(
        /Night at .+\. Day 1 is [\d.]+ miles, Day 2 is [\d.]+ miles\./.test(st.sum),
        'the spoken summary covers both days',
        st.sum
      );
      await ask(
        'Plan a 6 mile walk from Glasgow',
        'Planning a 6 mile loop.<plan>{"fresh":true,"start":{"use":"query","query":"Glasgow"},"miles":6}</plan>',
        5000
      );
      const f = await page.evaluate(() => ({
        stay: val('stay'),
        where: val('stayWhere'),
        way: STAYWAY,
        leave2: $('#leave2In').value,
        trip: val('trip')
      }));
      check(
        f.stay === 'no' && f.where === 'there' && !f.way && f.leave2 === '09:00' && f.trip === 'round',
        'a new request starts as a day trip again',
        f
      );
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'two-day trips: Day 1 and Day 2 everywhere',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      await run(s => {
        pick(s);
        setMiles(20);
        moreOpen(true);
        $('input[name=trip][value=half]').click();
        $('input[name=stay][value=yes]').click();
        $('#leaveIn').value = '10:00';
        $('#leave2In').value = '10:30';
        syncUI();
      }, FARNBOROUGH);
      check(await shown(page, 'leave2Row'), 'Day 2 setting-off time is offered');
      await run(() => plan(), null, 6000);
      const r = await page.evaluate(() => ({
        sub: $('#resSub').textContent,
        wx2: ($('#wxDay2') || {}).textContent || '',
        ck: $('#checkSec').textContent.replace(/\s+/g, ' '),
        places: Object.keys(WX).length,
        trip: $('#tripCard').textContent
      }));
      check(/Day 1 about .*Day 2 about/.test(r.sub), 'Your route gives each day’s time', r.sub);
      check(
        /Day 2 · Thursday from 10:30 · the turnaround/.test(r.wx2),
        'Weather card has a Day 2 line for where you sleep',
        r.wx2
      );
      check(r.places >= 2, 'Day 2 weather is fetched for where you sleep, not the start', r.places);
      check(
        /Day 1 · Wednesday from 10:00/.test(r.ck) && /Day 2 · Thursday from 10:30/.test(r.ck),
        'Before you go has Day 1 and Day 2 weather',
        r.ck.slice(0, 160)
      );
      check(/You’d finish about/.test(r.ck), 'Before you go says when Day 2 finishes, against sunset');
      check(
        /Day 2 · Thursday from 10:30/.test(r.trip),
        'trip summary’s Day 2 uses the Day 2 time',
        r.trip.slice(0, 160)
      );
      await run(() => goSheet(), null, 300);
      check(
        await page.evaluate(
          () => !!document.querySelector('[data-gopick=day1]') && !!document.querySelector('[data-gopick=day2]')
        ),
        'Let’s go offers Day 1 and Day 2 GPX files'
      );
      const g = await page.evaluate(() => {
        const n = x => (x.match(/<trkpt/g) || []).length;
        return {all: n(gpxData().x), d1: n(gpxData(1).x), d2: n(gpxData(2).x)};
      });
      check(g.d1 > 0 && g.d2 > 0 && Math.abs(g.d1 + g.d2 - g.all) <= 1, 'Day 1 and Day 2 GPX files split the route', g);
      await run(() => $('#goOv') && ($('#goOv').hidden = true));
      await run(() => {
        $('input[name=trip][value=full]').click();
        syncUI();
      });
      check(
        (await page.evaluate(() => $('#leave2Lbl').textContent)) === 'Heading home from',
        'full distance: Day 2 time is when you head home'
      );
      await run(() => plan(), null, 6000);
      const f = await page.evaluate(() => ({sub: $('#resSub').textContent, home: $('#homeSec').textContent}));
      check(/Day 1 about/.test(f.sub) && !/Day 2 about/.test(f.sub), 'full distance: only Day 1 is walked', f.sub);
      check(
        /When I head home \(Thu ~10:30\)/.test(f.home),
        'Getting home looks at trains when you head home on Day 2',
        (f.home.match(/When I[^)]*\)/) || [''])[0]
      );
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'places to stay when map data is busy',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b, {overpassBusy: true});
      await run(s => {
        pick(s);
        moreOpen(true);
        $('input[name=trip][value=to]').click();
        setDest({lat: 51.45, lon: -0.6, name: 'Windsor'});
        $('input[name=stay][value=yes]').click();
        $('input[name=stayWhere][value=way]').click();
      }, FARNBOROUGH);
      await run(() => plan(), null, 12000);
      const t = await page.evaluate(() => $('#stayCard').textContent);
      check(/Backup stay/.test(t), 'falls back to the backup search', t.slice(0, 100));
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'places to stay when map data is busy and the backup finds nothing',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b, {overpassBusy: true, photonEmpty: true});
      await run(s => {
        pick(s);
        moreOpen(true);
        $('input[name=trip][value=to]').click();
        setDest({lat: 51.45, lon: -0.6, name: 'Windsor'});
        $('input[name=stay][value=yes]').click();
      }, FARNBOROUGH);
      await run(() => plan(), null, 12000);
      const t = await page.evaluate(() => $('#stayCard').textContent);
      check(
        /No places to stay on the map near/.test(t) && !/busy/.test(t),
        'says nothing was found, not that the service is busy',
        t.slice(0, 160)
      );
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'a place to stay at the destination keeps the destination',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      await run(s => {
        pick(s);
        moreOpen(true);
        $('input[name=trip][value=to]').click();
        setDest({lat: 51.45, lon: -0.6, name: 'Windsor'});
        $('input[name=stay][value=yes]').click();
      }, FARNBOROUGH);
      await run(() => plan(), null, 4500);
      await run(() => $('#stayCard [data-stay]').click(), null, 4500);
      const r = await page.evaluate(() => ({
        dest: DEST.name,
        stay: DEST.stay && DEST.stay.name,
        title: $('#resTitle').textContent,
        to: $('#toIn').value,
        night: $('#stayCard .splan').textContent
      }));
      check(
        r.dest === 'Windsor' && r.to === 'Windsor' && /Windsor/.test(r.title) && !!r.stay,
        'the trip is still to Windsor, with the stay as tonight',
        r
      );
      check(new RegExp('Tonight.*' + r.stay).test(r.night), 'Your night away shows it as tonight', r.night);
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'places to stay when map data is slow',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b, {overpassSlow: 30000});
      await run(s => {
        pick(s);
        setMiles(30);
        moreOpen(true);
        $('input[name=trip][value=full]').click();
        $('input[name=stay][value=yes]').click();
      }, FARNBOROUGH);
      await run(() => plan(), null, 3000);
      await run(
        () => {
          setRadio('poi', 'pubs');
          poiRefresh();
        },
        null,
        7000
      );
      const t1 = await page.evaluate(() => $('#stayCard').textContent + ' | ' + $('#poiNote').textContent);
      check(/Still looking/.test(t1), 'after a few seconds the spinners say the service is slow', t1.slice(0, 160));
      await page.waitForTimeout(8000);
      const t2 = await page.evaluate(() => $('#stayCard').textContent);
      check(/Backup stay/.test(t2), 'places to stay appear from the backup within about 20 seconds', t2.slice(0, 120));
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'snapshot of planned trips',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      const IDS = [
        'planSum',
        'resTitle',
        'resSub',
        'stats',
        'chips',
        'poiSec',
        'staySec',
        'tripSec',
        'homeSec',
        'checkSec',
        'wxSec',
        'stayCard',
        'tripBeds'
      ];
      const snap = {};
      const take = async name =>
        (snap[name] = await page.evaluate(IDS => {
          const o = {};
          for (const id of IDS) {
            const e = document.getElementById(id);
            o[id] = !e
              ? '[missing]'
              : e.hidden || e.closest('[hidden]')
                ? '[hidden]'
                : e.textContent.replace(/\s+/g, ' ').trim();
          }
          return o;
        }, IDS));
      await run(() => setStart({lat: 51.29, lon: -0.75}, 'Farnborough'), null, 600);
      await run(() => $('input[name=trip][value=round]').click());
      await run(() => plan(), null, 3500);
      await take('round');
      await run(() => $('#poiOpen') && $('#poiOpen').click(), null, 2500);
      await take('round + pubs');
      await run(() => {
        $('input[name=trip][value=half]').click();
        setMiles(20);
      });
      await run(() => plan(), null, 3500);
      await take('half');
      await run(() => $('input[name=stay][value=yes]').click());
      await run(() => plan(), null, 4000);
      await take('half + overnight');
      await run(() => $('#staySec [data-stay]') && $('#staySec [data-stay]').click(), null, 6000);
      await take('half + overnight + stay picked');
      await run(() => {
        $('input[name=stay][value=no]').click();
        $('input[name=trip][value=full]').click();
      });
      await run(() => plan(), null, 4500);
      await take('full');
      await run(() => $('input[name=stay][value=yes]').click());
      await run(() => plan(), null, 4500);
      await take('full + overnight');
      await run(() => {
        $('input[name=stay][value=no]').click();
        $('input[name=trip][value=to]').click();
        setDest({lat: 51.45, lon: -0.6, name: 'Windsor'});
        $('input[name=toback][value=back]').click();
      });
      await run(() => plan(), null, 4500);
      await take('to Windsor and back');
      await run(() => $('input[name=toback][value=one]').click());
      await run(() => plan(), null, 4500);
      await take('to Windsor one way');
      await run(() => {
        moreOpen(true);
        $('input[name=stay][value=yes]').click();
        $('input[name=stayWhere][value=way]').click();
      });
      await run(() => plan(), null, 4500);
      await take('to: night on the way, place not chosen');
      await run(() => $('#stayCard [data-stay]').click(), null, 4500);
      await take('to: overnight at a stay');
      await run(() => $('#bedNear').click(), null, 3000);
      await take('find a bed near me');
      await run(() => {
        $('input[name=stay][value=no]').click();
        $('input[name=act][value=road]').click();
        $('input[name=trip][value=full]').click();
        setMiles(100);
      });
      await run(() => plan(), null, 4500);
      await take('100 mile ride');
      check(!errors.length, 'no errors', errors);
      if (UPDATE || !fs.existsSync(SNAP)) {
        fs.writeFileSync(SNAP, JSON.stringify(snap, null, 1) + '\n');
        console.log('  • snapshot recorded in tests/snapshot.json');
      } else {
        const old = JSON.parse(fs.readFileSync(SNAP, 'utf8'));
        for (const k of Object.keys(old))
          for (const id of IDS) {
            const a = (old[k] || {})[id] ?? '[not in the snapshot]',
              n = (snap[k] || {})[id] ?? '[not taken]';
            if (a !== n) {
              let i = 0;
              while (i < Math.min(a.length, n.length) && a[i] === n[i]) i++;
              check(false, `${k} · #${id} unchanged`, {
                was: '…' + a.slice(Math.max(0, i - 30), i + 70),
                now: '…' + n.slice(Math.max(0, i - 30), i + 70)
              });
            }
          }
        check(true, `all ${Object.keys(old).length} trips match the snapshot (or differences listed above)`);
      }
      await ctx.close();
    }
  }
];

(async () => {
  const browser = await chromium.launch(
    process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH, args: ['--no-sandbox']} : {}
  );
  const t0 = Date.now();
  for (const t of TESTS) {
    if (ONLY.length && !ONLY.some(o => t.name.includes(o))) continue;
    console.log('\n' + t.name);
    try {
      await t.run(browser);
    } catch (e) {
      check(false, 'test ran to the end', e.message.split('\n')[0]);
    }
  }
  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed · ${Math.round((Date.now() - t0) / 1000)} s`);
  process.exit(failed ? 1 : 0);
})();
