/* Milestone · go.js: the bottom button (Plan my route → Review & continue → Let’s go → Done it), the Let’s go
   sheet, Stop, New route, and the "options changed" notes.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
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
      t = OUT.logged.includes(1) ? 'Done it: log Day 2' : 'Done it: log this ' + (last.act === 'hike' ? 'walk' : 'ride');
      cls = 'done';
    } else if (GOSTATE === 'logged') {
      t = '✓ Logged · See Activity';
      cls = 'teal';
    } else t = Ready.seen() ? 'Let’s go' : 'Review & continue'; // step 3: Ready to go first
  }
  const out = hasRoute && !act && GOSTATE === 'going';
  nb.hidden = !(hasRoute && !act) || out;
  $('#stopBtn').hidden = !out; // while you're out, Stop ends it without logging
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
  for (const sel of ['#resCard', '#itinSec']) {
    const card = $(sel + ' .card'),
      head = card && card.querySelector('.sechead');
    if (!head) continue;
    let n = card.querySelector(':scope > .stalenote');
    // only in sections that are showing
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
  if (st === 'going') outBegin();
  else outEnd();
  btnUi();
  if (st === 'going')
    setTimeout(() => {
      try {
        mapMode(true);
      } catch (e) {}
    }, 400);
}
/* Stop: you're not doing the route after all (or went in by mistake). Ends Follow me and goes back to Let's go,
   with nothing logged. */
function notGoing() {
  if (followId != null) follow(); // follow() toggles it off
  try {
    TRIP.live = false;
    renderTrip();
  } catch (e) {}
  GOSTATE = 'ready';
  outEnd(); // the recording goes too
  try {
    mapMode(false);
  } catch (e) {}
  btnUi();
  statusMsg('Stopped. Nothing logged.');
}
document.addEventListener('click', e => {
  if (e.target.closest('#stopBtn, #mapStop')) notGoing();
});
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
  if (m === 'Review & continue') {
    Ready.show();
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
