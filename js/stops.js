/* Milestone · stops.js: Food & drink stops planned into a route.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
/* ---------- food & drink ---------- */
const STOPQ = {cafe: '^cafe$', pub: '^(pub|bar)$'},
  STOPN = {cafe: 'café', pub: 'pub'};
function pointAt(c, f) {
  let tot = 0;
  const seg = [];
  for (let i = 1; i < c.length; i++) {
    const d = hav({lat: c[i - 1][0], lon: c[i - 1][1]}, {lat: c[i][0], lon: c[i][1]});
    seg.push(d);
    tot += d;
  }
  let want = tot * f;
  for (let i = 0; i < seg.length; i++) {
    if (want <= seg[i]) return {lat: c[i + 1][0], lon: c[i + 1][1]};
    want -= seg[i];
  }
  return {lat: c[c.length - 1][0], lon: c[c.length - 1][1]};
}
const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'],
  fmtM = m => {
    m = ((m % 1440) + 1440) % 1440;
    return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  };
/* Is a place open at time t? Reads OpenStreetMap opening_hours; returns open/closed/unknown with a short note. */
function ohState(oh, t) {
  if (!oh) return {st: 'unknown'};
  oh = oh.trim();
  if (oh === '24/7') return {st: 'open', txt: 'Open 24 hours'};
  const dow = (t.getDay() + 6) % 7,
    mins = t.getHours() * 60 + t.getMinutes();
  let matched = false,
    ranges = [];
  for (let r of oh.split(';')) {
    r = r.trim();
    if (!r || /^PH\b/.test(r)) continue;
    const m = r.match(/^((?:[A-Z][a-z](?:-[A-Z][a-z])?)(?:\s*,\s*[A-Z][a-z](?:-[A-Z][a-z])?)*)?\s*(.*)$/);
    if (!m) return {st: 'unknown'};
    let applies = !m[1];
    if (m[1])
      for (const seg of m[1].split(',')) {
        const [x, y] = seg.trim().split('-'),
          ia = DAYS.indexOf(x),
          ib = y ? DAYS.indexOf(y) : ia;
        if (ia < 0 || ib < 0) return {st: 'unknown'};
        if (ia <= ib ? dow >= ia && dow <= ib : dow >= ia || dow <= ib) applies = true;
      }
    if (!applies) continue;
    const tp = m[2].trim();
    if (/^(off|closed)$/i.test(tp)) {
      matched = true;
      ranges = [];
      continue;
    }
    const rs = [];
    for (const tr of tp.split(',')) {
      const q = tr.trim().match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\+?$/);
      if (!q) return {st: 'unknown'};
      let a = +q[1] * 60 + +q[2],
        e = +q[3] * 60 + +q[4];
      if (e <= a) e += 1440;
      rs.push([a, e]);
    }
    matched = true;
    ranges = rs;
  }
  if (!matched) return {st: 'closed', txt: 'Closed that day'};
  const cur = ranges.find(([a, e]) => mins >= a && mins < e);
  if (cur) return {st: 'open', txt: 'until ' + fmtM(cur[1])};
  const nx = ranges.find(([a]) => a > mins);
  return {st: 'closed', txt: nx ? 'opens ' + fmtM(nx[0]) : 'closed for the day'};
}
const YES = v => v && !/^(no|none)$/i.test(v);
/* Useful facts from a place's map tags (food, outdoor seating, dogs, real ale and so on). */
function facts(t) {
  const f = [];
  if (t.cuisine)
    f.push(
      t.cuisine
        .split(';')
        .slice(0, 2)
        .map(x => x.replace(/_/g, ' '))
        .join(', ')
    );
  if (YES(t.dog)) f.push('Dog friendly');
  if (YES(t.outdoor_seating) || YES(t.beer_garden) || t.garden)
    f.push(t.amenity === 'cafe' ? 'Outdoor seating' : 'Beer garden');
  if (YES(t.real_ale)) f.push('Real ale');
  if (t.wheelchair === 'yes') f.push('Wheelchair access');
  if (t.wheelchair === 'limited') f.push('Limited wheelchair access');
  if (YES(t.internet_access)) f.push('Wi-Fi');
  if (YES(t['diet:vegetarian'])) f.push('Vegetarian options');
  if (YES(t['diet:vegan'])) f.push('Vegan options');
  if (YES(t['payment:cards']) || YES(t['payment:contactless'])) f.push('Cards accepted');
  if (t.brewery) f.push(t.brewery.split(';')[0]);
  return f.slice(0, 7);
}
/* Cafés or pubs within rad metres of a point, with whether each is open when you would arrive (eta). */
async function findStops(p, kind, rad, eta, pool) {
  let j = null;
  if (pool) {
    const re = new RegExp(STOPQ[kind]);
    j = {
      elements: pool.filter(
        e =>
          e.tags &&
          re.test(e.tags.amenity || '') &&
          (() => {
            const q = pt(e);
            return q.lat != null && hav(p, q) * 1000 <= rad;
          })()
      )
    };
  }
  if (!j)
    j = await overpass(`nwr["amenity"~"${STOPQ[kind]}"]["name"](around:${rad},${p.lat},${p.lon});out center tags;`);
  return j.elements
    .map(pt)
    .filter(e => e.lat && e.tags.name && e.tags.access !== 'private' && e.tags.disused !== 'yes')
    .map(e => {
      const t = e.tags;
      const kh = t['opening_hours:kitchen'] || t.kitchen_hours || t['food:opening_hours'] || '';
      const o = ohState(t.opening_hours, eta),
        k = kh ? ohState(kh, eta) : null;
      const food = kh || YES(t.food) || t.amenity === 'cafe' || !!t.cuisine;
      const addr = [
        [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '),
        t['addr:city'] || t['addr:village'] || t['addr:town'] || t['addr:suburb'],
        t['addr:postcode']
      ]
        .filter(Boolean)
        .join(', ');
      return {
        name: t.name,
        lat: e.lat,
        lon: e.lon,
        type: t.amenity === 'cafe' ? 'cafe' : 'pub',
        hours: t.opening_hours || '',
        open: o,
        kitchen: kh,
        kopen: k,
        food,
        facts: facts(t),
        addr,
        desc: (t.description || '').slice(0, 200),
        phone: t.phone || t['contact:phone'] || '',
        web: t.website || t['contact:website'] || '',
        d: hav(p, e)
      };
    })
    .map(x => ({
      ...x,
      score:
        {open: 0, unknown: 1, closed: 3}[x.open.st] +
        (x.type === 'pub' && !x.food ? 0.4 : 0) +
        (x.kopen?.st === 'closed' ? 0.6 : 0) +
        x.d * 0.35
    }))
    .sort((a, b) => a.score - b.score);
}
function leaveDate() {
  const v = $('#leaveIn').value,
    // the new planner can also set a date (Planner in js/planner.js)
    day = typeof Planner !== 'undefined' ? Planner.leaveDay() : '';
  if (day) {
    const [y, mo, dd] = day.split('-').map(Number),
      [h, m] = (v || '09:00').split(':').map(Number),
      d = new Date(y, mo - 1, dd, h, m, 0, 0);
    return d < new Date() ? new Date() : d;
  }
  if (!v) return new Date();
  const [h, m] = v.split(':').map(Number),
    d = new Date();
  d.setHours(h, m, 0, 0);
  if (d - Date.now() < -30 * 60000) d.setDate(d.getDate() + 1);
  return d;
}
/* The café and pub stops ticked in Plan your trip (halfway or at the end). */
function wantedStops() {
  const a = [],
    one = val('trip') === 'full',
    w = n => (one ? val(n) : 'half');
  if ($('#wantCafe').checked) a.push({kind: 'cafe', where: w('cafeWhere')});
  if ($('#wantPub').checked) a.push({kind: 'pub', where: w('pubWhere')});
  return a;
}
/* Rounds route coordinates (5 decimals, whole metres of height) so saved routes stay small. */
const rc = r => r.coords.map(x => [+x[0].toFixed(5), +x[1].toFixed(5), x[2] == null ? null : Math.round(x[2])]);
/* Finds the planned café and pub stops for a route and, where one is off the route, re-routes past it. */
async function applyStops(d) {
  const want = d.stops || [];
  if (!want.length) return d;
  const c = d.c,
    tail = {lat: c[c.length - 1][0], lon: c[c.length - 1][1]},
    oneWay = tripOneWay(d),
    finish = oneWay ? tail : d.start;
  const halves = want.filter(w => w.where === 'half').sort((a, b) => (a.kind === 'cafe' ? -1 : 1));
  const leave = new Date(d.leave),
    H = estHours(d),
    out = [],
    rad = d.act === 'hike' ? 1610 : 3220,
    spots = [];
  for (const w of want) {
    let f, anchor;
    if (w.where === 'end') {
      f = 1;
      anchor = finish;
    } else if (d.trip === 'half') {
      const i = halves.indexOf(w);
      f = halves.length === 2 && i === 0 ? 0.4 : 0.5;
      anchor = halves.length === 2 && i === 0 ? pointAt(c, 0.8) : tail;
    } else {
      const i = halves.indexOf(w);
      f = halves.length === 2 ? (i === 0 ? 0.4 : 0.6) : 0.5;
      anchor = pointAt(c, f);
    }
    spots.push({w, anchor, eta: new Date(stayEta(d, +leave, f, H))});
  }
  statusMsg(
    `Looking for ${want.map(w => 'an open ' + STOPN[w.kind] + (w.where === 'end' ? ' near the end' : ' about halfway')).join(' and ')} (within ${d.act === 'hike' ? '1 mile' : '2 miles'})…`,
    'busy'
  );
  let pool = null;
  try {
    const q =
      '(' +
      spots
        .map(
          s =>
            `nwr["amenity"~"^(cafe|pub|bar)$"]["name"](around:${rad},${s.anchor.lat.toFixed(5)},${s.anchor.lon.toFixed(5)});`
        )
        .join('') +
      ');out center tags;';
    pool = (
      await Promise.race([overpassRace(q, 12), new Promise((_, no) => setTimeout(() => no(new Error('busy')), 16000))])
    ).elements;
  } catch (e) {
    pool = null;
  }
  for (const s of spots) {
    const w = s.w;
    if (!pool) {
      out.push({...w, anchor: s.anchor, eta: +s.eta, failed: true, list: [], pick: null});
      continue;
    }
    const list = await findStops(s.anchor, w.kind, rad, s.eta, pool);
    out.push({...w, anchor: s.anchor, eta: +s.eta, list: list.slice(0, 4), pick: list[0] || null});
  }
  const vias = out
    .filter(o => o.where === 'half' && o.pick)
    .sort((a, b) => (a.kind === 'cafe' ? -1 : 1))
    .map(o => ({lat: o.pick.lat, lon: o.pick.lon}));
  if (!vias.length) return {...d, stopRes: out};
  const via = tripLoops(d)
    ? [d.start, pointAt(c, 0.25), ...vias, pointAt(c, 0.75), d.start]
    : d.trip === 'half'
      ? [d.start, ...vias]
      : [d.start, ...vias, tail];
  statusMsg('Routing via your stop' + (vias.length > 1 ? 's' : '') + '…', 'busy');
  try {
    const r = await route(via, d.act);
    out.forEach(o => {
      if (o.where === 'half' && o.pick) o.via = true;
    });
    return {...d, c: rc(r), km: r.km, asc: r.ascent, rural: r.rural, check: r.check, fp: fpm(r), stopRes: out};
  } catch (e) {
    return {...d, stopRes: out};
  }
}
/* Draws the planned stops in the Stops section. */
function renderStops(d) {
  const res = d.stopRes || (d.stop ? [d.stop] : null),
    sec = $('#stopSec'),
    box = $('#stopCard');
  if (!res || !res.length) {
    sec.hidden = true;
    return;
  }
  sec.hidden = false;
  const mode = d.act === 'hike' ? 'walking' : 'bicycling';
  const grp = s => {
    const where =
      s.where === 'end'
        ? tripOneWay(d)
          ? 'near the finish'
          : 'back near your start'
        : d.trip === 'half'
          ? 'at the turnaround'
          : 'about halfway';
    const eta = s.eta ? hhmm(new Date(s.eta)) : '';
    const label = (s.kind === 'pub' ? 'Pub' : 'Café') + ' ' + where;
    const dirU = p => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}&travelmode=${mode}`;
    const pop = (p, top) => {
      const o = p.open || {st: 'unknown'};
      return `<div class="poipop"><b>${esc(p.name)}</b><div class="ppsub">${top ? 'Best pick · ' : ''}${s.kind === 'pub' ? 'Pub' : 'Café'} ${where}</div><span class="badge2 ${o.st}">${o.st === 'open' ? 'Open when you arrive' : o.st === 'closed' ? 'Closed when you arrive' : 'Opening hours not listed'}</span>${cta(ic('nav') + 'Directions', `href="${dirU(p)}" target="_blank" rel="noopener"`)}${kvRows(poiRows({...p, type: s.kind}))}</div>`;
    };
    if (s.pick)
      L.marker([s.pick.lat, s.pick.lon], {
        icon: pin('#3ddbb0', s.kind === 'pub' ? 'P' : 'C'),
        title: s.pick.name,
        zIndexOffset: 500
      })
        .addTo(routeLayer)
        .bindPopup(pop(s.pick, true));
    if (!(last && last.data && last.data.preStops))
      (s.list || []).forEach(p => {
        if (s.pick && p.name === s.pick.name && p.lat === s.pick.lat) return;
        const cl = p.open && p.open.st === 'closed';
        L.marker([p.lat, p.lon], {
          icon: L.divIcon({
            className: 'altpin',
            html: `<span class="${cl ? 'cl' : s.kind}">${s.kind === 'pub' ? 'P' : 'C'}</span>`,
            iconSize: [24, 24],
            iconAnchor: [12, 12]
          }),
          title: p.name
        })
          .addTo(routeLayer)
          .bindPopup(pop(p, false));
      });
    const head = `<p class="lbl" style="margin-bottom:4px">${ic(s.kind === 'pub' ? 'pub' : 'cafe')}${label}</p>${eta ? `<p class="note" style="margin:0 0 10px">You’d arrive around ${eta}.</p>` : ''}`;
    if (s.failed)
      return `<div class="stopgrp">${head}<div class="item"><div class="dot">${ic('cafe')}</div><div><b>Couldn’t load ${STOPN[s.kind]}s</b><small>The map data service didn’t respond.</small><div class="pills"><button type="button" class="pill hot" data-retry="1">${ic('shuffle')}Retry</button></div></div></div></div>`;
    if (!s.pick)
      return `<div class="stopgrp">${head}<p class="note" style="margin:0">No ${STOPN[s.kind]} found ${where}. Try “At the end”, or tap Another route.</p></div>`;
    const item = (p, i) => {
      const o = p.open || {st: 'unknown'},
        k = p.kopen;
      const ob =
        o.st === 'open'
          ? `<span class="badge2 open">Open at ~${eta}${o.txt ? ' · ' + esc(o.txt) : ''}</span>`
          : o.st === 'closed'
            ? `<span class="badge2 closed">Closed at ~${eta}${o.txt ? ' · ' + esc(o.txt) : ''}</span>`
            : `<span class="badge2 unknown">Opening hours not listed</span>`;
      const food = p.kitchen
        ? `${esc(p.kitchen)}${k && k.st !== 'unknown' ? (k.st === 'open' ? ' · serving when you arrive' : ' · not serving at ~' + eta) : ''}`
        : p.food
          ? 'Serves food · times not listed'
          : '';
      return `<div class="item${i === 0 ? ' first' : ''}"><div class="dot">${ic(p.type === 'pub' ? 'pub' : 'cafe')}</div><div style="flex:1"><b>${esc(p.name)}</b>
   <small>${i === 0 && s.via ? 'On your route' : (p.d / KM).toFixed(1) + ' mi from ' + (s.where === 'end' ? 'the end' : 'the halfway point')}</small>
   ${ob}
   ${p.facts && p.facts.length ? `<div class="facts">${p.facts.map(f => `<span>${esc(f)}</span>`).join('')}</div>` : ''}
   ${p.desc ? `<p class="desc">${esc(p.desc)}</p>` : ''}
   ${cta(ic('nav') + 'Directions', `href="${dirU(p)}" target="_blank" rel="noopener"`)}
   ${kvRows(
     poiRows({...p, type: s.kind}, [
       ['Address', p.addr && esc(p.addr)],
       ['Hours', p.hours && esc(p.hours)],
       ['Food', food]
     ])
   )}</div></div>`;
    };
    const allClosed = s.list.length && s.list.every(p => p.open && p.open.st === 'closed');
    return `<div class="stopgrp">${head}${s.via ? `<p class="note" style="margin:0 0 10px">Your route now goes past <b style="color:var(--ink)">${esc(s.pick.name)}</b>.</p>` : ''}${allClosed ? `<p class="note" style="margin:0 0 10px;color:#ff8fb1">Everything nearby looks closed around ~${eta}. Try a different setting-off time.</p>` : ''}${s.list.map(item).join('')}</div>`;
  };
  box.innerHTML =
    res.map(grp).join('') +
    `<p class="note">Big pin: best pick. Small pins: other options (grey if closed). Times are from OpenStreetMap, so ring ahead if it matters.</p>`;
  box.querySelectorAll('[data-retry]').forEach(b =>
    b.addEventListener('click', async () => {
      const nd = await applyStops({...d, stopRes: null});
      render(nd, true);
    })
  );
}
