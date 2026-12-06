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
  await page.addInitScript(tips => {
    let s = 42;
    Math.random = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
    try {
      localStorage.clear();
      // one-time tips count as seen, so they don't sit over the map, unless a test is about them
      if (!tips) localStorage.setItem('milestone-tips', JSON.stringify({tools: 1, sheet: 1, activity: 1}));
    } catch (e) {}
    // choose({days, trip, back, dest, finish, act, miles}): makes choices in Plan your trip, as tapping them would
    window.choose = o => {
      const tap = (n, v) => document.querySelector(`input[name=${n}][value="${v}"]`).click();
      // all but activity and miles sit under More choices, which a person opens first
      if (o.trip || o.dest || o.back != null || o.days || o.finish) moreOpen(true);
      if (o.act) tap('act', o.act);
      if (o.trip) tap('trip', o.trip);
      if (o.dest) setDest(o.dest);
      if (o.back != null) tap('toback', o.back ? 'back' : 'one');
      if (o.days) tap('days', o.days);
      if (o.finish) tap('finish', o.finish);
      if (o.miles) setMiles(o.miles);
    };
  }, !!opts.tips);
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

/* For the battery tests: a 10-mile round route from Farnborough, and stand-ins that count what costs battery
   (GPS, keeping the screen on, panel redraws), switch the screen off and on (__vis) and walk the route (__walk). */
async function batterySetup(run) {
  await run(() => setStart({lat: 51.29, lon: -0.75}, 'Farnborough'), null, 600);
  await run(() => {
    choose({trip: 'round', miles: 10});
    plan();
  }, null, 3500);
  // stand-ins that count what costs battery: GPS, keeping the screen on, map moves and panel redraws
  await run(() => {
    const B = (window.__bat = {watch: 0, clear: 0, wakeOn: 0, wakeOff: 0, draws: 0, fix: null});
    window.__moves0 = __mapMoves;
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        watchPosition: ok => {
          B.watch++;
          B.fix = ok;
          return 7;
        },
        clearWatch: () => B.clear++,
        getCurrentPosition: () => {}
      }
    });
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        request: async () => {
          B.wakeOn++;
          return {release: () => B.wakeOff++, addEventListener() {}};
        }
      }
    });
    const rt = renderTrip;
    renderTrip = () => {
      B.draws++;
      return rt();
    };
    window.__hidden = false;
    Object.defineProperty(document, 'hidden', {configurable: true, get: () => window.__hidden});
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (window.__hidden ? 'hidden' : 'visible')
    });
    // walking the route: a GPS fix every 5 metres, about what a phone gives at walking pace
    const steps = [];
    for (let i = 1; i < last.coords.length && steps.length < 400; i++) {
      const [a, b] = [last.coords[i - 1], last.coords[i]],
        n = Math.max(1, Math.round(hav({lat: a[0], lon: a[1]}, {lat: b[0], lon: b[1]}) / 0.005));
      for (let k = 0; k < n; k++) steps.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    window.__walk = (from, n) =>
      steps.slice(from, from + n).forEach((c, i) =>
        B.fix({coords: {latitude: c[0], longitude: c[1], altitude: null, accuracy: 5}, timestamp: Date.now() + (from + i) * 4000})
      );
    window.__vis = hidden => {
      window.__hidden = hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    };
  });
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
    name: 'opens clean, with one-time tips',
    async run(b) {
      const {page, errors, ctx} = await openApp(b, {tips: true});
      await page.waitForTimeout(600);
      const tip = () => page.evaluate(() => (!$('#tipBar') || $('#tipBar').hidden ? null : $('#tipBar').dataset.tip));
      const r = await page.evaluate(() => ({
        sheet: window.__sheet ? window.__sheet.state : null,
        tools: $('#mPanel').classList.contains('shut') && $('#mToggle').getAttribute('aria-expanded') === 'false'
      }));
      check(r.sheet === 'peek' && r.tools, 'the panel starts lowered and the map buttons tucked away', r);
      check((await tip()) === 'tools', 'the first tip says where the map buttons went', await tip());
      const clear = await page.evaluate(() => {
        const t = $('#tipBar').getBoundingClientRect(),
          m = $('#mToggle').getBoundingClientRect();
        return t.right <= m.left || t.top >= m.bottom;
      });
      check(clear, 'the tip doesn’t cover the tools button');
      await page.click('#tipBar [data-tip-ok]');
      check((await tip()) === 'sheet', 'Got it moves on to the next tip', await tip());
      await page.click('#tipBar [data-tip-ok]');
      check((await tip()) === null, 'then the map is clear', await tip());
      await page.click('#vAct');
      await page.waitForTimeout(200);
      check((await tip()) === 'activity', 'Activity has its own tip', await tip());
      const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('milestone-tips')));
      check(kept.tools && kept.sheet && !kept.activity, 'seen tips are remembered on the phone', kept);
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'page structure',
    async run(b) {
      const {page, errors, ctx} = await openApp(b);
      const r = await page.evaluate(() => {
        const ids = [...document.querySelectorAll('[id]')].map(e => e.id),
          kids = sel => [...$(sel).children].filter(e => e.id).map(e => e.id).join(' ');
        return {
          card: kids('#planCard .pbody'),
          more: kids('#moreBody'),
          gone: ['stayBlk', 'staySec', 'stayCard', 'stayWhereBlk', 'stayMi', 'npOn', 'stayHomeSec'].filter(id =>
            document.getElementById(id)
          ),
          dupes: [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))]
        };
      });
      check(
        r.card === 'npStep startBlk actBlk distBlk moreBlk',
        'Plan your trip asks three things: start, walk or ride, how far; then More choices',
        r.card
      );
      check(
        r.more === 'tripBlk toBlk retBox daysBlk leaveBlk finishBlk diffBlk countryBlk dirBlk',
        'More choices holds trip type, where to, getting home, how long, setting off, at the finish, difficulty, countryside and direction',
        r.more
      );
      check(!r.gone.length, 'the old overnight controls and sections are gone', r.gone);
      check(!r.dupes.length, 'no duplicate ids on the page', r.dupes);
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'what shows for each choice',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      await run(s => pick(s), FARNBOROUGH);
      // trip, back, days, finish → finish choice, Day 1 choice, next-morning time, the night plan.js routes itself,
      // a night on the way
      const cases = [
        ['round', false, 1, 'home', false, false, false, false, false],
        ['round', false, 2, 'stay', false, true, true, false, false],
        ['half', false, 2, 'home', false, false, true, true, false],
        ['full', false, 1, 'stay', true, false, true, false, false],
        ['full', false, 2, 'home', true, true, true, false, false],
        ['to', true, 2, 'home', false, false, true, true, false],
        ['to', false, 1, 'stay', true, false, true, false, false],
        ['to', false, 2, 'home', true, true, true, true, true],
        ['to', false, 1, 'home', true, false, false, false, false]
      ];
      for (const [trip, back, days, finish, fp, d1, next, routed, way] of cases) {
        const r = await page.evaluate(
          ([trip, back, days, finish]) => {
            choose({trip, back, days, finish, dest: trip === 'to' ? {lat: 51.45, lon: -0.6, name: 'Windsor'} : null});
            const sh = id => !$('#' + id).closest('[hidden]');
            return {
              finishPick: sh('finishPick'),
              day1Pick: sh('day1Pick'),
              next: sh('leave2Row'),
              routed: Planner.overnightPlanned(),
              way: STAYWAYON(),
              dist: sh('distBlk'),
              distTo: sh('distToBlk'),
              ret: sh('retBox'),
              to: sh('toBlk')
            };
          },
          [trip, back, days, finish]
        );
        check(
          r.finishPick === fp &&
            r.day1Pick === d1 &&
            r.next === next &&
            r.routed === routed &&
            r.way === way &&
            r.dist === (trip !== 'to') &&
            r.distTo === (trip === 'to') &&
            r.ret === (trip === 'full') &&
            r.to === (trip === 'to'),
          `${trip}${back ? ' and back' : ''}, ${days === 2 ? 'two days' : 'single day'}, ${finish}`,
          r
        );
      }
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'two days says the miles a day',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      await run(() => {
        choose({trip: 'round', days: 2, miles: 40});
        syncUI();
      });
      const h = await page.evaluate(() => $('#daysHint').textContent);
      check(/40 mi is about 20 a day/.test(h), 'Two days under a 40 mile Round: about 20 a day', h);
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'start, new start and reset',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      let s = await state(page);
      check(s.btn === 'Choose a start' && /Set your start/.test(s.sum), 'no start: asks for one', s);
      check(await page.evaluate(() => $('#startBlk').classList.contains('need')), 'no start: start box highlighted');
      await run(st => pick(st), FARNBOROUGH, 500);
      s = await state(page);
      check(s.btn === 'Plan my route' && s.sum.startsWith('From Farnborough'), 'start chosen: ready to plan', s);
      await run(() => {
        choose({trip: 'full', days: 2, finish: 'stay', act: 'road', miles: 34});
        $('input[name=diff][value=hard]').click();
        $('#country').click();
      });
      await run(() => plan(), null, 4500);
      check((await state(page)).route, 'planned a route');
      await run(() => pick({label: 'Lewes, East Sussex', lat: 50.873, lon: 0.009}), null, 500);
      s = await state(page);
      const opts = await page.evaluate(() =>
        [val('trip'), val('days'), val('finish'), val('diff'), val('act'), $('#country').checked].join(' ')
      );
      check(opts === 'round 1 home any hike false', 'new start: every choice back to its default', opts);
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
      check(
        s.miles === '12' && (await page.evaluate(() => $('#moreSum').textContent)).includes('Challenging'),
        'a move of a few hundred metres keeps the choices',
        s
      );
      await run(() => $('#locBtn').click(), null, 800);
      check((await state(page)).miles === '', 'My location far away also resets');
      await run(() => {
        setMiles(12);
        choose({trip: 'to', dest: {lat: 50.5, lon: -3.9, name: 'Dartmoor Zoo'}, days: 2});
      });
      const toNote = await page.evaluate(() => ({
        dist: !$('#distBlk').hidden,
        note: !$('#distToBlk').closest('[hidden]') && $('#distToHint').textContent
      }));
      check(
        !toNote.dist && /^From here to Dartmoor Zoo is about \d+ miles: about \d+ a day over two days\./.test(toNote.note),
        'To a place: shows roughly how far it is (and per day over two days) instead of the miles',
        toNote
      );
      await run(() => {
        choose({days: 1, back: true});
        setRadio('tostyle', 'scenic');
        syncUI();
      });
      const sc = await page.evaluate(() => $('#distToHint').textContent);
      check(/about \d+–\d+ miles each way, \d+–\d+ there and back/.test(sc), 'scenic, there and back: a range each way and in all', sc);
      // the rough distance follows the start and destination as soon as both are in place
      const hint = () => page.evaluate(() => $('#distToHint').textContent);
      await page.evaluate(() => {
        $('#toIn').value = 'Ply';
        $('#toIn').dispatchEvent(new Event('input'));
      });
      const noDest = await hint();
      await run(() => setDest({lat: 50.37, lon: -4.14, name: 'Plymouth'}));
      const toPly = await hint();
      await run(() => setStart({lat: 50.55, lon: -3.5}, 'Newton Abbot'), null, 100);
      const fromNA = await hint();
      check(
        /^Choose where you’re going/.test(noDest) && /to Plymouth is about/.test(toPly) && /^Newton Abbot to Plymouth is about/.test(fromNA),
        'the rough distance updates as soon as the start or destination changes',
        [noDest, toPly, fromNA]
      );
      await run(() => {
        choose({trip: 'to'});
        $('#clrBtn').click();
      });
      await run(() => pick({label: 'Glasgow', lat: 55.8609, lon: -4.2514}), null, 500);
      const g = await page.evaluate(() => [val('trip'), val('days'), DEST, $('#miles').value].join(' '));
      check(g === 'round 1  ', 'clearing the start and choosing a new one resets everything too', g);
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
      const lewes = await page.evaluate(() => [...document.querySelectorAll('#sugg b')].filter(x => x.textContent === 'Lewes').length);
      check(lewes === 1, 'a town the map holds twice is listed once', lewes);
      await run(() => $('#sugg button[data-i]').click(), null, 800);
      const s = await state(page);
      check(s.sum.includes('From Lewes'), 'picking a suggestion sets the start', s.sum);
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'battery: Follow me records every fix but redraws little; nothing runs while the screen is hidden',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      await batterySetup(run);
      const idle = await page.evaluate(() => ({
        gps: __bat.watch,
        loops: document.getAnimations().filter(a => a.playState === 'running' && a.effect.getComputedTiming().iterations === Infinity).length
      }));
      check(idle.gps === 0 && idle.loops === 0, 'at rest: no GPS and no endless animations', idle);
      await run(() => {
        setGo('going');
        if (followId == null) follow();
      }, null, 600);
      const on = await page.evaluate(() => ({...__bat, fix: undefined, blur: getComputedStyle($('#dock')).backdropFilter}));
      check(on.watch === 1 && on.wakeOn === 1, 'Follow me: one GPS watch, screen kept on', on);
      check(on.blur === 'none', 'Follow me: no frosted glass over the moving map', on.blur);
      await run(() => __walk(0, 60));
      const w = await page.evaluate(() => ({setView: __mapMoves - __moves0, draws: __bat.draws, pts: OUT.pts.length, bar: !!$('#tripCard .tprog')}));
      check(w.pts >= 30, 'every fix is recorded (300 m walked)', w.pts);
      check(w.setView === 1, '300 m walked moves the map once, not 60 times', w.setView);
      check(w.draws <= 2 && w.bar, 'the trip panel redraws at most every 5 seconds, and shows your progress', w);
      // the radar loop playing (stand-in frames), then the screen goes off
      await run(() => {
        RADAR.frames = [{time: 1}, {time: 2}, {time: 3}];
        RADAR.layers = RADAR.frames.map(() => ({setOpacity() {}}));
        radarToggle();
      });
      await run(() => __vis(true), null, 200);
      const hid = await page.evaluate(
        () =>
          new Promise(done => {
            const before = {setView: __mapMoves, draws: __bat.draws, pts: OUT.pts.length};
            let changes = 0;
            const mo = new MutationObserver(m => (changes += m.length));
            mo.observe(document.body, {subtree: true, childList: true, attributes: true, characterData: true});
            __walk(60, 40);
            setTimeout(() => {
              mo.disconnect();
              done({
                changes,
                moves: __mapMoves - before.setView,
                draws: __bat.draws - before.draws,
                recorded: OUT.pts.length - before.pts,
                radar: !!RADAR.timer
              });
            }, 1500);
          })
      );
      check(hid.recorded > 0, 'screen off: fixes are still recorded', hid);
      check(!hid.changes && !hid.moves && !hid.draws, 'screen off: no map moves, redraws or page changes', hid);
      check(!hid.radar, 'screen off: the rain radar loop pauses', hid);
      await run(() => __vis(false), null, 300);
      const back = await page.evaluate(() => ({draws: __bat.draws, radar: !!RADAR.timer}));
      check(back.draws === w.draws + 1 && back.radar, 'screen back on: one redraw, and the radar plays again', back);
      await run(() => {
        radarStop();
        follow();
      });
      const off = await page.evaluate(() => ({clear: __bat.clear, wakeOff: __bat.wakeOff, following: document.body.classList.contains('following'), id: followId}));
      check(off.clear === 1 && off.wakeOff === 1 && !off.following && off.id == null, 'Stop: GPS off, screen allowed to sleep', off);
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'battery: Pocket mode is black and still, keeps recording, and brings the map back with a tap',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      await batterySetup(run);
      await run(() => {
        setGo('going');
        if (followId == null) follow();
      }, null, 800);
      await run(() => __walk(0, 20));
      const btn = await page.evaluate(() => getComputedStyle($('#mapPocket')).display);
      check(btn === 'flex', 'while following on the map, the Pocket mode button shows', btn);
      await page.click('#mapPocket');
      await page.waitForTimeout(200);
      const on = await page.evaluate(() => {
        const p = $('#pocket'),
          st = getComputedStyle(p);
        return {
          shown: !p.hidden,
          bg: st.backgroundColor,
          big: p.querySelector('.pk-big b').textContent,
          done: tripMi(TRIP.cum[TRIP.i]),
          next: !!p.querySelector('.pk-next'),
          loops: document.getAnimations().filter(a => a.playState === 'running').length
        };
      });
      check(on.shown && on.bg === 'rgb(0, 0, 0)', 'Pocket mode: a black screen', on);
      check(on.big === on.done && on.next, 'it shows the miles done and the next stop', on);
      check(on.loops === 0, 'nothing on it moves', on.loops);
      const walk = await page.evaluate(
        () =>
          new Promise(done => {
            const before = {moves: __mapMoves, draws: __bat.draws, pts: OUT.pts.length};
            let changes = 0;
            const mo = new MutationObserver(m => (changes += m.length));
            mo.observe(document.body, {subtree: true, childList: true, attributes: true, characterData: true});
            __walk(20, 80);
            setTimeout(() => {
              mo.disconnect();
              done({changes, moves: __mapMoves - before.moves, draws: __bat.draws - before.draws, recorded: OUT.pts.length - before.pts});
            }, 500);
          })
      );
      check(walk.recorded > 0, 'Pocket mode: every fix is still recorded', walk);
      check(!walk.moves && !walk.draws && !walk.changes, 'Pocket mode: 400 m walked without moving the map or redrawing anything', walk);
      // well off the route: one amber line says so
      await run(() => {
        const c = last.coords[0];
        __bat.fix({coords: {latitude: c[0] + 0.01, longitude: c[1], altitude: null, accuracy: 5}, timestamp: Date.now()});
        pocketDraw(true);
      });
      const off = await page.evaluate(() => ($('#pocket .pk-off') || {}).textContent || '');
      check(/off the route/.test(off), 'off the route: it says how far', off);
      // a tap brings the map back, caught up
      const before = await page.evaluate(() => ({moves: __mapMoves, draws: __bat.draws}));
      await page.click('#pocket');
      await page.waitForTimeout(200);
      const back = await page.evaluate(b => ({hidden: $('#pocket').hidden, moves: __mapMoves - b.moves, draws: __bat.draws - b.draws}), before);
      check(back.hidden && back.moves === 1 && back.draws === 1, 'a tap: the map comes back on your position, the trip panel caught up', back);
      // a minute without a touch puts it back on by itself (shortened here); a touch starts the minute again
      await run(() => {
        POCKET_IDLE = 400;
        pocketIdle();
      }, null, 250);
      await page.mouse.click(200, 400);
      await page.waitForTimeout(250);
      const touched = await page.evaluate(() => POCKET.on);
      await page.waitForTimeout(400);
      const idle = await page.evaluate(() => POCKET.on);
      check(!touched && idle, 'a minute without a touch turns it on by itself; a touch starts the minute again', {touched, idle});
      await run(() => notGoing(), null, 300);
      const stop = await page.evaluate(() => ({on: POCKET.on, hidden: $('#pocket').hidden, btn: getComputedStyle($('#mapPocket')).display}));
      check(!stop.on && stop.hidden && stop.btn === 'none', 'Stop: Pocket mode and its button go away', stop);
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'calories: walks and rides count active calories, as a watch does',
    async run(b) {
      const {page, errors, ctx} = await openApp(b);
      const r = await page.evaluate(() => ({
        // Sunday's hike: 6.7 mi in 2h 14m with 373 ft of climbing at 71.2 kg: 4.75 METs, less the 1 at rest
        hike: burn('hike', 6.7, 134, 373, 71.2),
        // a flat 20 mi road ride in 1h 30m (13.3 mph: 8 METs) at 80 kg
        ride: burn('road', 20, 90, 0, 80),
        none: burn('hike', 0, 60, 0, 70)
      }));
      const want = (met, kg, h) => Math.round(((met - 1) * kg * h) / 5) * 5;
      check(r.hike.kcal === want(4.3 + (373 / 6.7 / 100) * 0.8, 71.2, 134 / 60) && r.hike.kcal === 595, 'the 6.7 mi hike: 595 active kcal (was 755 with resting)', r.hike);
      check(r.ride.kcal === want(8, 80, 1.5), 'a 20 mi ride: active calories', r.ride);
      check(r.none === null, 'no distance: no estimate', r.none);
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'calories: walks logged with the old formula can be updated to active calories, once, with Undo',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      // Sunday's hike as logged before (755, the old formula at 71 kg), a watch's own number, and one already active
      await run(() => {
        localStorage.setItem('milestone-weight', '71');
        localStorage.setItem(
          'milestone-done',
          JSON.stringify([
            {id: 'a', name: 'Hike', act: 'hike', date: '2026-11-29', mi: 6.7, mins: 134, ft: 373, kcal: 755, sent: false, at: 3},
            {id: 'b', name: 'Watch walk', act: 'hike', date: '2026-11-28', mi: 3, mins: 60, ft: 0, kcal: 420, sent: false, at: 2},
            {id: 'c', name: 'New walk', act: 'hike', date: '2026-11-27', mi: 3, mins: 60, ft: 0, kcal: 195, sent: false, at: 1, active: true}
          ])
        );
        renderDone();
      });
      const ask = await page.evaluate(() => [...document.querySelectorAll('.oldkcal li')].map(l => l.textContent));
      check(ask.length === 1 && /Hike/.test(ask[0]) && /755 → 595 kcal/.test(ask[0]), 'it offers only the walk worked out the old way: 755 → 595', ask);
      await run(() => document.querySelector('[data-oldkcal="1"]').click());
      await page.waitForTimeout(300);
      const after = await page.evaluate(() => ({a: getDone().find(r => r.id === 'a'), b: getDone().find(r => r.id === 'b').kcal, gone: !document.querySelector('.oldkcal')}));
      check(after.a.kcal === 595 && after.a.active && after.b === 420 && after.gone, 'Update: 595 kcal; the watch’s number untouched; not offered again', after);
      await run(() => document.querySelector('#status .undo').click());
      await page.waitForTimeout(300);
      const undone = await page.evaluate(() => ({kcal: getDone().find(r => r.id === 'a').kcal, offered: !!document.querySelector('.oldkcal')}));
      check(undone.kcal === 755 && undone.offered, 'Undo puts 755 back', undone);
      await run(() => document.querySelector('[data-oldkcal="0"]').click());
      await page.waitForTimeout(300);
      const left = await page.evaluate(() => ({kcal: getDone().find(r => r.id === 'a').kcal, offered: !!document.querySelector('.oldkcal')}));
      check(left.kcal === 755 && !left.offered, 'Leave as they are: kept, and not asked again', left);
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'battery: every repeating timer skips its work while the screen is hidden; GPS only for Follow me',
    async run() {
      const dir = path.join(__dirname, '..', 'js'),
        bad = [],
        gps = [];
      for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js') && f !== 'planner.js')) {
        const lines = fs.readFileSync(path.join(dir, f), 'utf8').split('\n');
        lines.forEach((l, i) => {
          if (/watchPosition\(/.test(l)) gps.push(f);
          if (!/setInterval\(/.test(l)) return;
          // the next few lines must check the screen, or a "battery:" note must say how it's paused
          const near = lines.slice(Math.max(0, i - 1), i + 4).join('\n');
          if (!/visibilityState|document\.hidden|battery:/.test(near)) bad.push(f + ':' + (i + 1));
        });
      }
      check(!bad.length, 'every setInterval checks the screen is showing (or notes how it pauses)', bad);
      check(gps.join() === 'export.js', 'the only GPS watch is Follow me (export.js)', gps);
    }
  },
  {
    name: 'setting off on a later day',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      // with a route planned, as on a phone: open Plan your trip and More choices, then change the day
      await run(() => setStart({lat: 51.29, lon: -0.75}, 'Farnborough'), null, 600);
      await run(() => {
        choose({trip: 'round', miles: 10});
        plan();
      }, null, 3500);
      await run(() => {
        $('#psum').click();
        moreOpen(true);
      });
      const later = new Date(Date.now() + 86400000),
        day = `${later.getFullYear()}-${String(later.getMonth() + 1).padStart(2, '0')}-${String(later.getDate()).padStart(2, '0')}`;
      await run(d => {
        $('#leaveDay').value = d;
        $('#leaveDay').dispatchEvent(new Event('change', {bubbles: true}));
      }, day);
      const t = await page.evaluate(() => $('#leaveIn').value);
      check(t === '09:00', 'choosing a later day fills in 9:00, the time the plan uses', t);
      const open = await page.evaluate(() => !$('#planCard').classList.contains('collapsed') && !$('#moreBody').hidden);
      check(open, 'changing the day or time on a planned route leaves Plan your trip open');
      await run(() => $('#leaveNow').click());
      const now = await page.evaluate(() => [$('#leaveDay').value, $('#leaveIn').value, $('#moreSum').textContent]);
      check(!now[0] && !now[1] && now[2].includes('leaving now'), 'Now goes back to today, straight away', now);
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
    name: 'setting off, choices kept and reset',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      await run(s => pick(s), FARNBOROUGH);
      await run(() => {
        choose({trip: 'to', dest: {lat: 51.45, lon: -0.6, name: 'Windsor'}, back: false, days: 2, finish: 'home'});
        $('input[name=day1][value=own]').click();
        $('#day1Mi').value = '6';
        $('#day1Mi').dispatchEvent(new Event('input', {bubbles: true}));
        $('#leaveDay').value = '2026-12-05';
        $('#leaveIn').value = '09:30';
        $('#leaveIn').dispatchEvent(new Event('change', {bubbles: true}));
      });
      const sum = await page.evaluate(() => $('#planSum').textContent);
      check(sum === 'From Farnborough · Hike · To Windsor · Two days', 'the folded summary reads in order', sum);
      await run(() => plan(), null, 5000);
      const d = await page.evaluate(() => ({
        way: last && last.data.stayWay,
        day1: Itinerary.day1Share(last.data) * last.km,
        leave: last && new Date(last.data.leave).toString(),
        sets: $('#itinBody .itime').textContent
      }));
      check(d.way && Math.abs(d.day1 / 1.609344 - 6) < 0.3, 'plans two days with Day 1 ending 6 miles in', d);
      check(/Sat Dec 05 2026 09:30/.test(d.leave) && /^Sets off 09:30/.test(d.sets), 'sets off on the chosen date and time', d);
      // kept for next time (the test browser clears storage on every load, so read what was saved), except the date
      const k = await page.evaluate(() => JSON.parse(localStorage.getItem('milestone-np') || '{}'));
      check(k.days === '2' && k.day1 === 'own' && k.day1Mi === '6', 'the choices are kept for next time', k);
      check(!JSON.stringify(k).includes('2026-12-05'), 'the date is not kept');
      await run(() => document.querySelector('[data-reset-all]').click(), null, 800);
      const r = await page.evaluate(() => ({
        c: [val('days'), val('finish'), val('day1'), val('trip')].join(' '),
        route: !!last,
        sum: $('#planSum').textContent
      }));
      check(
        r.c === '1 home auto round' && !r.route && r.sum.startsWith('From Farnborough') && r.sum.includes('Single day'),
        'Reset all options: single day, home the same day, start kept, route cleared',
        r
      );
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'stops, a place to stay and the panel',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      await run(s => {
        pick(s);
        choose({trip: 'half', days: 2, miles: 20});
      }, FARNBOROUGH);
      await run(() => plan(), null, 5000);
      let s = await state(page);
      check(s.title === 'Two days: Half way & back', 'plans a two-day half way & back', s.title);
      check(await shown(page, 'itinSec'), 'Your trip appears');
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
      check(s.sheet === 'full' && s.scroll === 900 && !s.mapmode, 'choosing Pubs/Cafés leaves the panel where it was', s);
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
      await run(() => document.querySelector('[data-stay=night]').click(), null, 9000);
      s = await state(page);
      check(s.stayAt === 'Fox Inn', 'Stay here sets the place to stay', s.stayAt);
      check(s.stops.includes('The Exchequer'), 'the pub stop survives choosing a place to stay', s.stops);
      const k = await page.evaluate(() => ({
        day: [...document.querySelectorAll('#itinBody .istops')].map(e => e.innerHTML).join(' '),
        list: $('#poiAdded') ? $('#poiAdded').innerHTML : document.querySelector('.poiadded')?.innerHTML || '',
        // the map is a stand-in in the tests, so check the key the pins are drawn from
        pins: (last.data.vias || []).map(v => (STOPKEY[stopKind(v)] || ['★'])[0]).join('') + (stopKind({stay: true}) === 'stay' ? STOPKEY.stay[0] : '')
      }));
      check(/class="sk pub">P<\/span>The Exchequer · [\d.]+ mi in/.test(k.day), 'Your trip lists the pub under its day, marked P', k.day);
      check(
        /class="gldot pub" aria-hidden="true">P<\/span><div class="glinfo"><b>The Exchequer<\/b>/.test(k.list) && /data-poirm="The Exchequer"/.test(k.list) && /class="glleg"/.test(k.list),
        'the Stops section shows your stops in the route, start to finish: P with arrows, and ✕ to remove',
        k.list.slice(0, 300)
      );
      check(/P/.test(k.pins) && /H/.test(k.pins), 'on the map: P for the pub, H for the place to stay', k.pins);
      check(
        await page.evaluate(() => /Your stay tonight/.test($('#itinBody').textContent)),
        'Your trip shows it as your stay tonight'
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
        choose({trip: 'round'});
        syncUI();
      });
      await run(() => $('#savedList [data-open]').click(), null, 1500);
      check(
        /^(Review & continue|Let’s go)$/.test((await state(page)).btn),
        'opening a saved route is ready to go (no false re-plan)',
        (await state(page)).btn
      );
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'deleting is safe: asks first, Undo, Recently deleted, Restore',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      await run(s => {
        pick(s);
        choose({trip: 'round', miles: 5});
      }, FARNBOROUGH);
      await run(() => plan(), null, 5000);
      await run(() => toggleSave());
      const n = () => page.evaluate(() => getSaved().length);
      check((await n()) === 1, 'a saved route', await n());
      // swipe Delete, then Cancel: nothing changes
      await run(() => $('#savedList [data-del]').click(), null, 300);
      check(await page.evaluate(() => !!document.querySelector('.cfm')), 'Delete asks “Are you sure?” first');
      await run(() => document.querySelector('[data-cf="0"]').click(), null, 300);
      check((await n()) === 1, 'Cancel keeps the route', await n());
      // Delete for real: gone, in Recently deleted, and Undo brings it back
      await run(() => $('#savedList [data-del]').click(), null, 300);
      await run(() => document.querySelector('[data-cf="1"]').click(), null, 400);
      const after = await page.evaluate(() => ({saved: getSaved().length, bin: getBin().length, binShown: !!$('#binRoutes [data-binrestore]'), undo: !!$('#status .undo')}));
      check(after.saved === 0 && after.bin === 1 && after.binShown && after.undo, 'deleted: kept in Recently deleted, with Undo', after);
      await run(() => $('#status .undo').click(), null, 400);
      check((await n()) === 1 && (await page.evaluate(() => getBin().length)) === 0, 'Undo puts the route back', await n());
      // un-saving with the Saved button also asks, and Restore from Recently deleted works
      await run(() => toggleSave(), null, 300);
      check(await page.evaluate(() => !!document.querySelector('.cfm')), 'tapping Saved to un-save asks first');
      await run(() => document.querySelector('[data-cf="1"]').click(), null, 400);
      await run(() => $('#binRoutes [data-binrestore]').click(), null, 400);
      check((await n()) === 1, 'Restore from Recently deleted puts it back', await n());
      // a walk: logged, deleted (asks), in Recently deleted, restored
      await run(() => {
        putDone([{id: 'ms-test', date: '2026-12-01', name: 'Test walk', act: 'hike', mi: 4, ft: 200, mins: 80, kcal: 300, intensity: 'moderate', at: 1}]);
        renderDone();
      });
      await run(() => $('#doneList [data-dndel]').click(), null, 300);
      await run(() => document.querySelector('[data-cf="1"]').click(), null, 400);
      const w = await page.evaluate(() => ({done: getDone().length, shown: !!$('#binWalks [data-binrestore]')}));
      check(w.done === 0 && w.shown, 'a deleted walk is in Recently deleted', w);
      await run(() => $('#binWalks [data-binrestore]').click(), null, 400);
      check((await page.evaluate(() => getDone().length)) === 1, 'Restore puts the walk back in the log');
      // turning a mileage goal off can be undone
      await run(() => {
        localStorage.setItem('milestone-act-period', 'week');
        localStorage.setItem('milestone-goal', JSON.stringify({week: 20}));
        renderDone();
      });
      await run(() => $('[data-goal]').click(), null, 200);
      await run(() => $('[data-goaloff]').click(), null, 300);
      const g1 = await page.evaluate(() => ({goal: getGoals().week, undo: !!$('#status .undo')}));
      check(!g1.goal && g1.undo, 'turning a goal off offers Undo', g1);
      await run(() => $('#status .undo').click(), null, 300);
      check((await page.evaluate(() => getGoals().week)) === 20, 'Undo puts the goal back');
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'a hotel, then a different Day 1',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      await run(s => {
        pick(s);
        choose({trip: 'round', days: 2, miles: 30});
      }, FARNBOROUGH);
      await run(() => plan(), null, 5000);
      await run(() => document.querySelector('[data-stay=night]').click(), null, 6000);
      const a = await page.evaluate(() => ({night: last.data.night && last.data.night.name, km: last.data.km}));
      check(!!a.night, 'Round, two days: the route goes through the chosen hotel', a);
      await run(() => {
        setRadio('day1', 'own');
        $('#day1Mi').value = '10';
        $('#day1Mi').dispatchEvent(new Event('change', {bubbles: true}));
      }, null, 4000);
      const c = await page.evaluate(() => ({
        night: last.data.night,
        vias: (last.data.vias || []).filter(v => v.night).length,
        btn: $('#goBtn').textContent.trim(),
        list: document.querySelectorAll('[data-stay=night]').length,
        along: (($('#itinBody').textContent.match(/Day 1 ends about ([\d.]+) mi/) || [])[1])
      }));
      check(!c.night && !c.vias, 'a different Day 1 takes the hotel away (the route no longer goes through it)', c);
      check(!/Re-plan/.test(c.btn), 'without needing a re-plan', c.btn);
      check(c.list > 0 && Math.abs(+c.along - 10) < 1.5, 'and offers hotels near the new end of Day 1', c);
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'Trip at a glance',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      await run(s => {
        pick(s);
        choose({trip: 'round', miles: 10});
      }, FARNBOROUGH);
      await run(() => plan(), null, 5000);
      // a pub and a café you've added, with OpenStreetMap opening hours
      await run(() => {
        const d = last.data;
        poiApply({
          ...d,
          preStops: {c: d.c, km: d.km, asc: d.asc, vias: d.vias || []},
          vias: (d.vias || []).concat([
            {name: 'The Exchequer', lat: d.c[60][0], lon: d.c[60][1], poi: true, type: 'pub', hours: 'Mo-Su 08:00-23:00'},
            {name: 'Early Bird', lat: d.c[20][0], lon: d.c[20][1], poi: true, type: 'cafe', hours: 'Mo-Su 06:00-07:00'}
          ])
        });
      }, null, 1500);
      const g = await page.evaluate(() => {
        const box = document.createElement('div');
        box.innerHTML = Glance.html(last.data);
        return {
          text: box.textContent,
          legs: [...box.querySelectorAll('.glleg span')].map(e => +e.textContent.split(' ')[0]),
          rows: [...box.querySelectorAll('.glrow')].map(e => e.className.split(' ')[1]).join(','),
          total: +TripModel.miles(last.data.km * 1000)
        };
      });
      check(g.rows === 'start,stop,stop,end', 'start, the café, the pub, then the finish, in route order', g.rows);
      check(/Early BirdCafé · closed when you get there/.test(g.text) && /The ExchequerPub · open until 23:00/.test(g.text), 'pubs and cafés say if they’re open when you get there', g.text);
      check(Math.abs(g.legs.reduce((a, x) => a + x, 0) - g.total) <= 0.2, 'the arrows’ miles add up to the whole route', {legs: g.legs, total: g.total});
      check(/Back at Farnborough/.test(g.text) && !/arrive/i.test(g.text), 'it ends back at the start, with no arrival times', g.text);
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 're-plan button',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      await run(s => {
        pick(s);
        setMiles(20);
      }, FARNBOROUGH);
      await run(() => plan(), null, 4000);
      await run(() => choose({trip: 'full', days: 2}));
      check((await state(page)).btn === 'Re-plan with new options', 'a new trip type asks to re-plan');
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
      const s = await state(page);
      check(/^Two days: To /.test(s.title) && (await shown(page, 'itinSec')), 're-planned as a two-day trip', s.title);
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'a day too long, and finishing after dark',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      await run(s => {
        pick(s);
        choose({trip: 'full', miles: 48});
      }, FARNBOROUGH);
      await run(() => plan(), null, 500);
      // wait until planning has really finished (a busy machine can take longer than a fixed wait)
      await page.waitForFunction(() => !PLANNING && last && !$('#itinSec').hidden, null, {timeout: 20000});
      await page.waitForTimeout(500);
      const r0 = await page.evaluate(() => ({
        km: last.km,
        t: last.data.t,
        warn: ($('#itinBody .iwarn') || {}).textContent || '',
        two: !!document.querySelector('[data-make-two]')
      }));
      check(/more than one day should be/.test(r0.warn) && r0.two, 'a single day that is too long says so, and offers two days', r0);
      await run(() => document.querySelector('[data-make-two]').click(), null, 1000);
      const r1 = await page.evaluate(() => ({
        km: last.km,
        t: last.data.t,
        title: $('#resTitle').textContent,
        desc: $('#itinDesc').textContent,
        warn: !!$('#itinBody .iwarn')
      }));
      check(
        r1.km === r0.km && r1.t === r0.t && r1.title.startsWith('Two days') && r1.desc.startsWith('Two days · 1 night') && !r1.warn,
        'Make it two days keeps the same route, split over two days',
        {r0, r1}
      );
      await run(() => {
        choose({days: 1, trip: 'half', miles: 15});
        $('#leaveIn').value = '14:00';
        syncUI();
      });
      await run(() => plan(), null, 5000);
      check(
        /finishes after dark/.test(await page.evaluate(() => $('#itinBody').textContent)),
        'setting off at 2pm: Your trip warns it finishes after dark'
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
        choose({trip: 'to', dest: {lat: 55.9533, lon: -3.1883, name: 'Edinburgh'}, back: false, days: 2});
      });
      check(await shown(page, 'day1Pick'), 'two days one way: asks where Day 1 ends');
      await run(() => plan(), null, 5000);
      const p0 = await page.evaluate(() => ({
        routes: [...document.querySelectorAll('#itinBody .iroute')].map(e => e.textContent),
        list: document.querySelectorAll('[data-stay=night]').length
      }));
      check(
        /^Glasgow → about [\d.]+ mi along$/.test(p0.routes[0]) && p0.list > 0,
        'plans straight away: Day 1 ends about half way, with places to stay there',
        p0
      );
      await run(() => document.querySelector('[data-stay=night]').click(), null, 5000);
      const r = await page.evaluate(() => ({
        dest: DEST && DEST.name,
        stop: STAYWAY && STAYWAY.name,
        title: $('#resTitle').textContent,
        routes: [...document.querySelectorAll('#itinBody .iroute')].map(e => e.textContent)
      }));
      check(r.dest === 'Edinburgh' && !!r.stop, 'picking a place keeps Edinburgh as the destination', r);
      check(r.title === 'Two days: To Edinburgh', 'plans two days to Edinburgh', r.title);
      check(
        r.routes[0] === 'Glasgow → ' + r.stop && r.routes[1] === r.stop + ' → Edinburgh',
        'Day 1 ends at the place, Day 2 carries on to Edinburgh',
        r.routes
      );
      // back to a single day takes the place away: that needs a new plan, and it says so
      await run(() => choose({days: 1}));
      check(
        await page.evaluate(() => !!$('#itinSec .stalenote') && /Re-plan/.test($('#goBtn').textContent)),
        'back to a single day marks the trip out of date'
      );
      await run(() => choose({days: 2}));
      check(await page.evaluate(() => !document.querySelector('.stalenote')), 'and the mark goes when it matches again');
      // a different destination forgets the place on the way
      await run(() => setDest({lat: 56.462, lon: -2.9707, name: 'Dundee'}));
      check(await page.evaluate(() => STAYWAY === null), 'a new destination forgets the place to stay on the way');
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'to a place: staying there keeps its name',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      await run(s => {
        pick(s);
        choose({trip: 'to', dest: {lat: 51.45, lon: -0.6, name: 'Windsor'}, back: true, days: 2});
      }, FARNBOROUGH);
      await run(() => plan(), null, 4500);
      await run(() => document.querySelector('[data-stay=night]').click(), null, 4500);
      let r = await page.evaluate(() => ({
        dest: DEST.name,
        to: $('#toIn').value,
        title: $('#resTitle').textContent,
        stay: DEST.stay && DEST.stay.name
      }));
      check(
        r.dest === 'Windsor' && r.to === 'Windsor' && r.title === 'Two days: To Windsor and back' && !!r.stay,
        'there and back: the night is at a place in Windsor, and the trip is still to Windsor',
        r
      );
      await run(() => choose({back: false, days: 1, finish: 'stay'}));
      await run(() => plan(), null, 4500);
      const km = await page.evaluate(() => last.km);
      await run(() => document.querySelector('[data-stay=final]').click(), null, 1500);
      r = await page.evaluate(() => ({
        km: last.km,
        dest: DEST.name,
        title: $('#resTitle').textContent,
        heads: [...document.querySelectorAll('#itinBody .ihead')].map(e => e.textContent).join('|')
      }));
      check(
        r.km === km && r.dest === 'Windsor' && /^To Windsor/.test(r.title) && /Night 1 · .* · at the finish/.test(r.heads),
        'one way with a night at the finish: the route and its name stay, the night is added',
        r
      );
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'Ask Claude',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      // stand-ins: Claude's reply goes through the real coach function's filter (supabase/functions/coach), and
      // place names resolve to fixed points
      await run(() => {
        const at = {
          glasgow: {lat: 55.8609, lon: -4.2514, label: 'Glasgow'},
          edinburgh: {lat: 55.9533, lon: -3.1883, label: 'Edinburgh'}
        };
        geocode = async q => at[q.split(',')[0].trim().toLowerCase()];
        placeSearch = async q => [at[q.split(',')[0].trim().toLowerCase()]];
        AI.client = {
          auth: {getSession: async () => ({data: {session: {user: {email: 'test@example.com'}}}})},
          functions: {
            invoke: async (fn, o) => {
              window.SENT = o.body;
              return {data: {...window.NEXT_REPLY, used: 1}};
            }
          }
        };
      });
      const ask = async (text, reply, wait = 3000) => {
        const out = reply === null ? {text: 'Sorry.', plan: {days: 'lots', go: 'maybe'}} : coachSplit(reply);
        await page.evaluate(r => (window.NEXT_REPLY = r), out);
        await run(t => aiSend(t), text, wait);
        return out;
      };
      const plan1 =
        '{"fresh":true,"start":{"use":"query","query":"Glasgow"},"activity":"hike","trip":"to","destination":{"name":"Edinburgh","query":"Edinburgh"},"days":2,"day1_miles":25,"next_leave":"8:30","date":"2026-12-05","hotel":"made up"}';
      const r1 = await ask(
        'Walk from Glasgow to Edinburgh over two days on Saturday, stopping after about 25 miles, off at half eight on day 2',
        'Planning two days with the night about 25 miles in.<plan>' + plan1 + '</plan>',
        7000
      );
      check(
        r1.plan.days === 2 && r1.plan.day1_miles === 25 && r1.plan.next_leave === '08:30' && r1.plan.date === '2026-12-05',
        'the coach function passes the new choices through',
        r1.plan
      );
      check(!('hotel' in r1.plan), 'and drops anything it doesn’t know');
      const sent = await page.evaluate(() => window.SENT);
      check(
        sent.summary.settings.days === 1 && !JSON.stringify(sent).match(/apikey|anthropic|password/i),
        'Claude is sent the trip and choices, no keys or passwords',
        Object.keys(sent)
      );
      const a = await page.evaluate(() => ({
        p: Planner.prefs(),
        date: $('#leaveDay').value,
        planned: !!last,
        found: document.querySelectorAll('[data-stay=night]').length,
        said: $('#aiOut').textContent
      }));
      check(
        a.p.days === 2 && Math.round(a.p.day1 / 1609.344) === 25 && a.p.nextLeave === '08:30' && a.date === '2026-12-05',
        'with no route yet, it applies straight away: two days, Day 1 about 25 miles, 08:30, Saturday',
        a
      );
      check(a.planned && a.found > 0, 'and plans both days, with places to stay where Day 1 ends', a);
      check(/Pick where to stay at .+ in Your trip/.test(a.said), 'and says where to pick one', a.said);
      await run(() => document.querySelector('[data-stay=night]').click(), null, 5000);
      const st = await page.evaluate(() => ({s: AskClaude.state(), sum: AskClaude.summary()}));
      const L = st.s.last_route;
      check(
        st.s.settings.days === 2 && st.s.settings.destination === 'Edinburgh' && L.days.length === 2 && !!L.nights[0].place_to_stay,
        'Claude is told both days and the night',
        st.s
      );
      check(/Night at .+\. Day 1 is [\d.]+ miles, Day 2 is [\d.]+ miles\./.test(st.sum), 'the spoken summary covers both days', st.sum);
      // a new trip would replace this one: shown first; Cancel changes nothing
      const t0 = await page.evaluate(() => last.data.t);
      await ask('Plan a 6 mile walk from Glasgow', 'Planning a 6 mile loop.<plan>{"fresh":true,"start":{"use":"query","query":"Glasgow"},"miles":6}</plan>');
      check(
        await page.evaluate(() => !!document.querySelector('[data-ai-apply]') && /A new trip/.test($('.aiok').textContent)),
        'a new trip on top of a planned one is shown first, with Apply and Cancel'
      );
      await run(() => document.querySelector('[data-ai-cancel]').click(), null, 500);
      check(
        await page.evaluate(t0 => last.data.t === t0 && Planner.prefs().days === 2 && /Nothing changed/.test($('#aiOut').textContent), t0),
        'Cancel leaves the trip exactly as it was'
      );
      await ask('Plan a 6 mile walk from Glasgow', 'Planning a 6 mile loop.<plan>{"fresh":true,"start":{"use":"query","query":"Glasgow"},"miles":6}</plan>');
      await run(() => document.querySelector('[data-ai-apply]').click(), null, 5000);
      const f = await page.evaluate(() => ({p: Planner.prefs(), way: STAYWAY, trip: last && last.data.trip}));
      check(
        f.trip === 'round' && f.p.days === 1 && !f.p.finishStay && f.p.day1 === 'auto' && f.p.nextLeave === '09:00' && f.p.trip === 'round' && !f.way,
        'Apply plans it: a single day, home the same day',
        f
      );
      // a small change applies at once
      await ask('Make it two days', 'Two days it is.<plan>{"days":2}</plan>', 5000);
      check(
        await page.evaluate(() => Planner.prefs().days === 2 && !document.querySelector('[data-ai-apply]')),
        'a small change (two days) applies straight away'
      );
      // the trip changes while Claude is thinking: the answer is shown first
      await page.evaluate(() => {
        window.NEXT_REPLY = {text: 'Adding a pub.', plan: {pub: {on: true, where: 'end'}, go: true}, used: 1};
        const inv = AI.client.functions.invoke;
        AI.client.functions.invoke = async (fn, o) => {
          setMiles(9);
          syncUI();
          return inv(fn, o);
        };
      });
      await run(() => aiSend('Add a pub at the end'), null, 2000);
      check(
        await page.evaluate(() => !!document.querySelector('[data-ai-apply]')),
        'if the trip changed while Claude was answering, the change is shown first'
      );
      await run(() => document.querySelector('[data-ai-cancel]').click(), null, 300);
      // a reply that isn't a proper change does nothing
      const before = await page.evaluate(() => JSON.stringify(Planner.prefs()));
      await page.evaluate(() => {
        AI.client.functions.invoke = async () => ({data: {text: 'Hmm.', plan: 'not a change', used: 1}});
      });
      await run(() => aiSend('Do something odd'), null, 1500);
      check(await page.evaluate(b => JSON.stringify(Planner.prefs()) === b, before), 'a malformed change does nothing');
      check(
        await page.evaluate(() => AskClaude.clean({days: 7, date: 'tomorrow', next_leave: '25:00', help: 'jump'}) !== null && !('days' in AskClaude.clean({days: 7}))),
        'out-of-range values are dropped'
      );
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'two days: Day 1 and Day 2 everywhere',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      await run(s => {
        pick(s);
        choose({trip: 'half', days: 2, miles: 20});
        $('#leaveIn').value = '10:00';
        $('#leave2In').value = '10:30';
        syncUI();
      }, FARNBOROUGH);
      check(await shown(page, 'leave2Row'), 'the next-morning time is offered');
      await run(() => plan(), null, 6000);
      const r = await page.evaluate(() => ({
        wx2: ($('#wxDay2') || {}).textContent || '',
        ck: $('#checkSec').textContent.replace(/\s+/g, ' '),
        places: Object.keys(WX).length,
        itin: $('#itinBody').textContent.replace(/\s+/g, ' ')
      }));
      check(/Day 2 · Thu 3 Dec.*Sets off 10:30/.test(r.itin), 'Your trip: Day 2 on Thursday at 10:30', r.itin.slice(0, 300));
      check(/Day 2 · Thursday from 10:30 · the turnaround/.test(r.wx2), 'the Weather card has a Day 2 line for where you sleep', r.wx2);
      check(r.places >= 2, 'Day 2 weather is fetched for where you sleep, not the start', r.places);
      check(
        /Day 1 · Wednesday from 10:00/.test(r.ck) && /Day 2 · Thursday from 10:30/.test(r.ck),
        'Before you go has Day 1 and Day 2 weather',
        r.ck.slice(0, 160)
      );
      await run(() => goSheet(), null, 300);
      check(
        await page.evaluate(() => !!document.querySelector('[data-gopick=day1]') && !!document.querySelector('[data-gopick=day2]')),
        'Let’s go offers Day 1 and Day 2 GPX files'
      );
      const g = await page.evaluate(() => {
        const n = x => (x.match(/<trkpt/g) || []).length;
        return {all: n(gpxData().x), d1: n(gpxData(1).x), d2: n(gpxData(2).x)};
      });
      check(g.d1 > 0 && g.d2 > 0 && Math.abs(g.d1 + g.d2 - g.all) <= 1, 'Day 1 and Day 2 GPX files split the route', g);
      await run(() => $('#goOv') && ($('#goOv').hidden = true));
      await run(() => choose({trip: 'full', days: 1, finish: 'stay'}));
      await run(() => plan(), null, 6000);
      const f = await page.evaluate(() => ({home: $('#homeSec').textContent, itin: $('#itinBody').textContent}));
      check(
        /When I head home \(Thu ~10:30\)/.test(f.home),
        'a night at the finish: Getting home looks at trains when you head home next morning',
        (f.home.match(/When I[^)]*\)/) || [''])[0]
      );
      check(/Getting home · Thu 3 Dec/.test(f.itin), 'and Your trip says the same', f.itin.slice(-200));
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
        choose({trip: 'to', dest: {lat: 51.45, lon: -0.6, name: 'Windsor'}, back: false, days: 2});
      }, FARNBOROUGH);
      await run(() => plan(), null, 12000);
      const t = await page.evaluate(() => $('#ilist-between').textContent);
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
        choose({trip: 'to', dest: {lat: 51.45, lon: -0.6, name: 'Windsor'}, back: false, finish: 'stay'});
      }, FARNBOROUGH);
      await run(() => plan(), null, 14000);
      const t = await page.evaluate(() => $('#ilist-finish').textContent);
      check(/No places to stay on the map near/.test(t) && !/busy/.test(t), 'says nothing was found, not that the service is busy', t.slice(0, 160));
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
        choose({trip: 'full', finish: 'stay', miles: 30});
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
      const t1 = await page.evaluate(() => $('#ilist-finish').textContent + ' | ' + $('#poiNote').textContent);
      check(/Still looking/.test(t1), 'after a few seconds the spinners say the service is slow', t1.slice(0, 160));
      await page.waitForTimeout(8000);
      const t2 = await page.evaluate(() => $('#ilist-finish').textContent);
      check(/Backup stay/.test(t2), 'places to stay appear from the backup within about 20 seconds', t2.slice(0, 120));
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'Your trip',
    async run(b) {
      // one fresh page per trip; each plans, optionally picks the first place to stay, and reads the itinerary
      const trip = async (set, pick) => {
        const {page, errors, ctx, run} = await openApp(b);
        await run(s => {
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
                night: document.querySelectorAll('[data-stay=night]').length,
                final: document.querySelectorAll('[data-stay=final]').length
              },
              shown: {
                itin: !$('#itinSec').hidden,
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
          await run(k => document.querySelector(`[data-stay=${k}]`).click(), pick, 5000);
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
        t.before.shown.itin && t.before.shown.step && !t.before.shown.trip,
        'Your trip shows, and the progress section stays hidden until you track',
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
      await t.run(() => document.querySelector('[data-bed-near]').click(), null, 2500);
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
        r.km === route0.km && r.t === route0.t && !r.stale && /Review & continue|Let’s go/.test(r.btn) && r.desc.startsWith('Single day · 1 night'),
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
    name: 'My location is named by its town',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      await run(() => {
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
    name: 'Ready to go',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      await run(s => {
        pick(s);
        choose({trip: 'to', dest: {lat: 51.45, lon: -0.6, name: 'Windsor'}, back: false, days: 2, finish: 'stay'});
      }, FARNBOROUGH);
      await run(() => plan(), null, 500);
      await page.waitForFunction(() => !PLANNING && last && !$('#readySec').hidden, null, {timeout: 20000});
      await page.waitForTimeout(1500);
      let r = await page.evaluate(() => ({
        btn: $('#goBtn').textContent.trim(),
        body: $('#readyBody').innerText.replace(/\n+/g, ' / '),
        acts: ['saveBtn', 'gpxBtn', 'gmapsLink'].every(id => $('#' + id).closest('#readySec'))
      }));
      check(r.btn === 'Review & continue', 'after planning, the button says Review & continue', r.btn);
      check(
        /^Two days · To Windsor \/ Wed 2 Dec – Thu 3 Dec · [\d.]+ mi · .* · 2 nights \/ DAY 1 · WED 2 DEC \/ [\d.]+ MI \/ S \/ Farnborough \/ Sets off 08:00/.test(r.body) &&
          /DAY 2 · THU 3 DEC/.test(r.body) && /F \/ Windsor \/ Stay the night: choose where in Your trip/.test(r.body),
        'the trip at a glance: a timeline of Day 1, the night, Day 2 and the finish, with the night at the finish',
        r.body
      );
      check(
        /Choose where to stay in Your trip/.test(r.body) && /Choose where to stay on Wed 2 Dec night \(between the days\)/.test(r.body) &&
          /Thu 3 Dec night \(at the finish\)/.test(r.body),
        'still to sort: both places to stay',
        r.body
      );
      check(r.acts, 'Save, GPX and Google are in Ready to go');
      await run(() => $('#goBtn').click(), null, 1200);
      check((await state(page)).btn === 'Let’s go', 'Review & continue shows Ready to go, then the button is Let’s go');
      await run(() => document.querySelector('[data-stay=night]').click(), null, 5000);
      await run(() => document.querySelector('[data-stay=final]').click(), null, 1500);
      r = await page.evaluate(() => ({body: $('#readyBody').innerText.replace(/\n+/g, ' / ')}));
      check(
        /Nothing left to sort/.test(r.body) && /chosen, not booked/.test(r.body) && !/not chosen yet/.test(r.body),
        'with both places chosen: nothing left to sort, and a reminder to book',
        r.body
      );
      await run(() => $('#saveBtn').click(), null, 500);
      check(await page.evaluate(() => getSaved().length === 1), 'Save in Ready to go saves the trip');
      // Follow me by mistake: Stop ends it with nothing logged
      await run(() => {
        followId = 1; // stands in for a live location watch
        setGo('going');
      }, null, 600);
      const g = await page.evaluate(() => ({stop: !$('#stopBtn').hidden, nw: $('#newBtn').hidden, btn: $('#goBtn').dataset.mode}));
      check(g.stop && g.nw && /^Done it/.test(g.btn), 'while you’re out, Stop shows in place of New route', g);
      await run(() => $('#stopBtn').click(), null, 400);
      const h = await page.evaluate(() => ({
        btn: $('#goBtn').dataset.mode, stop: $('#stopBtn').hidden, f: followId, logged: JSON.parse(localStorage.getItem('milestone-done') || '[]').length
      }));
      check(h.btn === 'Let’s go' && h.stop && h.f == null && !h.logged, 'Stop goes back to Let’s go, following off, nothing logged', h);
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'Activity: recording, two days, restore, do it again, goal',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      // a stand-in Momentum account: signed in or not, its documents, and what's written to it
      await run(() => {
        window.SIGNED = false;
        window.ROWS = [];
        window.UPS = [];
        const q = {in: async () => ({data: window.ROWS, error: null})};
        AI.client = {
          auth: {getSession: async () => ({data: {session: window.SIGNED ? {user: {id: 'u1', email: 'test@example.com'}} : null}})},
          from: () => ({
            select: () => q,
            upsert: async rows => {
              window.UPS.push(...rows);
              return {error: null};
            },
            delete: () => ({match: async () => ({})})
          })
        };
        // positions as Follow me gives them: n points due north, 50 m and a minute apart
        window.walk = (n, from) => {
          const t0 = Date.now();
          for (let i = 0; i < n; i++)
            recPoint({coords: {latitude: from.lat + i * 0.00045, longitude: from.lon, altitude: 100 + i, accuracy: 8}, timestamp: t0 + i * 60e3});
        };
        window.fill = async () => {
          $('#dnKg').value = '70';
          doneCalc();
          $('#doneForm').requestSubmit();
          await new Promise(r => setTimeout(r, 300));
        };
      });
      // 1. a single day, recorded while out
      await run(s => {
        pick(s);
        choose({trip: 'round', miles: 5});
      }, FARNBOROUGH);
      await run(() => plan(), null, 5000);
      await run(() => {
        setGo('going');
        walk(60, {lat: 51.29, lon: -0.75});
        outSave(true);
      });
      const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('milestone-out') || 'null'));
      check(kept && kept.route && kept.pts.length === 60, 'while out, the route and what you’ve recorded are kept on the phone', kept && kept.pts.length);
      // the app reloaded mid-walk: everything comes back, still out
      const t0 = await page.evaluate(() => last.data.t);
      await run(() => {
        const keep = localStorage.getItem('milestone-out');
        clearRoute();
        localStorage.setItem('milestone-out', keep);
        outRestore();
      }, null, 1500);
      const back = await page.evaluate(() => ({t: last && last.data.t, go: GOSTATE, pts: OUT.pts.length, btn: $('#goBtn').dataset.mode}));
      check(back.t === t0 && back.go === 'going' && back.pts === 60 && /^Done it/.test(back.btn), 'reopening the app brings the route back, still out, with the recording', back);
      await run(() => openDone(), null, 800);
      const sheet = await page.evaluate(() => ({use: !!document.querySelector('input[name=dnUse][value=rec]:checked'), txt: $('#doneForm').textContent, day: !!document.querySelector('input[name=dnDay]')}));
      check(sheet.use && /What I recorded · 1\.\d mi, 59 min moving/.test(sheet.txt) && !sheet.day, 'Done it uses what you recorded (about 1.6 mi), and a single day has no day choice', sheet.txt.slice(0, 160));
      await run(() => fill(), null, 800);
      let log = await page.evaluate(() => getDone());
      check(log.length === 1 && log[0].src === 'rec' && log[0].track && log[0].track.length > 10 && log[0].mi > 1.7 && log[0].mi < 1.9, 'the entry has the recorded miles and track', log[0] && {mi: log[0].mi, src: log[0].src, mins: log[0].mins});
      check(await page.evaluate(() => GOSTATE === 'logged' && !localStorage.getItem('milestone-out')), 'then you’re back: nothing left kept as “out”');
      // 2. Stop throws a recording away
      await run(() => {
        GOSTATE = 'ready';
        setGo('going');
        walk(5, {lat: 51.3, lon: -0.75});
        outSave(true);
        notGoing();
      });
      check(await page.evaluate(() => !localStorage.getItem('milestone-out') && !OUT.pts.length && getDone().length === 1), 'Stop: the recording is thrown away, nothing logged');
      // 3. two days, logged a day at a time
      await run(() => {
        choose({trip: 'round', days: 2, miles: 30});
        syncUI();
      });
      await run(() => plan(), null, 6000);
      await run(() => setGo('going'));
      await run(() => openDone(), null, 800);
      let d = await page.evaluate(() => ({
        days: [...document.querySelectorAll('input[name=dnDay]')].map(i => i.value).join(','),
        on: document.querySelector('input[name=dnDay]:checked').value,
        mi: DONE.src.mi,
        plan: Itinerary.daysOf(last.data)
      }));
      check(d.days === '1,2,0' && d.on === '1' && d.mi === d.plan[0].mi, 'a two-day trip: Day 1, Day 2 or both; Day 1 first, with its own miles', d);
      await run(() => fill(), null, 800);
      d = await page.evaluate(() => ({go: GOSTATE, btn: $('#goBtn').dataset.mode, e: getDone()[0]}));
      check(d.go === 'going' && d.btn === 'Done it: log Day 2' && /· Day 1$/.test(d.e.name) && d.e.day === 1, 'after Day 1 you’re still out: Done it: log Day 2', d);
      await run(() => openDone(), null, 800);
      check(await page.evaluate(() => document.querySelector('input[name=dnDay]:checked').value === '2'), 'and Done it now offers Day 2');
      await run(() => fill(), null, 800);
      d = await page.evaluate(() => ({go: GOSTATE, n: getDone().length, names: getDone().slice(0, 2).map(r => r.name)}));
      check(d.go === 'logged' && d.n === 3 && /Day 2$/.test(d.names[0]), 'Day 2 logged: back, with one entry per day', d);
      // 4. both days at once, afterwards
      await run(() => plan(), null, 6000);
      await run(() => setGo('going'));
      await run(() => openDone(), null, 800);
      await run(() => {
        const r = document.querySelector('input[name=dnDay][value="0"]');
        r.checked = true;
        r.dispatchEvent(new Event('change', {bubbles: true}));
      }, null, 600);
      await run(() => {
        $('#dnH').value = '10';
        $('#dnM').value = '0';
      });
      await run(() => fill(), null, 800);
      d = await page.evaluate(() => getDone().filter(r => r.day).slice(0, 2));
      const b1 = d.find(r => r.day === 1),
        b2 = d.find(r => r.day === 2);
      check(
        b1 && b2 && b1.day === 1 && b2.day === 2 && b1.mins + b2.mins === 600 && b1.mins > 0 && b2.mins > 0 && b2.date >= b1.date,
        'both days at once: two entries, the time split between them (Day 2 never dated in the future)',
        d.map(r => ({day: r.day, date: r.date, mins: r.mins}))
      );
      // 5. do it again
      await run(() => {
        setView('act');
        renderDone();
      });
      const tLog = await page.evaluate(() => last.data.t);
      await run(() => {
        clearRoute();
        document.querySelector('[data-dnagain]').click();
      }, null, 1500);
      d = await page.evaluate(() => ({t: last && last.data.t, act: document.body.classList.contains('v-act')}));
      check(d.t === tLog && !d.act, 'Do it again opens the same route in Plan', d);
      // 6. a goal
      await run(() => setView('act'));
      await run(() => document.querySelector('[data-goal]').click());
      await run(() => {
        $('#goalIn').value = '100';
        document.querySelector('[data-goalsave]').click();
      });
      d = await page.evaluate(() => ({t: $('#actStats').textContent, bar: !!document.querySelector('.agbar i'), line: !!document.querySelector('.agline')}));
      check(d.bar && d.line && /of 100 mi this week · [\d.]+ mi to go/.test(d.t), 'a weekly goal: progress, miles to go, and a line on the chart', d.t.slice(0, 200));
      // 7. backup and restore
      await run(() => {
        SIGNED = true;
        putDone(getDone());
      }, null, 3500);
      d = await page.evaluate(() => UPS.find(r => r.col === 'milestone' && r.id === 'activity'));
      check(d && d.data.entries.length === 5 && !d.data.entries.some(e => e.track), 'signed in, the log is backed up to your account (without tracks)', d && d.data.entries.length);
      await run(() => {
        const old = getDone();
        ROWS = [
          {col: 'milestone', id: 'activity', data: {entries: old}},
          {col: 'exercise', id: 'ms-old1', data: {source: 'milestone', date: '2026-11-01', type: 'Walk', durationMin: 90, intensity: 'moderate', caloriesBurned: 400, notes: 'Milestone: Round route · 4.2 mi · 300 ft', distanceMi: 4.2, climbFt: 300, loggedAt: '2026-11-01T12:00:00Z'}},
          {col: 'exercise', id: 'other', data: {date: '2026-11-02', type: 'Gym'}}
        ];
        localStorage.removeItem('milestone-done');
        renderDone();
      });
      await run(() => $('#restoreBtn').click(), null, 1500);
      d = await page.evaluate(() => ({n: getDone().length, old: getDone().find(r => r.id === 'ms-old1'), gym: getDone().some(r => r.id === 'other'), said: $('#status').textContent}));
      check(d.n === 6 && d.old && d.old.name === 'Round route' && d.old.mi === 4.2 && !d.gym, 'Restore brings back the backed-up log and Milestone’s sessions in Momentum (not other exercise)', d);
      await run(() => $('#restoreBtn').click(), null, 1500);
      check(await page.evaluate(() => getDone().length === 6 && /Nothing to restore/.test($('#status').textContent)), 'restoring again adds nothing twice');
      check(!errors.length, 'no errors', errors);
      await ctx.close();
    }
  },
  {
    name: 'Back to car: Park here, Google Maps back the quickest way or the way you came, clear',
    async run(b) {
      const {page, errors, ctx, run} = await openApp(b);
      // count GPS use: Park here and Back to car each take one fix, and nothing watches your position
      await run(() => {
        window.__fix = 0;
        window.__watch = 0;
        const g = navigator.geolocation,
          one = g.getCurrentPosition.bind(g),
          watch = g.watchPosition.bind(g);
        g.getCurrentPosition = (...a) => (window.__fix++, one(...a));
        g.watchPosition = (...a) => (window.__watch++, watch(...a));
      });
      const lbl0 = await page.textContent('#vCar');
      check(lbl0.trim() === 'Park here', 'a Park here button sits beside Plan and Activity', lbl0);
      await page.click('#vCar');
      await page.waitForTimeout(800);
      const saved = await page.evaluate(() => ({
        car: JSON.parse(localStorage.getItem('milestone-car')),
        view: document.body.classList.contains('v-car'),
        card: getComputedStyle($('#carSec')).display !== 'none',
        plan: getComputedStyle($('#planSec')).display,
        lbl: $('#vCar').textContent.trim(),
        text: $('#carBody').textContent,
        undo: !!document.querySelector('#status .undo'),
        mark: !!CAR.mk,
        fix: __fix
      }));
      check(
        saved.car && saved.car.lat === 51.35 && saved.car.lon === -0.72 && saved.fix === 1,
        'one tap saves where you are, from one GPS fix',
        saved
      );
      check(saved.car.addr === 'Farnborough' && /^SU/.test(saved.car.grid), 'with the street or town and the grid reference', saved.car);
      check(saved.view && saved.card && saved.plan === 'none' && saved.lbl === 'Car', 'the Car screen opens; the button now says Car', saved);
      check(/Farnborough/.test(saved.text) && /51\.35000, -0\.72000/.test(saved.text) && saved.mark, 'it shows the place, the coordinates and a car on the map', saved.text);
      check(saved.undo, 'saving offers Undo', saved.undo);
      await page.fill('#carNote', 'By the church gate');
      await page.dispatchEvent('#carNote', 'change');
      const note = await page.evaluate(() => JSON.parse(localStorage.getItem('milestone-car')).note);
      check(note === 'By the church gate', 'a note is kept with the car', note);
      // no route yet: the quickest way only
      await page.click('[data-carback]');
      await page.waitForTimeout(500);
      const q = await page.evaluate(() => [...document.querySelectorAll('.carpick')].map(a => a.href));
      check(
        q.length === 1 && q[0].startsWith('https://www.google.com/maps/dir/?api=1&destination=51.35,-0.72&travelmode=walking'),
        'Back to car: Google Maps walking directions to the car',
        q
      );
      // a planned round walk from the car; part way round, the way back follows it in reverse
      await run(() => setStart({lat: 51.35, lon: -0.72}, 'Car park'), null, 600);
      await run(() => {
        choose({trip: 'round', miles: 10});
        plan();
      }, null, 3500);
      const mid = await page.evaluate(() => last.coords[Math.floor(last.coords.length * 0.6)]);
      await ctx.setGeolocation({latitude: mid[0], longitude: mid[1]});
      await page.click('#vPlan');
      await page.click('#vCar');
      await page.waitForTimeout(300);
      await page.click('[data-carback]');
      await page.waitForTimeout(500);
      const way = await page.evaluate(() => {
        const a = [...document.querySelectorAll('.carpick')].map(x => x.href);
        const u = new URL(a[1] || 'http://x');
        const vias = (u.searchParams.get('waypoints') || '').split('|').filter(Boolean).map(s => s.split(',').map(Number));
        const at = v => nearestOn(last.coords, {lat: v[0], lon: v[1]});
        return {
          n: a.length,
          dest: u.searchParams.get('destination'),
          vias: vias.length,
          onRoute: vias.every(v => at(v).d < 0.05),
          backwards: vias.map(v => at(v).i).every((i, k, arr) => !k || i < arr[k - 1]),
          beforeMe: vias.every(v => at(v).i < last.coords.length * 0.6),
          mi: CAR.back.mi,
          text: $('#carBody').textContent
        };
      });
      check(way.n === 2 && way.dest === '51.35,-0.72', 'two choices: the quickest way and the way I came', way);
      check(way.vias === 3 && way.onRoute && way.backwards && way.beforeMe, 'the way I came: 3 points of the route behind you, in reverse', way);
      check(way.mi > 0 && /mi away as the crow flies/.test(way.text), 'it says how far the car is', way.text);
      // clearing asks first, has Undo, and the route's start stands in (the panel pulled up to reach it)
      await run(() => sheetTo('full'), null, 400);
      await page.click('[data-carclear]');
      await page.waitForTimeout(200);
      await page.click('.cfm [data-cf="1"]');
      await page.waitForTimeout(300);
      const cleared = await page.evaluate(() => ({
        car: localStorage.getItem('milestone-car'),
        lbl: $('#vCar').textContent.trim(),
        text: $('#carBody').textContent,
        undo: !!document.querySelector('#status .undo')
      }));
      check(!cleared.car && cleared.lbl === 'Park here' && cleared.undo, 'Clear the car asks first and offers Undo', cleared);
      check(/Start of your route/.test(cleared.text), 'no car saved: the start of the planned route stands in', cleared.text);
      await page.click('#status .undo');
      await page.waitForTimeout(200);
      const back = await page.evaluate(() => (carGet() || {}).note);
      check(back === 'By the church gate', 'Undo brings the car back', back);
      // after Done it, once back, it offers to clear the car
      await run(() => carAfterWalk(), null, 900);
      const ask = await page.evaluate(() => (document.querySelector('.cfm p') || {}).textContent);
      check(ask === 'You’re back. Clear the car?', 'after Done it it asks to clear the car', ask);
      await page.click('.cfm [data-cf="0"]');
      // forgotten after 24 hours
      const old = await page.evaluate(() => {
        const c = carGet();
        c.at -= 25 * 3600e3;
        localStorage.setItem('milestone-car', JSON.stringify(c));
        return carGet();
      });
      check(old === null, 'a car saved over 24 hours ago is forgotten', old);
      const bat = await page.evaluate(() => ({fix: __fix, watch: __watch, loops: document.getAnimations().filter(a => a.playState === 'running').length}));
      check(bat.fix === 3 && bat.watch === 0 && bat.loops === 0, 'battery: one GPS fix per tap, nothing watching, nothing moving', bat);
      // a 320 px phone: the three buttons fit
      await page.setViewportSize({width: 320, height: 640});
      await page.waitForTimeout(200);
      const fit = await page.evaluate(() => [...document.querySelectorAll('.viewsw button')].every(x => x.scrollWidth <= x.clientWidth));
      check(fit, 'Plan, Activity and Park here fit on a 320 px phone', fit);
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
        'itinDesc',
        'itinBody',
        'poiSec',
        'homeSec',
        'checkSec',
        'wxSec',
        'tripSec',
        'readyBody'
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
      const planned = async (name, set, wait = 4500) => {
        if (set) await run(set);
        await run(() => plan(), null, wait);
        await take(name);
      };
      const pickStay = async (kind, name) => {
        await run(k => document.querySelector(`[data-stay=${k}]`) && document.querySelector(`[data-stay=${k}]`).click(), kind, 6000);
        await take(name);
      };
      await run(() => setStart({lat: 51.29, lon: -0.75}, 'Farnborough'), null, 600);
      await planned('round', () => choose({trip: 'round', miles: 10}), 3500);
      await run(() => $('#poiOpen') && $('#poiOpen').click(), null, 2500);
      await take('round + pubs');
      await planned('half', () => choose({trip: 'half', miles: 20}));
      await planned('half, two days', () => choose({days: 2}));
      await pickStay('night', 'half, two days, place chosen');
      await planned('full', () => choose({days: 1, trip: 'full'}));
      await planned('full + stay at the finish', () => choose({finish: 'stay'}));
      await pickStay('final', 'full + stay at the finish, place chosen');
      await planned('full, two days', () => choose({finish: 'home', days: 2}));
      await pickStay('night', 'full, two days, place chosen');
      await planned('to Windsor and back', () =>
        choose({days: 1, trip: 'to', dest: {lat: 51.45, lon: -0.6, name: 'Windsor'}, back: true})
      );
      await planned('to Windsor one way', () => choose({back: false}));
      await planned('to Windsor, two days', () => choose({days: 2}));
      await pickStay('night', 'to Windsor, two days, place chosen');
      await run(() => document.querySelector('[data-bed-near]').click(), null, 3000);
      await take('find a bed near me');
      await planned('100 mile ride', () => choose({days: 1, act: 'road', trip: 'full', miles: 100}));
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
