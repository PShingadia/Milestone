/* Round-route check: plans 16 loops on the stand-in path network (fakes.js, opts.grid: paths about 850 m apart, with
   dead ends to any turning point off a path) and reports how much of each loop is walked twice, plus requests made.
   Run before and after a change to the loop planner and compare.

   Run: CHROME_PATH=/usr/bin/google-chrome NODE_PATH=$(npm root -g) node --experimental-strip-types --no-warnings tests/loops.js [out.json]
   Writes the results (and every route, for drawing) to out.json (default tests/loops.json). */
'use strict';
const path = require('path'),
  fs = require('fs');
const {chromium} = require('playwright');
const {useFakes} = require('./fakes');

const APP = 'file://' + path.resolve(__dirname, '..', 'index.html');
const NOW = new Date('2026-12-02T08:00:00Z');
const OUT = path.resolve(process.argv[2] || path.join(__dirname, 'loops.json'));
const STARTS = [
  {label: 'Farnborough, Hampshire', lat: 51.29, lon: -0.75},
  {label: 'Crondall', lat: 51.2353, lon: -0.8602},
  {label: 'Fleet', lat: 51.2834, lon: -0.8414},
  {label: 'Ash Vale', lat: 51.2717, lon: -0.7232}
];
const MILES = [4, 6, 8, 12];

(async () => {
  const {repeatKm} = await import('../src/loop.ts');
  const browser = await chromium.launch({executablePath: process.env.CHROME_PATH, args: ['--no-sandbox']});
  const out = {when: new Date().toISOString(), trips: []};
  let n = 0;
  for (const st of STARTS)
    for (const mi of MILES) {
      const ctx = await browser.newContext({viewport: {width: 390, height: 844}});
      const page = await ctx.newPage();
      await page.clock.setFixedTime(NOW);
      const seed = 7 + n++ * 13;
      await page.addInitScript(s => {
        Math.random = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
        localStorage.clear();
      }, seed);
      await useFakes(page, NOW, {grid: true});
      let routes = 0;
      page.on('request', r => {
        if (r.url().includes('brouter.de')) routes++;
      });
      await page.goto(APP);
      await page.waitForTimeout(1000);
      await page.evaluate(s => pick(s), st);
      await page.evaluate(m => setMiles(m), mi);
      await page.waitForTimeout(200);
      routes = 0;
      await page.evaluate(() => {
        plan();
      });
      await page.waitForFunction(() => !PLANNING && last && last.data, null, {timeout: 60000, polling: 50});
      const d = await page.evaluate(() => ({c: last.data.c, km: last.data.km, note: last.data.note || ''}));
      const rep = repeatKm(d.c);
      const t = {id: `${st.label.split(',')[0]} ${mi} mi`, km: d.km, repKm: rep, repPct: (100 * rep) / d.km, routes, note: d.note, c: d.c};
      out.trips.push(t);
      console.log(t.id.padEnd(20), (d.km / 1.609344).toFixed(1).padStart(5) + ' mi', t.repPct.toFixed(1).padStart(5) + '% repeated', String(routes).padStart(3) + ' route requests', d.note ? '· ' + d.note : '');
      await ctx.close();
    }
  const avg = k => out.trips.reduce((s, t) => s + t[k], 0) / out.trips.length;
  out.summary = {
    avgRepPct: avg('repPct'),
    over10: out.trips.filter(t => t.repPct > 10).length,
    worstPct: Math.max(...out.trips.map(t => t.repPct)),
    avgRoutes: avg('routes')
  };
  console.log('\naverage repeated', out.summary.avgRepPct.toFixed(1) + '%', '· loops over 10%:', out.summary.over10, '· worst', out.summary.worstPct.toFixed(1) + '%', '· route requests per loop', out.summary.avgRoutes.toFixed(1));
  fs.writeFileSync(OUT, JSON.stringify(out) + '\n');
  await browser.close();
})().catch(e => {
  console.error(e);
  process.exit(1);
});
