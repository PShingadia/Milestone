/* Milestone · stay.js: two-day trips. Go to a place, stay the night, come back a different way the next day.
   Finds pubs with rooms, B&Bs, hotels, hostels and campsites from OpenStreetMap, either near where you're going
   or about a day's distance from your start. No prices or availability: each place links out to check rooms.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
const STAY = {found: [], near: [], layer: null, gen: 0, key: ''};
const STAYKIND = {
  inn: ['Pub with rooms', 0],
  guest_house: ['B&B / guest house', 1],
  hotel: ['Hotel', 2],
  hostel: ['Hostel', 3],
  motel: ['Motel', 4],
  apartment: ['Self-catering', 5],
  camp_site: ['Campsite', 6]
};
const STAYDAY = {hike: 12, road: 45, trail: 25};
/* which places count: tourism places to sleep, plus pubs tagged as having rooms */
function stayQ(pts, r) {
  return (
    '(' +
    pts
      .map(p => {
        const a = `(around:${Math.round(r)},${p.lat.toFixed(4)},${p.lon.toFixed(4)})`;
        return `nwr["tourism"~"^(hotel|guest_house|hostel|motel|apartment|camp_site)$"]["name"]${a};nwr["amenity"="pub"]["name"]["rooms"]${a};nwr["amenity"="pub"]["name"]["accommodation"~"^(yes|rooms)$"]${a};`;
      })
      .join('') +
    ');out center tags;'
  );
}
/* Turns a map result into a place to stay: kind, contact details and distance from ref. */
function stayPlace(e, ref) {
  const t = e.tags || {},
    lat = e.lat ?? e.center?.lat,
    lon = e.lon ?? e.center?.lon;
  const kind = t.amenity === 'pub' ? 'inn' : t.tourism in STAYKIND ? t.tourism : 'hotel';
  const town = t['addr:village'] || t['addr:town'] || t['addr:city'] || t['addr:suburb'] || '';
  return {
    name: t.name,
    lat,
    lon,
    kind,
    label: STAYKIND[kind][0],
    rank: STAYKIND[kind][1],
    town,
    phone: t.phone || t['contact:phone'] || '',
    web: t.website || t['contact:website'] || '',
    addr: [t['addr:housenumber'], t['addr:street'], town, t['addr:postcode']].filter(Boolean).join(', '),
    food: t.amenity === 'pub' || YES(t.restaurant) || !!t.cuisine,
    d: ref ? hav(ref, {lat, lon}) : 0
  };
}
function stayDedupe(a) {
  const seen = {};
  return a.filter(p => {
    if (p.lat == null) return false;
    const k = p.name.toLowerCase() + '|' + p.lat.toFixed(3);
    if (seen[k]) return false;
    seen[k] = 1;
    return true;
  });
}
/* Main map data first (it knows which pubs have rooms); if it fails, one more try. If there's no answer within
   12 s, or both tries fail, the Photon backup runs too (hotels, B&Bs and hostels) and the first answer wins,
   so a slow server never leaves you waiting on a spinner. */
async function staySearch(pts, r, ref) {
  const q = stayQ(pts, r);
  let done = false;
  const main = (async () => {
    try {
      return await overpassRace(q, 20, true);
    } catch (e) {
      await new Promise(w => setTimeout(w, 2500));
      return await overpassRace(q, 20, true);
    }
  })();
  main.then(
    () => (done = true),
    () => {}
  );
  const backup = Promise.race([new Promise(w => setTimeout(w, 12000)), main.catch(() => {})]).then(async () => {
    await null;
    if (done) throw new Error('not needed');
    return stayPhoton(pts, r);
  });
  let j;
  try {
    j = await Promise.any([main, backup]);
  } catch (e) {
    throw new Error('busy');
  }
  return stayDedupe(j.elements.map(e => stayPlace(e, ref)));
}
/* Backup search when the main map data servers are busy (hotels, B&Bs and hostels only). */
async function stayPhoton(pts, r) {
  const kinds = [
      ['hotel', 'hotel'],
      ['guest house', 'guest_house'],
      ['b&b', 'guest_house'],
      ['hostel', 'hostel']
    ],
    out = [];
  const box = p => {
    const dl = r / 111000,
      dn = r / (111000 * Math.cos((p.lat * Math.PI) / 180));
    return `${(p.lon - dn).toFixed(4)},${(p.lat - dl).toFixed(4)},${(p.lon + dn).toFixed(4)},${(p.lat + dl).toFixed(4)}`;
  };
  const jobs = [];
  for (const p of pts.slice(0, 12))
    for (const [q, t] of kinds)
      jobs.push(
        getJSON(
          `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&osm_tag=tourism:${t}&limit=15&bbox=${box(p)}`,
          {},
          10000
        )
          .then(j =>
            (j.features || []).forEach(f => {
              const pr = f.properties || {};
              if (!pr.name) return;
              out.push({
                lat: f.geometry.coordinates[1],
                lon: f.geometry.coordinates[0],
                tags: {
                  tourism: pr.osm_value || t,
                  name: pr.name,
                  'addr:street': pr.street || '',
                  'addr:housenumber': pr.housenumber || '',
                  'addr:town': pr.city || pr.district || '',
                  'addr:postcode': pr.postcode || ''
                }
              });
            })
          )
          .catch(() => {})
      );
  await Promise.all(jobs);
  if (!out.length) throw new Error('busy');
  return {elements: out, fromPhoton: true};
}
/* one place, as a row: what it is, where, and how to check rooms */
function stayRow(p, i, opt = {}) {
  const near = p.town || (typeof DEST !== 'undefined' && DEST ? DEST.name : '');
  const book = kvA(
    `https://www.booking.com/searchresults.en-gb.html?ss=${encodeURIComponent(p.name + (near ? ' ' + near : ''))}`,
    'Booking.com'
  );
  const goog = kvA(
    `https://www.google.com/search?q=${encodeURIComponent(p.name + ' ' + (near || '') + ' rooms')}`,
    'Google'
  );
  const sub = [p.label, opt.dist || '', p.food && p.kind !== 'inn' ? 'serves food' : ''].filter(Boolean).join(' · ');
  const btn = opt.pick
    ? `<button type="button" class="pill hot" data-stay="${opt.pick}" data-i="${i}">${ic('bed')}${opt.btn || 'Stay here'}</button>`
    : '';
  return `<div class="stayrow ${p.kind === 'inn' ? 'inn' : p.kind === 'camp_site' ? 'camp' : ''}"><span class="sdot">${p.kind === 'inn' ? '🍺' : p.kind === 'camp_site' ? '⛺' : '🛏'}</span><div class="sinfo"><b>${esc(p.name)}</b><small>${esc(sub)}</small>${p.addr ? `<small>${esc(p.addr)}</small>` : ''}
  ${kvRows([
    ['Rooms', book + ' · ' + goog],
    ['Phone', p.phone ? `<a href="tel:${esc(p.phone.replace(/\s+/g, ''))}">${esc(p.phone)}</a>` : ''],
    [
      'Website',
      p.web
        ? kvA(
            p.web,
            p.web
              .replace(/^https?:\/\/(www\.)?/, '')
              .replace(/\/$/, '')
              .slice(0, 32)
          )
        : ''
    ]
  ])}
  ${btn ? `<div class="pills">${btn}</div>` : ''}</div></div>`;
}
function stayPins(list, attr) {
  if (STAY.layer) STAY.layer.clearLayers();
  else STAY.layer = L.layerGroup().addTo(map);
  list.forEach((p, i) =>
    L.marker([p.lat, p.lon], {
      icon: pin(
        p.kind === 'inn' ? '#b388ff' : p.kind === 'camp_site' ? '#8bc34a' : '#2fb5a3',
        p.kind === 'inn' ? '🍺' : p.kind === 'camp_site' ? '⛺' : '🛏'
      ),
      title: p.name
    })
      .addTo(STAY.layer)
      .bindPopup(
        `<div class="poipop"><b>${esc(p.name)}</b><div class="ppsub">${esc(p.label)}</div><button type="button" class="pill hot" data-stay="${attr}" data-i="${i}" style="margin-top:8px">${ic('bed')}Stay here</button></div>`
      )
  );
}
function stayClearPins() {
  if (STAY.layer) STAY.layer.clearLayers();
}
const stayMi = km => (km / KM).toFixed(1);

/* ---- before planning: places about a day's distance from the start, in any direction ---- */
function stayFindUi() {
  const on = val('trip') === 'to' && val('stay') === 'yes';
  $('#stayFind').hidden = !on;
  const mi = $('#stayMi');
  if (!mi.value) mi.value = STAYDAY[val('act')] || 12;
  if (!on) stayClearPins();
}
/* Not sure where to stay? Searches a ring about a day's distance from the start. */
async function stayFind() {
  const box = $('#stayFound'),
    gen = ++STAY.gen;
  if (!start) {
    box.innerHTML = '<p class="note">Choose your start first, then I can look for places about a day away.</p>';
    return;
  }
  const mi = clamp(+$('#stayMi').value || 12, 2, 120),
    route = mi * KM,
    crow = route / 1.3,
    n = clamp(Math.round((2 * Math.PI * crow) / 6), 8, 20),
    r = Math.min(6000, ((Math.PI * crow) / n) * 1000 * 1.15);
  box.innerHTML =
    '<div class="status"><span class="spin"></span><span>Looking for places to stay about ' +
    mi +
    ' miles away…</span></div>';
  const pts = [];
  for (let k = 0; k < n; k++) pts.push(dest(start, (k * 360) / n, crow));
  let list;
  try {
    list = await staySearch(pts, r, start);
  } catch (e) {
    if (gen !== STAY.gen) return;
    box.innerHTML = '<p class="note">The map data service is busy. Try again in a moment.</p>';
    return;
  }
  if (gen !== STAY.gen) return;
  /* keep what's roughly a day away, best kinds first, then closest to the distance you asked for */
  list = list
    .filter(p => p.d >= crow * 0.6 && p.d <= crow * 1.3)
    .sort((a, b) => (a.rank > 2) - (b.rank > 2) || Math.abs(a.d - crow) - Math.abs(b.d - crow))
    .slice(0, 15);
  if (val('act') !== 'hike')
    list = list.filter(p => p.kind !== 'camp_site').concat(list.filter(p => p.kind === 'camp_site'));
  STAY.found = list;
  if (!list.length) {
    box.innerHTML = `<p class="note">No places to stay on the map about ${mi} miles away. Try a different distance, or type a town in “Where to?” and I’ll look there.</p>`;
    stayClearPins();
    return;
  }
  box.innerHTML =
    `<p class="note" style="margin:10px 0 0">${list.length} places about ${mi} miles away by ${val('act') === 'hike' ? 'path' : 'road'}. Pick one and it becomes your destination.</p>` +
    list.map((p, i) => stayRow(p, i, {pick: 'found', dist: `about ${Math.round((p.d * 1.3) / KM)} mi away`})).join('');
  stayPins(list, 'found');
  try {
    map.fitBounds(L.latLngBounds(list.map(p => [p.lat, p.lon]).concat([[start.lat, start.lon]])), {padding: [50, 50]});
  } catch (e) {}
}

/* ---- after planning: your stay, or places near where you're going ---- */
/* where Day 1 ends: the destination, the turnaround, or the finish */
function stayAnchor(d) {
  const c = d.c,
    tail = {lat: c[c.length - 1][0], lon: c[c.length - 1][1]};
  const at = d.stayAt || (d.trip === 'to' && d.dest && d.dest.stay) || null;
  return {
    lat: (d.trip === 'to' ? d.dest : tail).lat,
    lon: (d.trip === 'to' ? d.dest : tail).lon,
    name: at
      ? at.name
      : d.trip === 'to'
        ? d.dest.name
        : d.trip === 'half'
          ? 'the turnaround'
          : d.place
            ? d.place.name
            : 'the finish',
    stay: at
  };
}
/* Your night away: your stay, or places near where Day 1 ends. */
async function renderStay(d) {
  const sec = $('#staySec');
  if (!sec) return;
  if (!d || !d.stay || !d.c || (d.trip === 'to' && !d.dest)) {
    sec.hidden = true;
    stayClearPins();
    return;
  }
  sec.hidden = false;
  const box = $('#stayCard'),
    dst = stayAnchor(d),
    key = dst.lat.toFixed(4) + ',' + dst.lon.toFixed(4),
    gen = ++STAY.gen;
  const head = dst.stay ? `<div class="stayyours">${stayRow(dst.stay, 0, {dist: 'Your stay tonight'})}</div>` : '';
  if (STAY.key !== key) {
    box.innerHTML =
      head + '<div class="status"><span class="spin"></span><span>Looking for places to stay nearby…</span></div>';
    setTimeout(() => {
      const t = box.querySelector('.status .spin + span');
      if (t && gen === STAY.gen) t.textContent = 'Still looking: the map data service is slow right now…';
    }, 8000);
    try {
      let l = await staySearch([dst], 2500, dst);
      if (!l.length) l = await staySearch([dst], 6000, dst); // search wider only when nothing is close
      STAY.near = l;
      STAY.key = key;
    } catch (e) {
      if (gen !== STAY.gen) return;
      box.innerHTML =
        head +
        '<p class="note">Places to stay didn’t load: the map data services are busy.</p><div class="pills"><button type="button" class="pill hot" id="stayRetry">Try again</button><a class="pill" href="https://www.google.com/maps/search/hotels+B%26B/@' +
        dst.lat +
        ',' +
        dst.lon +
        ',14z" target="_blank" rel="noopener">' +
        ic('search') +
        'Search Google Maps near ' +
        esc(dst.name) +
        '</a></div>';
      return;
    }
  }
  if (gen !== STAY.gen) return;
  const others = STAY.near
    .filter(p => !(dst.stay && p.name === dst.stay.name))
    .sort((a, b) => (a.rank > 2) - (b.rank > 2) || a.d - b.d)
    .slice(0, dst.stay ? 4 : 8);
  const dist = p =>
    p.d < 1 ? Math.round((p.d * 1000) / 10) * 10 + ' m from ' + dst.name : stayMi(p.d) + ' mi from ' + dst.name;
  box.innerHTML =
    head +
    (others.length
      ? (dst.stay ? '<p class="lbl" style="margin:12px 0 0">Other places nearby</p>' : '') +
        others
          .map((p, i) =>
            stayRow(p, i, {pick: 'near', dist: dist(p), btn: dst.stay ? 'Stay here instead' : 'Stay here'})
          )
          .join('')
      : `<p class="note">${dst.stay ? 'No other places to stay nearby on the map.' : 'No places to stay on the map near ' + esc(dst.name) + '. Try a nearby town, or search Booking.com.'}</p>`) +
    '<p class="note" style="margin-top:10px">From OpenStreetMap, so small B&amp;Bs can be missing. Check rooms and book directly.</p>';
  STAY.list = others;
}
/* choose a place: it becomes the destination, and the route is planned to its door */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-stay]');
  if (b) {
    const p = (b.dataset.stay === 'found' ? STAY.found : STAY.list)[+b.dataset.i];
    if (!p) return;
    try {
      map.closePopup();
    } catch (_) {}
    stayClearPins();
    /* half way & back / full distance: re-plan so Day 1 ends at its door; to a place: it becomes the destination */
    if (b.dataset.stay === 'near' && val('trip') !== 'to') {
      statusMsg('Planning your route to ' + p.name + '…', 'busy');
      stayReplan({stayPick: p});
      return;
    }
    setDest({lat: p.lat, lon: p.lon, name: p.name, stay: p});
    if (b.dataset.stay === 'near') {
      statusMsg('Planning your route to ' + p.name + '…', 'busy');
      stayReplan();
    } else {
      $('#stayFound').innerHTML =
        `<p class="note" style="margin-top:10px">★ ${esc(p.name)} is your destination. Tap <b>Plan my route</b>.</p>`;
      statusMsg(p.name + ' set as your stay. Tap Plan my route.');
    }
    return;
  }
  if (e.target.closest('#stayGo')) stayFind();
  if (e.target.closest('#stayRetry')) {
    STAY.key = '';
    renderStay(last && last.data);
  }
});
document.addEventListener('change', e => {
  if (/^(toback|trip|act|stay)$/.test(e.target.name)) stayFindUi();
});
setTimeout(stayFindUi, 0);

/* ---- timing: day 1 out, the night, day 2 back from 9am ---- */
function stayDay2(d) {
  const t = new Date(Math.max(Date.now(), +d.leave || 0));
  t.setDate(t.getDate() + 1);
  t.setHours(9, 0, 0, 0);
  return +t;
}
/* How much of the whole route is Day 1 (0–1). */
function stayDay1Frac(d) {
  return !d || !d.stay
    ? 1
    : d.trip === 'half'
      ? 0.5
      : d.trip === 'to' && d.back && d.outKm && d.km
        ? d.outKm / d.km
        : 1;
}
/* When you would reach a point frac of the way along, allowing for the night: Day 2 starts at 9:00. */
function stayEta(d, leave, frac, H) {
  const f1 = stayDay1Frac(d);
  if (f1 >= 1) return leave + H * frac * 3600e3;
  return frac <= f1
    ? leave + H * f1 * (frac / f1) * 3600e3
    : stayDay2(d) + H * (1 - f1) * ((frac - f1) / (1 - f1)) * 3600e3;
}

/* Picking a stay re-plans the route so Day 1 ends at its door. Stops come before the night in the plan, so any pub
   or café stops already added are put back on the new route rather than lost. */
async function stayReplan(opt) {
  const old = last && last.data,
    pois = ((old && old.vias) || []).filter(v => v.poi);
  await plan(opt);
  // back to Your night away, to see the stay you just chose (re-planning starts the panel at the top)
  if (last && last.data !== old)
    setTimeout(() => $('#staySec').scrollIntoView({block: 'start', behavior: 'smooth'}), 350);
  if (!pois.length || !last || !last.data || last.data === old) return;
  let nd = last.data;
  const base = {c: nd.c, km: nd.km, asc: nd.asc, fp: nd.fp, vias: nd.vias || [], check: nd.check || null};
  try {
    for (const v of pois) nd = await poiInsert(nd, {...v, on: false});
    nd.preStops = base;
    poiApply(nd);
    statusMsg(
      pois.length === 1
        ? pois[0].name + ' is still on your route.'
        : `Your ${pois.length} stops are still on your route.`
    );
  } catch (e) {
    statusMsg('The new route is ready, but your stops couldn’t be put back. Add them again under Stops.', 'err');
  }
}
