/* Milestone · car.js: where you parked, and getting back to it.
   Park here (the third button beside Plan and Activity) takes your position once and keeps the street, postcode,
   grid reference and coordinates on the phone, with a car marker on the map and an optional note. If you didn't
   tap it, the start of the planned route stands in for the car.
   Back to car, for when you need to turn back part way, offers two Google Maps walking links: the quickest way,
   and the way you came (back along the planned route, through up to 3 of its points in reverse, the most a link
   that opens on a phone can carry). Google Maps does the turn-by-turn.
   Battery: one GPS fix to save the car, one to find where you are on the route. Nothing runs in between.
   Done it asks to clear the car; otherwise it's forgotten after 24 hours.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
const CARKEY = 'milestone-car',
  CAR_HOURS = 24,
  CAR_VIA = 3, // waypoints a Google Maps link keeps on a phone
  CAR_PTS = 400; // route points kept with the car
const CAR = {mk: null, busy: false, back: null}; // back: {me, quick, way, mi} once Back to car has found you

/* The saved car, or null (one older than CAR_HOURS is forgotten). */
function carGet() {
  try {
    const c = JSON.parse(localStorage.getItem(CARKEY) || 'null');
    if (c && Date.now() - c.at < CAR_HOURS * 3600e3) return c;
    if (c) localStorage.removeItem(CARKEY);
  } catch (e) {}
  return null;
}
function carPut(c) {
  try {
    if (c) localStorage.setItem(CARKEY, JSON.stringify(c));
    else localStorage.removeItem(CARKEY);
  } catch (e) {}
  CAR.back = null;
  carMark();
  carUi();
}
/* The planned route's points, thinned to at most CAR_PTS, or null. */
function carRoute() {
  const co = last && last.coords;
  if (!co || co.length < 2) return null;
  const step = Math.ceil(co.length / CAR_PTS);
  const out = co.filter((_, i) => i % step === 0).map(p => [+p[0].toFixed(5), +p[1].toFixed(5)]);
  const end = [+co[co.length - 1][0].toFixed(5), +co[co.length - 1][1].toFixed(5)],
    tail = out[out.length - 1];
  if (tail[0] !== end[0] || tail[1] !== end[1]) out.push(end); // always keep the finish
  return out;
}
/* Where to head back to: the saved car, else the start of the planned route. */
function carSpot() {
  const c = carGet();
  if (c) return c;
  const r = carRoute();
  if (!r) return null;
  return {lat: r[0][0], lon: r[0][1], route: r, fromRoute: true, addr: ($('#startIn').value || '').split(',')[0]};
}

/* Park here: one GPS fix, then the street and postcode when there's signal (the coordinates are kept without). */
async function carPark() {
  if (CAR.busy) return;
  CAR.busy = true;
  statusMsg('Finding where you parked…', 'busy');
  let g;
  try {
    g = await hereNow();
  } catch (e) {
    CAR.busy = false;
    return statusMsg(e.message, 'err');
  }
  const old = carGet();
  const c = {lat: +g.lat.toFixed(6), lon: +g.lon.toFixed(6), at: Date.now(), addr: '', pc: '', grid: '', note: ''};
  try {
    const o = osGrid(c.lat, c.lon);
    c.grid = o ? o.ref : '';
  } catch (e) {}
  c.route = carRoute();
  carPut(c);
  carShow();
  try {
    map.setView([c.lat, c.lon], 16);
  } catch (e) {}
  statusMsg('Car saved.', '', old ? () => carPut(old) : () => carPut(null));
  const pl = await placeOf(c);
  CAR.busy = false;
  const now = carGet();
  if (!now || now.at !== c.at) return; // cleared or replaced meanwhile
  now.addr = pl.addr;
  now.pc = pl.pc;
  carPut(now);
}

/* The car on the map (a white pin with a car), or nothing. */
function carMark() {
  const c = carGet();
  if (CAR.mk) {
    CAR.mk.remove();
    CAR.mk = null;
  }
  if (!c) return;
  CAR.mk = L.marker([c.lat, c.lon], {icon: pin('#f3f4f2', ic('car')), title: 'Your car', keyboard: false}).addTo(map);
}

/* The way back along the route: from the route point nearest to you, back towards its start, as up to CAR_VIA
   evenly spaced points. route: [[lat, lon], …] from the start. */
function carVias(route, me) {
  const i = nearestOn(route, me).i;
  const back = route.slice(0, i + 1).reverse(),
    cum = tripCum(back),
    tot = cum[cum.length - 1];
  if (tot < 0.3) return []; // under 300 m: the quickest way is the way back
  const out = [];
  for (let k = 1; k <= CAR_VIA; k++) {
    const goal = (tot * k) / (CAR_VIA + 1);
    let j = 0;
    while (j < cum.length - 1 && cum[j] < goal) j++;
    out.push(back[j]);
  }
  return out;
}
const carDir = (c, vias) =>
  `https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lon}&travelmode=walking` +
  (vias && vias.length ? '&waypoints=' + encodeURIComponent(vias.map(p => p[0] + ',' + p[1]).join('|')) : '');

/* Sunset today at a place, as a Date (NOAA's short formula, good to a minute or two in the UK). */
function carSunset(lat, lon, d = new Date()) {
  const R = Math.PI / 180,
    n = Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2000, 0, 1, 12)) / 864e5) + 1,
    Js = n - lon / 360,
    M = (357.5291 + 0.98560028 * Js) % 360,
    C = 1.9148 * Math.sin(M * R) + 0.02 * Math.sin(2 * M * R) + 0.0003 * Math.sin(3 * M * R),
    lam = (M + C + 180 + 102.9372) % 360,
    Jt = 2451545 + Js + 0.0053 * Math.sin(M * R) - 0.0069 * Math.sin(2 * lam * R),
    dec = Math.asin(Math.sin(lam * R) * Math.sin(23.44 * R)),
    cw = (Math.sin(-0.833 * R) - Math.sin(lat * R) * Math.sin(dec)) / (Math.cos(lat * R) * Math.cos(dec));
  if (cw < -1 || cw > 1) return null;
  return new Date((Jt + Math.acos(cw) / R / 360 - 2440587.5) * 864e5);
}

/* Back to car: finds where you are (one fix), then offers the two Google Maps links. */
async function carBack() {
  const c = carSpot();
  if (!c || CAR.busy) return;
  CAR.busy = true;
  statusMsg('Finding where you are…', 'busy');
  let me;
  try {
    me = await hereNow();
  } catch (e) {
    CAR.busy = false;
    CAR.back = {quick: carDir(c)}; // Google Maps can still find you
    carUi();
    return statusMsg(e.message, 'err');
  }
  CAR.busy = false;
  const route = c.route || carRoute();
  const vias = route ? carVias(route, me) : [];
  CAR.back = {mi: hav(me, c) / KM, quick: carDir(c), way: vias.length ? carDir(c, vias) : ''};
  statusMsg('');
  carUi();
}

/* The Car screen and the third button's label. */
function carUi() {
  const c = carSpot(),
    saved = c && !c.fromRoute;
  $('#vCar').lastChild.textContent = saved ? 'Car' : 'Park here';
  const box = $('#carBody');
  if (!box) return;
  if (!c) {
    box.innerHTML =
      '<p class="note">Tap <b>Park here</b> when you arrive and Milestone keeps where you left the car. Mid-walk, <b>Back to car</b> opens Google Maps walking directions to it.</p>' +
      `<button type="button" class="go" data-carpark>${ic('car')}<span>Park here</span></button>`;
    return;
  }
  const t = new Date(c.at || Date.now()).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'}),
    sun = carSunset(c.lat, c.lon),
    b = CAR.back;
  const place = saved
    ? `<div class="carplace"><b>${esc(c.addr || 'Finding the street…')}</b><span>${esc([c.pc, c.grid].filter(Boolean).join(' · '))}</span><span>${c.lat.toFixed(5)}, ${c.lon.toFixed(5)}</span>` +
      `<label class="carnote">Note<input id="carNote" type="text" maxlength="80" placeholder="e.g. by the church gate" value="${esc(c.note || '')}"></label></div>`
    : `<div class="carplace"><b>Start of your route${c.addr ? ': ' + esc(c.addr) : ''}</b><span>No car saved, so this is where Back to car takes you. Tap Park here when you arrive.</span></div>`;
  const choices = b
    ? `<p class="note">${b.mi != null ? `${b.mi.toFixed(1)} mi away as the crow flies.` : ''}${sun && sun > Date.now() ? ` Sunset ${sun.toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'})}.` : ''}</p>` +
      `<a class="carpick hot" href="${b.quick}" target="_blank" rel="noopener"><span><b>Quickest way</b><small>Straight to the car by paths and lanes</small></span><em>Google Maps ${ic('ext')}</em></a>` +
      (b.way
        ? `<a class="carpick" href="${b.way}" target="_blank" rel="noopener"><span><b>The way I came</b><small>Back along your planned route</small></span><em>Google Maps ${ic('ext')}</em></a>`
        : b.mi != null
          ? '<p class="note">The way you came isn’t offered: there’s no planned route, or you’re near its start.</p>'
          : '')
    : `<button type="button" class="go" data-carback>${ic('car')}<span>Back to car</span></button>`;
  // the way back first: it's what you need when you open this mid-walk
  box.innerHTML =
    choices +
    `<p class="carwhen">${saved ? 'Saved ' + t : ''}</p>` +
    place +
    `<div class="pills">${saved ? `<button type="button" class="pill" data-carshow>${ic('locate')}Show on map</button>` : ''}` +
    `<button type="button" class="pill" data-carpark>${ic('car')}${saved ? 'Park here again' : 'Park here'}</button>` +
    (saved ? `<button type="button" class="pill" data-carclear>${ic('x')}Clear the car</button>` : '') +
    '</div>';
}

/* Opens the Car screen with the panel raised enough to show it. */
function carShow() {
  setView('car');
  if (SHEET.state === 'peek') sheetTo('mid');
}
/* Clear the car (asks first, Undo on the status line). */
async function carClear(ask = 'Clear the car? Back to car will take you to the start of your route instead.') {
  const c = carGet();
  if (!c || !(await confirmBox(ask, 'Clear'))) return;
  carPut(null);
  statusMsg('Car cleared.', '', () => carPut(c));
}
/* After Done it, once you're back: offer to clear the car. */
function carAfterWalk() {
  if (carGet()) setTimeout(() => carClear('You’re back. Clear the car?'), 600);
}

$('#vCar').addEventListener('click', () => {
  if (!carGet()) return carPark();
  CAR.back = null; // you've likely moved since: find you again
  carUi();
  carShow();
});
document.addEventListener('click', e => {
  if (e.target.closest('[data-carpark]')) carPark();
  else if (e.target.closest('[data-carback]')) carBack();
  else if (e.target.closest('[data-carclear]')) carClear();
  else if (e.target.closest('[data-carshow]')) {
    const c = carGet();
    if (c) map.setView([c.lat, c.lon], 17);
  }
});
document.addEventListener('change', e => {
  if (e.target.id !== 'carNote') return;
  const c = carGet();
  if (!c) return;
  c.note = e.target.value.trim();
  try {
    localStorage.setItem(CARKEY, JSON.stringify(c)); // nothing else changes, so no redraw
  } catch (x) {}
});
carMark();
carUi();
