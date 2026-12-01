/* Milestone · pubs.js: Pubs & cafés along the route: find, show, add a detour.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
/* ---- Pubs & cafés: on the map, pick one, reroute ---- */
const NEAR = {};
async function nearGo(p) {
  if (!p) return;
  const me = NEAR.me;
  statusMsg('Working out the way…', 'busy');
  let r = null;
  try {
    r = await route([me, {lat: p.lat, lon: p.lon}], NEAR.act === 'hike' ? 'hike' : NEAR.act);
  } catch (e) {}
  const pts = r
    ? r.coords.map(x => [x[0], x[1]])
    : [
        [me.lat, me.lon],
        [p.lat, p.lon]
      ];
  if (!helpLayer) helpLayer = L.layerGroup().addTo(map);
  helpLayer.eachLayer(l => {
    if (l instanceof L.Polyline) helpLayer.removeLayer(l);
  });
  L.polyline(pts, {color: '#f5a524', weight: 6, dashArray: '8 10'}).addTo(helpLayer);
  map.fitBounds(L.polyline(pts).getBounds(), {padding: [60, 40], maxZoom: 17});
  $('#map').scrollIntoView({behavior: 'smooth', block: 'start'});
  const km = r ? r.km : hav(me, p) * 1.3,
    speed = SPEED[NEAR.act] || 4.8,
    mins = Math.max(1, Math.round((km / speed) * 60)),
    step = pts[Math.min(pts.length - 1, 4)];
  statusMsg(
    `${p.name}: head ${compass(brgTo(me, {lat: step[0], lon: step[1]}))} for ${distTxt(km)}, about ${mins} min. The way is drawn in amber.`
  );
}

let poiLayer = null;
const PX = {list: [], mode: 'off', busy: 0, open: false};
/* Turns a map result into a pub or café with opening state at eta, food, facts and contact details. */
function poiPlace(e, eta) {
  const t = e.tags,
    kh = t['opening_hours:kitchen'] || t.kitchen_hours || t['food:opening_hours'] || '';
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
    open: ohState(t.opening_hours, eta),
    kitchen: kh,
    kopen: kh ? ohState(kh, eta) : null,
    food: kh || YES(t.food) || t.amenity === 'cafe' || !!t.cuisine,
    facts: facts(t),
    addr,
    phone: t.phone || t['contact:phone'] || '',
    web: t.website || t['contact:website'] || '',
    eta: +eta
  };
}
const poiGoogle = p =>
  `https://www.google.com/maps/search/${encodeURIComponent(p.name + (p.addr ? ', ' + p.addr : ''))}/@${p.lat},${p.lon},17z`;
function poiOpenTxt(p, onRoute) {
  const o = p.open || {st: 'unknown'},
    when = onRoute ? 'when you’d get there (~' + hhmm(new Date(p.eta)) + ')' : 'now';
  return o.st === 'open'
    ? `<span class="badge2 open">Open ${when}</span>`
    : o.st === 'closed'
      ? `<span class="badge2 closed">Closed ${when}</span>`
      : '<span class="badge2 unknown">Opening hours not listed</span>';
}
/* keep at most max places, spread evenly along the whole route (not just the first stretch) */
function poiSpread(list, max) {
  const B = 10,
    bk = Array.from({length: B}, () => []);
  list.forEach(p => bk[Math.min(B - 1, Math.floor(p.frac * B))].push(p));
  bk.forEach(b => b.sort((x, y) => x.off - y.off));
  const out = [];
  let r = 0;
  while (out.length < max && bk.some(b => b.length > r)) {
    bk.forEach(b => {
      if (out.length < max && b[r]) out.push(b[r]);
    });
    r++;
  }
  return out.sort((a, b) => a.frac - b.frac);
}
/* mark the place nearest halfway, and those near the finish/turnaround */
function poiTags(list, trip, back) {
  list.forEach(p => (p.tag = ''));
  if (trip === 'half') {
    list.forEach(p => {
      if (p.frac >= 0.85) p.tag = 'at the turnaround';
    });
    return;
  }
  let b = null;
  list.forEach(p => {
    if (Math.abs(p.frac - 0.5) <= 0.2 && (!b || Math.abs(p.frac - 0.5) < Math.abs(b.frac - 0.5))) b = p;
  });
  if (b) b.tag = '≈ halfway';
  list.forEach(p => {
    if (!p.tag && p.frac >= 0.85)
      p.tag = trip === 'full' || (trip === 'to' && !back) ? 'near the finish' : 'near the end';
  });
  if (trip === 'round' || (trip === 'to' && back))
    list.forEach(p => {
      if (!p.tag && p.frac > 0.55) p.tag = 'on the way back';
    });
}
/* the map card: name, what/where, open badge, the action, then tidy Phone / Website / Reviews rows */
function poiPop(p, k, onRoute) {
  return `<div class="poipop"><b>${esc(p.name)}</b><div class="ppsub">${p.type === 'pub' ? 'Pub' : 'Café'}${p.tag ? ' · ' + p.tag : ''} · ${onRoute ? (p.off < 0.03 ? 'on your route' : distTxt(p.off) + ' off your route') : distTxt(p.off) + ' away'}</div>${poiOpenTxt(p, onRoute)}
 <button type="button" class="pb" data-poisel="${k}">${onRoute ? 'Add to my route' : 'Take me there'}</button>
 ${kvRows(poiRows(p))}</div>`;
}
/* Phone / Website / Reviews (+ extras) for a pub or café */
function poiRows(p, extra) {
  const w = webOf(p);
  return [
    ...(extra || []),
    ['Phone', p.phone ? kvA('tel:' + telOf(p), esc(p.phone.split(';')[0]), 1) : kvA(findPhone(p), 'Find number')],
    ['Website', w && kvA(esc(w), esc(hostOf(w)))],
    ['Reviews', kvA(poiGoogle(p), 'Google reviews &amp; photos')]
  ];
}
/* draw the pins, the summary line and the list; fit=true zooms the map to them */
function poiDraw(fit) {
  const mode = PX.mode,
    onRoute = PX.onRoute,
    d = last && last.data,
    note = $('#poiNote');
  if (poiLayer) poiLayer.clearLayers();
  if (!PX.list.length) {
    note.textContent = onRoute ? 'No more pubs or cafés found along your route.' : 'None found near you.';
    $('#poiPick').hidden = true;
    return;
  }
  PX.list.forEach((p, k) => {
    const cl = p.open && p.open.st === 'closed';
    L.marker([p.lat, p.lon], {
      icon: L.divIcon({
        className: 'altpin',
        html: `<span class="${cl ? 'cl' : p.type}">${p.type === 'pub' ? 'P' : 'C'}</span>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12]
      }),
      title: p.name
    })
      .addTo(poiLayer)
      .bindPopup(poiPop(p, k, onRoute));
  });
  if (fit)
    try {
      const pts = PX.list.map(p => [p.lat, p.lon]);
      if (onRoute) last.data.c.forEach(x => pts.push([x[0], x[1]]));
      map.fitBounds(L.latLngBounds(pts), {paddingTopLeft: [30, 110], paddingBottomRight: [30, 30]});
    } catch (e) {}
  const nOpen = PX.list.filter(p => p.open && p.open.st === 'open').length;
  note.innerHTML =
    `${PX.list.length} ${PX.list.length === 1 ? (mode === 'both' ? 'pub or café' : STOPN[mode]) : mode === 'both' ? 'pubs and cafés' : STOPN[mode] + 's'} ${onRoute ? 'along your route' : 'near you'}${nOpen ? ` (${nOpen} open${onRoute ? ' when you’d pass' : ' now'})` : ''}. <span class="lg cafe"></span>Café <span class="lg pub"></span>Pub <span class="lg cl"></span>Closed` +
    (PX.fromPhoton ? ' (Backup map data: opening hours not available.)' : '');
  const sel = $('#poiSel');
  sel.innerHTML =
    '<option value="">Choose a pub or café…</option>' +
    PX.list
      .map(
        (p, k) =>
          `<option value="${k}">${p.type === 'pub' ? '🍺' : '☕'} ${esc(p.name)} · ${onRoute ? (p.frac * ((d.trip === 'half' ? d.km * 2 : d.km) / KM) * (d.trip === 'half' ? 0.5 : 1)).toFixed(1) + ' mi in' : distTxt(p.off)}${p.tag ? ' · ' + p.tag : ''}${p.open && p.open.st === 'closed' ? ' · closed' : ''}</option>`
      )
      .join('');
  $('#poiPick').hidden = false;
  $('#poiInfo').innerHTML = '';
}
const poiIsAdded = p => {
  const d = last && last.data;
  return !!(d && (d.vias || []).some(v => v.poi && v.name === p.name && hav(v, p) < 0.05));
};
/* after the route changes, re-measure each place against the new line (no new search) */
function poiReproject() {
  const d = last && last.data;
  if (!d || !PX.onRoute || val('poi') === 'off') return;
  const c = d.c,
    len = c.length - 1,
    leave = Math.max(Date.now(), +d.leave || 0),
    H = estHours(d);
  PX.list = PX.list
    .filter(p => !poiIsAdded(p))
    .map(p => {
      const n = nearestOn(c, p),
        frac = n.i / len,
        eta = new Date(d.trip === 'half' ? leave + ((H * frac) / 2) * 3600e3 : stayEta(d, leave, frac, H));
      return {...p, ...(p.raw ? poiPlace(p.raw, eta) : {}), off: n.d, i: n.i, frac};
    })
    .sort((a, b) => a.frac - b.frac);
  poiTags(PX.list, d.trip, d.back);
  poiDraw(false);
}
/* backup search along a route: several small boxes along the line, so results stay close to where you'll be */
async function photonRoute(c, kinds) {
  const n = 6,
    step = Math.max(2, Math.ceil(c.length / n)),
    pad = 0.012,
    boxes = [];
  for (let i = 0; i < c.length - 1; i += step) {
    const s = c.slice(i, i + step + 1),
      la = s.map(x => x[0]),
      lo = s.map(x => x[1]);
    boxes.push({
      s: Math.min(...la) - pad,
      n: Math.max(...la) + pad,
      w: Math.min(...lo) - pad * 1.6,
      e: Math.max(...lo) + pad * 1.6
    });
  }
  const rs = await Promise.all(boxes.map(b => photonPlaces(kinds, b)));
  return {elements: rs.flatMap(r => r.elements), fromPhoton: true};
}
/* Shows pubs and cafés along the route (or near you) on the map and in the pick list.
   Results along a route are cached, so switching Cafés/Pubs/Both doesn't search again. */
async function poiRefresh() {
  const mode = val('poi');
  PX.mode = mode;
  const note = $('#poiNote');
  if (!poiLayer) poiLayer = L.layerGroup().addTo(map);
  poiLayer.clearLayers();
  PX.list = [];
  $('#poiPick').hidden = true;
  if (mode === 'off') {
    note.textContent = PX.open ? 'Choose cafés, pubs or both to see them along your route.' : '';
    return;
  }
  const gen = ++PX.busy,
    kinds = mode === 'both' ? ['cafe', 'pub'] : [mode],
    re = mode === 'both' ? '^(cafe|pub|bar)$' : STOPQ[mode];
  const onRoute = !!(last && last.data && last.data.c);
  let q,
    base = null,
    act = (last && last.act) || val('act');
  note.innerHTML = '<span class="spin"></span> ' + (onRoute ? 'Looking along your route…' : 'Finding you…');
  setTimeout(() => {
    if (gen === PX.busy && note.querySelector('.spin') && !/Still looking/.test(note.textContent))
      note.insertAdjacentHTML('beforeend', ' Still looking: the map data service is slow right now.');
  }, 8000);
  try {
    let bb;
    if (onRoute) {
      const c = last.data.c,
        la = c.map(x => x[0]),
        lo = c.map(x => x[1]),
        pad = act === 'hike' ? 0.006 : 0.01;
      bb = {
        s: Math.min(...la) - pad,
        w: Math.min(...lo) - pad * 1.6,
        n: Math.max(...la) + pad,
        e: Math.max(...lo) + pad * 1.6
      };
      q = `nwr["amenity"~"^(cafe|pub|bar)$"]["name"](${bb.s.toFixed(4)},${bb.w.toFixed(4)},${bb.n.toFixed(4)},${bb.e.toFixed(4)});out center tags;`;
    } else {
      base = await hereNow();
      const r = act === 'hike' ? 0.0145 : 0.036;
      bb = {s: base.lat - r, n: base.lat + r, w: base.lon - r * 1.6, e: base.lon + r * 1.6};
      q = `nwr["amenity"~"${re}"]["name"](around:${act === 'hike' ? 1610 : 4000},${base.lat},${base.lon});out center tags;`;
      NEAR.me = base;
      NEAR.act = act;
      if (youMarker) youMarker.setLatLng([base.lat, base.lon]);
      else
        youMarker = L.circleMarker([base.lat, base.lon], {
          radius: 8,
          color: '#fff',
          weight: 3,
          fillColor: '#3d8bff',
          fillOpacity: 1
        }).addTo(map);
    }
    if (gen === PX.busy)
      note.innerHTML =
        '<span class="spin"></span> Looking for ' + (mode === 'both' ? 'pubs and cafés' : STOPN[mode] + 's') + '…';
    /* along a route we fetch pubs and cafés together once and keep them, so switching Cafés/Pubs/Both or adding
     another stop doesn't hit the map server again (it turns away quick repeat searches) */
    const C = PX.cache,
      hit =
        onRoute &&
        C &&
        Date.now() - C.at < 45 * 60e3 &&
        C.bb.s <= bb.s &&
        C.bb.w <= bb.w &&
        C.bb.n >= bb.n &&
        C.bb.e >= bb.e;
    let j;
    if (hit) j = {elements: C.el};
    else
      try {
        j = await overpassRace(q, 15, true);
        if (onRoute) PX.cache = {bb, el: j.elements, at: Date.now()};
      } catch (e) {
        if (gen === PX.busy) note.innerHTML = '<span class="spin"></span> Main map server busy, trying the backup…';
        j = onRoute ? await photonRoute(last.data.c, kinds) : await photonPlaces(kinds, bb);
        if (!j.elements.length) throw new Error('busy');
      }
    const want = new RegExp(re);
    j = {...j, elements: j.elements.filter(e => want.test((e.tags || {}).amenity || ''))};
    if (gen !== PX.busy || val('poi') !== mode) return;
    const d = onRoute ? last.data : null,
      c = onRoute ? d.c : null,
      leave = onRoute ? Math.max(Date.now(), +d.leave || 0) : Date.now(),
      H = onRoute ? estHours(d) : 0,
      len = onRoute ? c.length - 1 : 1;
    const seen = {};
    PX.list = j.elements
      .map(pt)
      .filter(e => e.lat && e.tags.name && e.tags.access !== 'private' && e.tags.disused !== 'yes')
      .map(e => {
        let off = 0,
          frac = 0,
          i = 0;
        if (onRoute) {
          const n = nearestOn(c, e);
          off = n.d;
          i = n.i;
          frac = n.i / len;
        } else off = hav(base, e);
        const eta = new Date(d && d.trip === 'half' ? leave + ((H * frac) / 2) * 3600e3 : stayEta(d, leave, frac, H));
        return {...poiPlace(e, onRoute ? eta : new Date()), off, frac, i, raw: e};
      })
      .filter(p => !onRoute || p.off <= (act === 'hike' ? 0.45 : 0.9))
      .filter(p => {
        const k = p.name + '|' + p.type;
        if (seen[k]) return false;
        seen[k] = 1;
        return true;
      });
    PX.list = PX.list.filter(p => !poiIsAdded(p));
    PX.list = onRoute ? poiSpread(PX.list, 40) : PX.list.sort((a, b) => a.off - b.off).slice(0, 40);
    PX.onRoute = onRoute;
    PX.fromPhoton = !!j.fromPhoton;
    if (onRoute) poiTags(PX.list, d.trip, d.back);
    if (!PX.list.length && PX.fromPhoton) {
      note.innerHTML =
        'Couldn’t load the full list: the main map server is busy, and the backup only had places further from your route. <button type="button" class="pill" id="poiRetry">Try again</button>';
      return;
    }
    if (!PX.list.length) {
      note.textContent = `No ${mode === 'both' ? 'pubs or cafés' : STOPN[mode] + 's'} found ${onRoute ? 'within ' + (act === 'hike' ? '¼ mile' : '½ mile') + ' of your route' : 'within ' + (act === 'hike' ? '1 mile' : '2½ miles') + ' of you'}.`;
      return;
    }
    poiDraw(true);
  } catch (e) {
    if (gen === PX.busy)
      note.innerHTML = /location/i.test(e.message || '')
        ? esc(e.message)
        : e.message === 'busy'
          ? 'The map data services are busy right now. <button type="button" class="pill" id="poiRetry">Try again</button>'
          : 'Something went wrong showing them (' +
            esc(String(e.message || e).slice(0, 80)) +
            '). <button type="button" class="pill" id="poiRetry">Try again</button>';
  }
}
document.addEventListener('click', e => {
  if (e.target.closest('#poiRetry')) poiRefresh();
});
/* ring ahead / book: Call when the map has a number, otherwise a quick way to find it; plus the website if listed */
const telOf = p => (p.phone ? esc(p.phone.split(';')[0].replace(/[^\d+]/g, '')) : '');
const webOf = p => {
  const w = String(p.web || '')
    .split(';')[0]
    .trim();
  return w ? (/^https?:\/\//i.test(w) ? w : 'https://' + w) : '';
};
const findPhone = p =>
  `https://www.google.com/search?q=${encodeURIComponent(p.name + ' ' + (p.addr || '') + ' phone number')}`;
function poiShow(k) {
  const p = PX.list[+k];
  if (!p) return;
  const on = PX.onRoute;
  $('#poiSel').value = String(k);
  const mode = (last && last.act) === 'hike' || !last ? 'walking' : 'bicycling',
    extra = on ? Math.max(0.05, p.off * 2.4) : 0;
  $('#poiInfo').innerHTML =
    `<div class="poicard"><b>${esc(p.name)}</b><small>${p.type === 'pub' ? 'Pub' : 'Café'}${p.tag ? ' · ' + p.tag : ''} · ${on ? (p.off < 0.03 ? 'right on your route' : distTxt(p.off) + ' off your route (about ' + distTxt(extra) + ' extra there and back)') : distTxt(p.off) + ' from you'}</small>${poiOpenTxt(p, on)}
  ${cta(ic('route') + (on ? 'Add to my route' : 'Take me there'), `data-poigo="${k}"`)}
  ${kvRows(
    poiRows(p, [
      ['Address', p.addr && esc(p.addr)],
      ['Hours', p.hours && esc(p.hours)],
      ['Food', p.kitchen ? esc(p.kitchen) : p.food ? 'Serves food' : ''],
      [
        'Directions',
        kvA(`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}&travelmode=${mode}`, 'Google Maps')
      ]
    ])
  )}
  <p class="note" style="margin:10px 0 0">Ring ahead to book a table, especially at weekends or with a group.</p></div>`;
  try {
    map.setView([p.lat, p.lon], Math.max(map.getZoom(), 15));
  } catch (e) {}
}
/* put one stop into a route: detour from the nearest point on the line, there and back */
async function poiInsert(d, v) {
  const c = d.c,
    n = nearestOn(c, v),
    i = Math.min(Math.max(0, n.i), c.length - 2),
    A = {lat: c[i][0], lon: c[i][1]},
    B = {lat: c[i + 1][0], lon: c[i + 1][1]};
  const r = await route([A, {lat: v.lat, lon: v.lon}, B], d.act);
  const nc = c
    .slice(0, i)
    .concat(r.coords.map(x => [+x[0].toFixed(5), +x[1].toFixed(5), x[2] == null ? null : Math.round(x[2])]))
    .concat(c.slice(i + 2));
  const nd = {
    ...d,
    c: nc,
    km: d.km - hav(A, B) + r.km,
    asc: d.asc == null ? null : d.asc + (r.ascent || 0),
    vias: (d.vias || []).concat([v]),
    check: mergeCheck(d.check, r.check),
    t: Date.now()
  };
  nd.fp = nd.asc == null ? d.fp : Math.round((nd.asc * 3.281) / ((nd.trip === 'half' ? nd.km * 2 : nd.km) / KM));
  return nd;
}
PX.kept = {};
/* Swaps in a route that now includes your chosen stops, and redraws. */
function poiApply(nd) {
  PX.hold = 1;
  try {
    render(nd, false, true);
  } finally {
    PX.hold = 0;
  }
  try {
    map.closePopup();
  } catch (e) {}
  poiReproject();
  poiAddedUi();
  poiSectionUi();
}
/* Adds a pub or café as a stop: re-routes past it, or just marks it if it's already on the route. */
async function poiAdd(k) {
  const p = PX.list[+k];
  if (!p) return;
  if (!PX.onRoute || !last || !last.data) {
    NEAR.me = NEAR.me || (await hereNow());
    NEAR.act = NEAR.act || val('act');
    return nearGo(p);
  }
  if (PX.adding) return;
  const d = last.data;
  if (poiIsAdded(p)) {
    statusMsg(p.name + ' is already one of your stops.');
    return;
  }
  const on = p.off < 0.03;
  PX.adding = 1;
  statusMsg('Adding ' + p.name + '…', 'busy');
  const base = d.preStops || {c: d.c, km: d.km, asc: d.asc, fp: d.fp, vias: d.vias || [], check: d.check || null};
  let nd;
  const v = {
    name: p.name,
    lat: p.lat,
    lon: p.lon,
    poi: true,
    type: p.type,
    phone: p.phone || '',
    web: p.web || '',
    addr: p.addr || '',
    on
  };
  /* right on the route: no detour needed, just mark it as a stop */
  if (on) nd = {...d, vias: (d.vias || []).concat([v]), t: Date.now()};
  else
    try {
      nd = await poiInsert(d, v);
    } catch (e) {
      PX.adding = 0;
      statusMsg('Couldn’t work out the way to ' + p.name + '. Try another.', 'err');
      return;
    }
  nd.preStops = base;
  PX.kept[p.name] = p;
  PX.lastMode = val('poi');
  poiApply(nd);
  PX.adding = 0;
  $('#poiInfo').innerHTML = '';
  try {
    navigator.vibrate && navigator.vibrate(12);
  } catch (e) {}
  poiFocus();
  const n = (nd.vias || []).filter(v => v.poi).length;
  statusMsg(
    `★ ${p.name} added (${on ? 'right on your route' : '+' + distTxt(Math.max(0, nd.km - d.km) * (d.trip === 'half' ? 2 : 1))}). ${n > 1 ? n + ' stops on your route. ' : ''}Tap “Add another stop” to add more.`
  );
}
/* once a stop is picked: clear the other pins and the list, and show the route with your stops on the map */
function poiFocus() {
  PX.open = false;
  PX.list = [];
  PX.busy++;
  if (poiLayer) poiLayer.clearLayers();
  setRadio('poi', 'off');
  $('#poiPick').hidden = true;
  $('#poiNote').innerHTML = '';
  $('#poiInfo').innerHTML = '';
  poiSectionUi();
  try {
    map.closePopup();
  } catch (e) {}
  const fit = () => {
    try {
      const d = last.data;
      map.fitBounds(L.polyline(d.c.map(x => [x[0], x[1]])).getBounds(), {
        paddingTopLeft: [40, 110],
        paddingBottomRight: [40, 40]
      });
    } catch (e) {}
  };
  fit();
}
/* take one stop off: rebuild from the original route with the others */
async function poiRemove(name) {
  const d = last && last.data;
  if (!d || !d.preStops || PX.adding) return;
  const b = d.preStops,
    rest = (d.vias || []).filter(v => v.poi && v.name !== name);
  PX.adding = 1;
  statusMsg('Removing ' + name + '…', 'busy');
  let nd = {...d, c: b.c, km: b.km, asc: b.asc, fp: b.fp, vias: b.vias, check: b.check || d.check};
  delete nd.preStops;
  try {
    for (const v of rest) nd = v.on ? {...nd, vias: (nd.vias || []).concat([v])} : await poiInsert(nd, v);
  } catch (e) {
    PX.adding = 0;
    statusMsg('Couldn’t update the route. Try again.', 'err');
    return;
  }
  if (rest.length) nd.preStops = b;
  nd.t = Date.now();
  const back = PX.kept[name];
  if (back && PX.onRoute && val('poi') !== 'off') PX.list.push(back);
  poiApply(nd);
  PX.adding = 0;
  statusMsg(name + ' removed.');
}
document.addEventListener('click', e => {
  const x = e.target.closest('[data-poirm]');
  if (x) {
    e.preventDefault();
    poiRemove(x.dataset.poirm);
  }
});
document.querySelectorAll('input[name=poi]').forEach(r => r.addEventListener('change', poiRefresh));
$('#poiSel').addEventListener('change', e => {
  if (e.target.value !== '') poiShow(e.target.value);
  else $('#poiInfo').innerHTML = '';
});
document.addEventListener('click', e => {
  const a = e.target.closest('[data-poisel]');
  if (a) {
    map.closePopup();
    poiShow(a.dataset.poisel);
    poiAdd(a.dataset.poisel);
    return;
  }
  const g = e.target.closest('[data-poigo]');
  if (g) poiAdd(g.dataset.poigo);
});
window.addEventListener('error', e => {
  try {
    statusMsg('Something went wrong: ' + (e.message || 'unknown error'), 'err');
  } catch (_) {}
});
window.addEventListener('unhandledrejection', e => {
  try {
    const m = e.reason && e.reason.message;
    if (m) statusMsg('Something went wrong: ' + m, 'err');
  } catch (_) {}
});

function poiAddedUi() {
  const box = $('#poiAdded');
  if (!box) return;
  const d = last && last.data,
    added = d && d.preStops ? (d.vias || []).filter(v => v.poi) : [];
  if (!added.length) {
    box.hidden = true;
    box.innerHTML = '';
    poiSectionUi();
    return;
  }
  const len = d.c.length - 1,
    at = v => nearestOn(d.c, v).i / len,
    mi = v => ((at(v) * d.km) / KM).toFixed(1);
  added.sort((a, b) => at(a) - at(b));
  box.hidden = false;
  box.innerHTML = `<div class="poiadded"><p class="lbl" style="margin:0 0 4px">Your stops · ${added.length}</p>${added.map(v => `<div class="stoprow"><span class="sdot ${v.type || ''}">★</span><div class="sinfo"><b>${esc(v.name)}</b><small>${mi(v)} mi in${tripLoops(d) && at(v) > 0.55 ? ' · on the way back' : ''}</small>${kvRows(poiRows(v))}</div><button type="button" class="srm" data-poirm="${esc(v.name)}" aria-label="Remove ${esc(v.name)}">✕</button></div>`).join('')}${added.length > 1 ? `<button type="button" class="cta ghost" data-poiclear>${ic('route')}Remove all stops</button>` : ''}</div>`;
  poiSectionUi();
}
function poiClear() {
  const d = last && last.data;
  if (!d || !d.preStops) return;
  const b = d.preStops,
    nd = {...d, c: b.c, km: b.km, asc: b.asc, fp: b.fp, vias: b.vias, check: b.check || d.check, t: Date.now()};
  delete nd.preStops;
  render(nd, false, true);
  poiAddedUi();
  try {
    foldOpen('poi');
  } catch (e) {}
  setRadio('poi', PX.lastMode || 'both');
  poiSectionUi();
  poiRefresh();
  statusMsg('Stops removed: back to your original route. Pick another from the map or the list.');
  $('#poiSec').scrollIntoView({behavior: 'smooth', block: 'start'});
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-poiclear]')) poiClear();
});

/* Shows the right parts of the Stops section for what's chosen. */
function poiSectionUi() {
  const sec = $('#poiSec');
  if (!sec) return;
  const has = !!(last && last.data);
  sec.hidden = !has;
  if (!has) return;
  const on = PX.open || val('poi') !== 'off';
  $('#poiBox').hidden = !on;
  $('#poiOpen').hidden = on;
  const planned = !$('#stopSec').hidden,
    added = !$('#poiAdded').hidden;
  $('#poiOpen').lastChild.textContent = added
    ? 'Add another stop'
    : planned
      ? 'Find a different pub or café'
      : 'Add a pub or café stop';
}
/* opening the section starts with nothing picked: you choose cafés, pubs or both */
$('#poiOpen').addEventListener('click', () => {
  PX.open = true;
  setRadio('poi', 'off');
  poiSectionUi();
  poiRefresh();
});
document.querySelectorAll('input[name=poi]').forEach(r =>
  r.addEventListener('change', () => {
    if (val('poi') === 'off') {
      PX.open = false;
      poiSectionUi();
    }
  })
);
