/* Milestone · export.js: the route as GPX (whole, Day 1 or Day 2), sharing to Komoot and other apps, Follow me.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
const fname = n => n.replace(/\s+/g, '-').replace(/\./g, '_') + '.gpx';
/* The route as GPX. part 1 or 2: just that day of a two-day trip (split where Day 1 ends). */
function gpxData(part) {
  let co = last.coords;
  if (part && last.data && last.data.stay) {
    const want = last.km * stayDay1Frac(last.data);
    let run = 0,
      cut = co.length - 1;
    for (let i = 1; i < co.length; i++) {
      run += hav({lat: co[i - 1][0], lon: co[i - 1][1]}, {lat: co[i][0], lon: co[i][1]});
      if (run >= want) {
        cut = i;
        break;
      }
    }
    co = part === 1 ? co.slice(0, cut + 1) : co.slice(cut);
  }
  const name = `Milestone ${(last.km / KM).toFixed(1)} mi ${last.act}` + (part ? ` day ${part}` : '');
  const pts = co
    .map(
      c =>
        `<trkpt lat="${c[0].toFixed(6)}" lon="${c[1].toFixed(6)}">${c[2] != null ? `<ele>${(+c[2]).toFixed(1)}</ele>` : ''}</trkpt>`
    )
    .join('\n');
  return {
    name,
    x: `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Milestone" xmlns="http://www.topografix.com/GPX/1/1">\n<metadata><name>${esc(name)}</name></metadata>\n${(last.data?.vias || []).map(v => `<wpt lat="${v.lat}" lon="${v.lon}"><name>${esc(v.name)}</name></wpt>\n`).join('')}${(
      last.data?.stopRes || (last.data?.stop ? [last.data.stop] : [])
    )
      .filter(o => o.pick)
      .map(o => `<wpt lat="${o.pick.lat}" lon="${o.pick.lon}"><name>${esc(o.pick.name)}</name></wpt>\n`)
      .join('')}<trk><name>${esc(name)}</name><trkseg>\n${pts}\n</trkseg></trk>\n</gpx>`
  };
}
function gpxFile(part) {
  const {name, x} = gpxData(part);
  return new File([x], fname(name), {type: 'application/gpx+xml'});
}
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function gpx(part) {
  if (!last) return;
  if (standalone && navigator.canShare) {
    try {
      if (navigator.canShare({files: [gpxFile(part)]})) return shareGpx(part);
    } catch (e) {}
  }
  dl(part);
}
function dl(part) {
  const {name, x} = gpxData(part);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([x], {type: 'application/gpx+xml'}));
  a.download = fname(name);
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}
async function shareGpx(part) {
  if (!last) return;
  try {
    await navigator.share({files: [gpxFile(part)], title: 'Milestone route' + (part ? ' · day ' + part : '')});
  } catch (e) {
    if (e.name !== 'AbortError') dl(part);
  }
}
/* Follow me: shows your live position on the route, keeps the screen awake, and updates the trip summary.
   Battery: every fix is recorded, but the screen is only redrawn while it's showing (and not in Pocket mode,
   pocket.js), and the map (whose tiles are the costly part) only moves when you near the edge of the view. The
   "battery" tests in tests/run.js hold it to that. */
let followCentred = false;
function followMove(ll) {
  return !followCentred || !map.getBounds().pad(-0.3).contains(ll);
}
function follow() {
  const b = $('#followBtn');
  if (followId != null) {
    navigator.geolocation.clearWatch(followId);
    followId = null;
    followCentred = false;
    document.body.classList.remove('following');
    pocketFollow(false);
    b.classList.remove('on');
    b.lastChild.textContent = 'Follow me';
    try {
      wakeOff();
    } catch (e) {}
    try {
      renderTrip();
    } catch (e) {}
    return;
  }
  if (!navigator.geolocation) return statusMsg('Location isn’t available in this browser.', 'err');
  b.classList.add('on');
  b.lastChild.textContent = 'Stop';
  document.body.classList.add('following');
  pocketFollow(true);
  try {
    wakeOn();
  } catch (e) {}
  followId = navigator.geolocation.watchPosition(
    p => {
      const ll = [p.coords.latitude, p.coords.longitude];
      recPoint(p); // while you're out: what you actually walk or ride, screen showing or not
      try {
        tripLive(ll);
      } catch (e) {}
      // nothing to draw while the screen is off or in Pocket mode (pocket.js puts you back on the map)
      if (document.hidden || POCKET.on) return;
      if (!youMarker)
        youMarker = L.marker(ll, {
          icon: L.divIcon({className: '', html: '<div class="you"></div>', iconSize: [20, 20], iconAnchor: [10, 10]})
        }).addTo(map);
      else youMarker.setLatLng(ll);
      if (followMove(ll)) {
        map.setView(ll, Math.max(map.getZoom(), 15), {animate: false});
        followCentred = true;
      }
    },
    e => {
      statusMsg('Couldn’t get your location: ' + e.message, 'err');
      b.classList.remove('on');
      b.lastChild.textContent = 'Follow me';
      followId = null;
      document.body.classList.remove('following');
      pocketFollow(false);
    },
    {enableHighAccuracy: true, maximumAge: 5000}
  );
}
