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
  if (i >= 0) a.splice(i, 1);
  else a.unshift(routeCopy(d));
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
