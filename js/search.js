/* Milestone · search.js: finding your start: My location, the search box and its suggestions.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
$('#locBtn').addEventListener('click', () => {
  if (!navigator.geolocation) return statusMsg('Location isn’t available here.', 'err');
  statusMsg('Finding you…', 'busy');
  navigator.geolocation.getCurrentPosition(
    p => {
      const prev = start && {...start};
      setStart({lat: p.coords.latitude, lon: p.coords.longitude}, 'My location');
      const reset = startMoved(prev);
      map.setView([p.coords.latitude, p.coords.longitude], 13);
      statusMsg(startSaid(reset));
    },
    e => statusMsg('Couldn’t get your location: ' + e.message, 'err'),
    {enableHighAccuracy: true, timeout: 15000}
  );
});
$('#searchForm').addEventListener('submit', async e => {
  e.preventDefault();
  const q = $('#startIn').value.trim();
  if (!q) return;
  if (!sug.hidden && sugItems.length) {
    pick(sugItems[0]);
    return;
  }
  hideSug();
  $('#startIn').blur();
  try {
    statusMsg('Finding your start…', 'busy');
    const g = await geocode(q);
    const prev = start && {...start};
    setStart(g, g.label);
    const reset = startMoved(prev);
    map.setView([g.lat, g.lon], 12);
    statusMsg(startSaid(reset));
  } catch (err) {
    statusMsg(err.message || 'Couldn’t find that place.', 'err');
  }
});
let sugT = 0,
  sugSeq = 0,
  sugItems = [];
const sug = $('#sugg'),
  sIn = $('#startIn');
function hideSug() {
  sug.hidden = true;
  sIn.setAttribute('aria-expanded', 'false');
}
/* places for a search box: postcodes, Photon places (nearer ones first when we know where you are) and stations */
async function placeSearch(q, near) {
  const ql = q.toLowerCase(),
    tasks = [];
  if (/^[a-z]{1,2}\d/i.test(q))
    tasks.push(
      getJSON(
        'https://api.postcodes.io/postcodes/' + encodeURIComponent(q.replace(/\s+/g, '')) + '/autocomplete',
        {},
        6000
      )
        .then(j => (j.result || []).slice(0, 3).map(pc => ({label: pc, sub: 'Postcode', pc, icon: 'home'})))
        .catch(() => [])
    );
  tasks.push(
    getJSON(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=7&lang=en&bbox=-8.65,49.86,1.77,60.86${near ? `&lat=${near.lat.toFixed(3)}&lon=${near.lon.toFixed(3)}` : ''}`,
      {},
      6000
    )
      .then(j =>
        (j.features || [])
          .filter(f => !f.properties.countrycode || f.properties.countrycode === 'GB')
          .map(f => {
            const p = f.properties;
            const label = p.name || [p.housenumber, p.street].filter(Boolean).join(' ') || p.postcode;
            return {
              label,
              sub: [p.city && p.city !== label ? p.city : '', p.county || p.state, p.postcode]
                .filter(Boolean)
                .join(', '),
              lat: f.geometry.coordinates[1],
              lon: f.geometry.coordinates[0],
              icon: 'search'
            };
          })
          .filter(x => x.label)
      )
      .catch(() => [])
  );
  const st = STATIONS.filter(s => s.name.toLowerCase().startsWith(ql))
    .slice(0, 2)
    .map(s => ({label: s.name + ' station', sub: s.crs, lat: s.lat, lon: s.lon, icon: 'train'}));
  const res = (await Promise.all(tasks)).flat().concat(st),
    kept = [];
  // one row per place: the map often holds a village twice (its centre and its boundary), so the same name
  // within 2 km is shown once
  for (const x of res) {
    const same = kept.some(
      k => k.label === x.label && (k.sub === x.sub || (k.lat != null && x.lat != null && hav(k, x) < 2))
    );
    if (!same) kept.push(x);
  }
  return kept.slice(0, 7);
}
/* Start search: suggestions as you type (postcodes, stations, places). */
async function suggest(q) {
  const seq = ++sugSeq,
    items = await placeSearch(q);
  if (seq !== sugSeq || sIn.value.trim() !== q) return;
  sugItems = items;
  sug.innerHTML = sugItems.length
    ? sugItems
        .map(
          (x, i) =>
            `<button type="button" role="option" data-i="${i}">${ic(x.icon)}<span><b>${esc(x.label)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span></button>`
        )
        .join('')
    : '<div class="empty">No matches in the UK yet. Keep typing, or tap the map.</div>';
  sug.hidden = false;
  sIn.setAttribute('aria-expanded', 'true');
}
/* Uses a start suggestion that was tapped. */
async function pick(x) {
  hideSug();
  sIn.blur();
  try {
    let p = x;
    if (x.pc) {
      statusMsg('Finding your start…', 'busy');
      const j = await getJSON('https://api.postcodes.io/postcodes/' + encodeURIComponent(x.pc.replace(/\s+/g, '')));
      p = {lat: j.result.latitude, lon: j.result.longitude};
    }
    const prev = start && {...start};
    setStart(p, x.label);
    const reset = startMoved(prev);
    map.setView([p.lat, p.lon], 13);
    statusMsg(startSaid(reset));
  } catch (e) {
    statusMsg('Couldn’t look up that postcode. Try again.', 'err');
  }
}
sIn.addEventListener('input', () => {
  start = null;
  Planner.ui(); // the rough distance waits for a new start
  $('#clrBtn').hidden = !sIn.value;
  clearTimeout(sugT);
  const q = sIn.value.trim();
  if (q.length < 2) {
    hideSug();
    return;
  }
  sugT = setTimeout(() => suggest(q), 250);
});
sIn.addEventListener('focus', () => {
  if (sugItems.length && sIn.value.trim().length > 1 && !start) {
    sug.hidden = false;
  }
});
sug.addEventListener('pointerdown', e => e.preventDefault());
sug.addEventListener('click', e => {
  const b = e.target.closest('button[data-i]');
  if (b) pick(sugItems[+b.dataset.i]);
});
sIn.addEventListener('blur', () =>
  setTimeout(() => {
    hideSug();
    searchMini();
  }, 150)
);
/* the map tools start tucked away (the tools button brings them out); choosing a start tucks them away again; the plan summary updates */
function searchMini() {
  const k = start ? start.lat + ',' + start.lon : '';
  if (k !== searchMini.k) {
    searchMini.k = k;
    if (start) mapTools(false);
  }
  summary();
}
sIn.addEventListener('keydown', e => {
  if (e.key === 'Escape') hideSug();
});

/* takes you to the start search in Plan your trip */
function startOpen() {
  try {
    mapMode(false);
  } catch (e) {}
  $('#planCard').classList.remove('collapsed');
  $('#startBlk').scrollIntoView({block: 'center', behavior: 'smooth'});
  setTimeout(() => {
    sIn.focus();
    sIn.select();
  }, 350);
}
