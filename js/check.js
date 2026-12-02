/* Milestone · check.js: the "Before you go" card. Surfaces, road safety, steep bits, stiles and fords from the
   route's OpenStreetMap tags (sent by BRouter), the weather at your start, and a what-to-take list.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
const SURF = {
  paved: /^(asphalt|paved|concrete.*|paving_stones|sett|chipseal|metal|wood|cobblestone|bricks)$/,
  gravel: /^(compacted|fine_gravel|gravel|pebblestone|unhewn_cobblestone|grass_paver)$/
};
const PAVED_HW =
  /^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|pedestrian|cycleway|footway|steps|road)(_link)?$/;
/* Groups a BRouter way into paved, gravel or rough. */
function surfClass(w) {
  const s = (w.match(/(?:^| )surface=(\S+)/) || [])[1],
    hw = (w.match(/(?:^| )highway=(\S+)/) || [])[1] || '',
    tt = (w.match(/tracktype=(\S+)/) || [])[1];
  if (s) return SURF.paved.test(s) ? 'paved' : SURF.gravel.test(s) ? 'gravel' : 'rough';
  if (hw === 'track') return tt === 'grade1' ? 'paved' : tt === 'grade2' ? 'gravel' : 'rough';
  if (hw === 'path' || hw === 'bridleway' || hw === 'byway') return 'rough';
  return PAVED_HW.test(hw) ? 'paved' : 'rough';
}
/* one pass over BRouter's per-section messages: distances by surface and by concern, plus map lines for the concerns */
function routeCheck(m, act) {
  if (!Array.isArray(m) || m.length < 2) return null;
  const H = m[0],
    I = k => H.indexOf(k),
    di = I('Distance'),
    wi = I('WayTags'),
    ni = I('NodeTags'),
    xi = I('Longitude'),
    yi = I('Latitude');
  if (di < 0 || wi < 0) return null;
  const ck = {
    tot: 0,
    surf: {paved: 0, gravel: 0, rough: 0},
    a: 0,
    b: 0,
    noPave: 0,
    unlit: 0,
    footBike: 0,
    unpavedBike: 0,
    steps: 0,
    stiles: 0,
    gates: 0,
    fords: 0,
    hl: {}
  };
  let prev = null,
    open = {};
  for (const row of m.slice(1)) {
    const d = +row[di] || 0,
      w = ' ' + String(row[wi] || '') + ' ',
      n = ' ' + String(ni >= 0 ? row[ni] || '' : '') + ' ',
      pt = xi >= 0 ? [+row[yi] / 1e6, +row[xi] / 1e6] : null,
      hw = (w.match(/ highway=(\S+)/) || [])[1] || '';
    ck.tot += d;
    const sc = surfClass(w.trim());
    ck.surf[sc] += d;
    const road = /^(trunk|primary|secondary|tertiary|unclassified)(_link)?$/.test(hw);
    const flags = {};
    if (/^(trunk|primary)(_link)?$/.test(hw)) {
      ck.a += d;
      flags.busy = 1;
    } else if (/^secondary(_link)?$/.test(hw)) {
      ck.b += d;
      if (act !== 'road') flags.busy = 1;
    }
    if (
      act === 'hike' &&
      road &&
      !/ sidewalk(:\w+)?=(both|left|right|yes|separate) /.test(w) &&
      !/ foot=designated /.test(w) &&
      !flags.busy
    ) {
      ck.noPave += d;
      flags.noPave = 1;
    }
    if (road && / lit=no /.test(w)) ck.unlit += d;
    if (
      act !== 'hike' &&
      (/^(footway|steps)$/.test(hw) ||
        (/^path$/.test(hw) && !/ bicycle=(yes|designated|permissive) /.test(w)) ||
        / bicycle=no /.test(w))
    ) {
      ck.footBike += d;
      flags.foot = 1;
    }
    if (act === 'road' && sc !== 'paved') {
      ck.unpavedBike += d;
      flags.unpaved = 1;
    }
    if (hw === 'steps') ck.steps++;
    if (/ barrier=stile /.test(n)) ck.stiles++;
    if (/ barrier=(gate|kissing_gate) /.test(n)) ck.gates++;
    if (/ ford=yes /.test(n) || / ford=yes /.test(w)) ck.fords++;
    if (pt) {
      for (const k of ['busy', 'noPave', 'foot', 'unpaved']) {
        if (flags[k]) {
          ck.hl[k] = ck.hl[k] || [];
          if (!open[k]) {
            open[k] = prev ? [prev] : [];
            ck.hl[k].push(open[k]);
          }
          open[k].push(pt);
        } else open[k] = null;
      }
      prev = pt;
    }
  }
  for (const k in ck.hl) {
    ck.hl[k] = ck.hl[k].filter(l => l.length > 1).map(l => l.map(p => [+p[0].toFixed(5), +p[1].toFixed(5)]));
    let n = ck.hl[k].reduce((s, l) => s + l.length, 0);
    let guard = 0;
    while (n > 300 && guard++ < 8) {
      ck.hl[k] = ck.hl[k].map(l => l.filter((_, i) => i % 2 === 0 || i === l.length - 1));
      n = ck.hl[k].reduce((s, l) => s + l.length, 0);
    }
  }
  return ck;
}
/* a detour (pub/café stop) adds its own sections to the route's totals */
function mergeCheck(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  const o = JSON.parse(JSON.stringify(a));
  for (const k of ['tot', 'a', 'b', 'noPave', 'unlit', 'footBike', 'unpavedBike', 'steps', 'stiles', 'gates', 'fords'])
    o[k] = (o[k] || 0) + (b[k] || 0);
  for (const k in b.surf) o.surf[k] = (o.surf[k] || 0) + b.surf[k];
  for (const k in b.hl || {}) o.hl[k] = (o.hl[k] || []).concat(b.hl[k]);
  return o;
}
/* steepest short stretch (over ~150 m), from the route's elevations */
function steepest(c) {
  let best = 0,
    j = 0,
    dist = [0];
  for (let i = 1; i < c.length; i++)
    dist.push(dist[i - 1] + hav({lat: c[i - 1][0], lon: c[i - 1][1]}, {lat: c[i][0], lon: c[i][1]}) * 1000);
  for (let i = 0; i < c.length; i++) {
    while (j < c.length && dist[j] - dist[i] < 150) j++;
    if (j >= c.length) break;
    if (c[i][2] == null || c[j][2] == null) continue;
    const g = (Math.abs(c[j][2] - c[i][2]) / (dist[j] - dist[i])) * 100;
    if (g > best) best = g;
  }
  return Math.round(best);
}
const MI = m => m / 1609.344,
  miTxt = m => (MI(m) < 0.1 ? Math.round(m / 10) * 10 + ' metres' : MI(m).toFixed(1) + ' mi');
/* ---- weather from Open-Meteo (free, no key) for the start point and the hours you'd be out ---- */
const WX = {};
async function weatherFor(p) {
  const k = p.lat.toFixed(2) + ',' + p.lon.toFixed(2);
  if (WX[k] && Date.now() - WX[k].t < 20 * 60e3) return WX[k].j;
  const j = await getJSON(
    `https://api.open-meteo.com/v1/forecast?latitude=${p.lat.toFixed(3)}&longitude=${p.lon.toFixed(3)}&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,weather_code,is_day&daily=sunrise,sunset,weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max&wind_speed_unit=mph&timezone=Europe%2FLondon&past_days=2&forecast_days=4`,
    {},
    12000
  );
  WX[k] = {t: Date.now(), j};
  return j;
}
/* The forecast for the hours you would be out: temperature range, rain chance, wind and sunset. */
function wxSummary(j, from, hours) {
  const h = j.hourly,
    t0 = +from,
    t1 = t0 + Math.max(1, hours) * 3600e3,
    idx = [];
  h.time.forEach((t, i) => {
    const ms = Date.parse(t);
    if (ms >= t0 - 3600e3 && ms <= t1) idx.push(i);
  });
  if (!idx.length) return null;
  const pick = (a, f) =>
    idx
      .map(i => a[i])
      .filter(v => v != null)
      .reduce((x, v) => f(x, v));
  const past = h.time
    .map((t, i) => [Date.parse(t), h.precipitation[i]])
    .filter(([ms]) => ms < t0 && ms >= t0 - 48 * 3600e3)
    .reduce((s, [, v]) => s + (v || 0), 0);
  const day = new Date(t0).toISOString().slice(0, 10),
    di = j.daily.time.indexOf(day);
  return {
    tMin: Math.round(pick(h.temperature_2m, Math.min)),
    tMax: Math.round(pick(h.temperature_2m, Math.max)),
    feels: Math.round(pick(h.apparent_temperature, Math.min)),
    rain: pick(h.precipitation_probability, Math.max),
    dir: (() => {
      let a = 0,
        b = 0;
      idx.forEach(i => {
        const r = ((h.wind_direction_10m[i] || 0) * Math.PI) / 180,
          v = h.wind_speed_10m[i] || 0;
        a += Math.sin(r) * v;
        b += Math.cos(r) * v;
      });
      return a || b ? ((Math.atan2(a, b) * 180) / Math.PI + 360) % 360 : null;
    })(),
    wind: Math.round(pick(h.wind_speed_10m, Math.max)),
    gust: Math.round(pick(h.wind_gusts_10m, Math.max)),
    uv: pick(h.uv_index, Math.max),
    wet48: Math.round(past * 10) / 10,
    sunset: di >= 0 ? Date.parse(j.daily.sunset[di]) : null,
    sunrise: di >= 0 ? Date.parse(j.daily.sunrise[di]) : null
  };
}
/* ---- the card ---- */
let CHK_LAYER = null;
function checkHighlight(on) {
  if (!CHK_LAYER) CHK_LAYER = L.layerGroup().addTo(map);
  CHK_LAYER.clearLayers();
  const ck = last && last.data && last.data.check;
  if (!on || !ck) return;
  const col = {busy: '#ff4d4f', noPave: '#ffb020', foot: '#c77dff', unpaved: '#b08968'};
  for (const k in ck.hl)
    for (const l of ck.hl[k])
      L.polyline(l, {color: col[k] || '#ff4d4f', weight: 7, opacity: 0.95, dashArray: '10 7', lineCap: 'butt'}).addTo(
        CHK_LAYER
      );
}
/* Before you go: surfaces, road-safety notes, the weather for your hours and what to take. */
async function renderCheck(d) {
  const sec = $('#checkSec'),
    box = $('#checkCard');
  if (!sec) return;
  checkHighlight(false);
  const ck = d.check,
    half = d.trip === 'half',
    x = half ? 2 : 1,
    act = d.act,
    walk = act === 'hike';
  sec.hidden = false;
  let h = '';
  if (ck && ck.tot) {
    const t = ck.surf.paved + ck.surf.gravel + ck.surf.rough || 1,
      p = k => Math.round((ck.surf[k] / t) * 100);
    const pp = [
      ['paved', 'Tarmac / paved', p('paved')],
      ['gravel', 'Gravel / compacted', p('gravel')],
      ['rough', 'Dirt, grass & mud', p('rough')]
    ].filter(s => s[2] > 0);
    h += `<p class="cklbl">Surface</p><div class="surfbar">${pp.map(s => `<i class="${s[0]}" style="width:${s[2]}%"></i>`).join('')}</div><div class="surfleg">${pp.map(s => `<span><i class="${s[0]}"></i>${s[1]} <b>${s[2]}%</b></span>`).join('')}</div>`;
    const notes = [],
      ok = [];
    if (ck.a * x > 100)
      notes.push([
        'busy',
        `${miTxt(ck.a * x)} on A-roads${walk ? ': walk facing traffic, single file' : ': busy traffic'}`
      ]);
    if (walk && ck.b * x > 100) notes.push(['busy', `${miTxt(ck.b * x)} on B-roads`]);
    if (walk && ck.noPave * x > 150) notes.push(['noPave', `${miTxt(ck.noPave * x)} of lanes with no pavement`]);
    if (!walk && ck.footBike * x > 100)
      notes.push(['foot', `${miTxt(ck.footBike * x)} on paths where cycling may not be allowed: walk the bike`]);
    if (act === 'road' && ck.unpavedBike * x > 100)
      notes.push(['unpaved', `${miTxt(ck.unpavedBike * x)} unsurfaced: slow down, or walk it`]);
    if (ck.unlit * x > 300) notes.push(['', `${miTxt(ck.unlit * x)} of unlit road`]);
    const st = steepest(d.c);
    if (st >= (walk ? 18 : 12))
      notes.push([
        '',
        `Steepest stretch about ${st}%${walk ? ': take it steady, poles help' : ': a big climb or a fast descent'}`
      ]);
    if (ck.steps)
      notes.push([
        '',
        `${ck.steps * x} flight${ck.steps * x === 1 ? '' : 's'} of steps${walk ? '' : ': carry the bike'}`
      ]);
    if (ck.stiles)
      notes.push([
        '',
        `${ck.stiles * x} stile${ck.stiles * x === 1 ? '' : 's'}${walk ? ': awkward with dogs' : ': lift the bike over'}`
      ]);
    if (ck.fords) notes.push(['', `${ck.fords * x} ford${ck.fords * x === 1 ? '' : 's'}: may be deep after rain`]);
    if (!notes.length)
      ok.push(
        walk
          ? 'No busy roads or pavement-less lanes found on this route.'
          : 'No busy A-roads or no-cycling paths found on this route.'
      );
    h += `<p class="cklbl">Safety check</p><ul class="cklist">${notes.map(n => `<li class="${n[0] ? 'warn ' + n[0] : ''}">${esc(n[1])}</li>`).join('')}${ok.map(o => `<li class="ok">${esc(o)}</li>`).join('')}</ul>`;
    if (Object.keys(ck.hl || {}).some(k => ck.hl[k].length))
      h += `<button type="button" class="pill" id="ckShow">${ic('route')}Show these on the map</button>`;
  } else h += '<p class="note">Surface and road details aren’t available for this route.</p>';
  h += `<p class="cklbl">Weather &amp; what to take</p><div id="ckWx"><div class="status"><span class="spin"></span><span>Checking the forecast…</span></div></div>`;
  h += `<p class="note" style="margin:10px 2px 0">From OpenStreetMap and Open-Meteo. Check for closures and flooding on the day.</p>`;
  box.innerHTML = h;
  const hoursAll = (last && last.hours) || estHours(d),
    hours = hoursAll * stayDay1Frac(d),
    from = Math.max(Date.now(), +d.leave || 0),
    gen = (renderCheck.g = (renderCheck.g || 0) + 1);
  let w = null,
    j = null;
  try {
    j = await weatherFor(d.start);
    w = wxSummary(j, new Date(from), hours);
  } catch (e) {}
  // two-day trips: Day 2's forecast is for where you slept, from the Day 2 setting-off time
  let w2 = null;
  const night = stayNight(d),
    from2 = d.stay ? stayDay2(d) : 0,
    h2 = hoursAll - hours;
  if (night)
    try {
      w2 = wxSummary(await weatherFor(night), new Date(from2), Math.max(1, h2));
    } catch (e) {}
  if (gen !== renderCheck.g || !$('#ckWx')) return;
  $('#ckWx').innerHTML =
    (d.stay ? `<p class="cklbl">Day 1 · ${esc(dayWhen(from))}</p>` : '') +
    kitHtml(d, w, hours, from, j, w2) +
    (d.stay ? stayDay2Html(d, w2, night, from2, h2) : '');
  try {
    sunsetMark(w, from, hours);
  } catch (e) {}
}
/* The what-to-take list, built from the weather, length, terrain and activity. */
function kitHtml(d, w, hours, from, j, w2) {
  const act = d.act,
    walk = act === 'hike',
    ck = d.check,
    t = ck ? ck.surf.paved + ck.surf.gravel + ck.surf.rough || 1 : 1,
    rough = ck ? ck.surf.rough / t : 0,
    loose = ck ? (ck.surf.rough + ck.surf.gravel) / t : 0;
  const mon = new Date(from).getMonth(),
    winter = mon >= 9 || mon <= 2,
    wet = (w ? w.wet48 >= 5 || w.rain >= 50 : winter) || !!(w2 && w2.rain >= 50), // either day
    finish = from + hours * 3600e3,
    items = [];
  const add = (icon, text) => items.push(`<li><span>${icon}</span>${esc(text)}</li>`);
  let wx = '';
  if (w) {
    const when = new Date(from).toLocaleString('en-GB', {weekday: 'short', hour: '2-digit', minute: '2-digit'});
    wx = `<div class="wxline"><b>${w.tMin === w.tMax ? w.tMax : w.tMin + '–' + w.tMax}°C</b><span>feels ${w.feels}°C</span><span>${w.rain}% rain</span><span class="wxwind">${w.dir != null ? `<svg class="warrow" viewBox="0 0 24 24" style="transform:rotate(${Math.round(w.dir + 180)}deg)" aria-hidden="true"><path d="M12 3v18M5 10l7-7 7 7"/></svg>` : ''}wind ${w.wind} mph${w.dir != null ? ' from the ' + compass8(w.dir) : ''}${w.gust >= w.wind + 10 ? ' (gusts ' + w.gust + ')' : ''}</span>${w.sunset ? `<span>sunset ${new Date(w.sunset).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'})}</span>` : ''}</div><p class="note" style="margin:2px 2px 8px">For ${when}, about ${fmtTime(hours)} out${w.wet48 >= 1 ? ` · ${w.wet48} mm of rain in the last 2 days` : ''}</p>`;
  } else
    wx =
      '<p class="note" style="margin:2px 2px 8px">Forecast not available right now, so this list uses the time of year.</p>';
  // feet
  if (walk) {
    if (rough > 0.25)
      add(
        '🥾',
        wet
          ? 'Waterproof walking boots: expect mud on the ' + Math.round(rough * 100) + '% that’s dirt, grass or mud'
          : 'Walking boots or trail shoes for the rough sections'
      );
    else if (loose > 0.3) add('👟', 'Trail shoes or boots: good grip on gravel and tracks');
    else add('👟', 'Comfortable trainers are fine: mostly paved');
    if (wet && rough > 0.15) add('🧦', 'Spare socks in a bag');
  } else if (act === 'road')
    add('🚴', 'Road shoes are fine' + (ck && ck.unpavedBike > 200 ? ', but expect a short rough stretch' : ''));
  else add('🚵', wet ? 'MTB or flat shoes; it’ll be muddy, so mudguards and a cloth help' : 'MTB or flat shoes');
  // clothes
  const f = w ? w.feels : winter ? 3 : 12;
  if (f <= 0) add('🧤', 'Warm layers, hat and gloves. Watch for ice on paths and bridges');
  else if (f <= 7) add('🧥', 'Warm mid-layer, hat and gloves');
  else if (f <= 13) add('🧥', 'A light warm layer for the top and the stops');
  else add('👕', 'Light clothes, plus a layer for stops');
  if (!w || w.rain >= 35 || (winter && !w))
    add('🌧', 'Waterproof jacket' + (w && w.rain >= 70 && walk ? ' and overtrousers' : ''));
  if (w && (w.wind >= 20 || w.gust >= 35))
    add('💨', `Windproof layer: gusts up to ${w.gust} mph, worse on high ground`);
  if (!walk && f <= 7) add('🧤', 'Long-finger gloves and overshoes or thick socks');
  if (w && w.uv >= 4) add('🧴', 'Sun cream and a cap: UV ' + Math.round(w.uv));
  // light
  if (w && w.sunset && (from > w.sunset || (w.sunrise && from < w.sunrise)))
    add(
      '🔦',
      (walk ? 'Head torch' : 'Front and rear lights') +
        ': it’s dark when you set off' +
        (from > w.sunset
          ? ` (sunset ${new Date(w.sunset).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'})})`
          : '')
    );
  else if (w && w.sunset && finish > w.sunset - 20 * 60e3)
    add(
      '🔦',
      (walk ? 'Head torch' : 'Front and rear lights') +
        `: you’d finish around ${new Date(finish).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'})}, after sunset` +
        (w.sunset - hours * 3600e3 > Date.now() + 5 * 60e3
          ? `. Set off by ${new Date(w.sunset - hours * 3600e3).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'})} to finish in daylight`
          : '')
    );
  else if (!walk) add('💡', 'Lights anyway: they make you easier to see');
  // fuel
  const hot = w && w.tMax >= 20,
    litres = Math.max(0.5, Math.round((hours * (walk ? 0.4 : 0.6) + (hot ? hours * 0.3 : 0)) * 2) / 2);
  add('💧', `About ${litres} litre${litres === 1 ? '' : 's'} of water`);
  if (hours >= 4) add('🥪', 'Lunch and snacks');
  else if (hours >= 1.5) add('🍌', 'A snack or two');
  // kit & safety
  if (!walk)
    add(
      '🛠',
      act === 'road'
        ? 'Spare tube, pump, tyre levers and a mini tool'
        : 'Spare tube or plug kit, pump, mini tool and a chain link'
    );
  if (act !== 'hike') add('⛑', 'Helmet');
  if (hours >= 3) add('🔋', 'Charged phone and a power bank');
  if ((d.rural || 0) > 0.65 && hours >= 2.5)
    add('🗺', 'Tell someone your route, and save it offline in Komoot or OS Maps: signal can drop in the countryside');
  if (walk && ck && ck.stiles >= 3) add('🐕', 'Several stiles: plan how you’ll lift a dog over');
  let wind = '';
  try {
    wind = j ? windHtml(d, j, from, hours) : '';
  } catch (e) {}
  if (d.stay) {
    add('🛏', 'Overnight things: toothbrush, phone charger, a change of clothes');
    if (!walk) add('🔒', 'A bike lock, and ask where you can keep the bike overnight');
  }
  return wx + wind + `<ul class="kit">${items.join('')}</ul>`;
}
document.addEventListener('click', e => {
  if (e.target.closest('#ckShow')) {
    const b = e.target.closest('#ckShow'),
      on = !b.classList.contains('on');
    b.classList.toggle('on', on);
    b.lastChild.textContent = on ? 'Hide from the map' : 'Show these on the map';
    checkHighlight(on);
    if (on && CHK_LAYER && CHK_LAYER.getLayers().length) {
      try {
        map.fitBounds(L.featureGroup(CHK_LAYER.getLayers()).getBounds(), {padding: [60, 60], maxZoom: 16});
      } catch (x) {}
      $('#map').scrollIntoView({behavior: 'smooth', block: 'start'});
    }
  }
});

/* ---- Weather card for the chosen start: next 12 hours, the next 4 days, and the driest time to go today ---- */
const WICON = (c, day) =>
  c === 0
    ? day
      ? '☀️'
      : '🌙'
    : c <= 2
      ? day
        ? '🌤'
        : '☁️'
      : c === 3
        ? '☁️'
        : c <= 48
          ? '🌫'
          : c <= 57
            ? '🌦'
            : c <= 67
              ? '🌧'
              : c <= 77
                ? '🌨'
                : c <= 82
                  ? '🌦'
                  : c <= 86
                    ? '🌨'
                    : '⛈';
const WTEXT = c =>
  c === 0
    ? 'Clear'
    : c <= 2
      ? 'Partly cloudy'
      : c === 3
        ? 'Cloudy'
        : c <= 48
          ? 'Fog'
          : c <= 57
            ? 'Drizzle'
            : c <= 67
              ? 'Rain'
              : c <= 77
                ? 'Snow'
                : c <= 82
                  ? 'Showers'
                  : c <= 86
                    ? 'Snow showers'
                    : 'Thunderstorms';
/* The Weather card for the start: next 12 hours, the next 4 days and the driest time to go today. */
async function renderWeatherCard() {
  const sec = $('#wxSec');
  if (!sec) return;
  if (!start) {
    sec.hidden = true;
    return;
  }
  sec.hidden = false;
  const box = $('#wxCard'),
    gen = (renderWeatherCard.g = (renderWeatherCard.g || 0) + 1),
    place = ($('#startIn').value || 'your start').split(',')[0];
  $('#wxPlace').textContent = !/my location|pinned/i.test(place)
    ? place
    : start.name
      ? 'near ' + start.name
      : 'where you start';
  if (!box.innerHTML)
    box.innerHTML = '<div class="status"><span class="spin"></span><span>Getting the forecast…</span></div>';
  let j;
  try {
    j = await weatherFor(start);
  } catch (e) {
    if (gen === renderWeatherCard.g)
      box.innerHTML =
        '<p class="note">Forecast not available right now. <button type="button" class="pill" id="wxRetry">Try again</button></p>';
    return;
  }
  if (gen !== renderWeatherCard.g) return;
  const h = j.hourly,
    now = Date.now(),
    idx = [];
  h.time.forEach((t, i) => {
    const ms = Date.parse(t);
    if (ms >= now - 3600e3 && idx.length < 13) idx.push(i);
  });
  const hh = idx
    .map(
      i =>
        `<div class="wxh"><small>${i === idx[0] ? 'Now' : new Date(Date.parse(h.time[i])).toLocaleTimeString('en-GB', {hour: '2-digit'})}</small><span>${WICON(h.weather_code[i], h.is_day[i])}</span><b>${Math.round(h.temperature_2m[i])}°</b><small class="${h.precipitation_probability[i] >= 50 ? 'wet' : ''}">${h.precipitation_probability[i]}%</small></div>`
    )
    .join('');
  const D = j.daily,
    today = new Date().toISOString().slice(0, 10),
    di = D.time.indexOf(today),
    days = D.time
      .map((t, i) => i)
      .filter(i => D.time[i] >= today)
      .slice(0, 4);
  const dd = days
    .map(
      i =>
        `<div class="wxd"><b>${i === di ? 'Today' : new Date(D.time[i] + 'T12:00').toLocaleDateString('en-GB', {weekday: 'short'})}</b><span>${WICON(D.weather_code[i], 1)}</span><span>${Math.round(D.temperature_2m_max[i])}° <small>${Math.round(D.temperature_2m_min[i])}°</small></span><small>${D.precipitation_probability_max[i]}% rain · ${Math.round(D.wind_speed_10m_max[i])} mph</small></div>`
    )
    .join('');
  // driest 3-hour daylight window: rest of today, or tomorrow if today's light has gone
  const fmt = t => new Date(t).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'});
  function driest(dx) {
    if (dx < 0 || dx >= D.time.length) return null;
    const sr = Date.parse(D.sunrise[dx]),
      ss = Date.parse(D.sunset[dx]);
    let best = null;
    for (let k = 0; k < h.time.length; k++) {
      const t = Date.parse(h.time[k]);
      if (t < Math.max(now, sr) - 1800e3 || t + 3 * 3600e3 > ss + 1800e3) continue;
      const w = [k, k + 1, k + 2].filter(x => x < h.time.length),
        r = Math.max(...w.map(x => h.precipitation_probability[x])),
        tm = w.reduce((s2, x) => s2 + h.temperature_2m[x], 0) / w.length,
        sc = r - tm * 0.5;
      if (!best || sc < best.sc) best = {r, sc, t, ss};
    }
    return best;
  }
  let best = driest(di),
    when = 'today';
  if (!best) {
    best = driest(di + 1);
    when = 'tomorrow';
  }
  const cur = idx[0],
    tip = best
      ? `Driest time ${when}: <b>${fmt(best.t)}–${fmt(best.t + 3 * 3600e3)}</b> (${best.r}% chance of rain). Sunset ${fmt(best.ss)}.`
      : '';
  box.innerHTML = `<div class="wxnow"><span class="big">${WICON(h.weather_code[cur], h.is_day[cur])}</span><div><b>${Math.round(h.temperature_2m[cur])}°C</b> ${WTEXT(h.weather_code[cur])}<small>Feels ${Math.round(h.apparent_temperature[cur])}°C · wind ${Math.round(h.wind_speed_10m[cur])} mph, gusts ${Math.round(h.wind_gusts_10m[cur])}${j.hourly.precipitation.slice(0, 48).reduce((s, v) => s + (v || 0), 0) >= 5 ? ' · wet underfoot after recent rain' : ''}</small></div></div>
  <div class="wxhours">${hh}</div>${tip ? `<p class="wxtip">${tip}</p>` : ''}<div class="wxdays">${dd}</div><p class="note" style="margin:8px 2px 0">Forecast by Open-Meteo, updated every 20 minutes.</p>`;
}
document.addEventListener('click', e => {
  if (e.target.closest('#wxRetry')) {
    $('#wxCard').innerHTML = '';
    renderWeatherCard();
  }
});
setInterval(() => {
  if (start && document.visibilityState === 'visible') renderWeatherCard();
}, 20 * 60e3);

/* 'Wednesday from 09:00' */
const dayWhen = t =>
  new Date(t).toLocaleDateString('en-GB', {weekday: 'long'}) +
  ' from ' +
  new Date(t).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'});
/* Two-day trips, Day 2: the forecast where you slept, and whether you'd finish before dark (or, when Day 2 is
   just the journey home, the weather for setting off home). */
function stayDay2Html(d, w2, night, from2, h2) {
  const moves = stayDay2Moves(d),
    head = `<p class="cklbl">Day 2 · ${esc(dayWhen(from2))} · ${esc(night ? night.name : 'where you stay')}</p>`;
  if (!w2) return head + '<p class="note">The forecast for Day 2 isn’t available yet.</p>';
  const line = `<div class="wxline"><b>${w2.tMin === w2.tMax ? w2.tMax : w2.tMin + '–' + w2.tMax}°C</b><span>feels ${w2.feels}°C</span><span>${w2.rain}% rain</span><span>wind ${w2.wind} mph</span></div>`;
  if (!moves)
    return (
      head +
      line +
      '<p class="note" style="margin:6px 2px 0">Day 2 is the journey home, so this is the weather for setting off.</p>'
    );
  const fin = from2 + h2 * 3600e3,
    hm = t => new Date(t).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'}),
    dark = w2.sunset && fin > w2.sunset;
  return (
    head +
    line +
    `<p class="note" style="margin:6px 2px 0">${
      dark
        ? `⚠ You’d finish about ${hm(fin)}, after sunset (${hm(w2.sunset)}). Set off earlier on Day 2, or take lights.`
        : `You’d finish about ${hm(fin)}${w2.sunset ? `, before sunset (${hm(w2.sunset)})` : ''}.`
    }</p>`
  );
}

/* Weather card on two-day trips: a Day 2 line for where you slept, from the Day 2 setting-off time. */
async function wxDay2(d) {
  let el = $('#wxDay2');
  if (!el) {
    el = document.createElement('div');
    el.id = 'wxDay2';
    $('#wxCard').after(el);
  }
  const night = stayNight(d);
  if (!night) {
    el.innerHTML = '';
    return;
  }
  const from2 = stayDay2(d),
    g = (wxDay2.g = (wxDay2.g || 0) + 1);
  let w2 = null;
  try {
    w2 = wxSummary(
      await weatherFor(night),
      new Date(from2),
      Math.max(1, stayHours(d, (last && last.hours) || estHours(d)).h2)
    );
  } catch (e) {}
  if (g !== wxDay2.g) return;
  el.innerHTML = `<div class="wxday2"><p class="cklbl">Day 2 · ${esc(dayWhen(from2))} · ${esc(night.name)}</p>${
    w2
      ? `<div class="wxline"><b>${w2.tMin === w2.tMax ? w2.tMax : w2.tMin + '–' + w2.tMax}°C</b><span>feels ${w2.feels}°C</span><span>${w2.rain}% rain</span><span>wind ${w2.wind} mph</span></div>`
      : '<p class="note">The forecast for Day 2 isn’t available yet.</p>'
  }</div>`;
}
