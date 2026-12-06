/* Milestone · weather.js: rain radar layer, wind along the route, and where you'd be at sunset.
   Kept quiet on purpose: each piece only shows up when it has something useful to say. */
'use strict';

const wxTime = t => new Date(t).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'});
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
  compass8 = d => COMPASS[Math.round((((d % 360) + 360) % 360) / 45) % 8];
function bearing(a, b) {
  const f1 = rad(a[0]),
    f2 = rad(b[0]),
    dl = rad(b[1] - a[1]);
  return (
    (deg(
      Math.atan2(Math.sin(dl) * Math.cos(f2), Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl))
    ) +
      360) %
    360
  );
}

/* ---------- rain radar (RainViewer: past 2 hours in 10-minute steps; free for personal use) ---------- */
const RADAR = {group: L.layerGroup(), frames: [], layers: [], i: 0, timer: null, refresh: null, ctl: null, host: ''};
const RadarCtl = L.Control.extend({
  options: {position: 'bottomright'},
  onAdd() {
    const b = L.DomUtil.create('button', 'radarCtl');
    b.type = 'button';
    b.setAttribute('aria-label', 'Play the last 2 hours of rain');
    L.DomEvent.disableClickPropagation(b);
    b.addEventListener('click', radarToggle);
    return b;
  }
});
function radarLabel() {
  const b = RADAR.ctl && RADAR.ctl.getContainer();
  if (!b) return;
  const f = RADAR.frames[RADAR.i],
    latest = RADAR.i === RADAR.frames.length - 1;
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${RADAR.timer ? '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>' : '<path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/>'}</svg>${f ? (latest ? 'Rain now' : 'Rain ' + wxTime(f.time * 1000)) : 'Rain…'}`;
}
function radarShow(i) {
  RADAR.layers.forEach((l, k) => l.setOpacity(k === i ? 0.5 : 0));
  RADAR.i = i;
  radarLabel();
}
/* Loads the latest rain radar frames from RainViewer. */
async function radarLoad() {
  let j;
  try {
    j = await getJSON('https://api.rainviewer.com/public/weather-maps.json', {}, 10000);
  } catch (e) {
    statusMsg('Rain radar isn’t available right now.');
    return;
  }
  if (!map.hasLayer(RADAR.group)) return;
  const frames = ((j.radar && j.radar.past) || []).concat((j.radar && j.radar.nowcast) || []);
  if (!frames.length) {
    statusMsg('Rain radar isn’t available right now.');
    return;
  }
  RADAR.group.clearLayers();
  RADAR.frames = frames.slice(-13);
  RADAR.host = j.host || 'https://tilecache.rainviewer.com';
  // the free radar stops at zoom 7, so Leaflet scales those tiles up when you zoom in
  RADAR.layers = RADAR.frames.map(f =>
    L.tileLayer(`${RADAR.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`, {
      opacity: 0,
      maxNativeZoom: 7,
      maxZoom: 19,
      zIndex: 350,
      attribution: 'Rain: <a href="https://www.rainviewer.com" target="_blank" rel="noopener">RainViewer</a>'
    }).addTo(RADAR.group)
  );
  radarShow(RADAR.frames.length - 1);
}
function radarToggle() {
  if (RADAR.timer) {
    radarStop();
    return;
  }
  if (RADAR.frames.length < 2) return;
  let i = 0,
    pause = 0;
  radarShow(0);
  // battery: paused while the screen is hidden (the visibilitychange listener below radarStop)
  RADAR.timer = setInterval(() => {
    if (i === RADAR.frames.length - 1) {
      if (++pause < 3) return;
      pause = 0;
      i = 0;
    } else i++;
    radarShow(i);
  }, 500);
  radarLabel();
}
/* The radar loop is paused while the screen is hidden and picks up again when you come back. */
document.addEventListener('visibilitychange', () => {
  if (document.hidden && RADAR.timer) {
    radarStop();
    RADAR.resume = true;
  } else if (!document.hidden && RADAR.resume) {
    RADAR.resume = false;
    radarToggle();
  }
});
function radarStop() {
  clearInterval(RADAR.timer);
  RADAR.timer = null;
  if (RADAR.frames.length) radarShow(RADAR.frames.length - 1);
}
layersCtl.addOverlay(RADAR.group, 'Rain radar');
map.on('overlayadd', e => {
  if (e.layer !== RADAR.group) return;
  try {
    localStorage.setItem('milestone-radar', '1');
  } catch (x) {}
  if (!RADAR.ctl) RADAR.ctl = new RadarCtl();
  RADAR.ctl.addTo(map);
  toTools(RADAR.ctl.getContainer());
  radarLabel();
  radarLoad();
  clearInterval(RADAR.refresh);
  RADAR.refresh = setInterval(() => {
    if (!RADAR.timer && document.visibilityState === 'visible') radarLoad();
  }, 10 * 60e3);
});
map.on('overlayremove', e => {
  if (e.layer !== RADAR.group) return;
  try {
    localStorage.removeItem('milestone-radar');
  } catch (x) {}
  radarStop();
  clearInterval(RADAR.refresh);
  RADAR.group.clearLayers();
  RADAR.frames = [];
  RADAR.layers = [];
  if (RADAR.ctl) RADAR.ctl.remove();
});
try {
  if (localStorage.getItem('milestone-radar'))
    (map.addLayer(RADAR.group), map.fire('overlayadd', {layer: RADAR.group}));
} catch (e) {}

/* ---------- wind along the route ----------
   Works out the headwind (+) or tailwind (−) on each stretch at the time you'd ride or walk it,
   then compares the first half with the second. Says nothing if the wind is light or mostly across. */
function windAlong(coords, j, from, hours) {
  const h = j.hourly;
  if (!h.wind_direction_10m || coords.length < 2) return null;
  const t = h.time.map(Date.parse),
    at = ms => {
      let k = 0;
      for (let i = 0; i < t.length; i++) if (Math.abs(t[i] - ms) < Math.abs(t[k] - ms)) k = i;
      return k;
    };
  const seg = [];
  let tot = 0;
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1],
      b = coords[i],
      len = hav({lat: a[0], lon: a[1]}, {lat: b[0], lon: b[1]});
    if (len < 0.005) continue;
    seg.push({len, brg: bearing(a, b), at: tot + len / 2});
    tot += len;
  }
  if (!tot) return null;
  let h1 = 0,
    l1 = 0,
    h2 = 0,
    l2 = 0,
    ws = 0,
    wsin = 0,
    wcos = 0;
  for (const s of seg) {
    const k = at(from + (s.at / tot) * hours * 3600e3),
      sp = h.wind_speed_10m[k] || 0,
      dir = h.wind_direction_10m[k] || 0;
    const head = sp * Math.cos(rad(s.brg - dir));
    if (s.at < tot / 2) {
      h1 += head * s.len;
      l1 += s.len;
    } else {
      h2 += head * s.len;
      l2 += s.len;
    }
    ws += sp * s.len;
    wsin += Math.sin(rad(dir)) * s.len;
    wcos += Math.cos(rad(dir)) * s.len;
  }
  return {
    first: l1 ? h1 / l1 : 0,
    second: l2 ? h2 / l2 : 0,
    all: (h1 + h2) / tot,
    speed: ws / tot,
    from: (deg(Math.atan2(wsin, wcos)) + 360) % 360
  };
}
/* Wind along the route: in your face, behind you or across, for the hours you'd be out. */
function windHtml(d, j, from, hours) {
  if (!last || last.data !== d) return '';
  const w = windAlong(last.coords, j, from, hours);
  if (!w) return '';
  const walk = d.act === 'hike';
  if (w.speed < (walk ? 15 : 9)) return '';
  const lead = `Wind from the ${compass8(w.from)}, about ${Math.round(w.speed)} mph`,
    gap = Math.max(3, w.speed * 0.25);
  let msg = '',
    btn = '';
  if (tripOneWay(d)) {
    if (w.all >= gap) msg = `${lead}: mostly in your face`;
    else if (w.all <= -gap) msg = `${lead}: mostly behind you`;
  } else if (w.second - w.first >= gap) {
    msg = `${lead}: behind you going out, in your face ${walk ? 'on the way back' : 'coming home'}`;
    // turning a loop round doesn't change which half is into the wind; heading out into the wind does
    const into = (Math.round(w.from / 90) % 4) * 90;
    if (val('dir') !== String(into))
      btn = `<button type="button" class="pill" id="windRev" data-dir="${into}">${ic('shuffle')}Plan one heading ${COMPASS[into / 45]} first</button>`;
  } else if (w.first - w.second >= gap)
    msg = `${lead}: in your face going out, behind you ${walk ? 'on the way back' : 'coming home'}${d.trip === 'round' ? '. Good way round' : ''}`;
  return msg ? `<div class="windnote"><p>💨 ${esc(msg)}.</p>${btn}</div>` : '';
}
document.addEventListener('click', e => {
  const b = e.target.closest('#windRev');
  if (!b || !last) return;
  setRadio('dir', b.dataset.dir);
  try {
    summary();
    save();
  } catch (x) {}
  plan({again: true});
});

/* ---------- where you'd be at sunset ----------
   Only when the trip runs past sunset: a small marker on the route, with the latest time to set off. */
function sunsetMark(w, from, hours) {
  if (!w || !w.sunset || !last || !last.coords) return;
  const finish = from + hours * 3600e3;
  if (!(w.sunset > from && w.sunset < finish)) return;
  const c = last.coords,
    f = (w.sunset - from) / (finish - from),
    dist = [0];
  for (let i = 1; i < c.length; i++)
    dist.push(dist[i - 1] + hav({lat: c[i - 1][0], lon: c[i - 1][1]}, {lat: c[i][0], lon: c[i][1]}));
  const tot = dist[dist.length - 1],
    goal = f * tot;
  let i = 1;
  while (i < c.length - 1 && dist[i] < goal) i++;
  const seg = dist[i] - dist[i - 1] || 1,
    u = (goal - dist[i - 1]) / seg,
    p = [c[i - 1][0] + (c[i][0] - c[i - 1][0]) * u, c[i - 1][1] + (c[i][1] - c[i - 1][1]) * u];
  const latest = Math.floor((w.sunset - hours * 3600e3) / 300e3) * 300e3,
    left = (tot - goal) / KM;
  const icon = L.divIcon({
    className: '',
    html: '<div class="sunpin">🌅</div>',
    iconSize: [30, 30],
    iconAnchor: [15, 15]
  });
  L.marker(p, {icon, title: 'Sunset', zIndexOffset: -100})
    .addTo(routeLayer)
    .bindPopup(
      `<div class="poipop"><b>Sunset ${wxTime(w.sunset)}</b><div class="ppsub">You’d be about here, ${left.toFixed(1)} mi from the end.</div>` +
        (latest > Date.now() + 5 * 60e3
          ? kvRows([['Set off by', `<b>${wxTime(latest)}</b> to finish in daylight`]])
          : '') +
        '</div>'
    );
}
