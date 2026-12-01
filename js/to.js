/* Milestone · to.js: the "To a place" trip: pick a destination, most direct or scenic, one way or there and back
   (coming back a different way where it can). The app's scripts share one global scope; load order is set in index.html. */
'use strict';
let DEST = null,
  DESTMK = null,
  TOSEED = 0;
/* Sets (or clears) the To a place destination and its star on the map. */
function setDest(p) {
  if (
    typeof STAYWAY !== 'undefined' &&
    STAYWAY &&
    (!p || !DEST || Math.abs(+p.lat - DEST.lat) + Math.abs(+p.lon - DEST.lon) > 0.002)
  ) {
    STAYWAY = null; // a stop on the way to somewhere else no longer fits
    try {
      $('#stayFound').innerHTML = '';
    } catch (e) {}
  }
  DEST = p
    ? {lat: +p.lat, lon: +p.lon, name: String(p.name || 'Your destination').split(',')[0], stay: p.stay || null}
    : null;
  $('#toIn').value = DEST ? DEST.name : '';
  $('#toClr').hidden = !DEST;
  if (DESTMK) {
    map.removeLayer(DESTMK);
    DESTMK = null;
  }
  if (DEST) {
    DESTMK = L.marker([DEST.lat, DEST.lon], {icon: pin('#ff9a1f', '★'), title: DEST.name}).bindPopup(
      `<div class="poipop"><b>${esc(DEST.name)}</b><div class="ppsub">Where you’re going</div></div>`
    );
    destMarkUi();
    if (start && !last)
      try {
        map.fitBounds(
          L.latLngBounds([
            [start.lat, start.lon],
            [DEST.lat, DEST.lon]
          ]),
          {padding: [60, 60], maxZoom: 14}
        );
      } catch (e) {}
  }
  // refresh everything that depends on the destination (labels, hints, Day 1 miles, summary)
  try {
    syncUI();
  } catch (e) {
    summary();
  }
  save();
  try {
    btnUi();
  } catch (e) {}
}
/* destination search: same sources as the start search */
let toT = 0,
  toSeq = 0,
  toItems = [];
const toIn = $('#toIn'),
  toSug = $('#toSug');
function toHide() {
  toSug.hidden = true;
  toIn.setAttribute('aria-expanded', 'false');
}
toIn.addEventListener('input', () => {
  DEST = null;
  if (DESTMK) {
    map.removeLayer(DESTMK);
    DESTMK = null;
  }
  $('#toClr').hidden = !toIn.value;
  clearTimeout(toT);
  const q = toIn.value.trim();
  if (q.length < 2) {
    toHide();
    return;
  }
  toT = setTimeout(async () => {
    const seq = ++toSeq,
      items = await placeSearch(q, start);
    if (seq !== toSeq || toIn.value.trim() !== q) return;
    toItems = items;
    toSug.innerHTML = items.length
      ? items
          .map(
            (x, i) =>
              `<button type="button" role="option" data-ti="${i}">${ic(x.icon)}<span><b>${esc(x.label)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span></button>`
          )
          .join('')
      : '<div class="empty">No matches in the UK yet. Keep typing, or tap the map.</div>';
    toSug.hidden = false;
    toIn.setAttribute('aria-expanded', 'true');
  }, 250);
});
toIn.addEventListener('blur', () => setTimeout(toHide, 150));
toIn.addEventListener('keydown', async e => {
  if (e.key === 'Escape') toHide();
  if (e.key === 'Enter') {
    e.preventDefault();
    if (!toSug.hidden && toItems.length) toPick(toItems[0]);
    else if (toIn.value.trim()) {
      try {
        statusMsg('Finding your destination…', 'busy');
        const g = await geocode(toIn.value.trim());
        setDest({...g, name: g.label || toIn.value});
        statusMsg('Destination set. Tap Plan my route.');
      } catch (err) {
        statusMsg(err.message || 'Couldn’t find that place.', 'err');
      }
    }
  }
});
toSug.addEventListener('pointerdown', e => e.preventDefault());
toSug.addEventListener('click', e => {
  const b = e.target.closest('button[data-ti]');
  if (b) toPick(toItems[+b.dataset.ti]);
});
async function toPick(x) {
  toHide();
  toIn.blur();
  try {
    let p = x;
    if (x.pc) {
      statusMsg('Finding that postcode…', 'busy');
      const j = await getJSON('https://api.postcodes.io/postcodes/' + encodeURIComponent(x.pc.replace(/\s+/g, '')));
      p = {lat: j.result.latitude, lon: j.result.longitude};
    }
    setDest({lat: p.lat, lon: p.lon, name: x.label});
    statusMsg('Destination set. Tap Plan my route.');
  } catch (e) {
    statusMsg('Couldn’t look up that place. Try again.', 'err');
  }
}
$('#toClr').addEventListener('click', () => {
  setDest(null);
  toIn.focus();
});
function bearingTo(A, B) {
  const y = Math.sin(rad(B.lon - A.lon)) * Math.cos(rad(B.lat)),
    x =
      Math.cos(rad(A.lat)) * Math.sin(rad(B.lat)) -
      Math.sin(rad(A.lat)) * Math.cos(rad(B.lat)) * Math.cos(rad(B.lon - A.lon));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
/* how much two lines share: the share of b's points within ~40 m of a */
function overlap(a, b) {
  const k = p => Math.round(p[0] / 0.0004) + ',' + Math.round(p[1] / 0.0006),
    S = new Set();
  for (const p of a) {
    const y = Math.round(p[0] / 0.0004),
      x = Math.round(p[1] / 0.0006);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) S.add(y + dy + ',' + (x + dx));
  }
  let n = 0;
  for (const p of b) if (S.has(k(p))) n++;
  return b.length ? n / b.length : 0;
}
/* candidate routes between two points: BRouter's alternatives plus two detours either side of the straight line */
async function candidates(A, B, act, wide) {
  const D = hav(A, B),
    mid = {lat: (A.lat + B.lat) / 2, lon: (A.lon + B.lon) / 2},
    brg = bearingTo(A, B),
    off = Math.max(0.4, D * (wide ? 0.22 : 0.15));
  const jobs = [0, 1, 2]
    .map(i => route([A, B], act, i))
    .concat([90, -90].map(t => route([A, dest(mid, brg + t, off), B], act, 0)));
  return (await Promise.allSettled(jobs)).filter(r => r.status === 'fulfilled').map(r => r.value);
}
/* To a place: the most direct or a scenic way there and, for there and back, a different way back where possible. */
async function planTo(A, B, act, style, back, seed) {
  if (hav(A, B) < 0.15) throw new Error('Your destination is where you’re starting. Pick somewhere further away.');
  statusMsg(`Planning ${style === 'scenic' ? 'a scenic way' : 'the most direct way'} to ${DEST.name}…`, 'busy');
  let outs = style === 'scenic' ? await candidates(A, B, act, false) : [await route([A, B], act, 0)];
  if (!outs.length) throw new Error('I couldn’t find a way there. Try a different destination or activity.');
  const direct = Math.min(...outs.map(r => r.km));
  let out;
  if (style === 'scenic') {
    const ok = outs.filter(r => r.km <= direct * 1.35);
    ok.sort((a, b) => (b.rural || 0) - (a.rural || 0));
    out = ok[(seed || 0) % ok.length] || outs[0];
  } else {
    outs.sort((a, b) => a.km - b.km);
    out = outs[0];
  }
  if (!back) return out;
  statusMsg('Finding a different way back…', 'busy');
  const backs = (await candidates(B, A, act, true)).filter(r => r.km <= out.km * 1.6);
  let ret = null,
    best = 2;
  for (const r of backs) {
    const o = overlap(out.coords, r.coords) + (r.km / out.km - 1) * 0.3;
    if (o < best) {
      best = o;
      ret = r;
    }
  }
  if (!ret)
    ret = {coords: out.coords.slice().reverse(), km: out.km, ascent: out.ascent, rural: out.rural, check: out.check};
  const same = overlap(out.coords, ret.coords) > 0.85;
  return {
    coords: out.coords.concat(ret.coords.slice(1)),
    km: out.km + ret.km,
    ascent: (out.ascent || 0) + (ret.ascent || 0),
    rural: ((out.rural || 0) * out.km + (ret.rural || 0) * ret.km) / (out.km + ret.km),
    check: mergeCheck(out.check, ret.check),
    outKm: out.km,
    sameBack: same
  };
}
/* the destination star only belongs on the map for "To a place" trips; the place is still remembered for next time */
function destMarkUi() {
  if (!DESTMK) return;
  const on = val('trip') === 'to';
  if (on && !map.hasLayer(DESTMK)) DESTMK.addTo(map);
  else if (!on && map.hasLayer(DESTMK)) map.removeLayer(DESTMK);
}
document.addEventListener('change', e => {
  if (e.target.name === 'trip') destMarkUi();
});
setTimeout(destMarkUi, 0);
