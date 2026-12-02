/* Planning baseline: for a fixed set of trips, how long planning takes in the app and how many requests it makes
   to each service, plus screenshots. Run before and after a change on the same machine and compare.

   The services are the test stand-ins in fakes.js, which answer at once, so the times measure the app's own work
   (route building, drawing, the sections after it), not real network speed. Real-world timings need the live
   services and are measured on a phone separately.

   Run: CHROME_PATH=/usr/bin/google-chrome NODE_PATH=$(npm root -g) node tests/baseline.js [out-dir]
   Writes <out-dir>/baseline.json and <out-dir>/<trip>.png (default out-dir: tests/baseline). */
'use strict';
const path = require('path'),
  fs = require('fs');
const {chromium} = require('playwright');
const {useFakes} = require('./fakes');

const APP = 'file://' + path.resolve(__dirname, '..', 'index.html');
const NOW = new Date('2026-12-02T08:00:00Z');
const OUT = path.resolve(process.argv[2] || path.join(__dirname, 'baseline'));
const FARNBOROUGH = {label: 'Farnborough, Hampshire', lat: 51.29, lon: -0.75};
const GLASGOW = {label: 'Glasgow', lat: 55.8609, lon: -4.2514};

/* The trips measured: each sets the options in the page, then plan() is timed until the route and the sections
   drawn from it are finished. */
const TRIPS = [
  {id: 'round-10mi-hike', start: FARNBOROUGH, set: () => setMiles(10)},
  {
    id: 'half-20mi-hike-stay',
    start: FARNBOROUGH,
    set: () => {
      moreOpen(true);
      $('input[name=trip][value=half]').click();
      $('input[name=stay][value=yes]').click();
      setMiles(20);
    }
  },
  {
    id: 'full-40mi-road-stay',
    start: FARNBOROUGH,
    set: () => {
      $('input[name=act][value=road]').click();
      moreOpen(true);
      $('input[name=trip][value=full]').click();
      $('input[name=stay][value=yes]').click();
      setMiles(40);
    }
  },
  {
    id: 'to-edinburgh-night-on-way',
    start: GLASGOW,
    set: () => {
      moreOpen(true);
      $('input[name=trip][value=to]').click();
      setDest({lat: 55.9533, lon: -3.1883, name: 'Edinburgh'});
      $('input[name=toback][value=one]').click();
      $('input[name=stay][value=yes]').click();
      $('input[name=stayWhere][value=way]').click();
    }
  }
];

(async () => {
  fs.mkdirSync(OUT, {recursive: true});
  const browser = await chromium.launch({executablePath: process.env.CHROME_PATH, args: ['--no-sandbox']});
  const out = {when: new Date().toISOString(), note: 'stand-in services; app-side time only', trips: {}};
  for (const t of TRIPS) {
    const ctx = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2});
    const page = await ctx.newPage();
    await page.clock.setFixedTime(NOW);
    await page.addInitScript(() => {
      let s = 42;
      Math.random = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
      localStorage.clear();
    });
    await useFakes(page, NOW, {});
    await page.goto(APP);
    await page.waitForTimeout(1200);
    await page.evaluate(s => pick(s), t.start);
    await page.evaluate(t.set);
    await page.waitForTimeout(300);
    // count requests from here on, by host
    const hosts = {};
    page.on('request', r => {
      const h = new URL(r.url()).host || 'local';
      if (h !== 'local') hosts[h] = (hosts[h] || 0) + 1;
    });
    const t0 = Date.now();
    await page.evaluate(() => {
      plan();
    });
    // planned: a route is drawn and the app is no longer busy; then let the sections after it settle
    await page.waitForFunction(() => !PLANNING && last && last.data, null, {timeout: 60000, polling: 50});
    const routeMs = Date.now() - t0;
    await page.waitForTimeout(2500);
    const s = await page.evaluate(() => ({
      mi: +(last.km / KM).toFixed(2),
      title: $('#resTitle').textContent,
      sections: [...document.querySelectorAll('section.sec')].filter(x => !x.hidden).map(x => x.id)
    }));
    await page.evaluate(() => sheetTo('full'));
    await page.waitForTimeout(400);
    await page.screenshot({path: path.join(OUT, t.id + '.png')});
    out.trips[t.id] = {routeMs, requests: hosts, total: Object.values(hosts).reduce((a, b) => a + b, 0), ...s};
    console.log(t.id.padEnd(28), String(routeMs).padStart(5) + ' ms', String(out.trips[t.id].total).padStart(3) + ' requests', JSON.stringify(hosts));
    await ctx.close();
  }
  fs.writeFileSync(path.join(OUT, 'baseline.json'), JSON.stringify(out, null, 2) + '\n');
  await browser.close();
})().catch(e => {
  console.error(e);
  process.exit(1);
});
