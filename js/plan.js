/* Milestone · plan.js: plan() plans a route from the choices, render() draws it and fills every section;
   routing via named places (Ask Claude); what the route was planned with (optSig).
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
let AIVIA = [];
async function geocodeNear(q, p, T) {
  const r = Math.max(0.08, Math.min(1.2, (T / 111) * 0.8));
  try {
    const j = await getJSON(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=gb&bounded=1&viewbox=${(p.lon - r * 1.6).toFixed(4)},${(p.lat + r).toFixed(4)},${(p.lon + r * 1.6).toFixed(4)},${(p.lat - r).toFixed(4)}&q=` +
        encodeURIComponent(q)
    );
    if (j.length) return {lat: +j[0].lat, lon: +j[0].lon};
  } catch (e) {}
  const nm = q
    .split(',')[0]
    .trim()
    .replace(/^the\s+/i, '')
    .replace(/[^\w\s'’&-]/g, '')
    .replace(/['’]/g, '.');
  if (nm.length > 2) {
    try {
      const j = await overpass(
        `nwr["name"~"${nm}",i](around:${Math.round(Math.min(40000, T * 800))},${p.lat},${p.lon});out center 5;`
      );
      const e = j.elements
        .map(pt)
        .filter(x => x.lat)
        .sort((a, b) => hav(p, a) - hav(p, b))[0];
      if (e) return {lat: e.lat, lon: e.lon};
    } catch (e) {}
  }
  const g = await geocode(q);
  if (hav(p, g) > Math.max(30, T * 1.2)) throw new Error('too far');
  return g;
}
/* Turns the places Ask Claude wants the route to pass through into map points. */
async function resolveVias(T) {
  const out = [];
  let note = '';
  for (const v of AIVIA) {
    if (v.lat != null) {
      out.push(v);
      continue;
    }
    statusMsg(`Finding ${v.name}…`, 'busy');
    try {
      const g = await geocodeNear(v.query || v.name, start, T);
      v.lat = g.lat;
      v.lon = g.lon;
      out.push(v);
    } catch (e) {
      note += `I couldn’t find ${v.name} near your start, so the route doesn’t go there. `;
    }
  }
  return {vias: out, note};
}
/* Plans a route that passes through specific places (from Ask Claude), as a loop, out-and-back or one way. */
async function planVia(T, act, trip, vias, brg) {
  const lastV = vias[vias.length - 1],
    b0 = brgTo(start, lastV);
  if (trip === 'round') {
    statusMsg(`Planning a loop via ${vias.map(v => v.name).join(' and ')}…`, 'busy');
    const base = await route([start, ...vias, start], act);
    if (base.km >= T * 0.9) return base;
    const mid = {lat: (start.lat + lastV.lat) / 2, lon: (start.lon + lastV.lon) / 2},
      r0 = Math.max(0.3, (T - base.km) / 2.4);
    return fit(
      (s, o) => [start, ...vias, dest(mid, b0 + 90 + o, r0 * s), start],
      T,
      act,
      'Stretching the loop to your distance',
      false
    );
  }
  if (trip === 'half') {
    const H = T / 2;
    statusMsg(`Planning out to ${lastV.name}…`, 'busy');
    const base = await route([start, ...vias], act);
    if (base.km >= H * 0.85) return base;
    return fit(
      (s, o) => [start, ...vias, dest(lastV, b0 + o, Math.max(0.3, (H - base.km) / 1.3) * s)],
      H,
      act,
      'Finding a turnaround point past ' + lastV.name,
      false
    );
  }
  let res = null;
  try {
    res = await planToEnd(T, act, b0, false, val('ret'));
  } catch (e) {}
  if (res) {
    statusMsg(`Routing via ${vias.map(v => v.name).join(' and ')}…`, 'busy');
    try {
      const r = await route([start, ...vias, res.place], act);
      return {...r, place: res.place};
    } catch (e) {}
  }
  return fit(
    (s, o) => [start, ...vias, dest(lastV, b0 + o, Math.max(0.3, (T - hav(start, lastV) * 1.3) / 1.3) * s)],
    T,
    act,
    'Finding a finish point past ' + lastV.name,
    false
  );
}

/* ---------- main ---------- */
function cancelPlan(msg) {
  if (!PLANNING) return;
  PLANGEN++;
  PLANNING = 0;
  STALE = Date.now() + 60000;
  routeLayer.clearLayers();
  const b = $('#goBtn');
  b.disabled = false;
  b.classList.remove('quiet');
  $('#againBtn').disabled = false;
  btnUi();
  statusMsg(msg || 'Options changed, so I stopped planning. Tap Plan my route to plan with the new settings.');
}
/* Plans a route from the current options and draws it. opt.again: try a different route; opt.stayPick: end Day 1
   at this place to stay (half way & back, full distance). */
async function plan(opt) {
  // out on a route that isn't saved: replacing it loses it, so ask first (a logged route is kept in Activity anyway)
  if (GOSTATE === 'going' && last && last.data && !getSaved().some(x => x.t === last.data.t))
    if (!(await confirmBox('You’re out on this route and it isn’t saved. Plan a new one and replace it?', 'Replace'))) return;
  const again = !!(opt && opt.again),
    ws = again && last && last.data ? last.data.stops || [] : wantedStops();
  // Ask Claude's café or pub is a one-off: planned now, then cleared
  $('#wantCafe').checked = false;
  $('#wantPub').checked = false;
  const gen = ++PLANGEN;
  PLANNING = gen;
  STALE = 0;
  NEWMODE = 0;
  const btn = $('#goBtn');
  btn.disabled = true;
  btn.className = 'go';
  $('#newBtn').hidden = true;
  btn.lastChild.textContent = 'Planning…';
  $('#againBtn').disabled = true;
  routeLayer.clearLayers();
  clearInterval(depTimer);
  $('#resCard').hidden = true;
  $('#tripSec').hidden = true;
  $('#homeSec').hidden = true;
  $('#checkSec').hidden = true;
  $('#stopSec').hidden = true;
  $('#poiSec').hidden = true;
  setRadio('poi', 'off');
  if (typeof poiLayer !== 'undefined' && poiLayer) poiLayer.clearLayers();
  last = null;
  drawElev();
  try {
    if (!navigator.onLine)
      throw new Error('You’re offline. Planning a route needs signal, but your saved routes below still work.');
    const q = $('#startIn').value.trim();
    if (q && !start) {
      statusMsg('Finding your start…', 'busy');
      const g = await geocode(q);
      setStart(g, g.label);
    }
    if (!start) throw new Error('Choose a start first: search for a place, tap the map, or use your location.');
    if (val('trip') !== 'to' && !$('#miles').value) throw new Error('Choose how far you want to go first.');
    const miles = clamp(+$('#miles').value || 10, 1, 150),
      T = miles * KM,
      act = val('act'),
      trip = val('trip'),
      dir = val('dir');
    const brg = dir === 'any' ? Math.random() * 360 : +dir;
    let res = null,
      place = null,
      note = '';
    const fixed = dir !== 'any';
    let vias = [];
    if (AIVIA.length) {
      const rv = await resolveVias(T);
      vias = rv.vias;
      note += rv.note;
    }
    const sp = opt && opt.stayPick && (trip === 'half' || trip === 'full') ? opt.stayPick : null;
    if (sp) {
      statusMsg('Planning your route to ' + sp.name + '…', 'busy');
      res = await route([start, sp], act, 0);
      if (trip === 'full') place = {name: sp.name, type: 'stay', lat: sp.lat, lon: sp.lon};
    } else if (vias.length) {
      res = await planVia(T, act, trip, vias, brg);
      if (trip === 'full' && res.place) place = res.place;
    } else if (trip === 'round') {
      res = await best((b, q) => planRound(T, act, b, q), T, brg, fixed, true);
      if (res.rep / res.km > 0.15)
        note += `About ${(res.rep / KM).toFixed(1)} mi of this loop goes there and back on the same path. Tap "Another route" for a different one. `;
    } else if (trip === 'half') {
      res = await best((b, q) => planLine(T / 2, act, b, 'Finding a turnaround point', q), T / 2, brg, fixed);
    } else if (trip === 'to') {
      if (!DEST)
        throw new Error('Choose where you’re going: type a place in “Where to?”, or tap the map and choose Go here.');
      if (again) TOSEED++;
      else TOSEED = 0;
      if (STAYWAYON() && STAYWAY) {
        // a night on the way, place chosen: Day 1 ends at its door, Day 2 carries on
        statusMsg('Planning Day 1 to ' + STAYWAY.name + ', then on to ' + DEST.name + '…', 'busy');
        res = await route([start, STAYWAY, DEST], act, 0);
      } else res = await planTo(start, DEST, act, val('tostyle'), val('toback') === 'back', TOSEED);
      // a night on the way not chosen yet: plan the whole way; Day 1 ends at the Day 1 distance, and Your night
      // away lists places to stay around there
      place = {name: DEST.name, type: 'dest', lat: DEST.lat, lon: DEST.lon};
    } else {
      try {
        res = await planToEnd(T, act, brg, dir === 'any', val('ret'));
      } catch (e) {
        res = null;
      }
      if (res) place = res.place;
      else note = 'I couldn’t find a station or village at that distance, so this ends at the best point I found. ';
      if (!res) res = await planLine(T, act, brg, 'Finding a finish point');
    }
    const pl = place ? {name: place.name, type: place.type, lat: place.lat, lon: place.lon} : null;
    let d = {
      vias: vias.map(v => ({name: v.name, lat: v.lat, lon: v.lon})),
      c: rc(res),
      km: res.km,
      asc: res.ascent,
      act,
      trip,
      place: pl,
      rural: res.rural,
      check: res.check,
      fp: fpm(res),
      miles: trip === 'to' ? Math.max(1, Math.round((res.km / KM) * 10) / 10) : miles,
      diff: trip === 'to' ? 'any' : val('diff'),
      ...(trip === 'to'
        ? {
            dest: {...DEST},
            back: val('toback') === 'back',
            style: val('tostyle'),
            outKm: res.outKm || res.km,
            sameBack: !!res.sameBack
          }
        : {}),
      start: {...start},
      label: $('#startIn').value,
      // a night away (between the days or at the finish): the weather, Getting home and exports plan for the next day
      stay: TripModel.nights(Planner.prefs()) > 0,
      sig: optSig(), // the options this route was planned with
      stayWay: STAYWAYON(),
      leave2: $('#leave2In').value || '09:00',
      stayAt: STAYWAYON()
        ? STAYWAY && {...STAYWAY}
        : trip === 'to'
          ? (DEST && DEST.stay) || null
          : (opt && opt.stayPick) || null,
      note,
      t: Date.now(),
      stops: ws,
      leave: +leaveDate(),
      // the choices this route was planned with (Your trip is drawn from them), and the options that shape the
      // route itself (so overnight and time changes redraw this route instead of planning anew)
      np: Planner.prefs(),
      shape: Planner.shapeSig()
    };
    // a night on the way at a chosen place: Day 1 ends at the nearest point of the route to it (with no place chosen
    // yet, the itinerary splits the route by time or by your Day 1 miles)
    if (d.stayWay && STAYWAY) {
      // how far along the route the overnight stop is: Day 1 ends there
      let best = 0,
        bd = 1e9,
        run = 0;
      for (let i = 0; i < d.c.length; i++) {
        if (i) run += hav({lat: d.c[i - 1][0], lon: d.c[i - 1][1]}, {lat: d.c[i][0], lon: d.c[i][1]});
        const g = hav({lat: d.c[i][0], lon: d.c[i][1]}, STAYWAY);
        if (g < bd) {
          bd = g;
          best = run;
        }
      }
      d.day1Km = best;
    }
    const anyVia = x => (x.stopRes || []).some(o => o.via);
    if (d.stops.length) {
      d = await applyStops(d);
      const eff = x => (x.trip === 'half' ? x.km * 2 : x.km);
      if (anyVia(d) && trip !== 'full' && trip !== 'to' && eff(d) > T * 1.1) {
        const T2 = (T * T) / eff(d);
        statusMsg('Shortening the route so the stop still fits your distance…', 'busy');
        try {
          const r2 =
            trip === 'round'
              ? await best((b, q) => planRound(T2, act, b, q), T2, brg, fixed, true)
              : await best((b, q) => planLine(T2 / 2, act, b, 'Finding a turnaround point', q), T2 / 2, brg, fixed);
          const d2 = await applyStops({
            ...d,
            c: rc(r2),
            km: r2.km,
            asc: r2.ascent,
            rural: r2.rural,
            check: r2.check,
            fp: fpm(r2),
            stopRes: null
          });
          if (anyVia(d2) && Math.abs(eff(d2) - T) < Math.abs(eff(d) - T)) d = d2;
        } catch (e) {}
      }
    }
    if (gen !== PLANGEN) return;
    render(d, true);
  } catch (e) {
    if (gen !== PLANGEN) return;
    statusMsg(
      e.name === 'AbortError'
        ? 'The routing service took too long. Please try again.'
        : /not mapped|position/i.test(e.message || '')
          ? 'Your start isn’t near any roads or paths (maybe it’s in the sea?). Pick a spot on land.'
          : e.message || 'Something went wrong.',
      'err'
    );
  } finally {
    if (gen === PLANGEN) {
      PLANNING = 0;
      btn.disabled = false;
      $('#againBtn').disabled = false;
      btnUi();
    }
  }
}

/* Draws a planned route and fills every section below it. fresh: newly planned (fit the map, open the sheet);
   keep: redraw only, keeping added stops and searches. */
function render(d, fresh, keep) {
  const {c, act, trip, place, rural, miles, note} = d,
    T = miles * KM,
    fp = d.fp;
  if (!keep) resetExtras();
  const loop = tripLoops(d),
    end = loop ? d.start : {lat: c[c.length - 1][0], lon: c[c.length - 1][1]};
  let coords = c,
    km = d.km,
    asc = d.asc;
  const gb = BANDS[act],
    gr = fp == null ? null : fp < gb.easy[1] ? 'easy' : fp < gb.mod[1] ? 'mod' : 'hard';
  routeLayer.clearLayers();
  if (trip === 'half') {
    coords = c.concat(c.slice().reverse());
    km *= 2;
    asc = asc == null ? null : asc * 2;
  }
  last = {coords, km, asc, act, trip, end, prof: profile(coords), data: d};
  const ll = c.map(x => [x[0], x[1]]);
  L.polyline(ll, {color: '#0c0e10', weight: 11, opacity: 0.9}).addTo(routeLayer);
  L.polyline(ll, {color: '#ff9a1f', weight: 6}).addTo(routeLayer);
  if (trip === 'to' && d.dest)
    L.marker([d.dest.lat, d.dest.lon], {icon: pin('#ff9a1f', '★'), title: d.dest.name})
      .addTo(routeLayer)
      .bindPopup(
        `<div class="poipop"><b>${esc(d.dest.name)}</b><div class="ppsub">${d.back ? 'Your destination · then back a different way' : 'Your destination · end of the route'}</div></div>`
      );
  if (!loop && trip !== 'to')
    L.marker([end.lat, end.lon], {
      icon: pin(trip === 'half' ? '#3ddbb0' : '#ff9a1f', trip === 'half' ? '↺' : 'F'),
      title: 'Finish'
    })
      .addTo(routeLayer)
      .bindPopup(
        `<div class="poipop"><b>${trip === 'half' ? 'Turn round here' : place ? esc(place.name) + (place.type === 'station' ? ' station' : '') : 'Finish'}</b><div class="ppsub">${trip === 'half' ? 'Halfway point · head back the same way' : 'End of your route'}</div></div>`
      );
  (d.vias || []).forEach(v =>
    L.marker([v.lat, v.lon], {icon: stopPin(stopKind(v)), title: v.name})
      .addTo(routeLayer)
      .bindPopup(
        `<div class="poipop"><b>${esc(v.name)}</b><div class="ppsub">${STOPKEY[stopKind(v)] ? STOPKEY[stopKind(v)][2] : 'A stop'} on your route</div></div>`
      )
  );
  const s0 = {lat: c[0][0], lon: c[0][1]},
    dirUrl = `https://www.google.com/maps/dir/?api=1&destination=${s0.lat.toFixed(6)},${s0.lon.toFixed(6)}`;
  $('#toStartBtn').href = dirUrl;
  $('#toStartSub').textContent =
    (d.label && !/^(my|your) location|^current/i.test(d.label)
      ? d.label.split(',')[0] + ' · the pink S'
      : 'The pink S on the map') + ' · Google Maps';
  if (startMarker)
    startMarker.bindPopup(
      `<div class="poipop"><b>Start</b>${d.label ? `<div class="ppsub">${esc(d.label.split(',')[0])}</div>` : ''}${cta(ic('nav') + 'Directions here', `href="${dirUrl}" target="_blank" rel="noopener"`)}</div>`
    );
  map.fitBounds(L.polyline(ll.concat([[s0.lat, s0.lon]])).getBounds(), {
    paddingTopLeft: [40, 110],
    paddingBottomRight: [40, 40]
  });
  renderStops(d);
  const speed = SPEED[act],
    climb = CLIMB[act];
  const hours = km / speed + (asc || 0) / climb;
  // two activity days (Your trip lists the days and nights; a route saved before this version is converted)
  if (!d.np) d.np = Planner.fromRoute(d);
  const two = d.np.days === 2;
  const titles = {
    round: (two ? 'Two days: ' : '') + 'Round route',
    half: (two ? 'Two days: ' : '') + 'Half way & back',
    full:
      (two ? 'Two days: ' : '') +
      (place ? 'To ' + place.name + (place.type === 'station' ? ' station' : '') : 'One way'),
    to: (two ? 'Two days: ' : '') + 'To ' + (d.dest ? d.dest.name : 'your destination') + (d.back ? ' and back' : '')
  };
  const icons = {
    round: 'loop',
    half: 'back',
    full: place?.type === 'station' ? 'train' : 'flag',
    to: d.stay ? 'bed' : d.back ? 'loop' : 'nav'
  };
  const actName = ACT_NAME[act];
  $('#resBadge').innerHTML = ic(icons[trip]);
  $('#resTitle').textContent = titles[trip];
  if (trip === 'to') {
    const arr =
      d.leave && +d.leave > Date.now() - 6e4
        ? new Date(+d.leave + (d.back ? (d.outKm || km) / speed + (asc || 0) / 2 / climb : hours) * 3600e3)
        : null;
    $('#resSub').textContent =
      `${actName} · ${d.style === 'scenic' ? 'scenic way' : 'most direct way'}` +
      (d.back
        ? d.sameBack
          ? ' · back the same way (no other good way)'
          : ' · a different way back' + (two ? ' tomorrow' : '')
        : '') +
      (arr && $('#leaveIn').value
        ? ` · arrive about ${arr.toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'})}`
        : '');
  } else
    $('#resSub').textContent =
      `${actName} · you asked for ${miles} miles` +
      ((d.vias || []).length ? ' · via ' + d.vias.map(v => v.name).join(' and ') : '') +
      (trip === 'full' && place && Math.abs(km - T) / T > 0.05
        ? ` · ${km < T ? 'a bit shorter' : 'a bit longer'} so you finish in ${place.name}`
        : '');
  const P = {diff: d.diff},
    gname = {easy: 'Easy', mod: 'Moderate', hard: 'Challenging'};
  $('#chips').innerHTML =
    (gr ? `<span class="chip ${gr}">${ic('up')}${gname[gr]} · ${Math.round(fp)} ft per mile</span>` : '') +
    (rural != null
      ? `<span class="chip ${rural > 0.55 ? 'green' : ''}">${Math.round(rural * 100)}% countryside</span>`
      : '') +
    (P.diff !== 'any' && gr && gr !== P.diff
      ? `<span class="chip">Closest to ${gname[P.diff].toLowerCase()} I could find here</span>`
      : '');
  const mins = Math.round((hours * 60) / 5) * 5,
    tH =
      mins >= 60
        ? `${Math.floor(mins / 60)}<small>h</small>${mins % 60 ? ' ' + (mins % 60) + '<small>m</small>' : ''}`
        : `${mins}<small>min</small>`;
  $('#stats').innerHTML = [
    ['route', `${(km / KM).toFixed(1)}<small>mi</small>`, 'Distance'],
    ['up', asc == null ? '–' : `${Math.round(asc * 3.281).toLocaleString()}<small>ft</small>`, 'Climbing'],
    ['clock', tH, 'Time']
  ]
    .map(s => `<div class="stat">${ic(s[0])}<b>${s[1]}</b><span>${s[2]}</span></div>`)
    .join('');
  const g = coords
    .filter((_, i) => i % Math.max(1, Math.ceil(coords.length / 20)) === 0)
    .slice(1, -1)
    .slice(0, 8)
    .map(x => x[0].toFixed(5) + ',' + x[1].toFixed(5))
    .join('|');
  $('#gmapsLink').href =
    `https://www.google.com/maps/dir/?api=1&origin=${start.lat},${start.lon}&destination=${end.lat},${end.lon}&travelmode=${act === 'hike' ? 'walking' : 'bicycling'}${g ? '&waypoints=' + encodeURIComponent(g) : ''}`;
  try {
    $('#shareBtn').hidden = !(navigator.canShare && navigator.canShare({files: [gpxFile()]}));
  } catch (e) {
    $('#shareBtn').hidden = true;
  }
  $('#resCard').hidden = false;
  drawElev();
  // a new route folds Plan your trip; a redraw (a choice changed, a stop added) leaves it as it is
  if (!keep) {
    $('#planCard').classList.add('collapsed');
    $('#psum').setAttribute('aria-expanded', 'false');
  }
  const off = Math.abs(km - T) / T;
  setSaved();
  $('#clrBtn').hidden = false;
  if (!fresh) {
    statusMsg('Saved route opened.');
    setTimeout(() => {
      if ($('#status').textContent === 'Saved route opened.') statusMsg('');
    }, 3000);
  } else
    statusMsg(
      note +
        (off > 0.12
          ? `This is the closest match I found (${(km / KM).toFixed(1)} mi). Tap "Another route" to try again.`
          : 'Route ready.')
    );
  if (fresh && off <= 0.12 && !note)
    setTimeout(() => {
      if ($('#status').textContent === 'Route ready.') statusMsg('');
    }, 3000);
  if (keep && val('poi') !== 'off' && !PX.hold) setTimeout(poiRefresh, 50);
  setTimeout(() => {
    try {
      poiAddedUi();
    } catch (e) {}
  }, 0);
  // a new route starts you at the top of the panel; redraws (stops added, overnight chosen) leave you where you are
  if (innerWidth <= 860 && !keep)
    window.scrollTo({top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
  last.hours = hours;
  if (trip === 'full' || (trip === 'to' && !d.back)) gettingHome(end, act);
  else $('#homeSec').hidden = true;
  try {
    renderCheck(d);
  } catch (e) {}
  poiSectionUi();
  try {
    renderTrip();
  } catch (e) {}
  try {
    wxDay2(d);
  } catch (e) {}
  PSIG = d.sig || optSig(); // only a real plan changes this; redraws (stops added etc.) keep the planned options
  btnUi();
}
/* everything that belongs to the previous route is cleared when a new one is shown */
function resetExtras() {
  NEWMODE = 0;
  try {
    checkHighlight(false);
  } catch (e) {}
  GOSTATE = 'ready';
  outEnd(); // a different route: you're no longer out on the old one
  setRadio('poi', 'off');
  PX.lastMode = null;
  PX.open = false;
  PX.list = [];
  PX.busy++;
  if (typeof poiLayer !== 'undefined' && poiLayer) poiLayer.clearLayers();
  const pp = $('#poiPick');
  if (pp) pp.hidden = true;
  ['#poiNote', '#poiInfo'].forEach(q => {
    const e = $(q);
    if (e) e.innerHTML = '';
  });
  const pa = $('#poiAdded');
  if (pa) {
    pa.hidden = true;
    pa.innerHTML = '';
  }
  if (helpLayer) helpLayer.clearLayers();
  if (followId != null) follow();
}
/* the big button says what it will do */
let NEWMODE = 0,
  PSIG = '';
/* A fingerprint of the current options, to tell when they no longer match the route on screen. */
function optSig() {
  const TO = val('trip') === 'to';
  return JSON.stringify([
    // a chosen place to stay on the way (the other overnight choices are in the planner's choices, at the end)
    STAYWAYON() && STAYWAY ? STAYWAY.lat.toFixed(5) + ',' + STAYWAY.lon.toFixed(5) : '',
    TO && DEST ? DEST.lat.toFixed(5) + ',' + DEST.lon.toFixed(5) + val('tostyle') + val('toback') : '',
    val('act'),
    val('trip'),
    val('trip') === 'full' ? val('ret') : '',
    val('diff'),
    val('dir'),
    $('#country').checked,
    String($('#miles').value),
    start ? start.lat.toFixed(5) + ',' + start.lon.toFixed(5) : '',
    $('#leaveIn').value,
    AIVIA.map(v => v.name).join('|'),
    // two days, Day 1, at the finish, the next-morning time, and the setting-off date
    JSON.stringify(Planner.prefs()) + Planner.leaveDay()
  ]);
}
/* bottom bar hides while you scroll down, comes back when you scroll up */
