/* Milestone · record.js: being out on a route.
   From Let's go until Done it or Stop you're "out". The route, that you're out, the days already logged and what
   you've walked or ridden so far (recorded while Follow me is on) are kept on the phone, so closing the app or the
   phone reloading it mid-walk loses nothing: opening the app brings the route back, still out.
   Done it (activity.js) logs from the recording; Stop (go.js) throws it away. Loaded early (straight after core.js)
   because the route, the bottom button and Follow me all call into it.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
const OUTKEY = 'milestone-out';
/* pts: recorded points [lat, lon, metres above sea level or null, time ms]; logged: days of a two-day trip already
   logged (Day 1 logged → still out for Day 2) */
const OUT = {pts: [], logged: [], savedAt: 0};

/* Keeps the outing on the phone: at once when asked, otherwise at most every 30 seconds while recording. */
function outSave(now) {
  if (GOSTATE !== 'going' || !last || !last.data) return;
  if (!now && Date.now() - OUT.savedAt < 30e3) return;
  OUT.savedAt = Date.now();
  try {
    localStorage.setItem(
      OUTKEY,
      JSON.stringify({route: routeCopy(last.data), label: $('#startIn').value, pts: OUT.pts, logged: OUT.logged})
    );
  } catch (e) {}
}
/* Setting off: a fresh outing (one already under way for this route carries on). */
function outBegin() {
  outSave(true);
}
/* Back, stopped, or a different route: nothing to keep. */
function outEnd() {
  OUT.pts = [];
  OUT.logged = [];
  try {
    localStorage.removeItem(OUTKEY);
  } catch (e) {}
}
/* A position from Follow me: kept if you're out, it's accurate to 40 m and it's at least 8 m from the last one. */
function recPoint(p) {
  if (GOSTATE !== 'going') return;
  const c = p.coords;
  if (c.accuracy > 40) return;
  const q = [+c.latitude.toFixed(6), +c.longitude.toFixed(6), c.altitude == null ? null : Math.round(c.altitude), p.timestamp || Date.now()],
    prev = OUT.pts[OUT.pts.length - 1];
  if (prev && hav({lat: prev[0], lon: prev[1]}, {lat: q[0], lon: q[1]}) < 0.008) return;
  OUT.pts.push(q);
  outSave();
}
/* What's been recorded since setting off (or since Day 1 was logged), as points for trackStats; null if under a
   tenth of a mile (nothing useful). */
function outRecording() {
  if (OUT.pts.length < 2) return null;
  const p = OUT.pts.map(x => ({lat: x[0], lon: x[1], ele: x[2], t: x[3]}));
  const st = trackStats(p);
  return st.mi >= 0.1 ? st : null;
}
/* A day (or the whole trip) has been logged: Day 1 of two keeps you out for Day 2, with a fresh recording. */
function outLogged(days) {
  OUT.logged = [...new Set(OUT.logged.concat(days))];
  OUT.pts = [];
  const all = Itinerary.daysOf(last.data).every(d => OUT.logged.includes(d.n));
  if (all) setGo('logged');
  else {
    outSave(true);
    btnUi();
  }
}
/* Opening the app while out: the route comes back as it was, still out. */
function outRestore() {
  let s = null;
  try {
    s = JSON.parse(localStorage.getItem(OUTKEY) || 'null');
  } catch (e) {}
  if (!s || !s.route || !s.route.c) return;
  try {
    start = null;
    setStart(s.route.start, s.label || 'Saved start');
    render({...s.route, sig: null}, false); // clears the outing (a new route on screen), so it's put back below
    OUT.pts = s.pts || [];
    OUT.logged = s.logged || [];
    GOSTATE = 'going';
    outSave(true);
    btnUi();
    statusMsg('You’re still out on this route. Follow me carries on recording; Done it when you’re back, or Stop.');
  } catch (e) {
    outEnd();
  }
}
// after the other scripts (and Your trip's hook, which also waits for the page) are ready
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', outRestore);
else outRestore();
