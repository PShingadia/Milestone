/* Milestone · stay.js: places to stay, and the timing of two-day trips.
   Finds pubs with rooms, B&Bs, hotels, hostels and campsites from OpenStreetMap (with a Photon backup), for the
   night cards in Your trip (src/itinerary.ts). No prices or availability: each place links out to check rooms.
   The Day 1 / Day 2 timing below comes from the itinerary, so the weather, Getting home and the exports agree with it.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
const STAY = {layer: null};
const STAYKIND = {
  inn: ['Pub with rooms', 0],
  guest_house: ['B&B / guest house', 1],
  hotel: ['Hotel', 2],
  hostel: ['Hostel', 3],
  motel: ['Motel', 4],
  apartment: ['Self-catering', 5],
  camp_site: ['Campsite', 6]
};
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
    // the backup answered but found nothing: give the main search its chance before saying there's nothing
    if (j.fromPhoton && !j.elements.length) j = await main.catch(() => j);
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
  let ok = false;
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
          .then(() => (ok = true))
          .catch(() => {})
      );
  await Promise.all(jobs);
  if (!ok) throw new Error('busy'); // no answer at all; an answer with nothing in it is fine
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
function stayClearPins() {
  if (STAY.layer) STAY.layer.clearLayers();
}
/* The place to stay on the way, for To a place one way over two days: Day 1 ends at its door and Day 2 carries on to
   the destination. Chosen in Your trip after planning; cleared when the destination or the options change. */
let STAYWAY = null;

/* ---- timing: Day 1, the night, then Day 2 from the Day 2 setting-off time ---- */
/* When Day 2 starts: the morning after Day 1, at the Day 2 setting-off time chosen under Setting off (9:00 unless changed). */
function stayDay2(d) {
  const t = new Date(Math.max(Date.now(), +d.leave || 0)),
    [h, m] = String(d.leave2 || '09:00')
      .split(':')
      .map(Number);
  t.setDate(t.getDate() + 1);
  t.setHours(isNaN(h) ? 9 : h, isNaN(m) ? 0 : m, 0, 0);
  return +t;
}
/* Where you spend the night (the first night): from the itinerary; null on a single day home the same day. */
function stayNight(d) {
  return d && d.c ? Itinerary.nightOf(d) : null;
}
/* Does Day 2 involve walking or riding? Not for a single day with a night at the finish: then the next day is just
   the journey home. */
const stayDay2Moves = d => stayDay1Frac(d) < 1;
/* Moving time for each day, in hours. */
function stayHours(d, hoursAll) {
  const f = stayDay1Frac(d);
  return {h1: hoursAll * f, h2: hoursAll * (1 - f)};
}
/* How much of the whole route is Day 1 (0–1), from the itinerary. */
function stayDay1Frac(d) {
  return d && d.c ? Itinerary.day1Share(d) : 1;
}
/* When you would reach a point frac of the way along, allowing for the night: Day 2 starts at its setting-off time. */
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
  // back to Your trip, to see the stay you just chose (re-planning starts the panel at the top)
  if (last && last.data !== old)
    setTimeout(() => $('#itinSec').scrollIntoView({block: 'start', behavior: 'smooth'}), 350);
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
