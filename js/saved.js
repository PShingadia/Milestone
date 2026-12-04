/* Milestone · saved.js: clearing the route or the start, resetting options, the start prompt, saved routes.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
/* Removes the planned route and everything drawn from it. The start stays. */
function clearRoute() {
  try {
    mapMode(false);
  } catch (e) {}
  NEWMODE = 0;
  GOSTATE = 'ready';
  outEnd();
  AIVIA = [];
  aiViaChanged();
  if (helpLayer) helpLayer.clearLayers();
  routeLayer.clearLayers();
  last = null;
  drawElev();
  for (const id of ['resCard', 'tripSec', 'homeSec', 'checkSec', 'stopSec', 'poiSec'])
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
    try {
      summary();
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
  STAYWAY = null;
  stayClearPins();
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
    backupSavedSoon();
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
/* A route to keep (saved routes, the route you're out on, Do it again): at most 1,500 points, with its name. */
function routeCopy(d) {
  const step = Math.max(1, Math.ceil(d.c.length / 1500));
  return {...d, c: d.c.filter((_, k) => k % step === 0 || k === d.c.length - 1), name: routeName(d)};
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
  if (i >= 0) {
    // un-saving is a delete: ask first, and keep it in Recently deleted
    const old = a[i];
    confirmBox('Remove this route from Saved routes? You can restore it for 30 days.', 'Remove').then(ok => {
      if (!ok) return;
      const b = getSaved(),
        j = b.findIndex(x => x.t === old.t);
      if (j < 0) return;
      b.splice(j, 1);
      if (!putSaved(b)) return;
      const id = binAdd('route', routeName(old), old);
      setSaved();
      renderSaved();
      statusMsg('Removed from Saved routes.', '', () => binRestore(id));
    });
    return;
  }
  a.unshift(routeCopy(d));
  if (putSaved(a)) {
    setSaved();
    renderSaved();
    statusMsg('Route saved on this phone and in your account.');
  }
}
/* Draws the Saved routes list. */
function renderSaved() {
  const a = getSaved();
  $('#savedSec').hidden = !a.length && !getBin().some(x => x.kind === 'route');
  $('#savedList').innerHTML = a
    .map((d, i) => {
      const km = d.trip === 'half' ? d.km * 2 : d.km,
        asc = d.asc == null ? null : d.trip === 'half' ? d.asc * 2 : d.asc;
      return `<div class="swipe"><button type="button" class="swipe-del" data-del="${i}" tabindex="-1">Delete</button><div class="item saved swipe-row"><div class="dot">${ic(ACTI[d.act])}</div><div style="flex:1"><b>${esc(d.name || routeName(d))}</b><small>${(km / KM).toFixed(1)} mi${asc != null ? ' · ' + Math.round(asc * 3.281).toLocaleString() + ' ft' : ''} · ${ACT_NAME[d.act]} · from ${esc(d.label || 'pinned start')} · ${new Date(d.t).toLocaleDateString('en-GB', {day: 'numeric', month: 'short'})}</small>
  <div class="pills"><button type="button" class="pill hot" data-open="${i}">${ic('route')}Open</button></div></div></div></div>`;
    })
    .join('');
  renderBins();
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
    const d = a[+x.dataset.del];
    if (!d) return;
    confirmBox(`Delete saved route “${routeName(d)}”? You can restore it for 30 days.`).then(ok => {
      if (!ok) return;
      const b = getSaved(),
        j = b.findIndex(r => r.t === d.t);
      if (j < 0) return;
      b.splice(j, 1);
      if (!putSaved(b)) return;
      const id = binAdd('route', routeName(d), d);
      renderSaved();
      setSaved();
      statusMsg('Saved route deleted.', '', () => binRestore(id));
    });
  }
});

/* ---- Recently deleted (src/bin.ts): deleted saved routes and walks are kept for 30 days, on this phone and in your
   account, with Restore. The account copy (col 'milestone', id 'saved') also holds the saved routes themselves, so
   they survive a new phone or cleared Safari (Restore from Momentum brings them back). ---- */
const BINKEY = 'milestone-bin';
const getBin = () => {
  try {
    return Bin.prune(JSON.parse(localStorage.getItem(BINKEY) || '[]'));
  } catch (e) {
    return [];
  }
};
function putBin(b) {
  try {
    localStorage.setItem(BINKEY, JSON.stringify(b));
  } catch (e) {
    // phone storage full: keep the bin without walk tracks
    try {
      localStorage.setItem(BINKEY, JSON.stringify(b.map(x => (x.kind === 'walk' ? {...x, data: {...x.data, track: undefined}} : x))));
    } catch (e2) {}
  }
  backupSavedSoon();
  renderBins();
}
/* puts something just deleted in the bin; returns its id (for Undo) */
function binAdd(kind, name, data) {
  const b = Bin.add(getBin(), kind, name, data);
  putBin(b);
  return b[0].id;
}
/* takes an item out of the bin and puts it back where it was */
function binRestore(id) {
  const {item, rest} = Bin.take(getBin(), id);
  if (!item) return;
  putBin(rest);
  if (item.kind === 'route') {
    const a = getSaved();
    if (!a.some(r => r.t === item.data.t)) a.unshift(item.data);
    putSaved(a);
    renderSaved();
    setSaved();
  } else if (typeof restoreWalk === 'function') restoreWalk(item.data);
  statusMsg(`Restored ${item.name}.`);
}
function binHtml(kind) {
  const b = getBin().filter(x => x.kind === kind);
  if (!b.length) return '';
  return (
    '<div class="binlist"><p class="actsub">Recently deleted</p>' +
    b
      .map(
        x =>
          `<div class="binrow"><div class="t">${esc(x.name)}<small>Deleted ${Bin.when(x.at)} · kept for 30 days</small></div><button type="button" class="pill" data-binrestore="${esc(x.id)}">Restore</button></div>`
      )
      .join('') +
    '</div>'
  );
}
function renderBins() {
  const r = $('#binRoutes'),
    w = $('#binWalks');
  if (r) r.innerHTML = binHtml('route');
  if (w) w.innerHTML = binHtml('walk');
  const sec = $('#savedSec');
  if (sec) sec.hidden = !getSaved().length && !getBin().some(x => x.kind === 'route');
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-binrestore]');
  if (b) binRestore(b.dataset.binrestore);
});
/* the saved routes and the bin, copied to your account a few seconds after they change (if you're signed in) */
let savedBackupT = 0;
function backupSavedSoon() {
  clearTimeout(savedBackupT);
  savedBackupT = setTimeout(async () => {
    try {
      const s = await aiSession();
      if (!s) return;
      const c = await aiClient(),
        bin = getBin().map(x => (x.kind === 'walk' ? {...x, data: {...x.data, track: undefined}} : x));
      await c.from('docs').upsert(
        [{user_id: s.user.id, col: 'milestone', id: 'saved', data: {routes: getSaved(), bin}, updated_at: new Date().toISOString()}],
        {onConflict: 'user_id,col,id'}
      );
    } catch (e) {}
  }, 3000);
}
