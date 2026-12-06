/* Milestone · pocket.js: Pocket mode, for long walks and rides with Follow me on.
   The screen goes black apart from dim grey text: miles done, time out, time to finish and the next stop. On an
   iPhone's OLED screen black pixels are switched off, so it uses a fraction of the power of the map. GPS keeps
   recording (Follow me in export.js) and the screen stays awake, because an iPhone stops tracking a web app once it
   locks. Nothing moves: the numbers are redrawn at most every 30 seconds, never while the screen is hidden, and the
   map and trip panel underneath aren't touched at all (export.js and trip.js check POCKET.on).
   It comes on from the Pocket mode button, or by itself after POCKET_IDLE without a touch while following; a tap
   anywhere brings the map back. tests/run.js ("battery: Pocket mode …") holds it to all of this.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
const POCKET = {on: false, drawn: -1e9, idle: null};
let POCKET_IDLE = 60e3; // a minute without a touch (a test shortens it)

function pocketOn() {
  if (POCKET.on || followId == null) return;
  POCKET.on = true;
  clearTimeout(POCKET.idle);
  $('#pocket').hidden = false;
  pocketDraw(true);
}
/* Back to the map: the trip panel and your position catch up straight away. */
function pocketOff() {
  if (!POCKET.on) return;
  POCKET.on = false;
  $('#pocket').hidden = true;
  followCentred = false;
  if (youMarker && TRIP.pos) {
    const ll = [TRIP.pos.lat, TRIP.pos.lon];
    youMarker.setLatLng(ll);
    map.setView(ll, Math.max(map.getZoom(), 15), {animate: false});
    followCentred = true;
  }
  tripDrawn = performance.now();
  renderTrip();
  pocketIdle();
}
/* Follow me starting or stopping: the idle countdown runs only while following. */
function pocketFollow(on) {
  if (on) pocketIdle();
  else {
    clearTimeout(POCKET.idle);
    POCKET.on = false;
    $('#pocket').hidden = true;
  }
}
function pocketIdle() {
  clearTimeout(POCKET.idle);
  if (followId != null && !POCKET.on) POCKET.idle = setTimeout(pocketOn, POCKET_IDLE);
}
// any touch while following starts the minute again
document.addEventListener('pointerdown', () => {
  if (followId != null && !POCKET.on) pocketIdle();
});

const pocketClock = ms => {
  const m = Math.max(0, Math.round(ms / 60e3));
  return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0');
};
/* The numbers: at most every 30 seconds unless forced (switching on, coming back to the screen). */
function pocketDraw(force) {
  if (!POCKET.on || document.hidden) return;
  if (!force && performance.now() - POCKET.drawn < 30e3) return;
  POCKET.drawn = performance.now();
  if (!TRIP.cum) renderTrip();
  const tot = TRIP.cum[TRIP.cum.length - 1],
    done = TRIP.live ? TRIP.cum[TRIP.i] : 0,
    speed = SPEED[last.act] || 4.8,
    next = tripPoints().find(p => p.km > done + 0.05),
    since = OUT.pts.length ? Date.now() - OUT.pts[0][3] : 0;
  const line =
    TRIP.off > 0.25
      ? `<p class="pk-next pk-off">You’re about ${distTxt(TRIP.off)} off the route</p><p class="pk-hint">Tap for the map to find your way back</p>`
      : next
        ? `<p class="pk-next">Next: ${esc(next.name)} in ${tripMi(next.km - done)} mi</p>`
        : '';
  $('#pocket').innerHTML =
    `<div class="pk-big"><b>${tripMi(done)}</b><span>of ${tripMi(tot)} miles</span></div>` +
    `<div class="pk-row"><div><b>${pocketClock(since)}</b><span>${last.act === 'hike' ? 'walking' : 'riding'}</span></div>` +
    `<div><b>${pocketClock(((tot - done) / speed) * 3600e3)}</b><span>to finish</span></div></div>` +
    line +
    `<p class="pk-foot"><span><i></i>Recording · updated ${new Date().toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'})}</span><span>Tap anywhere for the map</span></p>`;
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) pocketDraw(true);
});
$('#pocket').addEventListener('click', pocketOff);
$('#mapPocket').addEventListener('click', pocketOn);
