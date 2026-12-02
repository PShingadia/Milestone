/* Milestone · trip.js: Trip summary: where you start, each stop, the turnaround and the finish, with the
   distance to each. While Follow me is on it updates from your location: miles done, miles to go, next stop.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
const TRIP = {key: '', cum: null, i: 0, off: 0, live: false};
const tripMi = km => (km / KM).toFixed(1);
/* Running distance (km) at each route point. */
function tripCum(c) {
  const a = [0];
  for (let i = 1; i < c.length; i++)
    a.push(a[i - 1] + hav({lat: c[i - 1][0], lon: c[i - 1][1]}, {lat: c[i][0], lon: c[i][1]}));
  return a;
}
/* the points along the route, in order, each with how far in it is */
function tripPoints() {
  const d = last.data,
    co = last.coords,
    cum = TRIP.cum,
    tot = cum[cum.length - 1],
    loop = tripLoops(d);
  const at = p => cum[nearestOn(co, p).i];
  const pts = [];
  pts.push({
    k: 'start',
    name: d.label && !/^(my|your) location|^current/i.test(d.label) ? d.label.split(',')[0] : 'Start',
    km: 0
  });
  (d.vias || []).forEach(v => pts.push({k: 'stop', name: v.name, type: v.type, km: at(v)}));
  (d.stopRes || []).forEach(s => {
    if (s.pick && (s.via || s.where === 'end') && !pts.some(p => p.name === s.pick.name))
      pts.push({
        k: 'stop',
        name: s.pick.name,
        type: s.kind,
        km: s.via ? at(s.pick) : Math.min(tot, at(s.pick)),
        planned: 1
      });
  });
  if (d.trip === 'half')
    pts.push(
      d.stay
        ? {
            k: 'night',
            name: d.stayAt ? d.stayAt.name : 'Turnaround',
            km: cum[d.c.length - 1],
            sub: d.stayAt ? 'Overnight' : 'Overnight · pick where to stay below'
          }
        : {k: 'turn', name: 'Turn round', km: cum[d.c.length - 1]}
    );
  if (d.trip === 'to' && d.back && d.dest)
    pts.push(
      d.stay
        ? {k: 'night', name: d.dest.name, km: at(d.dest), sub: 'Overnight'}
        : {k: 'turn', name: d.dest.name, km: at(d.dest), sub: 'Your destination'}
    );
  const fin = loop
    ? 'Back at the start'
    : d.trip === 'to'
      ? d.dest
        ? d.dest.name
        : 'Your destination'
      : d.trip === 'half'
        ? 'Back at the start'
        : d.place
          ? d.place.name + (d.place.type === 'station' ? ' station' : '')
          : 'Finish';
  // a stop on the way: the night is there, and Day 2 carries on to the destination
  if (d.stayWay)
    pts.push(
      d.stayAt
        ? {k: 'night', name: d.stayAt.name, km: d.day1Km != null ? d.day1Km : at(d.stayAt), sub: 'Overnight'}
        : {k: 'night', name: 'End of Day 1', km: d.day1Km || 0, sub: 'Overnight · pick where to stay in Your night away'}
    );
  pts.push(
    d.stay && !d.stayWay && tripOneWay(d)
      ? {k: 'night', name: fin, km: tot, sub: 'Overnight, then home by train, bus or taxi'}
      : {k: 'end', name: fin, km: tot, sub: d.stayWay ? 'Your destination, then home by train, bus or taxi' : undefined}
  );
  return pts.sort((a, b) => a.km - b.km || (a.k === 'end') - (b.k === 'end'));
}
/* Draws the trip summary, with live progress while Follow me is on. */
function renderTrip() {
  const sec = $('#tripSec');
  if (!sec) return;
  if (!last || !last.data || !last.coords) {
    sec.hidden = true;
    return;
  }
  const key = (last.data.t || 0) + '|' + last.coords.length + '|' + (last.data.vias || []).length;
  if (key !== TRIP.key) {
    TRIP.key = key;
    TRIP.cum = tripCum(last.coords);
    TRIP.i = 0;
    TRIP.off = 0;
    TRIP.live = false;
    $('#tripBeds').innerHTML = '';
  }
  const pts = tripPoints(),
    tot = TRIP.cum[TRIP.cum.length - 1],
    done = TRIP.live ? TRIP.cum[TRIP.i] : 0,
    speed = SPEED[last.act] || 4.8;
  const nextIx = TRIP.live ? pts.findIndex(p => p.km > done + 0.05) : -1;
  const dot = {start: 'S', stop: '★', turn: '↺', night: '🛏', end: 'F'},
    ni = pts.findIndex(p => p.k === 'night');
  const rows = pts
    .map((p, i) => {
      const leg = i ? p.km - pts[i - 1].km : 0,
        past = TRIP.live && i < nextIx,
        nx = i === nextIx;
      const sub =
        p.k === 'start'
          ? 'Where you set off'
          : tripMi(leg) + ' mi from ' + (i === 1 ? 'the start' : esc(pts[i - 1].name));
      const kind = p.k === 'stop' ? (p.type === 'pub' ? 'Pub' : 'Café') + ' stop · ' : p.sub ? p.sub + ' · ' : '';
      const togo = nx
        ? `<span class="tnext">Next · ${tripMi(p.km - done)} mi · about ${Math.max(1, Math.round(((p.km - done) / speed) * 60))} min</span>`
        : '';
      return (
        (ni >= 0 && ni < pts.length - 1 && i === 0 ? '<p class="tday">Day 1</p>' : '') +
        (ni >= 0 && ni < pts.length - 1 && i === ni + 1
          ? `<p class="tday">Day 2 · ${esc(dayWhen(stayDay2(last.data)))}</p>`
          : '') +
        `<div class="trow ${p.k}${past ? ' past' : ''}${nx ? ' next' : ''}"><span class="tdot">${past ? '✓' : dot[p.k]}</span><div class="tinfo"><b>${esc(p.name)}</b><small>${kind}${sub}</small>${togo}</div><span class="tmi">${tripMi(p.km)}<small>mi</small></span></div>`
      );
    })
    .join('');
  const nStops = pts.filter(p => p.k === 'stop').length;
  const bar = TRIP.live
    ? `<div class="tprog"><div class="tbar"><i style="width:${Math.min(100, (done / tot) * 100).toFixed(1)}%"></i></div>
  <div class="tnums"><span><b>${tripMi(done)}</b> mi done</span><span><b>${tripMi(Math.max(0, tot - done))}</b> mi to go</span></div>
  ${TRIP.off > 0.25 ? `<p class="note" style="margin:6px 0 0;color:#ff8fb1">You’re about ${distTxt(TRIP.off)} off the route.</p>` : ''}</div>`
    : ni >= 0 && ni < pts.length - 1
      ? `<div class="daysplit"><span><b>${tripMi(pts[ni].km)} mi</b>Day 1</span><span><b>${tripMi(tot - pts[ni].km)} mi</b>Day 2</span><span><b>${tripMi(tot)} mi</b>In all</span></div>`
      : `<div class="tnums"><span><b>${tripMi(tot)}</b> mi in all</span><span>${nStops ? nStops + ' stop' + (nStops === 1 ? '' : 's') : 'No stops yet'}</span></div>`;
  const btn =
    followId == null
      ? `<button type="button" class="pill hot" id="tripTrack">${ic('nav')}${TRIP.live ? 'Carry on tracking' : 'Track my progress'}</button>`
      : '';
  /* a long day that would end late: offer to make it an overnight trip */
  const d0 = last.data,
    fin = new Date(Math.max(Date.now(), +d0.leave || 0) + (last.hours || 0) * 3600e3),
    late =
      !d0.stay &&
      d0.trip !== 'round' &&
      !TRIP.live &&
      (fin.getHours() >= 21 ||
        fin.getHours() < 5 ||
        fin.toDateString() !== new Date(Math.max(Date.now(), +d0.leave || 0)).toDateString());
  /* a Day 1 too long for one day (on its own, or as Day 1 of an overnight trip): say so, and for a one-way trip
     to a place offer to stop for the night on the way */
  const LONG = {hike: 10, road: 10, trail: 9},
    h1 = d0.stay ? stayHours(d0, last.hours || 0).h1 : last.hours || 0,
    tooLong = !TRIP.live && d0.trip !== 'round' && h1 > (LONG[d0.act] || 9),
    wayOK = d0.trip === 'to' && !d0.back && !d0.stayWay;
  const longBox = tooLong
    ? `<div class="tlate"><b>${d0.stay ? 'Day 1 is' : 'That’s'} about ${fmtTime(h1)} of ${d0.act === 'hike' ? 'walking' : 'riding'}.</b> ${
        wayOK
          ? `That’s too long for one day. Stop for the night on the way and carry on the next day?<div class="pills" style="margin-top:8px"><button type="button" class="pill hot" id="tripWay">${ic('bed')}Stop on the way</button></div>`
          : 'That’s too long for one day: ' +
            (d0.stayWay
              ? 'set a shorter Day 1 distance under More options.'
              : d0.trip === 'to'
                ? 'choose somewhere nearer' + (d0.stay ? '.' : ', or Stay the night under More options.')
                : 'try a shorter distance' + (d0.stay ? '.' : ', or Stay the night under More options.'))
      }</div>`
    : '';
  const lateBox = tooLong
    ? longBox
    : late
      ? `<div class="tlate"><b>You’d finish about ${fin.toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'})}${fin.toDateString() !== new Date().toDateString() ? ' ' + fin.toLocaleDateString('en-GB', {weekday: 'short'}) : ''}.</b> That’s a long day. Make it two days and stay the night ${d0.trip === 'half' ? 'near the turnaround' : d0.trip === 'full' ? 'where you finish' : 'there'}?<div class="pills" style="margin-top:8px"><button type="button" class="pill hot" id="tripStay">${ic('bed')}Make it overnight</button></div></div>`
      : '';
  $('#tripCard').innerHTML =
    lateBox +
    bar +
    `<div class="tlist">${rows}</div>` +
    `<div class="pills" style="margin-top:10px">${btn}<button type="button" class="pill" id="bedNear">${ic('bed')}Find a bed near me</button><button type="button" class="pill" id="resetBtn">${ic('reset')}Reset all options</button></div>`;
  sec.hidden = false;
  if (TRIP.live && document.body.classList.contains('mapmode') && GOSTATE === 'going') {
    const b = $('#mapBack'),
      nx = pts[nextIx];
    if (b)
      b.lastChild.textContent =
        `${tripMi(done)} of ${tripMi(tot)} mi` +
        (nx && nx.k !== 'end' ? ` · ${nx.name} in ${tripMi(nx.km - done)} mi` : '');
  }
}
/* where you are along the route: search near the last spot first, so out-and-back routes don't jump */
function tripLive(ll) {
  if (!last || !last.coords) return;
  if (!TRIP.cum) renderTrip();
  const co = last.coords,
    p = {lat: ll[0], lon: ll[1]};
  let bi = TRIP.i,
    bd = 1e9;
  const lo = Math.max(0, TRIP.i - 15),
    hi = Math.min(co.length - 1, TRIP.i + 400);
  for (let i = lo; i <= hi; i++) {
    const d = hav(p, {lat: co[i][0], lon: co[i][1]});
    if (d < bd) {
      bd = d;
      bi = i;
    }
  }
  if (bd > 0.4) {
    const n = nearestOn(co, p);
    if (n.d < bd - 0.1) {
      bi = n.i;
      bd = n.d;
    }
  }
  TRIP.i = bi;
  TRIP.off = bd;
  TRIP.live = true;
  TRIP.pos = {lat: ll[0], lon: ll[1], t: Date.now()};
  renderTrip();
}
document.addEventListener('click', e => {
  if (e.target.closest('#tripTrack')) {
    if (followId == null) follow();
    setGo('going');
    $('#map').scrollIntoView({behavior: 'smooth', block: 'start'});
  }
});

/* running late? places to stay near where you are now (uses your last tracked position, or asks for one) */
function bedHere() {
  return new Promise((ok, bad) => {
    if (TRIP.pos && Date.now() - TRIP.pos.t < 5 * 60e3) return ok(TRIP.pos);
    if (!navigator.geolocation) return bad(new Error('no gps'));
    navigator.geolocation.getCurrentPosition(p => ok({lat: p.coords.latitude, lon: p.coords.longitude}), bad, {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 60000
    });
  });
}
/* Find a bed near me: places to stay near your current position. */
async function bedNear() {
  const box = $('#tripBeds');
  box.innerHTML = '<div class="status"><span class="spin"></span><span>Finding where you are…</span></div>';
  let me;
  try {
    me = await bedHere();
  } catch (e) {
    box.innerHTML =
      '<p class="note">I couldn’t get your location. Check location is allowed for Milestone in Settings, then try again.</p>';
    return;
  }
  box.innerHTML =
    '<div class="status"><span class="spin"></span><span>Looking for places to stay near you…</span></div>';
  let l;
  try {
    l = await staySearch([me], 3000, me);
    if (l.length < 3) l = await staySearch([me], 8000, me);
  } catch (e) {
    box.innerHTML =
      '<p class="note">Places to stay didn’t load: the map data service is busy. <button type="button" class="pill" id="bedNear2">Try again</button></p>';
    return;
  }
  const act = (last && last.act) || 'hike',
    speed = SPEED[act] || 4.8,
    mode = act === 'hike' ? 'walking' : 'bicycling';
  l = l.sort((a, b) => (a.rank > 2) - (b.rank > 2) || a.d - b.d);
  const row = (p, i) => {
    const km = p.d * 1.3,
      min = Math.max(1, Math.round((km / speed) * 60));
    return stayRow(p, i, {
      dist: `${(p.d / KM).toFixed(1)} mi away · about ${min < 60 ? min + ' min' : (min / 60).toFixed(1) + ' h'} ${act === 'hike' ? 'walk' : 'ride'}`
    }).replace(
      /<\/div><\/div>$/,
      `<div class="pills"><a class="pill hot" href="https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}&travelmode=${mode}" target="_blank" rel="noopener">${ic('nav')}Take me there</a></div></div></div>`
    );
  };
  box.innerHTML =
    `<p class="lbl" style="margin:14px 0 0">${ic('bed')}Beds near you</p>` +
    (l.length
      ? '<p class="note" style="margin:2px 0 0">Phone first to check they have a room tonight.</p>' +
        l.slice(0, 4).map(row).join('') +
        (l.length > 4
          ? `<details class="staymore"><summary>${l.length - 4} more</summary>${l
              .slice(4, 12)
              .map((p, i) => row(p, i + 4))
              .join('')}</details>`
          : '')
      : '<p class="note">No places to stay on the map within about 5 miles of you. Try a Google search for rooms nearby.</p>') +
    `<div class="pills" style="margin-top:12px"><a class="pill" href="https://www.google.com/maps/search/hotels+B%26B/@${me.lat},${me.lon},13z" target="_blank" rel="noopener">${ic('search')}Search Google Maps nearby</a></div>`;
}
document.addEventListener('click', e => {
  if (e.target.closest('#bedNear,#bedNear2')) bedNear();
});
/* keep the route you were shown; just make it two days */
document.addEventListener('click', e => {
  if (e.target.closest('#tripStay') && last && last.data) {
    setRadio('stay', 'yes');
    try {
      syncUI();
    } catch (_) {}
    render({...last.data, stay: true, stayAt: null, sig: optSig()}, true);
  }
});
document.addEventListener('click', e => {
  if (e.target.closest('#resetBtn')) resetOpts();
});
/* Stop on the way: switch to a night on the way and take you to the Day 1 distance */
document.addEventListener('click', e => {
  if (!e.target.closest('#tripWay')) return;
  setRadio('stay', 'yes');
  setRadio('stayWhere', 'way');
  try {
    syncUI();
  } catch (_) {}
  $('#planCard').classList.remove('collapsed');
  moreOpen(true);
  setTimeout(() => $('#stayFind').scrollIntoView({block: 'center', behavior: 'smooth'}), 50);
  statusMsg('Set how far to go on Day 1, then tap Re-plan. You pick where to stay after that.');
});
