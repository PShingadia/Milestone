/* Fake answers for every outside service, so the tests run offline and give the same result every time.
   Routes are straight-ish lines between the requested points; places are generated near the area asked about. */
'use strict';
const path = require('path');

const line = (pts, n = 60) => {
  const out = [];
  for (let s = 0; s < pts.length - 1; s++) {
    const [a, b] = [pts[s], pts[s + 1]];
    for (let i = 0; i < n; i++) {
      const t = i / n;
      out.push([a[0] + (b[0] - a[0]) * t + Math.sin(t * 9) * 0.002, a[1] + (b[1] - a[1]) * t, 80 + (i % 7)]);
    }
  }
  out.push([...pts[pts.length - 1], 80]);
  return out;
};
/* A stand-in for a real path network (opts.grid): paths run along a grid about 850 m apart (countryside spacing). A point off the grid is
   reached up a dead end from the nearest path, and walked back down the same way, as the real router does for a
   turning point in a field. Used to test that round routes avoid those branches. Points are [lon, lat]. */
const GX = 0.012,
  GY = 0.008;
function gridRoute(pts) {
  const out = [],
    add = p => {
      const q = out[out.length - 1];
      if (!q || q[0] !== p[0] || q[1] !== p[1]) out.push(p);
    };
  // the nearest point on a path, and the junction beside it in the direction of the next point
  const snap = p => {
    const lx = Math.round(p[0] / GX) * GX,
      ly = Math.round(p[1] / GY) * GY;
    return Math.abs(p[0] - lx) * 69 < Math.abs(p[1] - ly) * 111 ? [lx, p[1]] : [p[0], ly];
  };
  const junction = (s, toward) => {
    const onX = Math.abs(s[0] / GX - Math.round(s[0] / GX)) < 1e-9;
    return onX
      ? [s[0], (toward[1] > s[1] ? Math.ceil : Math.floor)(s[1] / GY - 1e-9) * GY]
      : [(toward[0] > s[0] ? Math.ceil : Math.floor)(s[0] / GX - 1e-9) * GX, s[1]];
  };
  // a straight piece, one point every ~20 m
  const run = (a, b) => {
    const n = Math.max(1, Math.round(Math.hypot((b[0] - a[0]) * 69, (b[1] - a[1]) * 111) / 0.02));
    for (let i = 0; i <= n; i++) add([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
  };
  for (let k = 0; k < pts.length - 1; k++) {
    const A = pts[k],
      B = pts[k + 1],
      sA = snap(A),
      sB = snap(B),
      jA = junction(sA, B),
      jB = junction(sB, A);
    run(A, sA);
    run(sA, jA);
    run(jA, [jB[0], jA[1]]);
    run([jB[0], jA[1]], jB);
    run(jB, sB);
    run(sB, B);
  }
  return out.map(p => [p[0], p[1], 80]);
}
const lengthKm = c => {
  let d = 0;
  for (let i = 1; i < c.length; i++) d += Math.hypot((c[i][0] - c[i - 1][0]) * 69, (c[i][1] - c[i - 1][1]) * 111);
  return d;
};

/* Weather for five days from the test clock, gently varying. */
function weather(now) {
  const t0 = new Date(now);
  const time = [],
    temp = [];
  for (let i = -48; i < 24 * 5; i++) {
    time.push(new Date(+t0 + i * 3600e3).toISOString().slice(0, 16));
    temp.push(Math.round(8 + Math.sin(i / 4) * 3));
  }
  const days = [...new Set(time.map(x => x.slice(0, 10)))],
    all = v => temp.map(() => v),
    each = v => days.map(() => v);
  return {
    current: {
      temperature_2m: 9,
      apparent_temperature: 7,
      weather_code: 3,
      wind_speed_10m: 10,
      wind_gusts_10m: 20,
      precipitation: 0
    },
    hourly: {
      time,
      temperature_2m: temp,
      apparent_temperature: temp.map(x => x - 2),
      precipitation_probability: all(30),
      precipitation: all(0),
      wind_speed_10m: all(12),
      wind_direction_10m: all(220),
      wind_gusts_10m: all(20),
      weather_code: all(3),
      uv_index: all(1),
      is_day: all(1)
    },
    daily: {
      time: days,
      sunset: days.map(d => d + 'T15:58'),
      sunrise: days.map(d => d + 'T07:45'),
      weather_code: each(3),
      temperature_2m_max: each(11),
      temperature_2m_min: each(5),
      precipitation_probability_max: each(40),
      precipitation_sum: each(1),
      wind_speed_10m_max: each(15)
    }
  };
}

/* Map data searches (Overpass): places to stay, bus stops, pubs and cafés. Anything else: nothing found. */
function overpass(q) {
  const around = [...q.matchAll(/around:(\d+),([\d.-]+),([\d.-]+)/g)].map(x => [+x[2], +x[3]]);
  if (q.includes('tourism')) {
    const el = around
      .filter((_, i) => i % 3 === 0)
      .slice(0, 6)
      .map(([la, lo], i) => ({
        type: 'node',
        id: 100 + i,
        lat: la + 0.004,
        lon: lo + 0.003,
        tags: {
          tourism: i % 2 ? 'guest_house' : 'hotel',
          name: 'Stay ' + i,
          phone: '01234 567890',
          'addr:village': 'Ashford'
        }
      }));
    if (around[0])
      el.unshift({
        type: 'node',
        id: 99,
        lat: around[0][0] - 0.002,
        lon: around[0][1],
        tags: {amenity: 'pub', name: 'Fox Inn', rooms: '4'}
      });
    return {elements: el};
  }
  if (q.includes('bus_stop')) {
    if (q.includes('rel.a.b')) return {elements: [{type: 'relation', id: 7}]};
    const c = around[0] || [51.3, -0.7];
    return {
      elements: [
        {type: 'node', id: 1, lat: c[0] + 0.001, lon: c[1], tags: {name: 'High St', 'naptan:AtcoCode': '0360G1'}},
        {type: 'relation', id: 7, tags: {ref: 'X5', to: 'Farnborough'}, members: [{type: 'node', ref: 1}]}
      ]
    };
  }
  const bb = q.match(/\(([\d.-]+),([\d.-]+),([\d.-]+),([\d.-]+)\)/);
  if (/cafe|pub/.test(q) && bb) {
    const [s, w, n, e] = bb.slice(1).map(Number);
    return {
      elements: [0, 1, 2, 3].map(i => ({
        type: 'node',
        id: 200 + i,
        lat: s + (n - s) * (0.2 + i * 0.2),
        lon: w + (e - w) * (0.2 + i * 0.2),
        tags: {amenity: i % 2 ? 'pub' : 'cafe', name: 'Place ' + i, opening_hours: 'Mo-Su 08:00-23:00'}
      }))
    };
  }
  return {elements: []};
}

/* Start search suggestions (Photon). */
const photonSearch = {
  features: [
    {
      geometry: {coordinates: [0.009, 50.873]},
      properties: {
        name: 'Lewes',
        county: 'East Sussex',
        osm_key: 'place',
        osm_value: 'town',
        country: 'United Kingdom',
        countrycode: 'GB'
      }
    },
    {
      // the same town again (its boundary, with a postcode), as the real map often returns: shown once
      geometry: {coordinates: [0.012, 50.876]},
      properties: {
        name: 'Lewes',
        county: 'East Sussex',
        postcode: 'BN7 1AA',
        osm_key: 'boundary',
        osm_value: 'administrative',
        country: 'United Kingdom',
        countrycode: 'GB'
      }
    },
    {
      geometry: {coordinates: [-0.006, 50.86]},
      properties: {
        name: 'Lewes Road',
        city: 'Brighton',
        osm_key: 'highway',
        osm_value: 'residential',
        country: 'United Kingdom',
        countrycode: 'GB'
      }
    }
  ]
};

/* Wires the fakes into a Playwright page. opts.grid: routes follow a grid of paths with dead ends (gridRoute).
   opts.overpassBusy: map data refuses places-to-stay searches;
   opts.overpassSlow: every map data search takes this many ms (a struggling server). */
async function useFakes(page, now, opts = {}) {
  await page.route('**/*', async r => {
    const u = r.request().url();
    if (u.startsWith('file:')) return r.continue();
    if (u.includes('leaflet') && u.endsWith('.js')) return r.fulfill({path: path.join(__dirname, 'leaflet-stub.js')});
    if (u.includes('brouter.de')) {
      const ll = new URL(u).searchParams
        .get('lonlats')
        .split('|')
        .map(x => x.split(',').map(Number));
      const c = opts.grid ? gridRoute(ll) : line(ll);
      return r.fulfill({
        json: {
          features: [
            {
              geometry: {coordinates: c},
              properties: {
                'track-length': String(Math.round(lengthKm(c) * 1000)),
                'filtered ascend': '120',
                messages: []
              }
            }
          ]
        }
      });
    }
    if (u.includes('interpreter')) {
      const q = decodeURIComponent(r.request().postData() || new URL(u).searchParams.get('data') || '');
      if (opts.overpassBusy && q.includes('tourism')) return r.fulfill({status: 429, body: 'busy'});
      if (opts.overpassSlow) await new Promise(w => setTimeout(w, opts.overpassSlow));
      return r.fulfill({json: overpass(q)});
    }
    if (u.includes('open-meteo')) return r.fulfill({json: weather(now)});
    if (u.includes('photon') && u.includes('tourism')) {
      if (opts.photonEmpty) return r.fulfill({json: {features: []}});
      const bb = new URL(u).searchParams.get('bbox').split(',').map(Number);
      return r.fulfill({
        json: {
          features: [
            {
              geometry: {coordinates: [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2]},
              properties: {name: 'Backup stay', osm_value: 'hotel'}
            }
          ]
        }
      });
    }
    if (u.includes('photon')) return r.fulfill({json: photonSearch});
    // naming the town at a point (a start from My location)
    if (u.includes('nominatim') && u.includes('/reverse')) return r.fulfill({json: {address: {town: 'Farnborough'}}});
    return r.fulfill({json: {}});
  });
}

module.exports = {useFakes};
