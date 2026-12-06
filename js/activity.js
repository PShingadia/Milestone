/* Milestone · activity.js: Done it, GPX import and the Plan | Activity screens.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
/* ---------- Done it: record a finished walk/ride, keep a history, send it to Momentum ---------- */
const DONEKEY = 'milestone-done',
  WKEY = 'milestone-weight';
const getDone = () => {
  try {
    return JSON.parse(localStorage.getItem(DONEKEY) || '[]');
  } catch (e) {
    return [];
  }
};
const putDone = a => {
  a = a.slice(0, 500).map((r, i) => (i < 40 || !r.track ? r : Object.assign({}, r, {track: undefined})));
  try {
    localStorage.setItem(DONEKEY, JSON.stringify(a));
  } catch (e) {}
  backupSoon();
};
/* an entry's id: the time plus a random part, so two saved together (both days of a trip) never share one */
const newDoneId = () => 'ms-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const DONE = {kcalAuto: true, kg: null, plan: null, session: null, src: null};
const ACTWORD = {hike: 'Walk', road: 'Cycle Ride', trail: 'Trail Ride'};
function routeTotals() {
  const d = last.data,
    half = d.trip === 'half';
  return {
    mi: +((half ? d.km * 2 : d.km) / KM).toFixed(1),
    ft: last.asc == null ? 0 : Math.round((half ? last.asc * 2 : last.asc) * 3.281),
    h: last.hours || estHours(d)
  };
}
/* Rough calories for a walk or ride from distance, time, climbing and weight. */
function burn(act, mi, mins, ft, kg) {
  if (!(mi > 0) || !(mins > 0) || !(kg > 0)) return null;
  const h = mins / 60,
    v = mi / h,
    g = ft / mi;
  let met;
  if (act === 'road')
    met = (v < 10 ? 4 : v < 12 ? 6.8 : v < 14 ? 8 : v < 16 ? 10 : v < 20 ? 12 : 15.8) + Math.min(2, (g / 50) * 0.5);
  else if (act === 'trail') met = (v < 6 ? 7 : 8.5) + Math.min(2.5, (g / 60) * 0.5);
  else met = (v < 2 ? 2.8 : v < 2.5 ? 3 : v < 3 ? 3.5 : v < 3.5 ? 4.3 : v < 4 ? 5 : 6.3) + Math.min(3, (g / 100) * 0.8);
  // active calories, as a fitness watch shows them: the 1 MET your body burns at rest anyway is left out, so
  // Momentum adding them to your target doesn't count it twice
  return {
    kcal: Math.round(((met - 1) * kg * h) / 5) * 5,
    met,
    intensity: met < 4 ? 'light' : met < 7 ? 'moderate' : 'intense'
  };
}
const dayKeyOf = ds => ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(ds + 'T12:00:00').getDay()];
const todayISO = () => {
  const t = new Date();
  return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
};
/* Your weight and routine from Momentum, if you are signed in. */
async function momentumInfo() {
  // weight and routine from your Momentum account (if signed in)
  try {
    const s = await aiSession();
    DONE.session = s;
    if (!s) return;
    const c = await aiClient();
    const r = await c.from('docs').select('col,id,data').in('col', ['weighins', 'goals', 'plan']);
    if (r.error) throw r.error;
    const rows = r.data || [],
      w = rows
        .filter(x => x.col === 'weighins' && x.data && +x.data.weightKg > 0)
        .sort((a, b) => (a.id < b.id ? 1 : -1))[0],
      g = rows.find(x => x.col === 'goals' && x.id === 'current');
    DONE.kg = w ? +w.data.weightKg : (g && +g.data.currentWeight) || DONE.kg;
    const p = rows.find(x => x.col === 'plan' && x.id === 'weekly');
    DONE.plan = p ? p.data : null;
  } catch (e) {}
}
/* Recalculates the Done it form (time, calories) as you edit it. */
function doneCalc() {
  const S = DONE.src,
    mi = $('#dnWhole').checked ? S.mi : +$('#dnMiles').value,
    mins = (+$('#dnH').value || 0) * 60 + (+$('#dnM').value || 0),
    ft = $('#dnWhole').checked ? S.ft : Math.round(S.ft * (mi / (S.mi || 1))),
    kg = +$('#dnKg').value || DONE.kg;
  const b = burn(S.act, mi, mins, ft, kg),
    hint = $('#dnHint');
  if (!b) {
    if (DONE.kcalAuto) $('#dnKcal').value = '';
    hint.textContent = 'Enter the distance, time and your weight to calculate calories.';
    return null;
  }
  if (DONE.kcalAuto) $('#dnKcal').value = b.kcal;
  const h = DONE.kcalAuto
    ? `Active calories (as a watch shows them), from ${mi} mi, ${ft.toLocaleString()} ft of climbing and ${kg} kg. Or type your watch’s active calories.`
    : `Using your number. <button type="button" class="pill dnpill" id="dnUseCalc">Use calculated ${b.kcal} kcal</button>`;
  if (hint.innerHTML !== h) hint.innerHTML = h;
  return {mi, mins, ft, kg, ...b};
}
function doneTypeOptions(date) {
  const sel = $('#dnAs'),
    act = DONE.src.act,
    planned = (DONE.plan && DONE.plan[dayKeyOf(date)]) || [],
    word = ACTWORD[act];
  const rx = act === 'hike' ? /walk|hike|ramble/i : /cycl|bike|ride/i,
    match = planned.filter(n => rx.test(n));
  sel.innerHTML =
    match.map(n => `<option value="${esc(n)}">Your planned “${esc(n)}”</option>`).join('') +
    `<option value="${word}">An extra ${word.toLowerCase()}</option>`;
  $('#dnAsRow').hidden = !DONE.session;
}
const hm = m =>
  m >= 60 ? Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + Math.round(m % 60) + 'm' : '') : Math.round(m) + ' min';
/* Done it for the route on screen: which day (two-day trips) and whether to use what you recorded while out or the
   planned figures. The first day not yet logged, and the recording when there is one, come first. */
function doneFromRoute() {
  const days = Itinerary.daysOf(last.data),
    left = days.filter(d => !OUT.logged.includes(d.n)),
    rec = outRecording();
  return doneFigures({
    kind: 'route',
    name: $('#resTitle').textContent,
    act: last.act,
    days,
    day: days.length === 2 ? (left[0] || days[1]).n : 0,
    rec,
    use: rec ? 'rec' : 'plan'
  });
}
/* The miles, climbing, time and date shown for the day and source chosen. day 0: the whole trip (single day, or
   both days of two). */
function doneFigures(src) {
  const t = routeTotals(),
    d = src.day ? src.days[src.day - 1] : null,
    plan = d ? {mi: d.mi, ft: d.ft, h: d.h, date: d.date} : {mi: t.mi, ft: t.ft, h: t.h, date: src.days[0].date};
  const r = src.use === 'rec' && src.rec ? src.rec : null;
  Object.assign(src, {
    mi: r ? r.mi : plan.mi,
    // a recording without heights (some phones) keeps the planned climbing, scaled to the distance done
    ft: r ? r.ft || Math.round(plan.ft * (r.mi / (plan.mi || r.mi))) : plan.ft,
    h: r && r.h ? r.h : plan.h,
    date: r && r.date ? r.date : plan.date <= todayISO() ? plan.date : todayISO(),
    track: r ? r.track : null
  });
  return src;
}
/* The Done it sheet: log a finished walk or ride (from the route you were out on, or an imported GPX). again: the
   sheet is being redrawn for another day or source, so your Momentum details are already known. */
async function openDone(src, again) {
  if (!src || !src.kind) {
    if (!last || !last.data) return;
    src = doneFromRoute();
  }
  DONE.src = src;
  const g = src.kind === 'gpx',
    two = src.kind === 'route' && src.days.length === 2;
  let ov = $('#doneOv');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'doneOv';
    ov.className = 'dnov';
    document.body.appendChild(ov);
  }
  DONE.kcalAuto = true;
  DONE.kg = +localStorage.getItem(WKEY) || DONE.kg || null;
  // the time in whole minutes (a plan's estimate to the nearest 5), rounded before splitting into hours and minutes
  // so 59 minutes doesn't become 0 h 60 min
  const tm = src.h == null ? null : g || src.use === 'rec' ? Math.round(src.h * 60) : Math.round(src.h * 12) * 5,
    hh = tm == null ? '' : Math.floor(tm / 60),
    mm = tm == null ? '' : tm % 60;
  ov.innerHTML = `<form class="card dnsheet" id="doneForm"><div class="dnhead"><h3>${g ? 'Imported' : 'Well done!'}</h3><button type="button" class="dnx" data-dnclose aria-label="Close">×</button></div>
  <p class="note" style="margin:0 0 4px">${esc(src.name)} · ${src.mi} mi · ${src.ft.toLocaleString()} ft${g ? ' · from your GPX file' : ''}</p>
  ${
    g
      ? `<p class="note" style="margin:0 0 8px">${src.h == null ? 'This file has no times in it (it may be a planned route rather than a recording), so enter the time you took.' : src.totalMins && src.totalMins - src.h * 60 >= 5 ? `Moving time ${hm(src.h * 60)} (${hm(src.totalMins)} including stops). Calories use the moving time.` : `Time taken ${hm(src.h * 60)}.`}</p>`
      : `${
          two
            ? `<label class="dnl">Which day</label><div class="dnseg">${src.days
                .map(d => `<label><input type="radio" name="dnDay" value="${d.n}"${src.day === d.n ? ' checked' : ''}><span>Day ${d.n} · ${d.mi} mi${OUT.logged.includes(d.n) ? ' ✓' : ''}</span></label>`)
                .join('')}${src.rec ? '' : `<label><input type="radio" name="dnDay" value="0"${src.day === 0 ? ' checked' : ''}><span>Both days</span></label>`}</div>`
            : ''
        }${
          src.rec
            ? `<label class="dnl">Use</label><div class="dnseg"><label><input type="radio" name="dnUse" value="rec"${src.use === 'rec' ? ' checked' : ''}><span>What I recorded · ${src.rec.mi} mi${src.rec.h ? ', ' + hm(src.rec.h * 60) + ' moving' : ''}</span></label><label><input type="radio" name="dnUse" value="plan"${src.use === 'plan' ? ' checked' : ''}><span>The plan</span></label></div>
               <p class="note" style="margin:6px 0 0">Recorded on this phone while Follow me was on. If it was off for part of the way, use the plan.</p>`
            : ''
        }<p class="note" style="margin:12px 0 6px">Recorded it in Komoot or on a watch?</p><button type="button" class="pill" id="dnImp">${ic('dl')}Import that GPX instead</button>`
  }
  ${g ? `<label class="dnl">Activity</label><select id="dnAct">${['hike', 'road', 'trail'].map(k => `<option value="${k}"${k === src.act ? ' selected' : ''}>${{hike: 'Walk / hike', road: 'Road ride', trail: 'Mountain bike / trail ride'}[k]}</option>`).join('')}</select>` : ''}
  <label class="dnl">When</label><input type="date" id="dnDate" value="${src.date || todayISO()}" max="${todayISO()}">
  <label class="dnl">Distance</label><div class="dnrow"><label class="dnchk"><input type="radio" name="dnDist" id="dnWhole" checked> The whole ${g || src.use === 'rec' ? 'recording' : src.day ? 'day' : 'route'} (${src.mi} mi)</label></div>
  <div class="dnrow"><label class="dnchk"><input type="radio" name="dnDist" id="dnPart"> Part of it:</label><input type="number" id="dnMiles" step="0.1" min="0.1" inputmode="decimal" placeholder="miles" style="max-width:110px"></div>
  <label class="dnl">Time taken${g && src.h != null ? ' (moving)' : ''}</label><div class="dnrow"><input type="number" id="dnH" min="0" max="24" inputmode="numeric" value="${hh}" style="max-width:80px"> h <input type="number" id="dnM" min="0" max="59" inputmode="numeric" value="${mm}" style="max-width:80px"> min</div>
  <label class="dnl">Your weight (kg)</label><input type="number" id="dnKg" step="0.1" min="30" max="250" inputmode="decimal" value="${DONE.kg || ''}" placeholder="e.g. 71">
  <label class="dnl">Calories burned</label><input type="number" id="dnKcal" min="0" inputmode="numeric"><p class="note" id="dnHint" style="margin:6px 0 0"></p>
  <div id="dnAsRow" hidden><label class="dnl">In Momentum this counts as</label><select id="dnAs"></select></div>
  <p class="note" id="dnMom" style="margin:12px 0 0"></p>
  <button type="submit" class="primary" id="dnSave" style="margin-top:14px">Save</button></form>`;
  ov.hidden = false;
  doneTypeOptions($('#dnDate').value);
  doneCalc();
  $('#dnMom').textContent = 'Checking your Momentum account…';
  if (!again) await momentumInfo();
  if (DONE.kg && !$('#dnKg').value) $('#dnKg').value = DONE.kg;
  doneTypeOptions($('#dnDate').value);
  doneCalc();
  $('#dnMom').innerHTML = DONE.session
    ? 'It will be added to Momentum’s Exercise tab and counted towards your week.'
    : 'Saved here in Milestone. <b>Sign in in Ask Claude</b> (your Momentum email) to also add it to Momentum.';
  $('#dnSave').textContent = DONE.session ? 'Save & add to Momentum' : 'Save';
}
/* ---- GPX import (Komoot, Strava, Garmin, Apple Watch apps) ---- */
function parseGpx(text) {
  const x = new DOMParser().parseFromString(text, 'application/xml');
  if (x.getElementsByTagName('parsererror').length) throw new Error('That file isn’t a GPX file Milestone can read.');
  const tag = (el, n) => {
    const c = el.getElementsByTagName(n)[0];
    return c ? c.textContent.trim() : '';
  };
  let nodes = [...x.getElementsByTagName('trkpt')];
  if (nodes.length < 2) nodes = [...x.getElementsByTagName('rtept')];
  const p = nodes
    .map(n => ({
      lat: +n.getAttribute('lat'),
      lon: +n.getAttribute('lon'),
      ele: tag(n, 'ele') === '' ? null : +tag(n, 'ele'),
      t: tag(n, 'time') ? Date.parse(tag(n, 'time')) : null
    }))
    .filter(q => isFinite(q.lat) && isFinite(q.lon));
  if (p.length < 2) throw new Error('No track found in that file.');
  const st = trackStats(p),
    typ = (tag(x, 'type') || '').toLowerCase(),
    nm = tag(x.getElementsByTagName('trk')[0] || x, 'name') || tag(x, 'name');
  const act = /mtb|mountain|gravel|trail/.test(typ)
    ? 'trail'
    : /bik|cycl|ride|road/.test(typ)
      ? 'road'
      : /hik|walk|run|foot/.test(typ)
        ? 'hike'
        : st.mph >= 10.5
          ? 'road'
          : st.mph >= 5.5
            ? 'trail'
            : 'hike';
  return {kind: 'gpx', name: nm || (act === 'hike' ? 'Imported walk' : 'Imported ride'), act, ...st};
}
/* Distance, moving time, climbing, date and a light copy of the track, from points {lat, lon, ele, t} (a GPX file
   or a recording made while you were out). Moving: steps of at most 10 minutes at 1 km/h or more. Climbing: rises
   of more than 3 m, so GPS noise on the flat doesn't add up. */
function trackStats(p) {
  let km = 0,
    mov = 0,
    gain = 0,
    ref = null;
  for (let i = 1; i < p.length; i++) {
    const d = hav(p[i - 1], p[i]);
    km += d;
    const a = p[i - 1].t,
      b = p[i].t;
    if (a && b && b > a) {
      const dt = (b - a) / 1000;
      if (dt <= 600 && d / (dt / 3600) >= 1) mov += dt;
    }
  }
  for (const q of p) {
    if (q.ele == null || !isFinite(q.ele)) continue;
    if (ref == null) {
      ref = q.ele;
      continue;
    }
    if (q.ele > ref + 3) {
      gain += q.ele - ref;
      ref = q.ele;
    } else if (q.ele < ref - 3) ref = q.ele;
  }
  const t0 = p.find(q => q.t)?.t,
    t1 = [...p].reverse().find(q => q.t)?.t,
    timed = t0 && t1 && t1 > t0;
  const mi = km / KM,
    movH = timed ? (mov > 0 ? mov : (t1 - t0) / 1000) / 3600 : null;
  const d0 = t0 ? new Date(t0) : null,
    date = d0
      ? d0.getFullYear() +
        '-' +
        String(d0.getMonth() + 1).padStart(2, '0') +
        '-' +
        String(d0.getDate()).padStart(2, '0')
      : null;
  const step = Math.ceil(p.length / 300),
    track = p.filter((q, i) => i % step === 0 || i === p.length - 1).map(q => [+q.lat.toFixed(5), +q.lon.toFixed(5)]);
  return {
    mi: +mi.toFixed(1),
    ft: Math.round(gain * 3.281),
    h: movH,
    mph: movH ? mi / movH : 0,
    totalMins: timed ? Math.round((t1 - t0) / 60000) : null,
    date: date && date <= todayISO() ? date : null,
    start: t0 || null,
    track
  };
}
let trackLayer = null;
/* Draws an imported GPX track on the map. */
function showTrack(tr, label) {
  if (!tr || tr.length < 2) return;
  if (!trackLayer) trackLayer = L.layerGroup().addTo(map);
  trackLayer.clearLayers();
  L.polyline(tr, {color: '#0c0e10', weight: 10, opacity: 0.85}).addTo(trackLayer);
  L.polyline(tr, {color: '#3ddbb0', weight: 5}).addTo(trackLayer);
  L.circleMarker(tr[0], {radius: 7, color: '#0c0e10', weight: 2, fillColor: '#3ddbb0', fillOpacity: 1})
    .addTo(trackLayer)
    .bindTooltip(label || 'Start');
  map.fitBounds(L.polyline(tr).getBounds(), {padding: [50, 40]});
  $('#map').scrollIntoView({behavior: 'smooth', block: 'start'});
}
$('#gpxImpBtn').addEventListener('click', () => $('#gpxFile').click());
$('#gpxFile').addEventListener('change', async e => {
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    if (f.size > 25e6) throw new Error('That file is too big to be a single walk or ride.');
    const src = parseGpx(await f.text());
    if (src.start && getDone().some(r => r.start === src.start)) {
      statusMsg('You’ve already logged that one: it’s in Activity.', 'err');
      return;
    }
    showTrack(src.track, src.name);
    openDone(src);
  } catch (err) {
    statusMsg(err.message || 'Couldn’t read that file.', 'err');
  }
});
document.addEventListener('input', e => {
  if (!e.target.closest('#doneForm')) return;
  if (e.target.id === 'dnKcal') {
    DONE.kcalAuto = !e.target.value;
    doneCalc();
    return;
  }
  if (e.target.id === 'dnMiles' && e.target.value) $('#dnPart').checked = true;
  if (e.target.id === 'dnDate') doneTypeOptions(e.target.value);
  doneCalc();
});
document.addEventListener('change', e => {
  if (!e.target.closest('#doneForm')) return;
  if (e.target.id === 'dnAct') {
    DONE.src.act = e.target.value;
    doneTypeOptions($('#dnDate').value);
    doneCalc();
  } else if (e.target.name === 'dnDist') doneCalc();
  else if (e.target.name === 'dnDay' || e.target.name === 'dnUse') {
    // another day, or recorded vs planned: redraw the sheet with those figures (your weight and calories carry over)
    const S = DONE.src;
    if (e.target.name === 'dnDay') S.day = +e.target.value;
    else S.use = e.target.value;
    const kg = $('#dnKg').value;
    openDone(doneFigures(S), true).then(() => {
      if (kg) $('#dnKg').value = kg;
      doneCalc();
    });
  }
});
document.addEventListener('click', e => {
  if (e.target.closest('#dnUseCalc')) {
    DONE.kcalAuto = true;
    doneCalc();
    return;
  }
  if (e.target.closest('#dnImp')) {
    $('#gpxFile').click();
    return;
  }
  if (e.target.closest('[data-dnclose]') || e.target.id === 'doneOv') {
    $('#doneOv').hidden = true;
  }
});
/* ---- Do it again: the routes behind logged entries (the 20 most recent), so one can be opened in Plan again ---- */
const DRKEY = 'milestone-done-routes';
const getDoneRoutes = () => {
  try {
    return JSON.parse(localStorage.getItem(DRKEY) || '[]');
  } catch (e) {
    return [];
  }
};
/* Keeps the route you've just logged (once, however many days are logged from it); returns its id. */
function keepDoneRoute(d) {
  const id = 'r-' + d.t,
    a = getDoneRoutes().filter(x => x.id !== id);
  a.unshift({id, label: $('#startIn').value, route: routeCopy(d)});
  for (let n = Math.min(a.length, 20); n > 0; n--)
    try {
      localStorage.setItem(DRKEY, JSON.stringify(a.slice(0, n)));
      break;
    } catch (e) {} // phone storage full: keep fewer
  return id;
}
/* Opens a logged entry's route in Plan, as it was, ready for Let's go. */
function doAgain(r) {
  const k = getDoneRoutes().find(x => x.id === r.routeId);
  if (!k) return statusMsg('That route is no longer kept on this phone (only the last 20 are).', 'err');
  setView('plan');
  start = null;
  setStart(k.route.start, k.label || 'Saved start');
  render({...k.route, sig: null}, false);
  statusMsg(`The same route as on ${ukDate(r.date)}. Check Your trip, then Let’s go.`);
}
/* A deleted walk or ride put back (from Recently deleted): back in the log and, if it had gone to Momentum, sent again. */
async function restoreWalk(r) {
  const a = getDone();
  if (!a.some(e => e.id === r.id)) {
    a.push(r);
    a.sort((x, y) => (x.date === y.date ? y.at - x.at : x.date < y.date ? 1 : -1));
    putDone(a);
    renderDone();
  }
  if (r.sent)
    try {
      await sendToMomentum(r);
    } catch (e) {
      const b = getDone(),
        k = b.findIndex(x => x.id === r.id);
      if (k >= 0) {
        b[k] = {...b[k], sent: false};
        putDone(b);
        renderDone();
      }
      statusMsg('Restored here. Sign in in Ask Claude to put it back in Momentum too, then tap Send.', 'err');
    }
}
/* ---- Backup and restore: the log lives on this phone; a copy goes to your Momentum account ---- */
/* The whole log (without tracks, to keep it small) as one document in your account, a few seconds after it changes,
   if you're signed in. Entries also sent to Momentum carry their own details (sendToMomentum). */
let backupT = 0;
function backupSoon() {
  clearTimeout(backupT);
  backupT = setTimeout(async () => {
    try {
      const s = await aiSession();
      if (!s) return;
      const c = await aiClient(),
        entries = getDone().map(r => ({...r, track: undefined}));
      await c.from('docs').upsert(
        [{user_id: s.user.id, col: 'milestone', id: 'activity', data: {entries}, updated_at: new Date().toISOString()}],
        {onConflict: 'user_id,col,id'}
      );
    } catch (e) {}
  }, 3000);
}
/* An entry rebuilt from a Momentum exercise session that Milestone sent. */
function fromMomentum(id, x) {
  const m = x.milestone || {},
    // sent before Milestone added its own details: the name is in the notes ("Milestone: name · 4.2 mi · 300 ft")
    nm = m.name || ((x.notes || '').match(/^Milestone(?: \(GPX\))?: (.*?) · [\d.]+ mi/) || [])[1] || 'Walk or ride';
  return {
    id,
    date: x.date,
    name: nm,
    act: m.act || (/cycl|ride|bike/i.test(x.type || '') ? 'road' : 'hike'),
    mi: +x.distanceMi || 0,
    ft: +x.climbFt || 0,
    mins: +x.durationMin || 0,
    kcal: +x.caloriesBurned || 0,
    intensity: x.intensity || 'moderate',
    as: x.type,
    sent: true,
    at: Date.parse(x.loggedAt) || Date.now(),
    ...(m.src ? {src: m.src} : {}),
    ...(m.start ? {start: m.start} : {}),
    ...(m.day ? {day: m.day} : {}),
    ...(m.routeId ? {routeId: m.routeId} : {}),
    ...(m.track ? {track: m.track} : {})
  };
}
/* Brings back anything in your account that isn't on this phone: the sessions Milestone sent to Momentum and the
   backed-up log. Never changes or removes what's already here. */
async function restoreLog() {
  const s = await aiSession();
  if (!s) return statusMsg('Sign in in Ask Claude first (your Momentum email), then tap Restore again.', 'err');
  statusMsg('Looking in your Momentum account…', 'busy');
  try {
    const c = await aiClient(),
      r = await c.from('docs').select('col,id,data').in('col', ['exercise', 'milestone']);
    if (r.error) throw r.error;
    const a = getDone(),
      have = new Set(a.map(x => x.id)),
      add = [];
    let routes = 0;
    for (const row of r.data || []) {
      // saved routes and Recently deleted (saved.js backupSavedSoon): add any not on this phone
      if (row.col === 'milestone' && row.id === 'saved' && row.data) {
        const sv = getSaved(),
          ts = new Set(sv.map(x => x.t)),
          nr = (row.data.routes || []).filter(x => x && !ts.has(x.t));
        routes = nr.length;
        if (nr.length) {
          putSaved(sv.concat(nr));
          renderSaved();
          setSaved();
        }
        putBin(Bin.merge(getBin(), row.data.bin || []));
      }
      if (row.col === 'exercise' && row.data && row.data.source === 'milestone' && !have.has(row.id)) {
        add.push(fromMomentum(row.id, row.data));
        have.add(row.id);
      }
      if (row.col === 'milestone' && row.id === 'activity')
        for (const e of (row.data && row.data.entries) || [])
          if (e && e.id && !have.has(e.id)) {
            add.push(e);
            have.add(e.id);
          }
    }
    if (!add.length && !routes) return statusMsg('Nothing to restore: everything in your account is already here.');
    if (add.length) {
      const all = a.concat(add).sort((x, y) => (x.date === y.date ? y.at - x.at : x.date < y.date ? 1 : -1));
      putDone(all);
      renderDone();
    }
    statusMsg(
      'Restored ' +
        [add.length ? add.length + ' walk' + (add.length === 1 ? '' : 's') + ' or ride' + (add.length === 1 ? '' : 's') : '', routes ? routes + ' saved route' + (routes === 1 ? '' : 's') : '']
          .filter(Boolean)
          .join(' and ') +
        ' from your account.'
    );
  } catch (e) {
    statusMsg('Couldn’t reach your Momentum account. Try again later.', 'err');
  }
}
$('#restoreBtn').addEventListener('click', restoreLog);
/* Sends a logged walk or ride to Momentum as an exercise session. */
async function sendToMomentum(rec) {
  const s = await aiSession();
  if (!s) throw new Error('Not signed in');
  const c = await aiClient();
  const data = {
    date: rec.date,
    type: rec.as,
    durationMin: rec.mins,
    intensity: rec.intensity,
    caloriesBurned: rec.kcal,
    notes: `Milestone${rec.src === 'gpx' ? ' (GPX)' : ''}: ${rec.name} · ${rec.mi} mi · ${rec.ft.toLocaleString()} ft`,
    loggedAt: new Date().toISOString(),
    source: 'milestone',
    distanceMi: rec.mi,
    climbFt: rec.ft,
    // Milestone's own details, so the entry can be restored exactly (Restore from Momentum); Momentum ignores them
    milestone: {name: rec.name, act: rec.act, src: rec.src, start: rec.start, day: rec.day, routeId: rec.routeId, track: rec.track}
  };
  const r = await c
    .from('docs')
    .upsert([{user_id: s.user.id, col: 'exercise', id: rec.id, data, updated_at: new Date().toISOString()}], {
      onConflict: 'user_id,col,id'
    });
  if (r.error) throw r.error;
}
document.addEventListener('submit', async e => {
  if (e.target.id !== 'doneForm') return;
  e.preventDefault();
  const v = doneCalc();
  if (!v || !(+$('#dnKcal').value >= 0)) {
    statusMsg('Fill in the distance and time first.', 'err');
    return;
  }
  if (+$('#dnKg').value)
    try {
      localStorage.setItem(WKEY, $('#dnKg').value);
    } catch (x) {}
  const S = DONE.src,
    date = $('#dnDate').value || todayISO(),
    base = {
      act: S.act,
      intensity: v.intensity,
      as: DONE.session ? $('#dnAs').value : ACTWORD[S.act],
      sent: false,
      active: true, // active calories (v76 on); older entries may count resting calories too (oldKcal)
      at: Date.now()
    };
  let recs;
  if (S.kind === 'route' && S.days.length === 2 && S.day === 0) {
    // both days at once: each day its own entry, the time and calories you entered split by each day's moving time
    const tot = S.days[0].h + S.days[1].h || 1,
      kcal = +$('#dnKcal').value || v.kcal,
      d2 = new Date(date + 'T12:00:00');
    d2.setDate(d2.getDate() + 1);
    const date2 = d2.toISOString().slice(0, 10);
    recs = S.days.map((d, i) => ({
      ...base,
      id: newDoneId(),
      date: i ? (date2 <= todayISO() ? date2 : todayISO()) : date,
      name: S.name + ' · Day ' + d.n,
      day: d.n,
      mi: d.mi,
      ft: d.ft,
      mins: Math.round((v.mins * d.h) / tot),
      kcal: Math.round((kcal * d.h) / tot / 5) * 5
    }));
  } else
    recs = [
      {
        ...base,
        id: newDoneId(),
        date,
        name: S.name + (S.day ? ' · Day ' + S.day : ''),
        day: S.day || undefined,
        mi: v.mi,
        ft: v.ft,
        mins: v.mins,
        kcal: +$('#dnKcal').value || v.kcal
      }
    ];
  for (const rec of recs) {
    if (S.kind === 'gpx') {
      rec.src = 'gpx';
      rec.start = S.start;
      rec.track = S.track;
    } else if (S.use === 'rec' && S.track) {
      rec.src = 'rec';
      rec.track = S.track;
    }
  }
  // the route itself, for Do it again
  if (S.kind === 'route') {
    const rid = keepDoneRoute(last.data);
    for (const rec of recs) rec.routeId = rid;
  }
  $('#dnSave').disabled = true;
  $('#dnSave').textContent = 'Saving…';
  if (DONE.session)
    for (const rec of recs)
      try {
        await sendToMomentum(rec);
        rec.sent = true;
      } catch (x) {
        rec.sendError = String(x.message || x);
      }
  const a = getDone();
  a.unshift(...recs);
  a.sort((x, y) => (x.date === y.date ? y.at - x.at : x.date < y.date ? 1 : -1));
  putDone(a);
  // still out for Day 2, or back
  if (S.kind === 'route') outLogged(S.day ? [S.day] : S.days.map(d => d.n));
  const rec = {
    mi: +recs.reduce((t, r) => t + r.mi, 0).toFixed(1),
    kcal: recs.reduce((t, r) => t + r.kcal, 0),
    sent: recs.every(r => r.sent)
  };
  renderDone();
  $('#doneOv').hidden = true;
  const next = GOSTATE === 'going' ? ' Day 2 next: tap Done it again when you’re back.' : '';
  const msg =
    (rec.sent
      ? `Logged: ${rec.mi} mi, ${rec.kcal} kcal, added to Momentum.`
      : DONE.session
        ? 'Saved here, but couldn’t reach Momentum. Tap “Send” in Activity to try again.'
        : `Logged: ${rec.mi} mi, ${rec.kcal} kcal.`) + next;
  statusMsg(msg, rec.sent || !DONE.session ? '' : 'err');
  if (AI.speak) voiceSay(msg);
  const stx = $('#status');
  if (stx && !document.body.classList.contains('v-act'))
    stx.insertAdjacentHTML('beforeend', ' <button type="button" class="pill" data-goact>See Activity</button>');
  if (GOSTATE !== 'going') carAfterWalk(); // back from the walk: offer to clear the car (car.js)
});
const ACTPER_KEY = 'milestone-act-period';
/* ---- Goals: miles to aim for in a week, month or year (each optional), shown against the period you're viewing ---- */
const GOALKEY = 'milestone-goal';
const getGoals = () => {
  try {
    return JSON.parse(localStorage.getItem(GOALKEY) || '{}');
  } catch (e) {
    return {};
  }
};
const PERLY = {week: 'weekly', month: 'monthly', year: 'yearly'};
/* Progress towards the goal for the period on screen (or the offer to set one). */
function goalHtml(per, mi, pl) {
  const g = +getGoals()[per] || 0;
  if (!g)
    return `<div class="actgoal"><button type="button" class="pill" data-goal>${ic('flag')}Set a ${PERLY[per]} goal</button></div>`;
  const left = g - mi;
  return `<div class="actgoal"><div class="agbar" role="progressbar" aria-valuemin="0" aria-valuemax="${g}" aria-valuenow="${mi.toFixed(1)}"><i style="width:${Math.min(100, Math.round((mi / g) * 100))}%"></i></div>
    <p>${mi.toFixed(1)} of ${g} mi ${pl.toLowerCase()} · ${left > 0.05 ? `<b>${left.toFixed(1)} mi to go</b>` : '<b>✓ Goal reached</b>'}</p><button type="button" class="pill" data-goal>${ic('flag')}Change goal</button></div>`;
}
document.addEventListener('click', e => {
  const set = e.target.closest('[data-goal]'),
    save = e.target.closest('[data-goalsave]'),
    off = e.target.closest('[data-goaloff]');
  if (!set && !save && !off) return;
  let per = 'week';
  try {
    per = localStorage.getItem(ACTPER_KEY) || 'week';
  } catch (x) {}
  const g = getGoals();
  if (set) {
    const box = set.closest('.actgoal');
    box.outerHTML = `<div class="actgoal actgoalform"><input type="number" id="goalIn" min="1" max="10000" step="1" inputmode="numeric" value="${g[per] || ''}" aria-label="Miles"><span>miles a ${per}</span><button type="button" class="pill hot" data-goalsave>Save</button>${g[per] ? '<button type="button" class="pill" data-goaloff>No goal</button>' : ''}</div>`;
    $('#goalIn').focus();
    return;
  }
  const before = {...g};
  if (save) {
    const v = Math.round(+$('#goalIn').value);
    if (!(v > 0)) return statusMsg('Enter how many miles you’d like to do.', 'err');
    g[per] = v;
  } else delete g[per];
  const put = x => {
    try {
      localStorage.setItem(GOALKEY, JSON.stringify(x));
    } catch (err) {}
    renderDone();
  };
  put(g);
  // turning a goal off is one tap, so it can be undone
  if (off) statusMsg(`Your ${per}ly goal is off.`, '', () => put(before));
});
const monOf = ds => {
  const d = new Date(ds + 'T12:00:00');
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};
const ukDate = ds =>
  new Date(ds + 'T12:00:00').toLocaleDateString('en-GB', {weekday: 'short', day: 'numeric', month: 'short'});
const durTxt = m => {
  m = Math.round(m || 0);
  return m >= 60 ? Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : '') : m + ' min';
};
/* Draws the Activity history. */
/* Entries logged before v76 whose calories were worked out here, so they include the 1 MET the body burns at rest
   anyway. Spotted by matching the old formula with your weight (give or take 5 kg), so a number typed from a watch
   is left alone. Each gives the active calories it should have: kcal × (MET − 1) / MET. */
function oldKcal() {
  let kg = +DONE.kg || 0;
  try {
    kg = kg || +localStorage.getItem(WKEY) || 0;
  } catch (e) {}
  return getDone()
    .filter(r => !r.active && !r.kcalKept && r.mi > 0 && r.mins > 0 && r.kcal > 0)
    .map(r => {
      const met = burn(r.act, r.mi, r.mins, r.ft || 0, 1).met,
        was = r.kcal / (met * (r.mins / 60)); // the weight the old formula would have used
      return {r, met, now: Math.round((r.kcal * (met - 1)) / met / 5) * 5, ok: kg ? Math.abs(was - kg) <= 5 : was >= 35 && was <= 200};
    })
    .filter(x => x.ok);
}
function oldKcalHtml() {
  const l = oldKcal();
  if (!l.length) return '';
  return `<div class="actmom warn"><b>${l.length === 1 ? 'One walk or ride uses' : l.length + ' walks or rides use'} older calories.</b> They include what your body burns at rest anyway. Update ${l.length === 1 ? 'it' : 'them'} to active calories, as a watch shows them${l.some(x => x.r.sent) ? ', here and in Momentum' : ''}?
  <ul class="oldkcal">${l.map(x => `<li>${esc(x.r.name)} · ${ukDate(x.r.date)}: ${x.r.kcal} → <b>${x.now} kcal</b></li>`).join('')}</ul>
  <button type="button" class="pill hot" data-oldkcal="1">Update</button> <button type="button" class="pill" data-oldkcal="0">Leave as they are</button></div>`;
}
/* Update: each entry gets its active calories (Momentum too, for those sent), with Undo. Leave: never asked again. */
async function oldKcalApply(update) {
  const l = oldKcal(),
    ids = new Set(l.map(x => x.r.id)),
    before = getDone().filter(r => ids.has(r.id)),
    a = getDone().map(r => {
      const x = l.find(y => y.r.id === r.id);
      return !x ? r : update ? {...r, kcal: x.now, intensity: burn(r.act, r.mi, r.mins, r.ft || 0, 1).intensity, active: true} : {...r, kcalKept: true};
    });
  putDone(a);
  renderDone();
  if (!update) return statusMsg('Left as they are.');
  const resend = async list => {
    let bad = 0;
    for (const r of list.filter(r => r.sent))
      try {
        await sendToMomentum(r);
      } catch (e) {
        bad++;
      }
    return bad;
  };
  const bad = await resend(a.filter(r => ids.has(r.id)));
  statusMsg(
    bad ? 'Updated here. Sign in in Ask Claude to update Momentum too, then try again.' : 'Updated to active calories' + (before.some(r => r.sent) ? ', here and in Momentum.' : '.'),
    bad ? 'err' : '',
    async () => {
      putDone(getDone().map(r => before.find(b => b.id === r.id) || r));
      renderDone();
      await resend(before);
    }
  );
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-oldkcal]');
  if (b) oldKcalApply(b.dataset.oldkcal === '1');
});
function renderDone() {
  const a = getDone(),
    sec = $('#doneSec');
  if (!sec) return;
  const st = $('#actStats');
  $('#actTripsLbl').hidden = !a.length;
  if (!a.length) {
    $('#doneList').innerHTML = '';
    st.innerHTML =
      '<p class="note" style="margin:0">Nothing logged yet. After a walk or ride, tap <b>Done it</b> under your route, or import a GPX file below.</p>';
    return;
  }
  let per = 'week';
  try {
    per = localStorage.getItem(ACTPER_KEY) || 'week';
  } catch (e) {}
  const td = todayISO(),
    from = per === 'week' ? monOf(td) : per === 'month' ? td.slice(0, 7) + '-01' : td.slice(0, 4) + '-01-01';
  const x = a.filter(r => r.date >= from && r.date <= td),
    sum = (l, f) => l.reduce((s, r) => s + (+f(r) || 0), 0);
  const mi = sum(x, r => r.mi),
    walk = sum(
      x.filter(r => r.act === 'hike'),
      r => r.mi
    ),
    ride = mi - walk,
    mins = sum(x, r => r.mins),
    kcal = sum(x, r => r.kcal),
    ft = sum(x, r => r.ft);
  const pl = {week: 'This week', month: 'This month', year: 'This year'}[per];
  const sent = x.filter(r => r.sent),
    unsent = a.filter(r => !r.sent);
  const mom = unsent.length
    ? `<div class="actmom warn"><b>${unsent.length} not in Momentum yet.</b> Momentum needs each one’s date, time, calories and intensity to count it in your week.<br><button type="button" class="pill hot" data-dnsendall>Send ${unsent.length === 1 ? 'it' : 'all ' + unsent.length} to Momentum</button></div>`
    : `<div class="actmom"><b>✓ All in Momentum.</b> ${pl}: ${sent.length} session${sent.length === 1 ? '' : 's'}, ${durTxt(sum(sent, r => r.mins))}, ${Math.round(sum(sent, r => r.kcal)).toLocaleString()} kcal burned, counted towards your calories and routine.</div>`;
  // last 12 weeks
  const wk = [];
  {
    const m0 = new Date(monOf(td) + 'T12:00:00');
    for (let i = 11; i >= 0; i--) {
      const d = new Date(m0);
      d.setDate(d.getDate() - 7 * i);
      wk.push(d.toISOString().slice(0, 10));
    }
  }
  const wv = wk.map((w, i) => {
      const nx = wk[i + 1] || '9999';
      return sum(
        a.filter(r => r.date >= w && r.date < nx),
        r => r.mi
      );
    }),
    wGoal = +getGoals().week || 0,
    mx = Math.max(1, wGoal, ...wv);
  const best = (l, f) => l.reduce((b, r) => (!b || f(r) > f(b) ? r : b), null),
    bw = best(
      a.filter(r => r.act === 'hike'),
      r => r.mi
    ),
    br = best(
      a.filter(r => r.act !== 'hike'),
      r => r.mi
    ),
    bc = best(a, r => r.ft);
  const pb = (l, r, v) =>
    r ? `<div><span>${l}</span><b>${v} · ${esc(r.name)}<br><span>${ukDate(r.date)}</span></b></div>` : '';
  st.innerHTML = `<div class="actper" role="group" aria-label="Period">${['week', 'month', 'year'].map(k => `<button type="button" data-actper="${k}" aria-pressed="${k === per}">${{week: 'Week', month: 'Month', year: 'Year'}[k]}</button>`).join('')}</div>
  <div class="actbig"><div><b>${mi.toFixed(1)}<small> mi</small></b><small>${x.length} trip${x.length === 1 ? '' : 's'}</small></div><div><b>${Math.round(ft).toLocaleString()}<small> ft</small></b><small>climbing</small></div><div><b>${durTxt(mins)}</b><small>${Math.round(kcal).toLocaleString()} kcal</small></div></div>
  ${goalHtml(per, mi, pl)}
  ${walk > 0 && ride > 0 ? `<p class="actsplit">${pl}: ${walk.toFixed(1)} mi walking · ${ride.toFixed(1)} mi riding</p>` : ''}
  <p class="actsub">Momentum</p>${oldKcalHtml()}${mom}
  <p class="actsub">Miles per week</p><div class="actchart" aria-label="Miles in each of the last 12 weeks">${wGoal ? `<b class="agline" style="bottom:${Math.round((wGoal / mx) * 100)}%" title="Weekly goal: ${wGoal} mi"></b>` : ''}${wv.map((v, i) => `<i class="${i === 11 ? 'now' : ''}" style="height:${Math.max(2, Math.round((v / mx) * 100))}%" title="w/c ${ukDate(wk[i])}: ${v.toFixed(1)} mi"></i>`).join('')}</div><div class="actax"><span>12 weeks ago</span><span>max ${mx.toFixed(1)} mi</span><span>this week</span></div>
  ${bw || br || bc ? `<p class="actsub">Personal bests</p><div class="actpb">${pb('Longest walk', bw, bw && bw.mi + ' mi')}${pb('Longest ride', br, br && br.mi + ' mi')}${pb('Most climbing', bc, bc && bc.ft.toLocaleString() + ' ft')}</div>` : ''}`;
  const kept = new Set(getDoneRoutes().map(x => x.id));
  $('#doneList').innerHTML = a
    .slice(0, 30)
    .map(
      (
        r,
        i
      ) => `<div class="swipe"><button type="button" class="swipe-del" data-dndel="${i}" tabindex="-1">Delete</button><div class="item swipe-row"><div class="dot">${ic(ACTI[r.act])}</div><div style="flex:1"><b>${esc(r.name)}</b><small>${ukDate(r.date)} · ${r.mi} mi · ${r.ft.toLocaleString()} ft${r.src === 'gpx' ? ' · GPX' : ''}</small>
   <small style="display:block;margin-top:2px">Momentum: ${esc(r.as || ACTWORD[r.act])} · ${durTxt(r.mins)} · ${r.kcal} kcal · ${r.intensity || 'moderate'}</small>
   <div class="pills">${r.sent ? `<span class="pill okp">✓ In Momentum</span>` : `<button type="button" class="pill hot" data-dnsend="${i}">Send to Momentum</button>`}${r.track ? `<button type="button" class="pill" data-dnmap="${i}">${ic('route')}Map</button>` : ''}${r.routeId && kept.has(r.routeId) ? `<button type="button" class="pill" data-dnagain="${i}">${ic('reset')}Do it again</button>` : ''}</div></div></div></div>`
    )
    .join('');
  renderBins();
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-actper]');
  if (!b) return;
  try {
    localStorage.setItem(ACTPER_KEY, b.dataset.actper);
  } catch (x) {}
  renderDone();
});
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-dnsendall]');
  if (!b) return;
  if (!(await aiSession())) {
    statusMsg('Sign in in Ask Claude first (your Momentum email), then tap Send again.', 'err');
    return;
  }
  b.disabled = true;
  b.textContent = 'Sending…';
  const a = getDone();
  let ok = 0,
    bad = 0;
  for (const r of a.filter(r => !r.sent)) {
    try {
      if (!r.as) r.as = ACTWORD[r.act];
      await sendToMomentum(r);
      r.sent = true;
      ok++;
    } catch (x) {
      bad++;
    }
  }
  putDone(a);
  renderDone();
  statusMsg(
    bad ? `Sent ${ok}, but ${bad} couldn’t reach Momentum. Try again later.` : `Sent ${ok} to Momentum.`,
    bad ? 'err' : ''
  );
});
/* ---- Plan | Activity screens ---- */
/* v: 'plan', 'act' or 'car' (car.js) */
function setView(v) {
  const act = v === 'act';
  document.body.classList.toggle('v-act', act);
  document.body.classList.toggle('v-car', v === 'car');
  $('#vPlan').setAttribute('aria-pressed', String(v === 'plan'));
  $('#vAct').setAttribute('aria-pressed', String(act));
  $('#vCar').setAttribute('aria-pressed', String(v === 'car'));
  try {
    localStorage.setItem('milestone-view', v);
  } catch (e) {}
  if (act) renderDone();
  btnUi();
}
$('#vPlan').addEventListener('click', () => setView('plan'));
$('#vAct').addEventListener('click', () => setView('act'));
document.addEventListener('click', e => {
  if (e.target.closest('[data-goact]')) {
    setView('act');
    $('#doneSec').scrollIntoView({behavior: 'smooth', block: 'start'});
  }
});
$('#doneBtn').addEventListener('click', openDone);
document.addEventListener('click', async e => {
  const s = e.target.closest('[data-dnsend]'),
    x = e.target.closest('[data-dndel]'),
    mp = e.target.closest('[data-dnmap]'),
    ag = e.target.closest('[data-dnagain]');
  if (!s && !x && !mp && !ag) return;
  const a = getDone();
  if (ag) {
    const r = a[+ag.dataset.dnagain];
    if (r) doAgain(r);
    return;
  }
  if (mp) {
    const r = a[+mp.dataset.dnmap];
    if (r) showTrack(r.track, r.name);
    return;
  }
  if (s) {
    const r = a[+s.dataset.dnsend];
    if (!r) return;
    s.textContent = 'Sending…';
    try {
      if (!(await aiSession())) throw new Error('Sign in in Ask Claude first (your Momentum email).');
      if (!r.as) r.as = ACTWORD[r.act];
      await sendToMomentum(r);
      r.sent = true;
      putDone(a);
      renderDone();
      statusMsg('Added to Momentum.');
    } catch (err) {
      s.textContent = 'Send to Momentum';
      statusMsg(err.message || 'Couldn’t reach Momentum.', 'err');
    }
  }
  if (x) {
    const r0 = a[+x.dataset.dndel];
    if (!r0) return;
    const ok = await confirmBox(
      `Delete ${r0.name || 'this walk or ride'} (${ukDate(r0.date)})?` + (r0.sent ? ' It comes off Momentum’s Exercise tab too.' : '') + ' You can restore it for 30 days.'
    );
    if (!ok) return;
    const b = getDone(),
      j = b.findIndex(e2 => e2.id === r0.id);
    if (j < 0) return;
    const r = b.splice(j, 1)[0];
    putDone(b);
    renderDone();
    const bid = binAdd('walk', `${r.name || 'Walk or ride'} · ${ukDate(r.date)}`, r);
    statusMsg(r.sent ? 'Deleted here and from Momentum.' : 'Deleted.', '', () => binRestore(bid));
    if (r.sent)
      try {
        const ss = await aiSession();
        if (ss) {
          const c = await aiClient();
          await c.from('docs').delete().match({user_id: ss.user.id, col: 'exercise', id: r.id});
        }
      } catch (err) {}
  }
});
renderDone();
