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
};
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
  return {
    kcal: Math.round((met * kg * h) / 5) * 5,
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
    ? `Calculated from ${mi} mi, ${ft.toLocaleString()} ft of climbing and ${kg} kg. Or type your watch’s number.`
    : `Using your number. <button type="button" class="linkbtn" id="dnUseCalc">Use calculated ${b.kcal} kcal</button>`;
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
/* The Done it sheet: log a finished walk or ride (from the plan or an imported GPX). */
async function openDone(src) {
  if (!src || !src.kind) {
    if (!last || !last.data) return;
    const t = routeTotals();
    src = {kind: 'route', name: $('#resTitle').textContent, act: last.act, mi: t.mi, ft: t.ft, h: t.h};
  }
  DONE.src = src;
  const g = src.kind === 'gpx';
  let ov = $('#doneOv');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'doneOv';
    ov.className = 'dnov';
    document.body.appendChild(ov);
  }
  DONE.kcalAuto = true;
  DONE.kg = +localStorage.getItem(WKEY) || DONE.kg || null;
  const hh = src.h == null ? '' : Math.floor(src.h),
    mm = src.h == null ? '' : Math.round((src.h % 1) * 60) % 60;
  ov.innerHTML = `<form class="card dnsheet" id="doneForm"><div class="dnhead"><h3>${g ? 'Imported' : 'Well done!'}</h3><button type="button" class="dnx" data-dnclose aria-label="Close">×</button></div>
  <p class="note" style="margin:0 0 4px">${esc(src.name)} · ${src.mi} mi · ${src.ft.toLocaleString()} ft${g ? ' · from your GPX file' : ''}</p>
  ${
    g
      ? `<p class="note" style="margin:0 0 8px">${src.h == null ? 'This file has no times in it (it may be a planned route rather than a recording), so enter the time you took.' : src.totalMins && src.totalMins - src.h * 60 >= 5 ? `Moving time ${hm(src.h * 60)} (${hm(src.totalMins)} including stops). Calories use the moving time.` : `Time taken ${hm(src.h * 60)}.`}</p>`
      : `<p style="margin:0 0 4px"><button type="button" class="linkbtn" id="dnImp" style="padding:4px 0">Recorded it in Komoot or on a watch? Import that GPX instead</button></p>`
  }
  ${g ? `<label class="dnl">Activity</label><select id="dnAct">${['hike', 'road', 'trail'].map(k => `<option value="${k}"${k === src.act ? ' selected' : ''}>${{hike: 'Walk / hike', road: 'Road ride', trail: 'Mountain bike / trail ride'}[k]}</option>`).join('')}</select>` : ''}
  <label class="dnl">When</label><input type="date" id="dnDate" value="${src.date || todayISO()}" max="${todayISO()}">
  <label class="dnl">Distance</label><div class="dnrow"><label class="dnchk"><input type="radio" name="dnDist" id="dnWhole" checked> The whole ${g ? 'recording' : 'route'} (${src.mi} mi)</label></div>
  <div class="dnrow"><label class="dnchk"><input type="radio" name="dnDist" id="dnPart"> Part of it:</label><input type="number" id="dnMiles" step="0.1" min="0.1" inputmode="decimal" placeholder="miles" style="max-width:110px"></div>
  <label class="dnl">Time taken${g && src.h != null ? ' (moving)' : ''}</label><div class="dnrow"><input type="number" id="dnH" min="0" max="24" inputmode="numeric" value="${hh}" style="max-width:80px"> h <input type="number" id="dnM" min="0" max="59" inputmode="numeric" value="${g ? mm : (Math.round(mm / 5) * 5) % 60}" style="max-width:80px"> min</div>
  <label class="dnl">Your weight (kg)</label><input type="number" id="dnKg" step="0.1" min="30" max="250" inputmode="decimal" value="${DONE.kg || ''}" placeholder="e.g. 71">
  <label class="dnl">Calories burned</label><input type="number" id="dnKcal" min="0" inputmode="numeric"><p class="note" id="dnHint" style="margin:6px 0 0"></p>
  <div id="dnAsRow" hidden><label class="dnl">In Momentum this counts as</label><select id="dnAs"></select></div>
  <p class="note" id="dnMom" style="margin:12px 0 0"></p>
  <button type="submit" class="primary" id="dnSave" style="margin-top:14px">Save</button></form>`;
  ov.hidden = false;
  doneTypeOptions($('#dnDate').value);
  doneCalc();
  $('#dnMom').textContent = 'Checking your Momentum account…';
  await momentumInfo();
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
    movH = timed ? (mov > 0 ? mov : (t1 - t0) / 1000) / 3600 : null,
    mph = movH ? mi / movH : 0;
  const typ = (tag(x, 'type') || '').toLowerCase(),
    nm = tag(x.getElementsByTagName('trk')[0] || x, 'name') || tag(x, 'name');
  let act = /mtb|mountain|gravel|trail/.test(typ)
    ? 'trail'
    : /bik|cycl|ride|road/.test(typ)
      ? 'road'
      : /hik|walk|run|foot/.test(typ)
        ? 'hike'
        : mph >= 10.5
          ? 'road'
          : mph >= 5.5
            ? 'trail'
            : 'hike';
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
    kind: 'gpx',
    name: nm || (act === 'hike' ? 'Imported walk' : 'Imported ride'),
    act,
    mi: +mi.toFixed(1),
    ft: Math.round(gain * 3.281),
    h: movH,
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
    climbFt: rec.ft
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
    rec = {
      id: 'ms-' + Date.now().toString(36),
      date: $('#dnDate').value || todayISO(),
      name: S.name,
      act: S.act,
      mi: v.mi,
      ft: v.ft,
      mins: v.mins,
      kcal: +$('#dnKcal').value || v.kcal,
      intensity: v.intensity,
      as: DONE.session ? $('#dnAs').value : ACTWORD[S.act],
      sent: false,
      at: Date.now()
    };
  if (S.kind === 'gpx') {
    rec.src = 'gpx';
    rec.start = S.start;
    rec.track = S.track;
  } else if (typeof setGo === 'function') setGo('logged');
  $('#dnSave').disabled = true;
  $('#dnSave').textContent = 'Saving…';
  if (DONE.session) {
    try {
      await sendToMomentum(rec);
      rec.sent = true;
    } catch (x) {
      rec.sendError = String(x.message || x);
    }
  }
  const a = getDone();
  a.unshift(rec);
  a.sort((x, y) => (x.date === y.date ? y.at - x.at : x.date < y.date ? 1 : -1));
  putDone(a);
  renderDone();
  $('#doneOv').hidden = true;
  const msg = rec.sent
    ? `Logged: ${rec.mi} mi, ${rec.kcal} kcal, added to Momentum.`
    : DONE.session
      ? 'Saved here, but couldn’t reach Momentum. Tap “Send” in Activity to try again.'
      : `Logged: ${rec.mi} mi, ${rec.kcal} kcal.`;
  statusMsg(msg, rec.sent || !DONE.session ? '' : 'err');
  if (AI.speak) voiceSay(msg);
  const stx = $('#status');
  if (stx && !document.body.classList.contains('v-act'))
    stx.insertAdjacentHTML('beforeend', ' <button type="button" class="linkbtn" data-goact>See Activity</button>');
});
const ACTPER_KEY = 'milestone-act-period';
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
    mx = Math.max(1, ...wv);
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
  ${walk > 0 && ride > 0 ? `<p class="actsplit">${pl}: ${walk.toFixed(1)} mi walking · ${ride.toFixed(1)} mi riding</p>` : ''}
  <p class="actsub">Momentum</p>${mom}
  <p class="actsub">Miles per week</p><div class="actchart" aria-label="Miles in each of the last 12 weeks">${wv.map((v, i) => `<i class="${i === 11 ? 'now' : ''}" style="height:${Math.max(2, Math.round((v / mx) * 100))}%" title="w/c ${ukDate(wk[i])}: ${v.toFixed(1)} mi"></i>`).join('')}</div><div class="actax"><span>12 weeks ago</span><span>max ${mx.toFixed(1)} mi</span><span>this week</span></div>
  ${bw || br || bc ? `<p class="actsub">Personal bests</p><div class="actpb">${pb('Longest walk', bw, bw && bw.mi + ' mi')}${pb('Longest ride', br, br && br.mi + ' mi')}${pb('Most climbing', bc, bc && bc.ft.toLocaleString() + ' ft')}</div>` : ''}`;
  $('#doneList').innerHTML = a
    .slice(0, 30)
    .map(
      (
        r,
        i
      ) => `<div class="swipe"><button type="button" class="swipe-del" data-dndel="${i}" tabindex="-1">Delete</button><div class="item swipe-row"><div class="dot">${ic(ACTI[r.act])}</div><div style="flex:1"><b>${esc(r.name)}</b><small>${ukDate(r.date)} · ${r.mi} mi · ${r.ft.toLocaleString()} ft${r.src === 'gpx' ? ' · GPX' : ''}</small>
   <small style="display:block;margin-top:2px">Momentum: ${esc(r.as || ACTWORD[r.act])} · ${durTxt(r.mins)} · ${r.kcal} kcal · ${r.intensity || 'moderate'}</small>
   <div class="pills">${r.sent ? `<span class="pill okp">✓ In Momentum</span>` : `<button type="button" class="pill hot" data-dnsend="${i}">Send to Momentum</button>`}${r.track ? `<button type="button" class="pill" data-dnmap="${i}">${ic('route')}Map</button>` : ''}</div></div></div></div>`
    )
    .join('');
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
function setView(v) {
  const act = v === 'act';
  document.body.classList.toggle('v-act', act);
  $('#vPlan').setAttribute('aria-pressed', String(!act));
  $('#vAct').setAttribute('aria-pressed', String(act));
  try {
    localStorage.setItem('milestone-view', act ? 'act' : 'plan');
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
    mp = e.target.closest('[data-dnmap]');
  if (!s && !x && !mp) return;
  const a = getDone();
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
    const r = a.splice(+x.dataset.dndel, 1)[0];
    putDone(a);
    renderDone();
    statusMsg(r && r.sent ? 'Deleted here and from Momentum.' : 'Deleted.');
    if (r && r.sent)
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
