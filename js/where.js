/* Milestone · where.js: Where am I? (address, postcode, what3words, OS grid, GPS).
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
/* ---- Where am I? (address, postcode, OS grid ref, GPS) ---- */
function osGrid(lat, lon) {
  const R = Math.PI / 180;
  let a = 6378137,
    b = 6356752.314245,
    e2 = 1 - (b * b) / (a * a),
    p = lat * R,
    l = lon * R;
  let nu = a / Math.sqrt(1 - e2 * Math.sin(p) ** 2),
    x = nu * Math.cos(p) * Math.cos(l),
    y = nu * Math.cos(p) * Math.sin(l),
    z = (1 - e2) * nu * Math.sin(p);
  const tx = -446.448,
    ty = 125.157,
    tz = -542.06,
    s = -20.4894e-6 + 1,
    rx = (-0.1502 / 3600) * R,
    ry = (-0.247 / 3600) * R,
    rz = (-0.8421 / 3600) * R;
  const x2 = tx + x * s - y * rz + z * ry,
    y2 = ty + x * rz + y * s - z * rx,
    z2 = tz - x * ry + y * rx + z * s;
  a = 6377563.396;
  b = 6356256.909;
  e2 = 1 - (b * b) / (a * a);
  const pp = Math.hypot(x2, y2);
  let f = Math.atan2(z2, pp * (1 - e2)),
    f0;
  do {
    f0 = f;
    nu = a / Math.sqrt(1 - e2 * Math.sin(f) ** 2);
    f = Math.atan2(z2 + e2 * nu * Math.sin(f), pp);
  } while (Math.abs(f - f0) > 1e-12);
  const L = Math.atan2(y2, x2),
    F0 = 0.9996012717,
    P0 = 49 * R,
    L0 = -2 * R,
    N0 = -100000,
    E0 = 400000,
    n = (a - b) / (a + b),
    n2 = n * n,
    n3 = n2 * n;
  const sf = Math.sin(f),
    cf = Math.cos(f),
    t = Math.tan(f),
    t2 = t * t,
    t4 = t2 * t2;
  nu = (a * F0) / Math.sqrt(1 - e2 * sf * sf);
  const rho = (a * F0 * (1 - e2)) / Math.pow(1 - e2 * sf * sf, 1.5),
    eta2 = nu / rho - 1;
  const Ma = (1 + n + (5 / 4) * n2 + (5 / 4) * n3) * (f - P0),
    Mb = (3 * n + 3 * n2 + (21 / 8) * n3) * Math.sin(f - P0) * Math.cos(f + P0),
    Mc = ((15 / 8) * n2 + (15 / 8) * n3) * Math.sin(2 * (f - P0)) * Math.cos(2 * (f + P0)),
    Md = (35 / 24) * n3 * Math.sin(3 * (f - P0)) * Math.cos(3 * (f + P0));
  const M = b * F0 * (Ma - Mb + Mc - Md),
    c3 = cf ** 3,
    c5 = cf ** 5;
  const I = M + N0,
    II = (nu / 2) * sf * cf,
    III = (nu / 24) * sf * c3 * (5 - t2 + 9 * eta2),
    IIIA = (nu / 720) * sf * c5 * (61 - 58 * t2 + t4),
    IV = nu * cf,
    V = (nu / 6) * c3 * (nu / rho - t2),
    VI = (nu / 120) * c5 * (5 - 18 * t2 + t4 + 14 * eta2 - 58 * t2 * eta2);
  const dL = L - L0,
    N = I + II * dL ** 2 + III * dL ** 4 + IIIA * dL ** 6,
    E = E0 + IV * dL + V * dL ** 3 + VI * dL ** 5;
  if (E < 0 || E >= 700000 || N < 0 || N >= 1300000) return null;
  const e100 = Math.floor(E / 1e5),
    n100 = Math.floor(N / 1e5);
  let l1 = 19 - n100 - ((19 - n100) % 5) + Math.floor((e100 + 10) / 5),
    l2 = (((19 - n100) * 5) % 25) + (e100 % 5);
  if (l1 > 7) l1++;
  if (l2 > 7) l2++;
  const pad = v => String(Math.floor((v % 1e5) / 10)).padStart(4, '0');
  return {ref: String.fromCharCode(l1 + 65, l2 + 65) + ' ' + pad(E) + ' ' + pad(N), E: Math.round(E), N: Math.round(N)};
}

const WA = {};
function waText() {
  const g = WA.g;
  if (!g) return '';
  const L = [];
  L.push('My location' + (WA.at ? ' (' + WA.at + ')' : '') + ':');
  if (WA.addr) L.push(WA.addr);
  if (WA.pc) L.push('Postcode: ' + WA.pc + (WA.pcDist > 60 ? ' (nearest, ' + WA.pcDist + ' m away)' : ''));
  if (WA.w3w) L.push('what3words: ///' + WA.w3w);
  if (WA.grid) L.push('OS grid ref: ' + WA.grid);
  L.push('GPS: ' + g.lat.toFixed(5) + ', ' + g.lon.toFixed(5) + (g.acc ? ' (±' + Math.round(g.acc) + ' m)' : ''));
  L.push('Map: https://maps.google.com/?q=' + g.lat.toFixed(6) + ',' + g.lon.toFixed(6));
  return L.join('\n');
}
function waRender() {
  const ov = $('#waOv');
  if (!ov) return;
  const g = WA.g;
  const row = (k, v, sub, big) =>
    `<div class="wa-row"><div class="k">${k}</div><div class="v${big ? ' big' : ''}">${v}</div>${sub ? `<div class="s">${sub}</div>` : ''}</div>`;
  ov.querySelector('.wa-body').innerHTML = !g
    ? WA.err
      ? `<p class="note" style="color:#ff8a8a">${esc(WA.err)}</p><p class="note">Check Location is on for this app (Settings › Privacy › Location Services) and that you’re outdoors. In an emergency, call 999 anyway: they can often locate your phone.</p>`
      : '<p class="note"><span class="spin"></span> Getting a GPS fix…</p>'
    : row(
        'Address',
        WA.addr
          ? esc(WA.addr)
          : WA.addrBusy
            ? 'Looking up…'
            : '<span style="color:var(--mute)">Not available (no signal?)</span>'
      ) +
      row(
        'Postcode',
        WA.pc ? esc(WA.pc) : WA.addrBusy ? 'Looking up…' : '<span style="color:var(--mute)">Not available</span>',
        WA.pc && WA.pcDist > 60 ? 'Nearest postcode, ' + WA.pcDist + ' m away' : '',
        true
      ) +
      row(
        'what3words',
        WA.w3w
          ? '<span style="color:#e5484d">///</span>' + esc(WA.w3w)
          : WA.w3wBusy
            ? 'Looking up…'
            : '<span style="color:var(--mute);font-size:15px">' + esc(WA.w3wMsg || 'Not available') + '</span>',
        WA.w3w && WA.w3wNear ? 'Near ' + esc(WA.w3wNear) : '',
        !!WA.w3w
      ) +
      (WA.grid ? row('OS grid reference', esc(WA.grid), 'For mountain rescue and OS maps', true) : '') +
      row(
        'GPS (latitude, longitude)',
        g.lat.toFixed(5) + ', ' + g.lon.toFixed(5),
        (g.acc ? 'Accurate to about ' + Math.round(g.acc) + ' m' : '') +
          (g.alt != null ? ' · height ' + Math.round(g.alt) + ' m' : ''),
        true
      ) +
      `<div class="wa-acts"><a class="sos" href="tel:999">${ic('phone')}Call 999</a><button type="button" id="waShare">${ic('share')}Share</button><button type="button" id="waCopy">Copy all</button>
   <a href="https://maps.google.com/?q=${g.lat.toFixed(6)},${g.lon.toFixed(6)}" target="_blank" rel="noopener">${ic('ext')}Google Maps</a><button type="button" id="waRefresh">${ic('locate')}Update</button></div>
   ${WA.w3w ? '' : '<p class="note" style="margin:12px 2px 0">For your 3 words, open the free what3words app. 999 can also take the grid reference or GPS above.</p>'}`;
  ov.querySelector('.wa-time').textContent = WA.at ? 'Updated ' + WA.at : '';
}
/* Looks up the what3words address for a point, through the Supabase 'coach' function (needs you signed in under Ask Claude). */
async function waW3W(g) {
  WA.w3w = '';
  WA.w3wNear = '';
  WA.w3wMsg = '';
  WA.w3wBusy = true;
  try {
    if (!AI.url || !AI.key) throw new Error('Not available');
    const ses = await aiSession();
    if (!ses) throw new Error('Sign in under Ask Claude to show your 3 words');
    const c = await aiClient(),
      r = await c.functions.invoke('coach', {body: {mode: 'w3w', lat: g.lat, lon: g.lon}});
    if (r.error) {
      let j = {};
      try {
        j = await r.error.context.json();
      } catch (e) {}
      throw new Error(
        j.error === 'w3w_not_configured'
          ? 'Not set up yet (needs a what3words key in Supabase)'
          : /quota|plan/i.test(j.message || '')
            ? 'Open your what3words app: it shows your 3 words straight away'
            : 'Open your what3words app for your 3 words'
      );
    }
    WA.w3w = r.data.words;
    WA.w3wNear = r.data.nearestPlace || '';
  } catch (e) {
    WA.w3wMsg = e.message;
  }
  WA.w3wBusy = false;
}
/* The street and postcode at a position (OpenStreetMap and postcodes.io): {addr, pc, pcDist}, blank when unknown.
   Used by Where am I and by Park here (car.js). */
async function placeOf(g) {
  const out = {addr: '', pc: '', pcDist: 0};
  const [a, pc] = await Promise.allSettled([
    getJSON(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat=${g.lat}&lon=${g.lon}`,
      {},
      12000
    ),
    getJSON(
      `https://api.postcodes.io/postcodes?lon=${g.lon}&lat=${g.lat}&limit=1&radius=2000&widesearch=true`,
      {},
      12000
    )
  ]);
  if (a.status === 'fulfilled' && a.value && a.value.address) {
    const d = a.value.address;
    const first = [d.house_number, d.road || d.pedestrian || d.footway || d.path || d.track].filter(Boolean).join(' ');
    const town = d.village || d.town || d.city || d.hamlet || d.suburb || '';
    out.addr = [
      d.amenity || d.shop || d.leisure || '',
      first,
      d.hamlet && d.hamlet !== town ? d.hamlet : '',
      town,
      d.county || ''
    ]
      .filter((x, i, arr) => x && arr.indexOf(x) === i)
      .join(', ');
    if (d.postcode) out.pc = d.postcode;
  }
  if (pc.status === 'fulfilled' && pc.value && pc.value.result && pc.value.result[0]) {
    out.pc = pc.value.result[0].postcode;
    out.pcDist = Math.round(pc.value.result[0].distance || 0);
  }
  return out;
}
/* Gets your position for Where am I and fills in the grid reference, address and what3words. */
async function waLocate() {
  WA.g = null;
  WA.err = '';
  WA.addr = '';
  WA.pc = '';
  WA.grid = '';
  WA.at = '';
  WA.w3w = '';
  waRender();
  if (!navigator.geolocation) {
    WA.err = 'Location isn’t available on this device.';
    return waRender();
  }
  const g = await new Promise(ok =>
    navigator.geolocation.getCurrentPosition(
      p => ok({lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, alt: p.coords.altitude}),
      e => {
        WA.err = 'Couldn’t get your location: ' + e.message;
        ok(null);
      },
      {enableHighAccuracy: true, timeout: 20000, maximumAge: 0}
    )
  );
  if (!g) return waRender();
  WA.g = g;
  WA.at = new Date().toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'});
  try {
    const o = osGrid(g.lat, g.lon);
    WA.grid = o ? o.ref : '';
  } catch (e) {}
  WA.addrBusy = true;
  waRender();
  try {
    map.setView([g.lat, g.lon], 16);
    if (!WA.mk)
      WA.mk = L.circleMarker([g.lat, g.lon], {
        radius: 9,
        color: '#fff',
        weight: 3,
        fillColor: '#ff5d8f',
        fillOpacity: 1
      }).addTo(map);
    else WA.mk.setLatLng([g.lat, g.lon]);
  } catch (e) {}
  const w3p = waW3W(g).then(waRender);
  const pl = await placeOf(g);
  WA.addr = pl.addr;
  WA.pc = pl.pc;
  WA.pcDist = pl.pcDist;
  WA.addrBusy = false;
  waRender();
  await w3p;
  waRender();
}
function waOpen() {
  let ov = $('#waOv');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'waOv';
    ov.className = 'dnov';
    ov.innerHTML = `<div class="card dnsheet" role="dialog" aria-label="Where am I"><div class="dnhead"><h3>Where am I?</h3><button type="button" class="dnx" data-waclose aria-label="Close">×</button></div><p class="note wa-time" style="margin:2px 0 4px"></p><div class="wa-body"></div></div>`;
    document.body.appendChild(ov);
    ov.addEventListener('click', async e => {
      if (e.target === ov || e.target.closest('[data-waclose]')) {
        ov.hidden = true;
        return;
      }
      if (e.target.closest('#waRefresh')) return waLocate();
      if (e.target.closest('#waCopy')) {
        try {
          await navigator.clipboard.writeText(waText());
          e.target.closest('#waCopy').textContent = 'Copied ✓';
        } catch (_) {
          statusMsg('Couldn’t copy; press and hold the text to copy it.', 'err');
        }
        return;
      }
      if (e.target.closest('#waShare')) {
        const t = waText();
        if (navigator.share) {
          try {
            await navigator.share({text: t});
          } catch (_) {}
        } else {
          try {
            await navigator.clipboard.writeText(t);
            e.target.closest('#waShare').textContent = 'Copied ✓';
          } catch (_) {}
        }
        return;
      }
    });
  }
  ov.hidden = false;
  waLocate();
}
$('#whereBtn').addEventListener('click', waOpen);

$('#planSec').addEventListener(
  'change',
  e => {
    if (PLANNING && e.isTrusted && !e.target.closest('#startIn')) cancelPlan();
  },
  true
);
