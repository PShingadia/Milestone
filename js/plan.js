/* Milestone · plan.js: Planner options, the main plan/render flow, GPX/share/follow, clear/reset/saved routes, events.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
/* ---------- ui state ---------- */
const tripHints = {
  round: 'A loop that brings you back to where you started.',
  half: 'Go out half the distance, then come back the same way.',
  full: 'Go the whole distance one way, then get a train, bus or taxi home.',
  to: 'Go to a place you choose. The distance is however far it is.'
};
const PRE = [3, 5, 10, 15, 20, 30, 50];
$('#presets').innerHTML = PRE.map(n => `<button type="button" data-m="${n}">${n} mi</button>`).join('');
function setMiles(m) {
  m = clamp(Math.round(+m || 1), 1, 150);
  $('#miles').value = m;
  $('#milesR').value = Math.min(100, m);
  summary();
  save();
}
const diffHints = {
  any: 'No preference: just the best match for distance.',
  easy: 'Flattest route I can find.',
  mod: 'Some hills, nothing too steep for long.',
  hard: 'Hilliest route I can find for the distance.'
};
/* overnight applies to every trip type except Round */
/* the start cleared with ×, kept (and saved) so choosing a new start after clearing still counts as a new outing */
let START_GONE = null;
const STAYON = () => val('trip') !== 'round' && val('stay') === 'yes';
/* To a place, one way, overnight: stopping on the way (Day 2 carries on to the destination) rather than at it */
const STAYWAYON = () => STAYON() && val('trip') === 'to' && val('toback') === 'one' && val('stayWhere') === 'way';
function summary() {
  const n = ACT_NAME,
    TO = val('trip') === 'to',
    t = {
      round: 'Round',
      half: 'Half way & back',
      full: 'Full distance',
      to:
        'To ' +
        (typeof DEST !== 'undefined' && DEST ? DEST.name : 'a place') +
        (val('toback') === 'back' ? ' and back' : '') +
        (val('tostyle') === 'scenic' ? ' (scenic)' : '')
    },
    d = {any: '', easy: 'Easy', mod: 'Moderate', hard: 'Challenging'};
  startUi();
  try {
    stayFindUi();
  } catch (e) {}
  $('#psum').classList.toggle('need', !start);
  $('#planSum').textContent = [
    start ? 'From ' + ($('#startIn').value || 'pinned start').split(',')[0] : 'Set your start',
    n[val('act')],
    TO ? '' : $('#miles').value ? $('#miles').value + ' mi' : 'Distance not set',
    t[val('trip')],
    STAYON() ? (STAYWAYON() ? 'Overnight on the way' : 'Overnight') : '',
    TO ? '' : d[val('diff')],
    $('#country').checked ? 'Countryside' : '',
    ...wantedStops().map(
      w =>
        (w.kind === 'pub' ? 'Pub' : 'Café') +
        (w.where === 'half' ? (val('trip') === 'half' ? ' at turnaround' : ' halfway') : ' at end')
    ),
    $('#leaveIn').value ? 'Leave ' + $('#leaveIn').value : ''
  ]
    .filter(Boolean)
    .join(' · ');
  moreUi();
}
function $$stop() {
  document
    .querySelectorAll('.stoprow')
    .forEach((r, i) => r.classList.toggle('off', !(i ? $('#wantPub') : $('#wantCafe')).checked));
}
/* Keeps the Plan form consistent after any option changes: shows or hides blocks, updates hints and the summary, saves. */
function syncUI() {
  const tt = val('trip'),
    full = tt === 'full';
  document.querySelectorAll('.endOpt').forEach(l => {
    l.hidden = !full;
    l.parentElement.classList.toggle('one', !full);
  });
  if (!full) for (const n of ['cafeWhere', 'pubWhere']) setRadio(n, 'half');
  document.querySelectorAll('.hwTxt').forEach(x => (x.textContent = tt === 'half' ? 'At the turnaround' : 'Halfway'));
  summary();
  const ws = wantedStops();
  $$stop();
  $('#leaveBlk').hidden = false; // the time is used on every trip (opening times, weather, sunset)
  $('#leaveRow').hidden = false;
  $('#stopHint').textContent = ws.length
    ? ws
        .map(
          w =>
            (w.kind === 'pub' ? 'Pub' : 'Café') +
            ' ' +
            (w.where === 'half'
              ? val('trip') === 'half'
                ? 'at the turnaround'
                : 'about halfway'
              : val('trip') === 'full'
                ? 'near the finish'
                : 'near your start when you get back')
        )
        .join(' · ') + '. I’ll pick places that should be open when you arrive.'
    : '';
  const t = val('trip');
  $('#tripHint').textContent = tripHints[t];
  const d = val('diff'),
    b = BANDS[val('act')][d];
  $('#diffHint').textContent =
    diffHints[d] +
    (d !== 'any'
      ? ` Aiming for ${d === 'hard' ? 'over ' + b[0] : d === 'easy' ? 'under ' + b[1] : b[0] + '–' + b[1]} ft of climbing per mile.`
      : '');
  $('#retBox').hidden = t !== 'full';
  const TO = t === 'to';
  $('#leaveHint').textContent = TO
    ? 'Used for your arrival time' + (val('toback') === 'one' ? ' and trains home.' : '.')
    : 'Used for pub and café opening times, the weather for your hours and sunset' +
      (val('trip') === 'full' ? ', and train times home.' : '.');
  $('#toBlk').hidden = !TO;
  $('#distBlk').hidden = TO;
  // To a place: the destination sets the distance; say so where the miles would be, so they don't just vanish
  $('#distToBlk').hidden = !TO;
  $('#distToHint').textContent =
    typeof DEST !== 'undefined' && DEST
      ? `Set by where you’re going: ${DEST.name}${val('toback') === 'back' ? ' and back' : ''}. To choose your own miles, pick another trip type.`
      : 'Set by where you’re going. Choose it under More options, or pick another trip type to choose your own miles.';
  $('#diffBlk').hidden = TO;
  $('#dirBlk').hidden = TO;
  if (TO) $('#leaveBlk').hidden = false;
  $('#styleHint').textContent =
    val('tostyle') === 'scenic'
      ? 'Up to about a third longer, to use paths, tracks and quiet lanes.'
      : 'The best walking or cycling way there, not just the shortest.';
  $('#backHint').textContent =
    val('toback') === 'back'
      ? 'Comes back a different way where it can.'
      : 'Ends there, with trains, buses and taxis home.';
  $('#stayBlk').hidden = t === 'round';
  $('#stayHint').textContent =
    val('stay') !== 'yes'
      ? ''
      : t === 'half'
        ? 'Stay near the turnaround, then come back the next day. After planning, pick where to stay in Your night away.'
        : t === 'full'
          ? 'Stay where you finish, then home by train, bus or taxi the next day. After planning, pick where to stay in Your night away.'
          : val('toback') === 'back'
            ? 'Stay at ' +
              (typeof DEST !== 'undefined' && DEST ? DEST.name : 'your destination') +
              ', then come back a different way the next day. After planning, pick where to stay in Your night away.'
            : STAYWAYON()
              ? 'Stop for the night on the way, then carry on to ' +
                (typeof DEST !== 'undefined' && DEST ? DEST.name : 'your destination') +
                ' the next day. Set how far to go on Day 1; after planning, pick where to stay in Your night away.'
              : 'Stay at ' +
                (typeof DEST !== 'undefined' && DEST ? DEST.name : 'your destination') +
                ', then home by train, bus or taxi the next day. After planning, pick where to stay in Your night away.';
  try {
    stayFindUi();
  } catch (e) {}
  save();
}
function save() {
  try {
    localStorage.setItem(
      'milestone',
      JSON.stringify({
        dest: typeof DEST !== 'undefined' ? DEST : null,
        gone: START_GONE,
        tostyle: val('tostyle'),
        toback: val('toback'),
        stay: val('stay'),
        stayWhere: val('stayWhere'),
        leave2: $('#leave2In').value,
        stayWay: typeof STAYWAY !== 'undefined' ? STAYWAY : null,
        act: val('act'),
        trip: val('trip'),
        ret: val('ret'),
        diff: val('diff'),
        cafe: $('#wantCafe').checked,
        pub: $('#wantPub').checked,
        cafeWhere: val('cafeWhere'),
        pubWhere: val('pubWhere'),
        country: $('#country').checked,
        miles: $('#miles').value,
        start,
        label: $('#startIn').value
      })
    );
  } catch (e) {}
  try {
    btnUi();
  } catch (e) {}
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem('milestone') || 'null');
    if (!s) return;
    if (s.gone) START_GONE = s.gone;
    if (s.country) $('#country').checked = true;
    if (s.dest)
      setTimeout(() => {
        try {
          setDest(s.dest);
        } catch (e) {}
      }, 0);
    if (/^stay/.test(s.toback || '')) {
      s.stay = 'yes';
      s.toback = s.toback === 'stay' ? 'back' : 'one';
    }
    for (const n of ['act', 'trip', 'ret', 'diff', 'cafeWhere', 'pubWhere', 'tostyle', 'toback', 'stay', 'stayWhere']) {
      const el = document.querySelector(`input[name=${n}][value="${s[n]}"]`);
      if (el) el.checked = true;
    }
    if (s.stayWay) STAYWAY = s.stayWay;
    if (s.leave2) $('#leave2In').value = s.leave2;
    if (s.miles) setMiles(s.miles);
    else if ('miles' in s) $('#miles').value = '';
    if (s.start) setStart(s.start, s.label);
  } catch (e) {}
}
function fmtTime(h) {
  const m = Math.round((h * 60) / 5) * 5;
  return m < 60 ? m + ' min' : Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : '');
}

/* ---------- via: named places to pass through (set by the AI assistant) ---------- */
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
  const again = !!(opt && opt.again),
    ws = again && last && last.data ? last.data.stops || [] : wantedStops();
  if ($('#wantCafe').checked || $('#wantPub').checked) {
    $('#wantCafe').checked = false;
    $('#wantPub').checked = false;
    $$stop();
    $('#stopHint').textContent = '';
  }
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
  $('#staySec').hidden = true;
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
      res = await best((b, q) => planRound(T, act, b, q), T, brg, fixed);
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
      stay: STAYON(),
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
      // the new planner's choices this route was planned with (its itinerary is drawn from them), and the options
      // that shape the route itself (so overnight and time changes can redraw this route instead of planning anew)
      np: typeof Planner !== 'undefined' && Planner.isOn() ? Planner.prefs() : null,
      shape: typeof Planner !== 'undefined' ? Planner.shapeSig() : ''
    };
    if (d.stayWay && !STAYWAY)
      d.day1Km = Math.min(d.km * 0.95, Math.max(0.5, (+$('#stayMi').value || STAYDAY[act] || 12) * KM));
    else if (d.stayWay) {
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
              ? await best((b, q) => planRound(T2, act, b, q), T2, brg, fixed)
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
    L.marker([v.lat, v.lon], {icon: pin('#c6f432', '★'), title: v.name})
      .addTo(routeLayer)
      .bindPopup(`<div class="poipop"><b>★ ${esc(v.name)}</b><div class="ppsub">A stop on your route</div></div>`)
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
  // two activity days: from the new planner's choices when it planned this route, else the old overnight option
  // (which also covered a night at the finish). With the new planner the itinerary lists the days and nights, so
  // the lines below leave the overnight details out.
  const two = d.np ? d.np.days === 2 : d.stay,
    oldNight = !d.np && d.stay;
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
      (!oldNight
        ? ''
        : d.stayWay
          ? ' · a night on the way' + (d.stayAt ? ' at ' + d.stayAt.name : '')
          : ' · stay the night' + (!d.back ? ', then home by train, bus or taxi' : '')) +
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
  // two-day trips: how long each day is (the new planner's itinerary shows this per day)
  if (oldNight) {
    const {h1, h2} = stayHours(d, hours);
    $('#resSub').textContent +=
      ` · Day 1 about ${fmtTime(h1)}` + (stayDay2Moves(d) ? `, Day 2 about ${fmtTime(h2)}` : '');
  }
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
  $('#planCard').classList.add('collapsed');
  $('#psum').setAttribute('aria-expanded', 'false');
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
    renderStay(d);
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
    STAYON(),
    STAYWAYON() ? 'way:' + (STAYWAY ? STAYWAY.lat.toFixed(5) + ',' + STAYWAY.lon.toFixed(5) : $('#stayMi').value) : '',
    STAYON() ? $('#leave2In').value : '',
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
    // the new planner's own choices (two days, Day 1, at the finish, next morning) and setting-off date
    typeof Planner !== 'undefined' && Planner.isOn() ? JSON.stringify(Planner.prefs()) + Planner.leaveDay() : ''
  ]);
}
/* bottom bar hides while you scroll down, comes back when you scroll up */
function dockShow() {
  document.body.classList.remove('dock-hide');
}
{
  let y0 = scrollY;
  addEventListener(
    'scroll',
    () => {
      const y = scrollY,
        dy = y - y0,
        atEnd = innerHeight + y >= document.documentElement.scrollHeight - 40;
      if (atEnd || y < 80 || PLANNING) dockShow();
      else if (dy > 10) document.body.classList.add('dock-hide');
      else if (dy < -10) dockShow();
      if (Math.abs(dy) > 10 || atEnd) y0 = y;
    },
    {passive: true}
  );
}
let GOSTATE = 'ready'; // ready → going (sent to Komoot / Google / following) → logged
function btnUi() {
  const b = $('#goBtn'),
    nb = $('#newBtn');
  if (!b) return;
  if (PLANNING) {
    nb.hidden = true;
    staleUi(false);
    return;
  }
  let t = 'Plan my route',
    cls = '';
  const hasRoute = !!(last && last.data) && !NEWMODE,
    act = document.body.classList.contains('v-act');
  if (act) {
    t = 'Import a walk or ride';
    cls = 'teal';
  } else if (!start && !$('#startIn').value.trim()) {
    t = 'Choose a start';
    cls = 'quiet';
  } else if (val('trip') === 'to' && !(typeof DEST !== 'undefined' && DEST)) {
    t = 'Choose where to';
    cls = 'quiet';
  } else if (val('trip') !== 'to' && !$('#miles').value) {
    t = 'Choose a distance';
    cls = 'quiet';
  } else if (hasRoute) {
    if (optSig() !== PSIG) t = 'Re-plan with new options';
    else if (GOSTATE === 'going') {
      t = 'Done it: log this ' + (last.act === 'hike' ? 'walk' : 'ride');
      cls = 'done';
    } else if (GOSTATE === 'logged') {
      t = '✓ Logged · See Activity';
      cls = 'teal';
    } else t = 'Let’s go';
  }
  nb.hidden = !(hasRoute && !act);
  staleUi(hasRoute && optSig() !== PSIG);
  if (b.dataset.mode !== t) dockShow();
  b.lastChild.textContent = t;
  b.className = 'go' + (cls ? ' ' + cls : '');
  b.dataset.mode = t;
  const ic0 = b.querySelector('use');
  if (ic0)
    ic0.setAttribute('href', t === 'Let’s go' ? '#i-nav' : cls === 'done' || cls === 'teal' ? '#i-flag' : '#i-route');
}
/* When the options no longer match the route on screen, say so at the top of the sections drawn from it, so an
   old route is never mistaken for the new choice. Shown under each heading, so it's seen even when folded. */
function staleUi(stale) {
  for (const sel of ['#resCard', '#staySec', '#tripSec', '#itinSec']) {
    const card = $(sel + ' .card'),
      head = card && card.querySelector('.sechead');
    if (!head) continue;
    let n = card.querySelector(':scope > .stalenote');
    // only in sections that are showing (the old and new planners each hide the other's)
    if (!stale || card.closest('section').hidden) {
      if (n) n.remove();
      continue;
    }
    if (!n) {
      n = document.createElement('div');
      n.className = 'stalenote';
      n.innerHTML =
        '<span>Your options have changed since this route was planned.</span><button type="button" class="pill hot" data-replan>' +
        ic('route') +
        'Re-plan</button>';
      head.after(n);
    }
  }
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-replan]')) plan();
});
/* Clears the current route so you can start planning again. */
function newRoute() {
  NEWMODE = 1;
  const c = $('#planCard');
  c.classList.remove('collapsed');
  $('#psum').setAttribute('aria-expanded', 'true');
  c.scrollIntoView({block: 'start', behavior: 'smooth'});
  btnUi();
  statusMsg('Change anything you like, then tap Plan my route. Your current route stays until you do.');
}
/* Moves the trip on a step (ready → going → logged), which changes what the big dock button offers. */
function setGo(st) {
  if (!last || !last.data) return;
  if (st === 'going' && GOSTATE === 'logged') return;
  GOSTATE = st;
  btnUi();
  if (st === 'going')
    setTimeout(() => {
      try {
        mapMode(true);
      } catch (e) {}
    }, 400);
}
/* The Let's go sheet: send to Komoot (or download the GPX), open in Google Maps, follow on this map, or log it as done. */
function goSheet() {
  if (!last) return;
  let ov = $('#goOv');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'goOv';
    ov.className = 'dnov';
    document.body.appendChild(ov);
  }
  const share = !$('#shareBtn').hidden,
    walk = last.act === 'hike';
  ov.innerHTML = `<div class="card dnsheet"><div class="dnhead"><h3>Let’s go</h3><button type="button" class="dnx" data-goclose aria-label="Close">×</button></div>
 <p class="note" style="margin:4px 0 0">How do you want to follow the route?</p><div class="goopts">
 <a class="goopt" href="${$('#toStartBtn').href}" target="_blank" rel="noopener" data-gopick><svg class="ic"><use href="#i-nav"/></svg><span><b>Directions to the start</b><small>Google Maps from where you are now</small></span></a>
 <button type="button" class="goopt" data-gopick="${share ? 'share' : 'gpx'}"><svg class="ic"><use href="#i-${share ? 'share' : 'dl'}"/></svg><span><b>${share ? 'Send to Komoot or another app' : 'Download GPX for Komoot'}</b><small>Turn-by-turn in Komoot, OS Maps or your watch</small></span></button>
 ${
   last.data && last.data.stay && stayDay2Moves(last.data)
     ? `<button type="button" class="goopt" data-gopick="day1"><svg class="ic"><use href="#i-dl"/></svg><span><b>Day 1 only</b><small>To ${esc((stayNight(last.data) || {}).name || 'where you stay')}, as its own Komoot tour</small></span></button><button type="button" class="goopt" data-gopick="day2"><svg class="ic"><use href="#i-dl"/></svg><span><b>Day 2 only</b><small>From ${esc((stayNight(last.data) || {}).name || 'where you stay')}, as its own Komoot tour</small></span></button>`
     : ''
 } <a class="goopt" href="${$('#gmapsLink').href}" target="_blank" rel="noopener" data-gopick><svg class="ic"><use href="#i-ext"/></svg><span><b>Open in Google Maps</b><small>${walk ? 'Walking' : 'Cycling'} directions along the route</small></span></a>
 <button type="button" class="goopt" data-gopick="follow"><svg class="ic"><use href="#i-locate"/></svg><span><b>Follow me on this map</b><small>See where you are on the route in Milestone</small></span></button>
 </div><p class="note" style="margin:12px 0 0">When you’re back, the button at the bottom changes to <b>Done it</b> so you can log it.</p></div>`;
  ov.hidden = false;
}
document.addEventListener('click', e => {
  const ov = $('#goOv');
  if (!ov || ov.hidden) return;
  if (e.target.closest('[data-goclose]') || e.target === ov) {
    ov.hidden = true;
    return;
  }
  const g = e.target.closest('[data-gopick]');
  if (!g) return;
  const k = g.dataset.gopick;
  ov.hidden = true;
  if (k === 'share') shareGpx();
  else if (k === 'gpx') dl();
  else if (k === 'day1' || k === 'day2') gpx(k === 'day1' ? 1 : 2);
  else if (k === 'follow') {
    if (followId == null) follow();
    $('#map').scrollIntoView({behavior: 'smooth', block: 'start'});
  }
  setGo('going');
});
['#shareBtn', '#gpxBtn', '#gmapsLink', '#toStartBtn'].forEach(q => {
  const el = $(q);
  if (el) el.addEventListener('click', () => setGo('going'));
});
$('#followBtn').addEventListener('click', () =>
  setTimeout(() => {
    if (followId != null) setGo('going');
  }, 0)
);
/* What the big dock button does, depending on its current step. */
function goClick() {
  const m = $('#goBtn').dataset.mode || '';
  if (m === 'Import a walk or ride') {
    $('#gpxFile').click();
    return;
  }
  if (m === 'Choose a start') {
    statusMsg('Choose a start first: search for a place, tap the map, or use your location.');
    startOpen();
    return;
  }
  if (m === 'Choose where to') {
    $('#planCard').classList.remove('collapsed');
    moreOpen(true);
    $('#toBlk').scrollIntoView({block: 'center', behavior: 'smooth'});
    setTimeout(() => $('#toIn').focus(), 300);
    statusMsg('Choose where you’re heading.');
    return;
  }
  if (m === 'Choose a distance') {
    $('#planCard').classList.remove('collapsed');
    $('#distBlk').scrollIntoView({block: 'center', behavior: 'smooth'});
    statusMsg('Choose how far you want to go.');
    return;
  }
  if (m === 'Let’s go') {
    goSheet();
    return;
  }
  if (/^Done it/.test(m)) {
    openDone();
    return;
  }
  if (/Logged/.test(m)) {
    setView('act');
    $('#doneSec').scrollIntoView({behavior: 'smooth', block: 'start'});
    return;
  }
  plan();
}

/* ---------- gpx / share / follow ---------- */
const fname = n => n.replace(/\s+/g, '-').replace(/\./g, '_') + '.gpx';
/* The route as GPX. part 1 or 2: just that day of a two-day trip (split where Day 1 ends). */
function gpxData(part) {
  let co = last.coords;
  if (part && last.data && last.data.stay) {
    const want = last.km * stayDay1Frac(last.data);
    let run = 0,
      cut = co.length - 1;
    for (let i = 1; i < co.length; i++) {
      run += hav({lat: co[i - 1][0], lon: co[i - 1][1]}, {lat: co[i][0], lon: co[i][1]});
      if (run >= want) {
        cut = i;
        break;
      }
    }
    co = part === 1 ? co.slice(0, cut + 1) : co.slice(cut);
  }
  const name = `Milestone ${(last.km / KM).toFixed(1)} mi ${last.act}` + (part ? ` day ${part}` : '');
  const pts = co
    .map(
      c =>
        `<trkpt lat="${c[0].toFixed(6)}" lon="${c[1].toFixed(6)}">${c[2] != null ? `<ele>${(+c[2]).toFixed(1)}</ele>` : ''}</trkpt>`
    )
    .join('\n');
  return {
    name,
    x: `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Milestone" xmlns="http://www.topografix.com/GPX/1/1">\n<metadata><name>${esc(name)}</name></metadata>\n${(last.data?.vias || []).map(v => `<wpt lat="${v.lat}" lon="${v.lon}"><name>${esc(v.name)}</name></wpt>\n`).join('')}${(
      last.data?.stopRes || (last.data?.stop ? [last.data.stop] : [])
    )
      .filter(o => o.pick)
      .map(o => `<wpt lat="${o.pick.lat}" lon="${o.pick.lon}"><name>${esc(o.pick.name)}</name></wpt>\n`)
      .join('')}<trk><name>${esc(name)}</name><trkseg>\n${pts}\n</trkseg></trk>\n</gpx>`
  };
}
function gpxFile(part) {
  const {name, x} = gpxData(part);
  return new File([x], fname(name), {type: 'application/gpx+xml'});
}
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function gpx(part) {
  if (!last) return;
  if (standalone && navigator.canShare) {
    try {
      if (navigator.canShare({files: [gpxFile(part)]})) return shareGpx(part);
    } catch (e) {}
  }
  dl(part);
}
function dl(part) {
  const {name, x} = gpxData(part);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([x], {type: 'application/gpx+xml'}));
  a.download = fname(name);
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}
async function shareGpx(part) {
  if (!last) return;
  try {
    await navigator.share({files: [gpxFile(part)], title: 'Milestone route' + (part ? ' · day ' + part : '')});
  } catch (e) {
    if (e.name !== 'AbortError') dl(part);
  }
}
/* Follow me: shows your live position on the route, keeps the screen awake, and updates the trip summary. */
function follow() {
  const b = $('#followBtn');
  if (followId != null) {
    navigator.geolocation.clearWatch(followId);
    followId = null;
    b.classList.remove('on');
    b.lastChild.textContent = 'Follow me';
    try {
      wakeOff();
    } catch (e) {}
    try {
      renderTrip();
    } catch (e) {}
    return;
  }
  if (!navigator.geolocation) return statusMsg('Location isn’t available in this browser.', 'err');
  b.classList.add('on');
  b.lastChild.textContent = 'Stop';
  try {
    wakeOn();
  } catch (e) {}
  followId = navigator.geolocation.watchPosition(
    p => {
      const ll = [p.coords.latitude, p.coords.longitude];
      if (!youMarker)
        youMarker = L.marker(ll, {
          icon: L.divIcon({className: '', html: '<div class="you"></div>', iconSize: [20, 20], iconAnchor: [10, 10]})
        }).addTo(map);
      else youMarker.setLatLng(ll);
      map.setView(ll, Math.max(map.getZoom(), 15));
      try {
        tripLive(ll);
      } catch (e) {}
    },
    e => {
      statusMsg('Couldn’t get your location: ' + e.message, 'err');
      b.classList.remove('on');
      b.lastChild.textContent = 'Follow me';
      followId = null;
    },
    {enableHighAccuracy: true, maximumAge: 5000}
  );
}

/* ---------- clear, reset, saved ---------- */
/* Removes the planned route and everything drawn from it. The start stays. */
function clearRoute() {
  try {
    mapMode(false);
  } catch (e) {}
  NEWMODE = 0;
  GOSTATE = 'ready';
  AIVIA = [];
  aiViaChanged();
  if (helpLayer) helpLayer.clearLayers();
  routeLayer.clearLayers();
  last = null;
  drawElev();
  for (const id of ['resCard', 'tripSec', 'staySec', 'homeSec', 'checkSec', 'stopSec', 'poiSec'])
    $('#' + id).hidden = true;
  try {
    wxDay2(null);
  } catch (e) {}
  setRadio('poi', 'off');
  if (typeof poiLayer !== 'undefined' && poiLayer) poiLayer.clearLayers();
  try {
    stayClearPins();
  } catch (e) {}
  $('#planCard').classList.remove('collapsed');
  btnUi();
}
/* Clears the start as well as the route. */
function clearAll() {
  if (start) START_GONE = {...start}; // the next start is compared with this one (startMoved)
  start = null;
  $('#startIn').value = '';
  $('#clrBtn').hidden = true;
  hideSug();
  if (startMarker) {
    map.removeLayer(startMarker);
    startMarker = null;
  }
  clearRoute();
  setTimeout(() => {
    try {
      searchMini();
    } catch (e) {}
    try {
      renderWeatherCard();
    } catch (e) {}
  }, 0);
  statusMsg('');
  save();
  map.setView([54.4, -2.9], 6);
}
/* Puts every control in Plan your trip back to its default, as written in index.html, so options added later are
   covered without listing them here. Also forgets the destination and any places to stay found for it.
   clearMiles leaves the distance empty, so a new one has to be chosen. */
function resetControls(clearMiles) {
  document.querySelectorAll('#planCard input').forEach(i => {
    if (i.id === 'startIn') return; // the start is kept
    if (i.type === 'radio' || i.type === 'checkbox') i.checked = i.defaultChecked;
    else i.value = i.defaultValue;
  });
  if (clearMiles) {
    $('#miles').value = '';
    $('#milesR').value = $('#milesR').min;
  }
  try {
    setDest(null);
  } catch (e) {}
  $('#stayMi').dataset.own = '';
  try {
    STAYWAY = null;
    STAY.near = [];
    STAY.key = '';
    stayClearPins();
  } catch (e) {}
}
/* A start somewhere new (over 500 m away) means a new outing: every option back to its default, no distance,
   no destination, and the old route cleared. prev is the start before the change. */
function startMoved(prev) {
  prev = prev || START_GONE;
  START_GONE = null;
  if (!prev || !start || hav(prev, start) < 0.5) return false;
  cancelPlan('');
  resetControls(true);
  moreOpen(false);
  clearRoute();
  syncUI();
  save();
  return true;
}
/* what to do next once a start is set: how far, or (To a place) where to, unless it's already chosen */
function startNext() {
  const TO = val('trip') === 'to';
  if (TO && !(typeof DEST !== 'undefined' && DEST)) return ' Choose where to, then plan.';
  if (!TO && !$('#miles').value) return ' Choose how far, then plan.';
  return ' Tap Plan my route when you’re ready.';
}
const startSaid = reset =>
  reset ? 'New start, so all your options are back to the defaults.' + startNext() : 'Start set.' + startNext();
/* Highlights the start search in Plan your trip while no start is chosen. */
function startUi() {
  const blk = $('#startBlk');
  if (!blk) return;
  blk.classList.toggle('need', !start);
  $('#startHint').hidden = !!start;
}
/* Reset all options (in the trip summary): every setting back to its default, no distance and the route cleared;
   the start is kept. */
function resetOpts() {
  cancelPlan('Options reset, and the plan that was running has been stopped.');
  resetControls(true);
  moreOpen(false);
  clearRoute();
  syncUI();
  save();
  $('#planCard').scrollIntoView({block: 'start', behavior: 'smooth'});
  statusMsg('Options back to the defaults and the route cleared. Your start is kept: choose how far, then plan.');
}
const SKEY = 'milestone-saved';
const getSaved = () => {
  try {
    return JSON.parse(localStorage.getItem(SKEY) || '[]');
  } catch (e) {
    return [];
  }
};
function putSaved(a) {
  try {
    localStorage.setItem(SKEY, JSON.stringify(a));
    return true;
  } catch (e) {
    statusMsg('Couldn’t save: your phone’s storage for this site is full. Delete an old saved route.', 'err');
    return false;
  }
}
const ACTI = {hike: 'hike', road: 'bike', trail: 'mtb'};
function routeName(d) {
  return (
    ((d.np ? d.np.days === 2 : d.stay) ? 'Two days: ' : '') +
    (d.trip === 'to'
      ? 'To ' + (d.dest ? d.dest.name : 'a place') + (d.back ? ' and back' : '')
      : d.trip === 'round'
        ? 'Round route'
        : d.trip === 'half'
          ? 'Half way & back'
          : d.place
            ? 'To ' + d.place.name
            : 'One way')
  );
}
function setSaved() {
  const on = !!(last && getSaved().some(x => x.t === last.data.t)),
    b = $('#saveBtn');
  b.classList.toggle('on', on);
  b.lastChild.textContent = on ? 'Saved' : 'Save';
}
function toggleSave() {
  if (!last) return;
  const a = getSaved(),
    d = last.data,
    i = a.findIndex(x => x.t === d.t);
  if (i >= 0) a.splice(i, 1);
  else {
    const step = Math.max(1, Math.ceil(d.c.length / 1500));
    a.unshift({...d, c: d.c.filter((_, k) => k % step === 0 || k === d.c.length - 1), name: routeName(d)});
  }
  if (putSaved(a)) {
    setSaved();
    renderSaved();
    if (i < 0) statusMsg('Route saved on this phone.');
  }
}
/* Draws the Saved routes list. */
function renderSaved() {
  const a = getSaved();
  $('#savedSec').hidden = !a.length;
  $('#savedList').innerHTML = a
    .map((d, i) => {
      const km = d.trip === 'half' ? d.km * 2 : d.km,
        asc = d.asc == null ? null : d.trip === 'half' ? d.asc * 2 : d.asc;
      return `<div class="swipe"><button type="button" class="swipe-del" data-del="${i}" tabindex="-1">Delete</button><div class="item saved swipe-row"><div class="dot">${ic(ACTI[d.act])}</div><div style="flex:1"><b>${esc(d.name || routeName(d))}</b><small>${(km / KM).toFixed(1)} mi${asc != null ? ' · ' + Math.round(asc * 3.281).toLocaleString() + ' ft' : ''} · ${ACT_NAME[d.act]} · from ${esc(d.label || 'pinned start')} · ${new Date(d.t).toLocaleDateString('en-GB', {day: 'numeric', month: 'short'})}</small>
  <div class="pills"><button type="button" class="pill hot" data-open="${i}">${ic('route')}Open</button></div></div></div></div>`;
    })
    .join('');
}
$('#savedList').addEventListener('click', e => {
  const o = e.target.closest('[data-open]'),
    x = e.target.closest('[data-del]');
  const a = getSaved();
  if (o) {
    const d = a[+o.dataset.open];
    if (!d) return;
    start = null;
    setStart(d.start, d.label || 'Saved start');
    render({...d, sig: null}, false); // opening a saved route isn't a change of options
    if (innerWidth > 860) return;
  }
  if (x) {
    a.splice(+x.dataset.del, 1);
    putSaved(a);
    renderSaved();
    setSaved();
    statusMsg('Saved route deleted.');
  }
});

/* ---------- events ---------- */
$('#locBtn').addEventListener('click', () => {
  if (!navigator.geolocation) return statusMsg('Location isn’t available here.', 'err');
  statusMsg('Finding you…', 'busy');
  navigator.geolocation.getCurrentPosition(
    p => {
      const prev = start && {...start};
      setStart({lat: p.coords.latitude, lon: p.coords.longitude}, 'My location');
      const reset = startMoved(prev);
      map.setView([p.coords.latitude, p.coords.longitude], 13);
      statusMsg(startSaid(reset));
    },
    e => statusMsg('Couldn’t get your location: ' + e.message, 'err'),
    {enableHighAccuracy: true, timeout: 15000}
  );
});
$('#searchForm').addEventListener('submit', async e => {
  e.preventDefault();
  const q = $('#startIn').value.trim();
  if (!q) return;
  if (!sug.hidden && sugItems.length) {
    pick(sugItems[0]);
    return;
  }
  hideSug();
  $('#startIn').blur();
  try {
    statusMsg('Finding your start…', 'busy');
    const g = await geocode(q);
    const prev = start && {...start};
    setStart(g, g.label);
    const reset = startMoved(prev);
    map.setView([g.lat, g.lon], 12);
    statusMsg(startSaid(reset));
  } catch (err) {
    statusMsg(err.message || 'Couldn’t find that place.', 'err');
  }
});
let sugT = 0,
  sugSeq = 0,
  sugItems = [];
const sug = $('#sugg'),
  sIn = $('#startIn');
function hideSug() {
  sug.hidden = true;
  sIn.setAttribute('aria-expanded', 'false');
}
/* places for a search box: postcodes, Photon places (nearer ones first when we know where you are) and stations */
async function placeSearch(q, near) {
  const ql = q.toLowerCase(),
    tasks = [];
  if (/^[a-z]{1,2}\d/i.test(q))
    tasks.push(
      getJSON(
        'https://api.postcodes.io/postcodes/' + encodeURIComponent(q.replace(/\s+/g, '')) + '/autocomplete',
        {},
        6000
      )
        .then(j => (j.result || []).slice(0, 3).map(pc => ({label: pc, sub: 'Postcode', pc, icon: 'home'})))
        .catch(() => [])
    );
  tasks.push(
    getJSON(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=7&lang=en&bbox=-8.65,49.86,1.77,60.86${near ? `&lat=${near.lat.toFixed(3)}&lon=${near.lon.toFixed(3)}` : ''}`,
      {},
      6000
    )
      .then(j =>
        (j.features || [])
          .filter(f => !f.properties.countrycode || f.properties.countrycode === 'GB')
          .map(f => {
            const p = f.properties;
            const label = p.name || [p.housenumber, p.street].filter(Boolean).join(' ') || p.postcode;
            return {
              label,
              sub: [p.city && p.city !== label ? p.city : '', p.county || p.state, p.postcode]
                .filter(Boolean)
                .join(', '),
              lat: f.geometry.coordinates[1],
              lon: f.geometry.coordinates[0],
              icon: 'search'
            };
          })
          .filter(x => x.label)
      )
      .catch(() => [])
  );
  const st = STATIONS.filter(s => s.name.toLowerCase().startsWith(ql))
    .slice(0, 2)
    .map(s => ({label: s.name + ' station', sub: s.crs, lat: s.lat, lon: s.lon, icon: 'train'}));
  const res = (await Promise.all(tasks)).flat().concat(st),
    seen = new Set();
  return res
    .filter(x => {
      const k = x.label + '|' + x.sub;
      return !seen.has(k) && seen.add(k);
    })
    .slice(0, 7);
}
/* Start search: suggestions as you type (postcodes, stations, places). */
async function suggest(q) {
  const seq = ++sugSeq,
    items = await placeSearch(q);
  if (seq !== sugSeq || sIn.value.trim() !== q) return;
  sugItems = items;
  sug.innerHTML = sugItems.length
    ? sugItems
        .map(
          (x, i) =>
            `<button type="button" role="option" data-i="${i}">${ic(x.icon)}<span><b>${esc(x.label)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span></button>`
        )
        .join('')
    : '<div class="empty">No matches in the UK yet. Keep typing, or tap the map.</div>';
  sug.hidden = false;
  sIn.setAttribute('aria-expanded', 'true');
}
/* Uses a start suggestion that was tapped. */
async function pick(x) {
  hideSug();
  sIn.blur();
  try {
    let p = x;
    if (x.pc) {
      statusMsg('Finding your start…', 'busy');
      const j = await getJSON('https://api.postcodes.io/postcodes/' + encodeURIComponent(x.pc.replace(/\s+/g, '')));
      p = {lat: j.result.latitude, lon: j.result.longitude};
    }
    const prev = start && {...start};
    setStart(p, x.label);
    const reset = startMoved(prev);
    map.setView([p.lat, p.lon], 13);
    statusMsg(startSaid(reset));
  } catch (e) {
    statusMsg('Couldn’t look up that postcode. Try again.', 'err');
  }
}
sIn.addEventListener('input', () => {
  start = null;
  $('#clrBtn').hidden = !sIn.value;
  clearTimeout(sugT);
  const q = sIn.value.trim();
  if (q.length < 2) {
    hideSug();
    return;
  }
  sugT = setTimeout(() => suggest(q), 250);
});
sIn.addEventListener('focus', () => {
  if (sugItems.length && sIn.value.trim().length > 1 && !start) {
    sug.hidden = false;
  }
});
sug.addEventListener('pointerdown', e => e.preventDefault());
sug.addEventListener('click', e => {
  const b = e.target.closest('button[data-i]');
  if (b) pick(sugItems[+b.dataset.i]);
});
sIn.addEventListener('blur', () =>
  setTimeout(() => {
    hideSug();
    searchMini();
  }, 150)
);
/* once a start is chosen the map tools slide away (the tools button brings them back); the plan summary updates */
function searchMini() {
  const k = start ? start.lat + ',' + start.lon : '';
  if (k !== searchMini.k) {
    searchMini.k = k;
    mapTools(!start);
  }
  summary();
}
sIn.addEventListener('keydown', e => {
  if (e.key === 'Escape') hideSug();
});
$('#milesR').addEventListener('input', e => setMiles(e.target.value));
$('#miles').addEventListener('change', e => setMiles(e.target.value));
$('#minus').addEventListener('click', () => setMiles(+$('#miles').value - 1));
$('#plus').addEventListener('click', () => setMiles(+$('#miles').value + 1));
$('#presets').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b) setMiles(b.dataset.m);
});
document.querySelectorAll('input[type=radio]').forEach(r => r.addEventListener('change', syncUI));
$('#country').addEventListener('change', () => {
  summary();
  save();
});
['#wantCafe', '#wantPub'].forEach(q => $(q).addEventListener('change', syncUI));
$('#leaveIn').addEventListener('change', syncUI);
$('#leave2In').addEventListener('change', syncUI);
$('#leaveNow').addEventListener('click', () => {
  $('#leaveIn').value = '';
  syncUI();
});
$('#psum').addEventListener('click', () => {
  const c = $('#planCard');
  c.classList.remove('collapsed');
  $('#psum').setAttribute('aria-expanded', 'true');
  c.scrollIntoView({block: 'start', behavior: 'smooth'});
});
$('#goBtn').addEventListener('click', goClick);
$('#newBtn').addEventListener('click', newRoute);
$('#againBtn').addEventListener('click', () => plan({again: true}));
$('#startIn').addEventListener('input', () => btnUi());
$('#gpxBtn').addEventListener('click', gpx);
$('#saveBtn').addEventListener('click', toggleSave);
$('#clrBtn').addEventListener('click', clearAll);
/* To a place hides the miles: this switches back to a Round trip and opens the distance */
$('#distToBtn').addEventListener('click', () => {
  setRadio('trip', 'round');
  syncUI();
  setTimeout(() => $('#distBlk').scrollIntoView({block: 'center', behavior: 'smooth'}), 50);
});
$('#shareBtn').addEventListener('click', shareGpx);
$('#followBtn').addEventListener('click', follow);
{
  const d = new Date(),
    h = d.getHours();
  $('#greet').textContent =
    `${h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'} · ${d.toLocaleDateString('en-GB', {weekday: 'long', day: 'numeric', month: 'long'})}`;
}
setRadio('poi', 'off');
$('#wantCafe').checked = false;
$('#wantPub').checked = false;
load();
syncUI();
renderSaved();
if ($('#startIn').value) $('#clrBtn').hidden = false;

/* takes you to the start search in Plan your trip */
function startOpen() {
  try {
    mapMode(false);
  } catch (e) {}
  $('#planCard').classList.remove('collapsed');
  $('#startBlk').scrollIntoView({block: 'center', behavior: 'smooth'});
  setTimeout(() => {
    sIn.focus();
    sIn.select();
  }, 350);
}

/* More options: everything beyond start and distance. Folded, it lists what's set so nothing applies unseen. */
function moreUi() {
  const sum = $('#moreSum');
  if (!sum) return;
  const d = {easy: 'Easy', mod: 'Moderate', hard: 'Challenging'},
    dirs = {0: 'Head north', 90: 'Head east', 180: 'Head south', 270: 'Head west'},
    trip = {
      round: 'Round',
      half: 'Half way & back',
      full: 'Full distance',
      to: 'To ' + (typeof DEST !== 'undefined' && DEST ? DEST.name : 'a place')
    };
  sum.textContent = [
    trip[val('trip')],
    STAYON() ? (STAYWAYON() ? 'Overnight on the way' : 'Overnight') : '',
    d[val('diff')] || '',
    $('#country').checked ? 'Countryside' : '',
    ...wantedStops().map(w => (w.kind === 'pub' ? 'Pub ' : 'Café ') + (w.where === 'end' ? 'at the end' : 'halfway')),
    dirs[val('dir')] || '',
    $('#leaveIn').value ? 'Leave ' + $('#leaveIn').value : ''
  ]
    .filter(Boolean)
    .join(' · ');
}
function moreOpen(open) {
  $('#moreBody').hidden = !open;
  $('#moreBtn').setAttribute('aria-expanded', String(open));
  $('#moreBlk').classList.toggle('open', open);
}
$('#moreBtn').addEventListener('click', () => moreOpen($('#moreBody').hidden));
