/* Milestone · core.js: Map, geography helpers, network (routing, Overpass, Photon) and route planners.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
const $ = s => document.querySelector(s);
const val = n => document.querySelector(`input[name=${n}]:checked`).value;
const esc = s =>
  String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
const ic = n => `<svg class="ic"><use href="#i-${n}"/></svg>`;
/* how each activity moves: average speed in km/h, and metres of climbing that add an hour (Naismith-style) */
const SPEED = {hike: 4.8, road: 24, trail: 14},
  CLIMB = {hike: 600, road: 1000, trail: 700},
  ACT_NAME = {hike: 'Hike', road: 'Road bike', trail: 'Trail bike'};
/* trip shapes: does the route end back where it started, or somewhere else? */
const tripLoops = d => d.trip === 'round' || (d.trip === 'to' && !!d.back);
const tripOneWay = d => d.trip === 'full' || (d.trip === 'to' && !d.back);
/* moving time in hours for a planned route (half way & back stores one way, so it's doubled) */
const estHours = d => {
  const x = d.trip === 'half' ? 2 : 1;
  return (d.km * x) / SPEED[d.act] + (d.asc == null ? 0 : d.asc * x) / CLIMB[d.act];
};
/* tidy labelled rows (Phone / Website / Reviews …) used on cards and map popups */
const kvRows = rows => {
  const r = rows.filter(x => x && x[1]);
  return r.length
    ? `<div class="kv">${r.map(([l, v]) => `<div class="kvrow"><span>${l}</span><div>${v}</div></div>`).join('')}</div>`
    : '';
};
const kvA = (href, txt, tel) => `<a href="${href}"${tel ? '' : ' target="_blank" rel="noopener"'}>${txt}</a>`;
const hostOf = u => {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch (e) {
    return 'Website';
  }
};
const cta = (inner, attrs) =>
  `<${attrs.startsWith('href') ? 'a' : 'button type="button"'} class="cta" ${attrs}>${inner}</${attrs.startsWith('href') ? 'a' : 'button'}>`;
const KM = 1.609344,
  R = 6371,
  rad = d => (d * Math.PI) / 180,
  deg = r => (r * 180) / Math.PI;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
let start = null,
  last = null,
  followId = null,
  youMarker = null;
const profOK = {};

/* ---------- map ---------- */
const map = L.map('map', {zoomControl: false}).setView([54.4, -2.9], 6);
const zoomCtl = L.control.zoom({position: 'bottomright'}).addTo(map);
const WhereCtl = L.Control.extend({
  options: {position: 'bottomright'},
  onAdd() {
    const b = L.DomUtil.create('button', 'leaflet-bar whereCtl');
    b.type = 'button';
    b.id = 'whereBtn';
    b.title = 'Where am I? (address, postcode, grid reference for 999 or a taxi)';
    b.setAttribute('aria-label', 'Where am I?');
    b.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s7-6.2 7-12a7 7 0 10-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.6"/></svg>';
    L.DomEvent.disableClickPropagation(b);
    return b;
  }
});
const base = {
  Dark: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    className: 'dark-tiles',
    attribution: '&copy; OpenStreetMap contributors'
  }),
  Standard: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors'
  }),
  'Hills (topo)': L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
    maxZoom: 17,
    attribution: '&copy; OpenStreetMap, SRTM | OpenTopoMap'
  }),
  Cycling: L.tileLayer('https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap | CyclOSM'
  })
};
base['Dark'].addTo(map);
const layersCtl = L.control.layers(base, null, {position: 'bottomright'}).addTo(map);
const routeLayer = L.layerGroup().addTo(map);
/* map tools live in one panel that slides away, so the map itself stays clean */
map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
/* map credits fold into a small ⓘ; tap it to read them (they close again after a few seconds) */
(() => {
  const ac = map.attributionControl.getContainer();
  let t = null;
  L.DomEvent.disableClickPropagation(ac);
  ac.setAttribute('role', 'button');
  ac.setAttribute('aria-label', 'Map credits');
  ac.tabIndex = 0;
  ac.addEventListener('click', e => {
    if (!ac.classList.contains('open')) {
      e.preventDefault();
      ac.classList.add('open');
      clearTimeout(t);
      t = setTimeout(() => ac.classList.remove('open'), 6000);
    } else if (!e.target.closest('a')) ac.classList.remove('open');
  });
})();
/* Puts a map control into the row of map buttons (before the zoom buttons). */
function toTools(el) {
  const r = $('#mRow');
  if (!r || !el) return;
  r.insertBefore(el, r.querySelector('.leaflet-control-zoom'));
}
/* Opens or closes the map tools panel (layers, radar and so on). */
function mapTools(open) {
  const p = $('#mPanel'),
    b = $('#mToggle');
  if (!p) return;
  p.classList.toggle('shut', !open);
  b.classList.toggle('on', open);
  b.setAttribute('aria-expanded', String(open));
  if (!open && document.activeElement && p.contains(document.activeElement)) document.activeElement.blur();
}
(() => {
  const r = $('#mRow');
  r.appendChild(new WhereCtl().addTo(map).getContainer());
  const lw = document.createElement('div');
  lw.className = 'lwrap';
  lw.appendChild(layersCtl.getContainer());
  r.appendChild(lw);
  r.appendChild(zoomCtl.getContainer());
})();
$('#mToggle').addEventListener('click', () => mapTools($('#mPanel').classList.contains('shut')));
map.on('click dragstart', () => {
  if (start) mapTools(false);
});
let startMarker = null;
const pin = (c, inner = '') =>
  L.divIcon({
    className: '',
    html: `<div style="width:30px;height:30px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${c};border:3px solid #0c0e10;box-shadow:0 2px 6px #0006;display:grid;place-items:center"><div style="transform:rotate(45deg);color:#111;font:800 13px Inter">${inner}</div></div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 30],
    popupAnchor: [0, -28]
  });
/* Stops on the map, the Stops list and Your trip share one key: P pub (purple), C café (blue), H a place to stay
   (gold); anything else is a lime star. Change the colours here (and .sk in app.css). */
const STOPKEY = {pub: ['P', '#c08cff', 'Pub'], cafe: ['C', '#4cc3ff', 'Café'], stay: ['H', '#ffd166', 'Place to stay']};
const stopKind = v => (v.night || v.stay === true ? 'stay' : STOPKEY[v.type] ? v.type : '');
const stopPin = k => (STOPKEY[k] ? pin(STOPKEY[k][1], STOPKEY[k][0]) : pin('#c6f432', '★'));
/* the small round badge for lists */
const stopDot = k => `<span class="sk ${k}">${STOPKEY[k] ? STOPKEY[k][0] : '★'}</span>`;
/* The town or village at a point (OpenStreetMap), for a start that has no name of its own: My location, or a pin
   dropped on the map. One lookup per ~100 m, remembered; '' if it can't be found. */
const PLACE_NAMES = {};
async function placeName(p) {
  const k = p.lat.toFixed(3) + ',' + p.lon.toFixed(3);
  if (k in PLACE_NAMES) return PLACE_NAMES[k];
  try {
    const j = await getJSON(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&addressdetails=1&lat=${p.lat.toFixed(5)}&lon=${p.lon.toFixed(5)}`,
      {},
      8000
    );
    const a = (j && j.address) || {};
    return (PLACE_NAMES[k] = a.village || a.town || a.city || a.hamlet || a.suburb || '');
  } catch (e) {
    return '';
  }
}
/* Sets the start point: moves the pink S marker, fills the search box and refreshes the weather card.
   start.name is what the start is called in headings: the place searched for, or else the town it's in. */
function setStart(p, label) {
  start = {lat: p.lat, lon: p.lon};
  if (label) $('#startIn').value = label;
  const typed = ($('#startIn').value || '').split(',')[0];
  if (typed && !/my location|pinned/i.test(typed)) start.name = typed;
  else {
    const me = start;
    placeName(p).then(n => {
      if (!n || start !== me) return; // a newer start has been chosen meanwhile
      me.name = n;
      try {
        renderWeatherCard();
        summary();
      } catch (e) {}
    });
  }
  if (startMarker) startMarker.setLatLng([p.lat, p.lon]);
  else startMarker = L.marker([p.lat, p.lon], {icon: pin('#ff5d8f', 'S'), title: 'Start'}).addTo(map);
  if (!last) map.setView([p.lat, p.lon], 12);
  save();
  setTimeout(() => {
    try {
      renderWeatherCard();
    } catch (e) {}
    try {
      searchMini();
    } catch (e) {}
    try {
      summary(); // e.g. To a place's rough distance, now there's a start
    } catch (e) {}
  }, 0);
}
const inUK = p => p.lat > 49.8 && p.lat < 60.95 && p.lon > -8.7 && p.lon < 1.85;
map.on('click', e => {
  const p = {lat: e.latlng.lat, lon: e.latlng.lng},
    el = document.createElement('div');
  el.innerHTML = inUK(p)
    ? `<p style="margin:0 0 10px;font-weight:600">${start ? 'Start or go here?' : 'Start from here?'}</p><div class="pills"><button type="button" class="pill hot" data-mp="start">${ic('nav')}Set as start</button>${start ? `<button type="button" class="pill" data-mp="go">${ic('flag')}Go here</button>` : ''}</div>`
    : '<p style="margin:0;font-weight:600">Milestone only plans routes in the UK.</p>';
  el.querySelectorAll('[data-mp]').forEach(b =>
    b.addEventListener('click', () => {
      map.closePopup();
      if (b.dataset.mp === 'go') {
        setDest({lat: p.lat, lon: p.lon, name: 'Pinned on map'});
        setRadio('trip', 'to');
        syncUI();
        statusMsg('Destination set. Tap Plan my route.');
        return;
      }
      const prev = start && {...start};
      setStart(p, 'Pinned on map');
      const reset = startMoved(prev);
      $('#clrBtn').hidden = false;
      statusMsg(startSaid(reset));
    })
  );
  L.popup().setLatLng(e.latlng).setContent(el).openOn(map);
});

/* ---------- geo ---------- */
function dest(p, brg, km) {
  const d = km / R,
    t = rad(brg),
    f1 = rad(p.lat),
    l1 = rad(p.lon);
  const f2 = Math.asin(Math.sin(f1) * Math.cos(d) + Math.cos(f1) * Math.sin(d) * Math.cos(t));
  const l2 = l1 + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(f1), Math.cos(d) - Math.sin(f1) * Math.sin(f2));
  return {lat: deg(f2), lon: deg(l2)};
}
function hav(a, b) {
  const df = rad(b.lat - a.lat),
    dl = rad(b.lon - a.lon);
  const h = Math.sin(df / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function brgTo(a, b) {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat)),
    x =
      Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) -
      Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}
const angDiff = (a, b) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

/* ---------- network ---------- */
async function getJSON(url, opt = {}, ms = 25000) {
  const c = new AbortController(),
    t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(url, {...opt, signal: c.signal});
    if (!r.ok) throw new Error((await r.text()).slice(0, 160) || 'HTTP ' + r.status);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}
let PLANGEN = 0,
  PLANNING = 0,
  STALE = 0;
/* Shows a message in the status bar. kind: 'busy' (spinner, stays up), 'err' (red, 9 s) or nothing (5 s). */
/* The line of news under the map. undo: a function for an Undo button (after a delete); the line then stays 8 s. */
function statusMsg(m, kind, undo) {
  clearTimeout(statusMsg.t);
  if (kind === 'busy' && !PLANNING && Date.now() < STALE) return;
  const s = $('#status');
  s.classList.remove('fade');
  if (!m) {
    s.innerHTML = '';
    return;
  }
  dockShow();
  s.className = 'status' + (kind === 'err' ? ' err' : '');
  s.innerHTML = (kind === 'busy' ? '<span class="spin"></span>' : '') + '<span></span>';
  s.lastChild.textContent = m;
  if (undo) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pill undo';
    b.textContent = 'Undo';
    b.onclick = () => {
      clearTimeout(statusMsg.t);
      s.innerHTML = '';
      undo();
    };
    s.appendChild(b);
  }
  if (kind !== 'busy') {
    const keep = undo ? 8000 : kind === 'err' ? 9000 : 5000;
    statusMsg.t = setTimeout(() => {
      s.classList.add('fade');
      statusMsg.t = setTimeout(() => {
        s.innerHTML = '';
        s.classList.remove('fade');
      }, 450);
    }, keep);
  }
}
const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter'
];
/* the map data servers turn away too many searches at once from one phone, so run at most two at a time */
/* At most three at a time. Searches you are waiting on (pubs, places to stay) go to the front of the queue;
   background ones (buses, taxis, towns to finish in) wait behind them. */
const OPQ = {n: 0, q: [], max: 3};
const opSlot = first =>
    new Promise(r => {
      if (OPQ.n < OPQ.max) {
        OPQ.n++;
        r();
      } else if (first) OPQ.q.unshift(r);
      else OPQ.q.push(r);
    }),
  opFree = () => {
    const n = OPQ.q.shift();
    if (n) n();
    else OPQ.n--;
  };
async function overpassRace(q, secs = 15, first = false) {
  await opSlot(first);
  try {
    return await overpassRun(q, secs);
  } finally {
    opFree();
  }
}
async function overpassRun(q, secs) {
  const body = 'data=' + encodeURIComponent(`[out:json][timeout:${secs}];` + q),
    opt = {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body};
  const urls = OVERPASS.concat(['https://maps.mail.ru/osm/tools/overpass/api/interpreter']);
  return await new Promise((ok, no) => {
    let left = urls.length;
    urls.forEach(u =>
      getJSON(u, opt, secs * 1000 + 2000).then(
        j => {
          if (j && Array.isArray(j.elements)) ok(j);
          else if (--left === 0) no(new Error('busy'));
        },
        () => {
          if (--left === 0) no(new Error('busy'));
        }
      )
    );
  });
}
// Backup source when every Overpass server is busy: Photon (same OSM data, no opening hours)
async function photonPlaces(kinds, bb) {
  const out = [];
  await Promise.all(
    kinds.map(k =>
      getJSON(
        `https://photon.komoot.io/api/?q=${k === 'pub' ? 'pub' : 'cafe'}&osm_tag=amenity:${k}&limit=50&bbox=${bb.w.toFixed(4)},${bb.s.toFixed(4)},${bb.e.toFixed(4)},${bb.n.toFixed(4)}`,
        {},
        10000
      )
        .then(j =>
          (j.features || []).forEach(f => {
            const pr = f.properties || {},
              c = f.geometry && f.geometry.coordinates;
            if (!c || !pr.name) return;
            out.push({
              lat: c[1],
              lon: c[0],
              tags: {
                name: pr.name,
                amenity: k,
                'addr:street': pr.street || '',
                'addr:housenumber': pr.housenumber || '',
                'addr:city': pr.city || '',
                'addr:postcode': pr.postcode || ''
              }
            });
          })
        )
        .catch(() => {})
    )
  );
  return {elements: out, fromPhoton: true};
}
/* the older one-server-at-a-time search, used by the planned café/pub stops; same two-at-a-time limit */
async function overpass(q, secs = 12) {
  await opSlot();
  try {
    return await overpassSeq(q, secs);
  } finally {
    opFree();
  }
}
async function overpassSeq(q, secs) {
  const data = encodeURIComponent(`[out:json][timeout:${secs}];` + q);
  let err;
  for (const u of OVERPASS) {
    try {
      return await getJSON(u + '?data=' + data, {}, secs * 1000 + 3000);
    } catch (e) {
      err = e;
    }
  }
  throw err;
}
const pt = e => ({lat: e.lat ?? e.center?.lat, lon: e.lon ?? e.center?.lon, tags: e.tags || {}});
const STATIONS =
  "Abbey Wood|51.4907|0.1203|ABW;Aber|51.5749|-3.2298|ABE;Abercynon|51.6426|-3.3295|ACY;Aberdare|51.7138|-3.4395|ABA;Aberdeen|57.1426|-2.0976|ABD;Aberdour|56.0546|-3.3006|AUR;Aberdovey|52.5443|-4.0563|AVY;Abererch|52.8986|-4.3742|ABH;Abergavenny|51.8174|-3.0090|AGV;Abergele & Pensarn|53.2946|-3.5827|AGL;Aberystwyth|52.4140|-4.0819|AYW;Accrington|53.7532|-2.3700|ACR;Achanalt|57.6099|-4.9142|AAT;Achnasheen|57.5792|-5.0724|ACN;Achnashellach|57.4820|-5.3333|ACH;Acklington|55.3071|-1.6518|ACK;Acle|52.6346|1.5440|ACL;Acocks Green|52.4493|-1.8190|ACG;Acton Bridge|53.2660|-2.6027|ACB;Acton Central|51.5087|-0.2628|ACC;Acton Main Line|51.5169|-0.2676|AML;Adderley Park|52.4831|-1.8554|ADD;Addiewell|55.8434|-3.6065|ADW;Addlestone|51.3731|-0.4845|ASN;Adisham|51.2414|1.1993|ADM;Adlington (Cheshire)|53.3195|-2.1336|ADC;Adlington (Lancashire)|53.6129|-2.6031|ADL;Adwick|53.5719|-1.1799|AWK;Aigburth|53.3646|-2.9270|AIG;Ainsdale|53.6018|-3.0427|ANS;Aintree|53.4740|-2.9567|AIN;Airbles|55.7821|-3.9947|AIR;Airdrie|55.8640|-3.9830|ADR;Albany Park|51.4354|0.1260|AYP;Albrighton|52.6379|-2.2689|ALB;Alderley Edge|53.3038|-2.2368|ALD;Aldermaston|51.4020|-1.1370|AMT;Aldershot|51.2463|-0.7599|AHT;Aldrington|50.8366|-0.1822|AGT;Alexandra Palace|51.5982|-0.1201|AAP;Alexandra Parade|55.8636|-4.2107|AXP;Alexandria|55.9851|-4.5775|ALX;Alfreton|53.1011|-1.3698|ALF;Allens West|54.5246|-1.3617|ALW;Alloa|56.1179|-3.7883|ALO;Alness|57.6945|-4.2497|ASS;Alnmouth|55.3925|-1.6369|ALM;Alresford|51.8538|0.9971|ALR;Alsager|53.0931|-2.2986|ASG;Althorne|51.6478|0.7518|ALN;Althorpe|53.5853|-0.7326|ALP;Altnabreac|58.3881|-3.7061|ABC;Alton|51.1519|-0.9677|AON;Altrincham|53.3874|-2.3472|ALT;Alvechurch|52.3466|-1.9679|ALV;Ambergate|53.0605|-1.4807|AMB;Amberley|50.8965|-0.5424|AMY;Amersham|51.6741|-0.6074|AMR;Ammanford|51.7959|-3.9968|AMF;Ancaster|52.9879|-0.5356|ANC;Anderston|55.8598|-4.2703|AND;Andover|51.2116|-1.4928|ADV;Anerley|51.4126|-0.0655|ANZ;Angmering|50.8165|-0.4881|ANG;Annan|54.9839|-3.2626|ANN;Anniesland|55.8896|-4.3217|ANL;Ansdell & Fairhaven|53.7416|-2.9931|AFV;Apperley Bridge|53.8420|-1.7071|APY;Appleby|54.5803|-2.4867|APP;Appledore (Kent)|51.0333|0.8166|APD;Appleford|51.6396|-1.2424|APF;Appley Bridge|53.5787|-2.7196|APB;Apsley|51.7324|-0.4630|APS;Arbroath|56.5596|-2.5889|ARB;Ardgay|57.8816|-4.3622|ARD;Ardlui|56.3020|-4.7217|AUI;Ardrossan Harbour|55.6395|-4.8203|ADS;Ardrossan South Beach|55.6411|-4.8005|ASB;Ardrossan Town|55.6402|-4.8121|ADN;Ardwick|53.4713|-2.2139|ADK;Argyle Street|55.8576|-4.2506|AGS;Arisaig|56.9126|-5.8391|ARG;Arlesey|52.0259|-0.2662|ARL;Armadale|55.8865|-3.6930|ARM;Armathwaite|54.8096|-2.7721|AWT;Arnside|54.2026|-2.8281|ARN;Arram|53.8846|-0.4268|ARR;Arrochar & Tarbet|56.2033|-4.7231|ART;Arundel|50.8480|-0.5468|ARU;Ascot|51.4062|-0.6768|ACT;Ascott-Under-Wychwood|51.8674|-1.5641|AUW;Ash|51.2497|-0.7129|ASH;Ash Vale|51.2727|-0.7212|AHV;Ashburys|53.4718|-2.1950|ABY;Ashchurch for Tewkesbury|51.9990|-2.1087|ASC;Ashfield|55.8888|-4.2485|ASF;Ashford International|51.1434|0.8752|AFK;Ashford Surrey|51.4365|-0.4683|AFS;Ashington|55.1820|-1.5730|ASL;Ashley|53.3560|-2.3410|ASY;Ashley Down|51.4781|-2.5767|ASD;Ashtead|51.3179|-0.3074|AHD;Ashton-Under-Lyne|53.4913|-2.0934|AHN;Ashurst Kent|51.1286|0.1523|AHS;Ashurst New Forest|50.8898|-1.5265|ANF;Ashwell & Morden|52.0306|-0.1093|AWM;Askam|54.1890|-3.2045|ASK;Aslockton|52.9514|-0.8985|ALK;Aspatria|54.7593|-3.3318|ASP;Aspley Guise|52.0212|-0.6327|APG;Aston|52.5044|-1.8720|AST;Atherstone|52.5785|-1.5524|ATH;Atherton|53.5291|-2.4778|ATN;Attadale|57.3945|-5.4554|ATT;Attenborough|52.9063|-1.2313|ATB;Attleborough|52.5142|1.0227|ATL;Auchinleck|55.4699|-4.2960|AUK;Audley End|52.0044|0.2072|AUD;Aughton Park|53.5545|-2.8951|AUG;Aviemore|57.1883|-3.8289|AVM;Avoncliff|51.3396|-2.2813|AVF;Avonmouth|51.4997|-2.6989|AVN;Axminster|50.7790|-3.0056|AXM;Aylesbury|51.8134|-0.8143|AYS;Aylesbury Vale Parkway|51.8313|-0.8598|AVP;Aylesford|51.3014|0.4660|AYL;Aylesham|51.2272|1.2097|AYH;Ayr|55.4583|-4.6258|AYR;Bache|53.2083|-2.8914|BAC;Baglan|51.6143|-3.8094|BAJ;Bagshot|51.3643|-0.6885|BAG;Baildon|53.8502|-1.7537|BLD;Baillieston|55.8445|-4.1137|BIO;Balcombe|51.0556|-0.1370|BAB;Baldock|51.9932|-0.1881|BDK;Balgray|55.7870|-4.3815|BGY;Balham|51.4428|-0.1514|BAL;Balloch Central|56.0024|-4.5833|BHC;Balmossie|56.4747|-2.8383|BSI;Bamber Bridge|53.7268|-2.6608|BMB;Bamford|53.3390|-1.6891|BAM;Banavie|56.8438|-5.0959|BNV;Banbury|52.0609|-1.3275|BAN;Bangor (Gwynedd)|53.2229|-4.1355|BNG;Bank Hall|53.4379|-2.9878|BAH;Banstead|51.3294|-0.2137|BAD;Barassie|55.5616|-4.6515|BSS;Bardon Mill|54.9745|-2.3451|BLL;Bare Lane|54.0745|-2.8353|BAR;Bargeddie|55.8513|-4.0738|BGI;Bargoed|51.6927|-3.2298|BGD;Barking|51.5403|0.0793|BKG;Barking Riverside|51.5196|0.1160|BGV;Barlaston|52.9429|-2.1681|BRT;Barming|51.2849|0.4794|BMG;Barmouth|52.7229|-4.0566|BRM;Barnehurst|51.4650|0.1596|BNH;Barnes|51.4670|-0.2407|BNS;Barnes Bridge|51.4720|-0.2526|BNI;Barnetby|53.5750|-0.4098|BTB;Barnham|50.8307|-0.6402|BAA;Barnhill|55.8779|-4.2235|BNL;Barnsley|53.5544|-1.4773|BNY;Barnstaple|51.0736|-4.0630|BNP;Barnt Green|52.3610|-1.9925|BTG;Barrhead|55.8040|-4.3971|BRR;Barrhill|55.0975|-4.7821|BRL;Barrow Haven|53.6975|-0.3929|BAV;Barrow Upon Soar|52.7494|-1.1455|BWS;Barrow-In-Furness|54.1189|-3.2261|BIF;Barry|51.3967|-3.2850|BRY;Barry Docks|51.4024|-3.2607|BYD;Barry Island|51.3923|-3.2742|BYI;Barry Links|56.4932|-2.7454|BYL;Barton-On-Humber|53.6888|-0.4432|BAU;Basildon|51.5681|0.4568|BSO;Basingstoke|51.2684|-1.0886|BSK;Bat & Ball|51.2897|0.1943|BBL;Bath Spa|51.3776|-2.3567|BTH;Bathgate|55.8971|-3.6363|BHG;Batley|53.7102|-1.6230|BTL;Battersby|54.4577|-1.0929|BTT;Battersea Park|51.4776|-0.1476|BAK;Battle|50.9131|0.4952|BAT;Battlesbridge|51.6248|0.5658|BLB;Bayford|51.7579|-0.0957|BAY;Beaconsfield|51.6111|-0.6436|BCF;Bearley|52.2450|-1.7498|BER;Bearsden|55.9172|-4.3329|BRN;Bearsted|51.2756|0.5779|BSD;Beasdale|56.9001|-5.7639|BSL;Beaulieu Park|51.7577|0.5195|BPA;Beaulieu Road|50.8550|-1.5050|BEU;Beauly|57.4780|-4.4698|BEL;Bebington|53.3577|-3.0037|BEB;Beccles|52.4585|1.5695|BCC;Beckenham Hill|51.4248|-0.0165|BEC;Beckenham Junction|51.4111|-0.0260|BKJ;Bedford|52.1362|-0.4794|BDM;Bedford St Johns|52.1293|-0.4673|BSJ;Bedhampton|50.8540|-0.9963|BDH;Bedlington|55.1408|-1.5694|BEJ;Bedminster|51.4406|-2.5936|BMT;Bedworth|52.4791|-1.4675|BEH;Bedwyn|51.3797|-1.5991|BDW;Beeston|52.9206|-1.2072|BEE;Bekesbourne|51.2614|1.1372|BKS;Belle Vue|53.4615|-2.1801|BLV;Bellgrove|55.8567|-4.2243|BLG;Bellingham|51.4328|-0.0195|BGM;Bellshill|55.8171|-4.0243|BLH;Belmont|51.3439|-0.1988|BLM;Belper|53.0246|-1.4826|BLP;Beltring|51.2047|0.4035|BEG;Belvedere|51.4922|0.1534|BVD;Bempton|54.1278|-0.1807|BEM;Ben Rhydding|53.9262|-1.7974|BEY;Benfleet|51.5440|0.5613|BEF;Bentham|54.1158|-2.5109|BEN;Bentley (Hampshire)|51.1812|-0.8682|BTY;Bentley (South Yorkshire)|53.5437|-1.1507|BYK;Bere Alston|50.4855|-4.2004|BAS;Bere Ferrers|50.4508|-4.1819|BFE;Berkhamsted|51.7636|-0.5625|BKM;Berkswell|52.3961|-1.6418|BKW;Bermuda Park|52.5029|-1.4726|BEP;Berney Arms|52.5903|1.6311|BYA;Berry Brow|53.6211|-1.7936|BBW;Berrylands|51.3990|-0.2809|BRS;Berwick (Sussex)|50.8405|0.1657|BRK;Berwick-Upon-Tweed|55.7746|-2.0105|BWK;Bescar Lane|53.6235|-2.9147|BES;Bescot Stadium|52.5627|-1.9911|BSC;Betchworth|51.2480|-0.2677|BTO;Bethnal Green|51.5239|-0.0596|BET;Betws-Y-Coed|53.0927|-3.8005|BYC;Beverley|53.8422|-0.4229|BEV;Bexhill|50.8407|0.4757|BEX;Bexley|51.4402|0.1479|BXY;Bexleyheath|51.4635|0.1335|BXH;Bicester North|51.9033|-1.1498|BCS;Bicester Village|51.8924|-1.1494|BIT;Bickley|51.4003|0.0443|BKL;Bidston|53.4091|-3.0786|BID;Biggleswade|52.0851|-0.2603|BIW;Bilbrook|52.6240|-2.1873|BBK;Billericay|51.6288|0.4187|BIC;Billingham|54.6057|-1.2795|BIL;Billingshurst|51.0151|-0.4495|BIG;Bingham|52.9542|-0.9513|BIN;Bingley|53.8487|-1.8372|BIY;Birchgrove|51.5215|-3.2025|BCG;Birchington-On-Sea|51.3775|1.3009|BCH;Birchwood|53.4128|-2.5251|BWD;Birkbeck|51.4038|-0.0562|BIK;Birkdale|53.6335|-3.0147|BDL;Birkenhead Central|53.3882|-3.0209|BKC;Birkenhead Hamilton Square|53.3947|-3.0137|BKQ;Birkenhead North|53.4048|-3.0574|BKN;Birkenhead Park|53.3974|-3.0393|BKP;Birmingham International|52.4507|-1.7251|BHI;Birmingham Moor Street|52.4791|-1.8925|BMO;Birmingham New Street|52.4776|-1.8987|BHM;Birmingham Snow Hill|52.4836|-1.8998|BSW;Bishop Auckland|54.6575|-1.6775|BIA;Bishopbriggs|55.9039|-4.2250|BBG;Bishops Stortford|51.8667|0.1656|BIS;Bishopstone (Sussex)|50.7800|0.0824|BIP;Bishopton|55.9024|-4.5008|BPT;Bitterne|50.9181|-1.3769|BTE;Blackburn|53.7465|-2.4791|BBN;Blackheath|51.4657|0.0083|BKH;Blackhorse Road|51.5867|-0.0416|BHO;Blackpool North|53.8229|-3.0484|BPN;Blackpool Pleasure Beach|53.7882|-3.0539|BPB;Blackpool South|53.7986|-3.0491|BPS;Blackridge|55.8844|-3.7503|BKR;Blackrod|53.5915|-2.5695|BLK;Blackwater|51.3318|-0.7770|BAW;Blaenau Ffestiniog|52.9947|-3.9385|BFF;Blair Atholl|56.7653|-3.8497|BLA;Blairhill|55.8667|-4.0422|BAI;Blake Street|52.6044|-1.8447|BKT;Blakedown|52.4068|-2.1764|BKD;Blantyre|55.7976|-4.0865|BLT;Blaydon|54.9658|-1.7126|BLO;Bleasby|53.0415|-0.9436|BSB;Bletchley|51.9953|-0.7364|BLY;Bloxwich|52.6185|-2.0118|BLX;Bloxwich North|52.6253|-2.0175|BWN;Blundellsands & Crosby|53.4877|-3.0399|BLN;Blyth Bebside|55.1250|-1.5571|BLI;Blythe Bridge|52.9681|-2.0670|BYB;Bodmin Parkway|50.4458|-4.6630|BOD;Bodorgan|53.2042|-4.4163|BOR;Bognor Regis|50.7877|-0.6757|BOG;Bogston|55.9372|-4.7123|BGS;Bolton|53.5735|-2.4251|BON;Bolton-On-Dearne|53.5188|-1.3115|BTD;Bond Street|51.5135|-0.1471|BDS;Bookham|51.2888|-0.3839|BKA;Bootle (Cumbria)|54.2912|-3.3938|BOC;Bootle New Strand|53.4528|-2.9946|BNW;Bootle Oriel Road|53.4466|-2.9958|BOT;Bordesley|52.4718|-1.8778|BBS;Borough Green & Wrotham|51.2929|0.3063|BRG;Borth|52.4910|-4.0502|BRH;Bosham|50.8429|-0.8472|BOH;Boston|52.9781|-0.0313|BSN;Botley|50.9167|-1.2588|BOE;Bottesford|52.9447|-0.7950|BTF;Bourne End|51.5769|-0.7108|BNE;Bournemouth|50.7275|-1.8640|BMH;Bournville|52.4274|-1.9267|BRV;Bow Brickhill|52.0042|-0.6962|BWB;Bow Street|52.4399|-4.0304|BOW;Bowes Park|51.6072|-0.1205|BOP;Bowling|55.9311|-4.4929|BWG;Box Hill & Westhumble|51.2540|-0.3287|BXW;Bracknell|51.4133|-0.7518|BCE;Bradford Forster Square|53.7975|-1.7532|BDQ;Bradford Interchange|53.7905|-1.7491|BDI;Bradford-On-Avon|51.3451|-2.2527|BOA;Brading|50.6785|-1.1380|BDN;Braintree|51.8753|0.5567|BTR;Braintree Freeport|51.8693|0.5683|BTP;Bramhall|53.3600|-2.1622|BML;Bramley (Hants)|51.3299|-1.0613|BMY;Bramley (West Yorkshire)|53.8054|-1.6372|BLE;Brampton (Cumbria)|54.9322|-2.7039|BMP;Brampton (Suffolk)|52.3954|1.5439|BRP;Branchton|55.9406|-4.8036|BCN;Brandon|52.4539|0.6244|BND;Branksome|50.7270|-1.9194|BSM;Braystones|54.4395|-3.5420|BYS;Bredbury|53.4229|-2.1098|BDY;Breich|55.8275|-3.6673|BRC;Brent Cross West|51.5687|-0.2269|BCZ;Brentford|51.4878|-0.3090|BFD;Brentwood|51.6132|0.3008|BRE;Bricket Wood|51.7052|-0.3588|BWO;Bridge of Allan|56.1567|-3.9573|BEA;Bridge of Orchy|56.5164|-4.7643|BRO;Bridgend|51.5071|-3.5753|BGN;Bridgeton|55.8483|-4.2248|BDG;Bridgwater|51.1280|-2.9903|BWT;Bridlington|54.0841|-0.2004|BDT;Brierfield|53.8244|-2.2362|BRF;Brigg|53.5491|-0.4861|BGG;Brighouse|53.6982|-1.7793|BGH;Brighton|50.8289|-0.1407|BTN;Brimsdown|51.6552|-0.0310|BMD;Brinnington|53.4319|-2.1341|BNT;Bristol Brabazon|51.5175|-2.5792|BBZ;Bristol Parkway|51.5139|-2.5430|BPW;Bristol Temple Meads|51.4491|-2.5804|BRI;Brithdir|51.7098|-3.2281|BHD;Briton Ferry|51.6381|-3.8200|BNF;Brixton|51.4629|-0.1133|BRX;Broad Green|53.4065|-2.8933|BGE;Broadbottom|53.4410|-2.0165|BDB;Broadstairs|51.3607|1.4332|BSR;Brockenhurst|50.8167|-1.5741|BCU;Brockholes|53.5971|-1.7703|BHS;Brockley|51.4642|-0.0376|BCY;Brockley Whins|54.9595|-1.4607|BNR;Bromborough|53.3221|-2.9871|BOM;Bromborough Rake|53.3303|-2.9902|BMR;Bromley Cross|53.6140|-2.4108|BMC;Bromley North|51.4089|0.0173|BMN;Bromley South|51.3999|0.0184|BMS;Bromsgrove|52.3202|-2.0500|BMV;Brondesbury|51.5450|-0.2026|BSY;Brondesbury Park|51.5405|-0.2103|BSP;Brookmans Park|51.7210|-0.2048|BPK;Brookwood|51.3032|-0.6358|BKO;Broome|52.4232|-2.8845|BME;Broomfleet|53.7401|-0.6733|BMF;Brora|58.0131|-3.8523|BRA;Brough|53.7269|-0.5781|BUH;Broughty Ferry|56.4676|-2.8740|BYF;Broxbourne|51.7468|-0.0106|BXB;Bruce Grove|51.5937|-0.0700|BCV;Brundall|52.6197|1.4393|BDA;Brundall Gardens|52.6230|1.4189|BGA;Brunstane|55.9420|-3.1009|BSU;Brunswick|53.3832|-2.9760|BRW;Bruton|51.1116|-2.4471|BRU;Bryn|53.4999|-2.6472|BYN;Buckenham|52.5977|1.4702|BUC;Buckley|53.1625|-3.0552|BCK;Bucknell|52.3573|-2.9477|BUK;Buckshaw Parkway|53.6730|-2.6590|BSV;Bugle|50.4000|-4.7917|BGL;Builth Road|52.1693|-3.4271|BHR;Bulwell|52.9993|-1.1954|BLW;Bures|51.9709|0.7690|BUE;Burgess Hill|50.9536|-0.1277|BUG;Burley Park|53.8121|-1.5778|BUY;Burley-In-Wharfedale|53.9081|-1.7534|BUW;Burnage|53.4221|-2.2152|BNA;Burneside|54.3555|-2.7674|BUD;Burnham|51.5235|-0.6473|BNM;Burnham-On-Crouch|51.6335|0.8135|BUU;Burnley Barracks|53.7912|-2.2580|BUB;Burnley Central|53.7938|-2.2446|BNC;Burnley Manchester Road|53.7850|-2.2489|BYM;Burnside|55.8169|-4.2031|BUI;Burntisland|56.0571|-3.2332|BTS;Burscough Bridge|53.6052|-2.8418|BCB;Burscough Junction|53.5976|-2.8405|BCJ;Bursledon|50.8836|-1.3051|BUO;Burton Joyce|52.9833|-1.0412|BUJ;Burton-On-Trent|52.8058|-1.6425|BUT;Bury St Edmunds|52.2536|0.7126|BSE;Busby|55.7801|-4.2626|BUS;Bush Hill Park|51.6417|-0.0694|BHK;Bushey|51.6455|-0.3850|BSH;Butlers Lane|52.5924|-1.8382|BUL;Buxted|50.9905|0.1317|BXD;Buxton|53.2606|-1.9131|BUX;Byfleet & New Haw|51.3499|-0.4807|BFN;Bynea|51.6723|-4.0987|BYE;Cadoxton|51.4122|-3.2488|CAD;Caergwrle|53.1079|-3.0331|CGW;Caerphilly|51.5715|-3.2188|CPH;Caersws|52.5161|-3.4326|CWS;Caldercruix|55.8880|-3.8887|CAC;Caldicot|51.5845|-2.7598|CDT;Caledonian Road & Barnsbury|51.5433|-0.1152|CIR;Calstock|50.4980|-4.2086|CSK;Cam & Dursley|51.7176|-2.3592|CDU;Camberley|51.3363|-0.7439|CAM;Camborne|50.2104|-5.2979|CBN;Cambridge|52.1945|0.1376|CBG;Cambridge Heath|51.5320|-0.0574|CBH;Cambridge North|52.2247|0.1588|CMB;Cambridge South|52.1745|0.1312|CMS;Cambuslang|55.8195|-4.1730|CBL;Camden Road|51.5419|-0.1398|CMD;Camelon|56.0062|-3.8184|CMO;Cameron Bridge|56.1900|-3.0457|CBX;Canada Water|51.4979|-0.0498|ZCW;Canary Wharf|51.5061|-0.0176|CWX;Canley|52.3994|-1.5472|CNL;Cannock|52.6861|-2.0224|CAO;Canonbury|51.5486|-0.0930|CNN;Canterbury East|51.2742|1.0758|CBE;Canterbury West|51.2843|1.0746|CBW;Cantley|52.5787|1.5136|CNY;Capenhurst|53.2602|-2.9429|CPU;Carbis Bay|50.1975|-5.4638|CBB;Cardenden|56.1413|-3.2617|CDD;Cardiff Bay|51.4676|-3.1668|CDB;Cardiff Central|51.4755|-3.1797|CDF;Cardiff Queen Street|51.4820|-3.1703|CDQ;Cardonald|55.8528|-4.3404|CDO;Cardross|55.9602|-4.6528|CDR;Carfin|55.8077|-3.9560|CRF;Cark|54.1780|-2.9740|CAK;Carlisle|54.8903|-2.9330|CAR;Carlton|52.9651|-1.0788|CTO;Carluke|55.7311|-3.8489|CLU;Carmarthen|51.8532|-4.3057|CMN;Carmyle|55.8343|-4.1581|CML;Carnforth|54.1297|-2.7712|CNF;Carnoustie|56.5007|-2.7053|CAN;Carntyne|55.8549|-4.1792|CAY;Carpenders Park|51.6279|-0.3856|CPK;Carrbridge|57.2795|-3.8282|CAG;Carshalton|51.3686|-0.1664|CSH;Carshalton Beeches|51.3572|-0.1694|CSB;Carstairs|55.6914|-3.6694|CRS;Cartsdyke|55.9423|-4.7316|CDY;Castle Bar Park|51.5229|-0.3316|CBP;Castle Cary|51.0996|-2.5227|CLC;Castleford|53.7241|-1.3551|CFD;Castleton|53.5927|-2.1777|CAS;Castleton Moor|54.4671|-0.9467|CSM;Caterham|51.2822|-0.0784|CAT;Catford|51.4447|-0.0257|CTF;Catford Bridge|51.4446|-0.0249|CFB;Cathays|51.4889|-3.1789|CYS;Cathcart|55.8178|-4.2604|CCT;Cattal|53.9975|-1.3198|CTL;Causeland|50.4055|-4.4669|CAU;Cefn-Y-Bedd|53.0988|-3.0309|CYB;Chadwell Heath|51.5679|0.1283|CTH;Chafford Hundred|51.4856|0.2875|CFH;Chalfont & Latimer|51.6683|-0.5606|CFO;Chalkwell|51.5386|0.6698|CHW;Chandlers Ford|50.9835|-1.3849|CFR;Chapel-En-Le-Frith|53.3121|-1.9184|CEF;Chapeltown|53.4625|-1.4664|CLN;Chapleton|51.0162|-4.0246|CPN;Chappel & Wakes Colne|51.9257|0.7585|CWC;Charing|51.2082|0.7899|CHG;Charing Cross (Glasgow)|55.8646|-4.2696|CHC;Charlbury|51.8723|-1.4898|CBY;Charlton|51.4869|0.0309|CTN;Chartham|51.2570|1.0183|CRT;Chassen Road|53.4460|-2.3682|CSR;Chatelherault|55.7652|-4.0047|CTE;Chatham|51.3803|0.5212|CTM;Chathill|55.5364|-1.7068|CHT;Cheadle Hulme|53.3760|-2.1881|CHU;Cheam|51.3560|-0.2148|CHE;Cheddington|51.8579|-0.6622|CED;Chelford|53.2707|-2.2804|CEL;Chelmsford|51.7366|0.4693|CHM;Chelsfield|51.3566|0.1083|CLD;Cheltenham Spa|51.8970|-2.1001|CNM;Chepstow|51.6400|-2.6711|CPW;Cherry Tree|53.7329|-2.5184|CYT;Chertsey|51.3871|-0.5097|CHY;Cheshunt|51.7027|-0.0232|CHN;Chessington North|51.3640|-0.3007|CSN;Chessington South|51.3565|-0.3081|CSS;Chester|53.1968|-2.8802|CTR;Chester Road|52.5356|-1.8326|CRD;Chester-Le-Street|54.8549|-1.5778|CLS;Chesterfield|53.2382|-1.4201|CHD;Chestfield & Swalecliffe|51.3603|1.0674|CSW;Chetnole|50.8663|-2.5730|CNO;Chichester|50.8319|-0.7818|CCH;Chilham|51.2445|0.9759|CIL;Chilworth|51.2151|-0.5250|CHL;Chingford|51.6325|0.0095|CHI;Chinley|53.3403|-1.9444|CLY;Chippenham|51.4624|-2.1159|CPM;Chipstead|51.3094|-0.1693|CHP;Chirk|52.9332|-3.0661|CRK;Chislehurst|51.4055|0.0574|CIT;Chiswick|51.4811|-0.2682|CHK;Cholsey|51.5704|-1.1587|CHO;Chorley|53.6530|-2.6269|CRL;Chorleywood|51.6542|-0.5185|CLW;Christchurch|50.7381|-1.7846|CHR;Christs Hospital|51.0506|-0.3635|CHH;Church & Oswaldtwistle|53.7504|-2.3912|CTW;Church Fenton|53.8270|-1.2272|CHF;Church Stretton|52.5373|-2.8037|CTT;Cilmeri|52.1504|-3.4567|CIM;City Thameslink|51.5151|-0.1036|CTK;Clacton-On-Sea|51.7945|1.1543|CLT;Clandon|51.2640|-0.5029|CLA;Clapham (North Yorkshire)|54.1054|-2.4099|CPY;Clapham High Street|51.4653|-0.1328|CLP;Clapham Junction|51.4641|-0.1703|CLJ;Clapton|51.5617|-0.0569|CPT;Clarbeston Road|51.8517|-4.8822|CLR;Clarkston|55.7898|-4.2759|CKS;Claverdon|52.2772|-1.6964|CLV;Claygate|51.3607|-0.3482|CLG;Cleethorpes|53.5628|-0.0301|CLE;Cleland|55.8044|-3.9107|CEA;Clifton|53.5223|-2.3141|CLI;Clifton Down|51.4642|-2.6118|CFN;Clitheroe|53.8734|-2.3944|CLH;Clock House|51.4083|-0.0408|CLK;Clunderwen|51.8401|-4.7310|CUW;Clydebank|55.9006|-4.4039|CYK;Coatbridge Central|55.8627|-4.0321|CBC;Coatbridge Sunnyside|55.8669|-4.0278|CBS;Coatdyke|55.8646|-4.0053|COA;Cobham & Stoke Dabernon|51.3181|-0.3899|CSD;Codsall|52.6274|-2.2018|CSL;Cogan|51.4462|-3.1890|CGN;Colchester|51.9006|0.8925|COL;Colchester Town|51.8865|0.9054|CET;Coleshill Parkway|52.5164|-1.7081|CEH;Collingham|53.1440|-0.7503|CLM;Collington|50.8393|0.4571|CLL;Colne|53.8549|-2.1819|CNE;Colwall|52.0798|-2.3568|CWL;Colwyn Bay|53.2968|-3.7259|CWB;Combe|51.8326|-1.3940|CME;Commondale|54.4810|-0.9751|COM;Congleton|53.1576|-2.1928|CNG;Conisbrough|53.4895|-1.2346|CNS;Connel Ferry|56.4525|-5.3833|CON;Conon Bridge|57.5617|-4.4404|CBD;Cononley|53.9172|-2.0118|CEY;Conway Park|53.3935|-3.0231|CNP;Conwy|53.2801|-3.8305|CNW;Cooden Beach|50.8334|0.4267|COB;Cookham|51.5574|-0.7222|COO;Cooksbridge|50.9037|-0.0093|CBR;Coombe|50.4448|-4.4817|COE;Copplestone|50.8142|-3.7516|COP;Corbridge|54.9663|-2.0190|CRB;Corby|52.4892|-0.6879|COR;Corkerhill|55.8375|-4.3343|CKH;Corkickle|54.5417|-3.5822|CKL;Corpach|56.8427|-5.1217|CPA;Corrour|56.7602|-4.6910|CRR;Coryton|51.5205|-3.2309|COY;Coseley|52.5457|-2.0861|CSY;Cosford|52.6448|-2.3007|COS;Cosham|50.8419|-1.0674|CSA;Cottingham|53.7813|-0.4062|CGM;Cottingley|53.7680|-1.5878|COT;Coulsdon South|51.3152|-0.1375|CDS;Coulsdon Town|51.3224|-0.1343|CDN;Coventry|52.4008|-1.5135|COV;Coventry Arena|52.4470|-1.4946|CAA;Cowden|51.1556|0.1099|CWN;Cowdenbeath|56.1117|-3.3433|COW;Cradley Heath|52.4694|-2.0907|CRA;Craigendoran|55.9948|-4.7113|CGD;Cramlington|55.0878|-1.5987|CRM;Cranbrook (Devon)|50.7501|-3.4206|CBK;Craven Arms|52.4424|-2.8376|CRV;Crawley|51.1119|-0.1871|CRW;Crayford|51.4483|0.1788|CRY;Crediton|50.7834|-3.6469|CDI;Cressing|51.8519|0.5783|CES;Cressington|53.3588|-2.9117|CSG;Creswell|53.2640|-1.2159|CWD;Crewe|53.0890|-2.4326|CRE;Crewkerne|50.8733|-2.7788|CKN;Crews Hill|51.6848|-0.1072|CWH;Crianlarich|56.3903|-4.6184|CNR;Criccieth|52.9183|-4.2370|CCC;Cricklewood|51.5588|-0.2130|CRI;Croftfoot|55.8182|-4.2282|CFF;Crofton Park|51.4548|-0.0368|CFT;Cromer|52.9301|1.2916|CMR;Cromford|53.1129|-1.5488|CMF;Crookston|55.8422|-4.3651|CKT;Cross Gates|53.8051|-1.4504|CRG;Crossflatts|53.8583|-1.8445|CFL;Crosshill|55.8333|-4.2567|COI;Crosskeys|51.6210|-3.1261|CKY;Crossmyloof|55.8336|-4.2848|CMY;Croston|53.6676|-2.7777|CSO;Crouch Hill|51.5712|-0.1169|CRH;Crowborough|51.0461|0.1884|COH;Crowhurst|50.8887|0.5010|CWU;Crowle|53.5897|-0.8170|CWE;Crowthorne|51.3664|-0.8192|CRN;Croy|55.9557|-4.0357|CRO;Crystal Palace|51.4177|-0.0713|CYP;Cuddington|53.2399|-2.5993|CUD;Cuffley|51.7091|-0.1098|CUF;Culham|51.6538|-1.2364|CUM;Culrain|57.9196|-4.4045|CUA;Cumbernauld|55.9419|-3.9803|CUB;Cupar|56.3170|-3.0088|CUP;Curriehill|55.9006|-3.3184|CUH;Custom House|51.5098|0.0272|CUS;Cuxton|51.3739|0.4620|CUX;Cwmbach|51.7015|-3.4148|CMH;Cwmbran|51.6571|-3.0160|CWM;Cynghordy|52.0515|-3.7484|CYN;Dagenham Dock|51.5262|0.1451|DDK;Daisy Hill|53.5394|-2.5152|DSY;Dalgety Bay|56.0423|-3.3672|DAG;Dalmally|56.4010|-4.9826|DAL;Dalmarnock|55.8422|-4.2175|DAK;Dalmeny|55.9864|-3.3816|DAM;Dalmuir|55.9118|-4.4270|DMR;Dalreoch|55.9473|-4.5773|DLR;Dalry|55.7060|-4.7111|DLY;Dalston (Cumbria)|54.8462|-2.9889|DLS;Dalston Junction|51.5453|-0.0750|DLJ;Dalston Kingsland|51.5482|-0.0761|DLK;Dalton|54.1542|-3.1790|DLT;Dalwhinnie|56.9352|-4.2462|DLW;Danby|54.4661|-0.9107|DNY;Danescourt|51.5004|-3.2339|DCT;Danzey|52.3248|-1.8208|DZY;Darlaston|52.5758|-2.0204|DAS;Darlington|54.5205|-1.5473|DAR;Darnall|53.3845|-1.4124|DAN;Darsham|52.2732|1.5236|DSM;Dartford|51.4474|0.2191|DFD;Darton|53.5880|-1.5308|DRT;Darwen|53.6980|-2.4650|DWN;Datchet|51.4829|-0.5794|DAT;Davenport|53.3907|-2.1522|DVN;Dawlish|50.5807|-3.4646|DWL;Dawlish Warren|50.5986|-3.4437|DWW;Deal|51.2231|1.3986|DEA;Dean|51.0424|-1.6339|DEN;Deansgate|53.4741|-2.2511|DGT;Deganwy|53.2947|-3.8334|DGY;Deighton|53.6685|-1.7524|DHN;Delamere|53.2288|-2.6666|DLM;Denby Dale|53.5726|-1.6632|DBD;Denham|51.5785|-0.4976|DNM;Denham Golf Club|51.5805|-0.5178|DGC;Denmark Hill|51.4682|-0.0895|DMK;Dent|54.2826|-2.3640|DNT;Denton|53.4574|-2.1309|DTN;Deptford|51.4789|-0.0271|DEP;Derby|52.9164|-1.4626|DBY;Derby Road|52.0505|1.1827|DBR;Devonport|50.3785|-4.1701|DPT;Dewsbury|53.6921|-1.6335|DEW;Didcot Parkway|51.6113|-1.2426|DID;Digby & Sowton|50.7142|-3.4736|DIG;Dilton Marsh|51.2489|-2.2077|DMH;Dinas Powys|51.4313|-3.2191|DNS;Dinas Rhondda|51.6171|-3.4371|DMG;Dingle Road|51.4401|-3.1798|DGL;Dingwall|57.5942|-4.4226|DIN;Dinsdale|54.5147|-1.4671|DND;Dinting|53.4494|-1.9703|DTG;Disley|53.3581|-2.0425|DSL;Diss|52.3736|1.1235|DIS;Dockyard|50.3826|-4.1760|DOC;Dodworth|53.5442|-1.5320|DOD;Dolau|52.2952|-3.2640|DOL;Doleham|50.9186|0.6100|DLH;Dolgarrog|53.1861|-3.8228|DLG;Dolwyddelan|53.0516|-3.8846|DWD;Doncaster|53.5220|-1.1399|DON;Dorchester South|50.7088|-2.4376|DCH;Dorchester West|50.7109|-2.4426|DCW;Dore & Totley|53.3276|-1.5150|DOR;Dorking|51.2412|-0.3241|DKG;Dorking Deepdene|51.2389|-0.3239|DPD;Dorking West|51.2364|-0.3398|DKT;Dormans|51.1559|-0.0042|DMS;Dorridge|52.3719|-1.7532|DDG;Dove Holes|53.3001|-1.8897|DVH;Dover Priory|51.1260|1.3042|DVP;Dovercourt|51.9389|1.2807|DVC;Dovey Junction|52.5648|-3.9238|DVY;Downham Market|52.6042|0.3656|DOW;Drayton Green|51.5163|-0.3301|DRG;Drayton Park|51.5531|-0.1058|DYP;Drem|56.0051|-2.7853|DRM;Driffield|54.0015|-0.4346|DRF;Drigg|54.3770|-3.4441|DRI;Droitwich Spa|52.2686|-2.1582|DTW;Dronfield|53.3014|-1.4688|DRO;Drumchapel|55.9047|-4.3630|DMC;Drumfrochar|55.9413|-4.7715|DFR;Drumgelloch|55.8677|-3.9483|DRU;Drumry|55.9046|-4.3855|DMY;Duddeston|52.4885|-1.8713|DUD;Dudley Port|52.5245|-2.0494|DDP;Duffield|52.9882|-1.4859|DFI;Duirinish|57.3198|-5.6921|DRN;Duke Street|55.8587|-4.2126|DST;Dullingham|52.2015|0.3659|DUL;Dumbarton Central|55.9467|-4.5670|DBC;Dumbarton East|55.9425|-4.5539|DBE;Dumbreck|55.8450|-4.3008|DUM;Dumfries|55.0727|-3.6044|DMF;Dumpton Park|51.3459|1.4253|DMP;Dunbar|55.9982|-2.5137|DUN;Dunblane|56.1858|-3.9657|DBL;Duncraig|57.3367|-5.6373|DCG;Dundee|56.4567|-2.9706|DEE;Dunfermline City|56.0682|-3.4520|DFE;Dunfermline Queen Margaret|56.0802|-3.4218|DFL;Dunkeld & Birnam|56.5566|-3.5775|DKD;Dunlop|55.7119|-4.5324|DNL;Dunrobin Castle|57.9858|-3.9474|DNO;Dunston|54.9500|-1.6414|DOT;Dunton Green|51.2964|0.1716|DNG;Durham|54.7794|-1.5817|DHM;Durrington-On-Sea|50.8175|-0.4115|DUR;Dyce|57.2057|-2.1927|DYC;Dyffryn Ardudwy|52.7886|-4.1042|DYF;Eaglescliffe|54.5301|-1.3497|EAG;Ealing Broadway|51.5147|-0.3008|EAL;Earlestown|53.4511|-2.6377|ERL;Earley|51.4411|-0.9180|EAR;Earlsfield|51.4424|-0.1877|EAD;Earlswood (Surrey)|51.2276|-0.1711|ELD;Earlswood (West Midlands)|52.3666|-1.8619|EWD;East Boldon|54.9463|-1.4202|EBL;East Croydon|51.3757|-0.0933|ECR;East Didsbury|53.4093|-2.2220|EDY;East Dulwich|51.4609|-0.0812|EDW;East Farleigh|51.2551|0.4850|EFL;East Garforth|53.7922|-1.3716|EGF;East Grinstead|51.1262|-0.0179|EGR;East Kilbride|55.7661|-4.1797|EKL;East Linton|55.9871|-2.6628|ELT;East Malling|51.2857|0.4404|EML;East Midlands Parkway|52.8620|-1.2630|EMD;East Tilbury|51.4845|0.4127|ETL;East Worthing|50.8216|-0.3551|EWR;Eastbourne|50.7694|0.2812|EBN;Eastbrook|51.4378|-3.2063|EBK;Easterhouse|55.8602|-4.1074|EST;Eastham Rake|53.3075|-2.9812|ERA;Eastleigh|50.9686|-1.3506|ESL;Eastrington|53.7552|-0.7871|EGN;Ebbsfleet International|51.4435|0.3214|EBD;Ebbw Vale Parkway|51.7565|-3.1961|EBV;Ebbw Vale Town|51.7766|-3.2024|EBB;Eccles|53.4855|-2.3341|ECC;Eccles Road|52.4713|0.9700|ECS;Eccleston Park|53.4307|-2.7806|ECL;Edale|53.3648|-1.8174|EDL;Eden Park|51.3902|-0.0264|EDN;Edenbridge|51.2085|0.0601|EBR;Edenbridge Town|51.2003|0.0669|EBT;Edge Hill|53.4027|-2.9470|EDG;Edinburgh Gateway|55.9410|-3.3200|EGY;Edinburgh Park|55.9276|-3.3078|EDP;Edinburgh Waverley|55.9519|-3.1904|EDB;Edmonton Green|51.6245|-0.0614|EDR;Effingham Junction|51.2915|-0.4195|EFF;Eggesford|50.8878|-3.8752|EGG;Egham|51.4294|-0.5466|EGH;Egton|54.4377|-0.7619|EGT;Elephant & Castle|51.4940|-0.0987|EPH;Elgin|57.6430|-3.3116|ELG;Ellesmere Port|53.2821|-2.8954|ELP;Elmers End|51.3983|-0.0493|ELE;Elmstead Woods|51.4168|0.0447|ESD;Elmswell|52.2381|0.9125|ESW;Elsecar|53.4987|-1.4275|ELR;Elsenham|51.9204|0.2278|ESM;Elstree & Borehamwood|51.6528|-0.2798|ELS;Eltham|51.4556|0.0523|ELW;Elton & Orston|52.9518|-0.8554|ELO;Ely|52.3908|0.2661|ELY;Emerson Park|51.5689|0.2207|EMP;Emsworth|50.8513|-0.9388|EMS;Energlyn & Churchill Park|51.5845|-3.2291|ECP;Enfield Chase|51.6526|-0.0904|ENC;Enfield Lock|51.6706|-0.0286|ENL;Enfield Town|51.6515|-0.0789|ENF;Entwistle|53.6556|-2.4140|ENT;Epsom|51.3344|-0.2695|EPS;Epsom Downs|51.3243|-0.2384|EPD;Erdington|52.5284|-1.8393|ERD;Eridge|51.0890|0.2005|ERI;Erith|51.4816|0.1747|ERH;Esher|51.3801|-0.3532|ESH;Eskbank|55.8812|-3.0828|EKB;Essex Road|51.5407|-0.0962|EXR;Etchingham|51.0105|0.4419|ETC;Euxton Balshaw Lane|53.6598|-2.6717|EBA;Evesham|52.0988|-1.9474|EVE;Ewell East|51.3456|-0.2411|EWE;Ewell West|51.3501|-0.2571|EWW;Exeter Central|50.7269|-3.5323|EXC;Exeter St Davids|50.7292|-3.5436|EXD;Exeter St Thomas|50.7172|-3.5388|EXT;Exhibition Centre|55.8614|-4.2832|EXG;Exmouth|50.6216|-3.4150|EXM;Exton|50.6680|-3.4441|EXN;Eynsford|51.3623|0.2042|EYN;Fairbourne|52.6960|-4.0495|FRB;Fairfield|53.4713|-2.1449|FRF;Fairlie|55.7519|-4.8532|FRL;Fairwater|51.4939|-3.2338|FRW;Falconwood|51.4592|0.0793|FCN;Falkirk Grahamston|56.0024|-3.7855|FKG;Falkirk High|55.9919|-3.7923|FKK;Falls of Cruachan|56.3940|-5.1127|FOC;Falmer|50.8621|-0.0874|FMR;Falmouth Docks|50.1508|-5.0559|FAL;Falmouth Town|50.1484|-5.0654|FMT;Fareham|50.8534|-1.1923|FRM;Farnborough Main|51.2968|-0.7555|FNB;Farnborough North|51.3024|-0.7430|FNN;Farncombe|51.1971|-0.6044|FNC;Farnham|51.2118|-0.7924|FNH;Farningham Road|51.4013|0.2355|FNR;Farnworth|53.5505|-2.3885|FNW;Farringdon|51.5201|-0.1047|ZFD;Fauldhouse|55.8222|-3.7190|FLD;Faversham|51.3114|0.8913|FAV;Faygate|51.0959|-0.2634|FGT;Fazakerley|53.4691|-2.9367|FAZ;Fearn|57.7778|-3.9942|FRN;Featherstone|53.6791|-1.3583|FEA;Felixstowe|51.9670|1.3498|FLX;Feltham|51.4478|-0.4098|FEL;Feniton|50.7870|-3.2853|FNT;Fenny Stratford|52.0000|-0.7180|FEN;Fernhill|51.6866|-3.3959|FER;Ferriby|53.7171|-0.5077|FRY;Ferryside|51.7683|-4.3695|FYS;Ffairfach|51.8730|-3.9928|FFA;Filey|54.2099|-0.2934|FIL;Filton Abbey Wood|51.5034|-2.5638|FIT;Finchley Road & Frognal|51.5502|-0.1833|FNY;Finsbury Park|51.5648|-0.1064|FPK;Finstock|51.8531|-1.4700|FIN;Fishbourne|50.8394|-0.8155|FSB;Fishersgate|50.8345|-0.2192|FSG;Fishguard & Goodwick|52.0040|-4.9951|FGW;Fishguard Harbour|52.0107|-4.9862|FGH;Fiskerton|53.0603|-0.9122|FSK;Fitzwilliam|53.6326|-1.3754|FZW;Five Ways|52.4711|-1.9131|FWY;Fleet|51.2909|-0.8312|FLE;Flimby|54.6898|-3.5205|FLM;Flint|53.2495|-3.1330|FLN;Flitwick|52.0035|-0.4952|FLT;Flixton|53.4437|-2.3839|FLI;Flowery Field|53.4614|-2.0801|FLF;Folkestone Central|51.0830|1.1683|FKC;Folkestone West|51.0847|1.1538|FKW;Ford|50.8295|-0.5786|FOD;Forest Gate|51.5493|0.0233|FOG;Forest Hill|51.4389|-0.0533|FOH;Formby|53.5543|-3.0709|FBY;Forres|57.6111|-3.6243|FOR;Forsinard|58.3570|-3.8969|FRS;Fort Matilda|55.9588|-4.7953|FTM;Fort William|56.8206|-5.1053|FTW;Four Oaks|52.5795|-1.8280|FOK;Foxfield|54.2586|-3.2159|FOX;Foxton|52.1195|0.0566|FXN;Frant|51.1043|0.2940|FRT;Fratton|50.7964|-1.0733|FTN;Freshfield|53.5665|-3.0720|FRE;Freshford|51.3418|-2.3006|FFD;Frimley|51.3117|-0.7474|FML;Frinton-On-Sea|51.8378|1.2433|FRI;Frizinghall|53.8204|-1.7689|FZH;Frodsham|53.2959|-2.7231|FRD;Frome|51.2272|-2.3100|FRO;Fulwell|51.4339|-0.3491|FLW;Furness Vale|53.3488|-1.9889|FNV;Furze Platt|51.5331|-0.7285|FZP;Gainsborough Central|53.3990|-0.7695|GNB;Gainsborough Lea Road|53.3861|-0.7694|GBL;Galashiels|55.6178|-2.8057|GAL;Garelochhead|56.0802|-4.8254|GCH;Garforth|53.7962|-1.3821|GRF;Gargrave|53.9784|-2.1052|GGV;Garrowhill|55.8553|-4.1295|GAR;Garscadden|55.8878|-4.3648|GRS;Garsdale|54.3214|-2.3259|GSD;Garston|51.6867|-0.3817|GSN;Garswood|53.4880|-2.6720|GSW;Gartcosh|55.8856|-4.0794|GRH;Garth (Mid Glamorgan)|51.5967|-3.6428|GMG;Garth (Powys)|52.1334|-3.5302|GTH;Garve|57.6131|-4.6884|GVE;Gathurst|53.5594|-2.6944|GST;Gatley|53.3932|-2.2307|GTY;Gatwick Airport|51.1564|-0.1610|GTW;Georgemas Junction|58.5137|-3.4521|GGJ;Gerrards Cross|51.5889|-0.5554|GER;Gidea Park|51.5818|0.2054|GDP;Giffnock|55.8039|-4.2930|GFN;Giggleswick|54.0618|-2.3026|GIG;Gilberdyke|53.7480|-0.7322|GBD;Gilfach Fargoed|51.6841|-3.2274|GFF;Gillingham (Dorset)|51.0339|-2.2724|GIL;Gillingham (Kent)|51.3868|0.5514|GLM;Gilshochill|55.8973|-4.2820|GSC;Gipsy Hill|51.4245|-0.0840|GIP;Girvan|55.2463|-4.8481|GIR;Glaisdale|54.4398|-0.7942|GLS;Glan Conwy|53.2686|-3.7976|GCW;Glasgow Central|55.8583|-4.2584|GLC;Glasgow Queen Street|55.8626|-4.2511|GLQ;Glasshoughton|53.7088|-1.3425|GLH;Glazebrook|53.4283|-2.4600|GLZ;Gleneagles|56.2749|-3.7312|GLE;Glenfinnan|56.8728|-5.4492|GLF;Glengarnock|55.7390|-4.6749|GLG;Glenrothes with Thornton|56.1622|-3.1432|GLT;Glossop|53.4448|-1.9500|GLO;Gloucester|51.8655|-2.2383|GCR;Glynde|50.8591|0.0703|GLY;Gobowen|52.8933|-3.0369|GOB;Godalming|51.1861|-0.6192|GOD;Godley|53.4522|-2.0556|GDL;Godstone|51.2182|-0.0514|GDN;Goldthorpe|53.5338|-1.3129|GOE;Golf Street|56.4979|-2.7195|GOF;Golspie|57.9713|-3.9873|GOL;Gomshall|51.2190|-0.4421|GOM;Goodmayes|51.5655|0.1123|GMY;Goole|53.7050|-0.8743|GOO;Goostrey|53.2226|-2.3263|GTR;Gordon Hill|51.6630|-0.0942|GDH;Gorebridge|55.8400|-3.0461|GBG;Goring & Streatley|51.5214|-1.1331|GOR;Goring-By-Sea|50.8178|-0.4328|GBS;Gorton|53.4687|-2.1672|GTO;Gospel Oak|51.5555|-0.1516|GPO;Gourock|55.9616|-4.8157|GRK;Gowerton|51.6487|-4.0351|GWN;Goxhill|53.6766|-0.3377|GOX;Grange Park|51.6433|-0.0969|GPK;Grange-Over-Sands|54.1953|-2.9028|GOS;Grangetown|51.4670|-3.1891|GTN;Grantham|52.9064|-0.6424|GRA;Grateley|51.1702|-1.6204|GRT;Gravelly Hill|52.5150|-1.8526|GVH;Gravesend|51.4410|0.3670|GRV;Grays|51.4764|0.3219|GRY;Great Ayton|54.4895|-1.1152|GTA;Great Bentley|51.8521|1.0653|GRB;Great Chesterford|52.0599|0.1932|GRC;Great Coates|53.5757|-0.1298|GCT;Great Malvern|52.1092|-2.3183|GMV;Great Missenden|51.7033|-0.7091|GMN;Great Yarmouth|52.6121|1.7209|GYM;Green Lane|53.3833|-3.0163|GNL;Green Road|54.2447|-3.2456|GNR;Greenbank|53.2514|-2.5345|GBK;Greenfaulds|55.9350|-3.9935|GRL;Greenfield|53.5388|-2.0142|GNF;Greenford|51.5421|-0.3448|GFD;Greenhithe for Bluewater|51.4509|0.2797|GNH;Greenock Central|55.9452|-4.7519|GKC;Greenock West|55.9472|-4.7678|GKW;Greenwich|51.4781|-0.0154|GNW;Gretna Green|55.0007|-3.0667|GEA;Grimsby Docks|53.5741|-0.0758|GMD;Grimsby Town|53.5635|-0.0869|GMB;Grindleford|53.3055|-1.6263|GRN;Grosmont|54.4364|-0.7249|GMT;Grove Park|51.4308|0.0220|GRP;Guide Bridge|53.4742|-2.1130|GUI;Guildford|51.2372|-0.5811|GLD;Guiseley|53.8761|-1.7151|GSY;Gunnersbury|51.4914|-0.2755|GUN;Gunnislake|50.5166|-4.2195|GSL;Gunton|52.8661|1.3488|GNT;Gwersyllt|53.0726|-3.0179|GWE;Gypsy Lane|54.5333|-1.1803|GYP;Habrough|53.6061|-0.2694|HAB;Hackbridge|51.3784|-0.1536|HCB;Hackney Central|51.5471|-0.0569|HKC;Hackney Downs|51.5487|-0.0601|HAC;Hackney Wick|51.5434|-0.0242|HKW;Haddenham & Thame Parkway|51.7708|-0.9421|HDM;Haddiscoe|52.5288|1.6225|HAD;Hadfield|53.4609|-1.9654|HDF;Hadley Wood|51.6684|-0.1765|HDW;Hag Fold|53.5334|-2.4937|HGF;Haggerston|51.5387|-0.0756|HGG;Hagley|52.4224|-2.1470|HAG;Hairmyres|55.7618|-4.2299|HMY;Hale|53.3787|-2.3474|HAL;Halesworth|52.3470|1.5057|HAS;Halewood|53.3645|-2.8301|HED;Halifax|53.7208|-1.8536|HFX;Hall Green|52.4367|-1.8455|HLG;Hall Road|53.4974|-3.0496|HLR;Hall i' th' Wood|53.5974|-2.4131|HID;Halling|51.3522|0.4457|HAI;Haltwhistle|54.9680|-2.4623|HWH;Ham Street|51.0682|0.8546|HMT;Hamble|50.8713|-1.3292|HME;Hamilton Central|55.7732|-4.0389|HNC;Hamilton West|55.7794|-4.0555|HNW;Hammerton|53.9963|-1.2841|HMM;Hampden Park|50.7959|0.2797|HMD;Hampstead Heath|51.5552|-0.1654|HDH;Hampton|51.4161|-0.3720|HMP;Hampton Court|51.4019|-0.3424|HMC;Hampton Wick|51.4146|-0.3124|HMW;Hampton-In-Arden|52.4284|-1.6999|HIA;Hamstead|52.5307|-1.9284|HSD;Hamworthy|50.7254|-2.0191|HAM;Hanborough|51.8247|-1.3726|HND;Handforth|53.3464|-2.2133|HTH;Hanwell|51.5116|-0.3384|HAN;Hapton|53.7816|-2.3173|HPN;Harlech|52.8613|-4.1092|HRL;Harlesden|51.5365|-0.2582|HDN;Harling Road|52.4539|0.9093|HRD;Harlington|51.9614|-0.4953|HLN;Harlow Mill|51.7905|0.1323|HWM;Harlow Town|51.7816|0.0948|HWN;Harold Wood|51.5932|0.2342|HRO;Harpenden|51.8148|-0.3520|HPD;Harrietsham|51.2449|0.6727|HRM;Harringay|51.5773|-0.1051|HGY;Harringay Green Lanes|51.5773|-0.0981|HRY;Harrington|54.6136|-3.5656|HRR;Harrogate|53.9934|-1.5374|HGT;Harrow & Wealdstone|51.5922|-0.3349|HRW;Harrow-on-the-Hill|51.5793|-0.3366|HOH;Hartford|53.2417|-2.5540|HTF;Hartlebury|52.3344|-2.2211|HBY;Hartlepool|54.6868|-1.2073|HPL;Hartwood|55.8112|-3.8390|HTW;Harwich International|51.9472|1.2560|HPQ;Harwich Town|51.9442|1.2866|HWC;Haslemere|51.0888|-0.7195|HSL;Hassocks|50.9247|-0.1457|HSK;Hastings|50.8583|0.5768|HGS;Hatch End|51.6096|-0.3688|HTE;Hatfield|51.7652|-0.2158|HAT;Hatfield & Stainforth|53.5889|-1.0233|HFS;Hatfield Peverel|51.7803|0.5928|HAP;Hathersage|53.3259|-1.6521|HSG;Hattersley|53.4449|-2.0394|HTY;Hatton|52.2952|-1.6730|HTN;Havant|50.8544|-0.9816|HAV;Havenhouse|53.1145|0.2726|HVN;Haverfordwest|51.8026|-4.9603|HVF;Hawarden|53.1848|-3.0321|HWD;Hawarden Bridge|53.2182|-3.0323|HWB;Hawkhead|55.8421|-4.3995|HKH;Haydon Bridge|54.9753|-2.2472|HDB;Haydons Road|51.4254|-0.1883|HYR;Hayes & Harlington|51.5029|-0.4192|HAY;Hayes (Kent)|51.3766|0.0095|HYS;Hayle|50.1855|-5.4199|HYL;Haymarket|55.9452|-3.2194|HYM;Haywards Heath|51.0049|-0.1054|HHE;Hazel Grove|53.3774|-2.1221|HAZ;Headbolt Lane|53.4916|-2.8837|HBL;Headcorn|51.1657|0.6275|HCN;Headingley|53.8180|-1.5945|HDY;Headstone Lane|51.6027|-0.3568|HDL;Heald Green|53.3692|-2.2365|HDG;Healing|53.5818|-0.1606|HLI;Heath High Level|51.5165|-3.1817|HHL;Heath Low Level|51.5158|-3.1822|HLL;Heathrow Terminal 4 Rail|51.4591|-0.4460|HAF;Heathrow Terminal 5 Rail|51.4722|-0.4877|HWV;Heathrow Terminals 2 & 3 Rail|51.4719|-0.4543|HXX;Heaton Chapel|53.4260|-2.1793|HTC;Hebden Bridge|53.7376|-2.0091|HBD;Heckington|52.9772|-0.2938|HEC;Hedge End|50.9324|-1.2945|HDE;Hednesford|52.7099|-2.0020|HNF;Heighington|54.5970|-1.5821|HEI;Helensburgh Central|56.0038|-4.7316|HLC;Helensburgh Upper|56.0124|-4.7308|HLU;Hellifield|54.0105|-2.2269|HLD;Helmsdale|58.1177|-3.6591|HMS;Helsby|53.2753|-2.7711|HSB;Hemel Hempstead|51.7421|-0.4908|HML;Hendon|51.5801|-0.2387|HEN;Hengoed|51.6470|-3.2256|HNG;Henley-In-Arden|52.2915|-1.7840|HNL;Henley-On-Thames|51.5338|-0.8994|HOT;Hensall|53.6985|-1.1147|HEL;Hereford|52.0612|-2.7081|HFD;Herne Bay|51.3644|1.1183|HNB;Herne Hill|51.4535|-0.1023|HNH;Hersham|51.3769|-0.3896|HER;Hertford East|51.7994|-0.0717|HFE;Hertford North|51.7987|-0.0922|HFN;Hessle|53.7176|-0.4422|HES;Heswall|53.3297|-3.0734|HSW;Hever|51.1814|0.0948|HEV;Heworth|54.9516|-1.5576|HEW;Hexham|54.9735|-2.0948|HEX;Heyford|51.9186|-1.2994|HYD;Heysham Port|54.0333|-2.9132|HHB;High Brooms|51.1496|0.2777|HIB;High Street|55.8593|-4.2399|HST;High Wycombe|51.6294|-0.7446|HWY;Higham|51.4270|0.4660|HGM;Highams Park|51.6088|0.0002|HIP;Highbridge & Burnham|51.2181|-2.9722|HIG;Highbury & Islington|51.5464|-0.1037|HHY;Hightown|53.5253|-3.0574|HTO;Hildenborough|51.2146|0.2279|HLB;Hillfoot|55.9201|-4.3203|HLF;Hillington East|55.8542|-4.3549|HLE;Hillington West|55.8559|-4.3711|HLW;Hillside|53.6215|-3.0254|HIL;Hilsea|50.8281|-1.0586|HLS;Hinchley Wood|51.3749|-0.3405|HYW;Hinckley|52.5352|-1.3711|HNK;Hindley|53.5421|-2.5749|HIN;Hinton Admiral|50.7524|-1.7136|HNA;Hitchin|51.9529|-0.2625|HIT;Hither Green|51.4516|-0.0006|HGR;Hockley|51.6037|0.6591|HOC;Hollingbourne|51.2655|0.6275|HBN;Holmes Chapel|53.1991|-2.3511|HCH;Holmwood|51.1811|-0.3209|HLM;Holton Heath|50.7113|-2.0779|HOL;Holyhead|53.3077|-4.6311|HHD;Holytown|55.8126|-3.9735|HLY;Homerton|51.5471|-0.0431|HMN;Honeybourne|52.1016|-1.8337|HYB;Honiton|50.7967|-3.1869|HON;Honley|53.6082|-1.7809|HOY;Honor Oak Park|51.4504|-0.0456|HPA;Hook|51.2796|-0.9619|HOK;Hooton|53.2967|-2.9767|HOO;Hope (Derbyshire)|53.3463|-1.7296|HOP;Hope (Flintshire)|53.1169|-3.0372|HPE;Hopton Heath|52.3914|-2.9120|HPT;Horden|54.7639|-1.3073|HRE;Horley|51.1688|-0.1610|HOR;Hornbeam Park|53.9802|-1.5273|HBP;Hornsey|51.5864|-0.1120|HRN;Horsforth|53.8476|-1.6306|HRS;Horsham|51.0662|-0.3188|HRH;Horsley|51.2795|-0.4353|HSY;Horton in Ribblesdale|54.1494|-2.3021|HIR;Horwich Parkway|53.5780|-2.5397|HWI;Hoscar|53.5978|-2.8046|HSC;Hough Green|53.3724|-2.7751|HGN;Hounslow|51.4625|-0.3618|HOU;Hove|50.8352|-0.1702|HOV;Hoveton & Wroxham|52.7155|1.4081|HXM;How Wood|51.7177|-0.3446|HWW;Howden|53.7645|-0.8607|HOW;Howwood|55.8106|-4.5625|HOZ;Hoxton|51.5316|-0.0757|HOX;Hoylake|53.3902|-3.1789|HYK;Hubberts Bridge|52.9756|-0.1100|HBB;Hucknall|53.0383|-1.1958|HKN;Huddersfield|53.6484|-1.7851|HUD;Hull|53.7438|-0.3476|HUL;Humphrey Park|53.4523|-2.3274|HUP;Huncoat|53.7722|-2.3470|HCT;Hungerford|51.4147|-1.5114|HGD;Hunmanby|54.1743|-0.3147|HUB;Huntingdon|52.3286|-0.1920|HUN;Huntly|57.4444|-2.7764|HNT;Hunts Cross|53.3606|-2.8557|HNX;Hurst Green|51.2445|0.0044|HUR;Hutton Cranswick|53.9562|-0.4338|HUT;Huyton|53.4098|-2.8430|HUY;Hyde Central|53.4517|-2.0851|HYC;Hyde North|53.4645|-2.0850|HYT;Hykeham|53.1951|-0.6001|HKM;Hyndland|55.8798|-4.3147|HYN;Hythe|51.8858|0.9275|HYH;Ifield|51.1155|-0.2145|IFI;Ilford|51.5591|0.0687|IFD;Ilkeston|52.9794|-1.2949|ILN;Ilkley|53.9248|-1.8213|ILK;Imperial Wharf|51.4751|-0.1830|IMW;Ince|53.5391|-2.6127|INC;Ince & Elton|53.2767|-2.8162|INE;Ingatestone|51.6673|0.3846|INT;Insch|57.3375|-2.6163|INS;Invergordon|57.6891|-4.1743|IGD;Invergowrie|56.4562|-3.0578|ING;Inverkeithing|56.0352|-3.3954|INK;Inverkip|55.9061|-4.8724|INP;Inverness|57.4802|-4.2232|INV;Inverness Airport|57.5335|-4.0552|IVA;Invershin|57.9249|-4.3996|INH;Inverurie|57.2863|-2.3732|INR;Ipswich|52.0506|1.1445|IPS;Irlam|53.4342|-2.4330|IRL;Irvine|55.6109|-4.6752|IRV;Isleworth|51.4747|-0.3369|ISL;Islip|51.8262|-1.2376|ISP;Iver|51.5083|-0.5067|IVR;Ivybridge|50.3935|-3.9050|IVY;James Cook University Hospital|54.5520|-1.2085|JCH;James Street|53.4047|-2.9920|LVJ;Jewellery Quarter|52.4895|-1.9135|JEQ;Johnston|51.7563|-4.9967|JOH;Johnstone|55.8343|-4.5031|JHN;Jordanhill|55.8827|-4.3246|JOR;Kearsley|53.5442|-2.3750|KSL;Kearsney|51.1494|1.2716|KSN;Keighley|53.8679|-1.9011|KEI;Keith|57.5510|-2.9541|KEH;Kelvedon|51.8410|0.7027|KEL;Kelvindale|55.8933|-4.3106|KVD;Kemble|51.6768|-2.0231|KEM;Kempston Hardwick|52.0920|-0.5040|KMH;Kempton Park|51.4210|-0.4095|KMP;Kemsing|51.2973|0.2474|KMS;Kemsley|51.3617|0.7350|KML;Kendal|54.3321|-2.7397|KEN;Kenilworth|52.3429|-1.5726|KNW;Kenley|51.3245|-0.1012|KLY;Kennett|52.2775|0.4905|KNE;Kennishead|55.8135|-4.3246|KNS;Kensal Green|51.5306|-0.2238|KNL;Kensal Rise|51.5344|-0.2202|KNR;Kensington Olympia|51.4974|-0.2095|KPA;Kent House|51.4123|-0.0452|KTH;Kentish Town|51.5502|-0.1389|KTN;Kentish Town West|51.5470|-0.1468|KTW;Kenton|51.5814|-0.3171|KNT;Kents Bank|54.1730|-2.9254|KBK;Kettering|52.3932|-0.7317|KET;Kew Bridge|51.4895|-0.2872|KWB;Kew Gardens|51.4776|-0.2849|KWG;Keyham|50.3900|-4.1799|KEY;Keynsham|51.4181|-2.4959|KYN;Kidbrooke|51.4620|0.0279|KDB;Kidderminster|52.3844|-2.2385|KID;Kidsgrove|53.0866|-2.2448|KDG;Kidwelly|51.7343|-4.3170|KWL;Kilburn High Road|51.5377|-0.1914|KBN;Kildale|54.4778|-1.0683|KLD;Kildonan|58.1708|-3.8691|KIL;Kilgetty|51.7322|-4.7144|KGT;Kilmarnock|55.6128|-4.4990|KMK;Kilmaurs|55.6371|-4.5305|KLM;Kilpatrick|55.9241|-4.4528|KPT;Kilwinning|55.6560|-4.7101|KWN;Kinbrace|58.2584|-3.9411|KBC;Kingham|51.9024|-1.6285|KGM;Kinghorn|56.0694|-3.1742|KGH;Kings Heath|52.4389|-1.8937|KIH;Kings Langley|51.7063|-0.4384|KGL;Kings Lynn|52.7541|0.4035|KLN;Kings Norton|52.4142|-1.9326|KNN;Kings Nympton|50.9359|-3.9056|KGN;Kings Park|55.8195|-4.2463|KGP;Kings Sutton|52.0211|-1.2810|KGS;Kingsknowe|55.9189|-3.2649|KGE;Kingston|51.4129|-0.3018|KNG;Kingswood|51.2948|-0.2114|KND;Kingussie|57.0778|-4.0532|KIN;Kintbury|51.4025|-1.4451|KIT;Kintore|57.2436|-2.3503|KTR;Kirby Cross|51.8415|1.2138|KBX;Kirk Sandall|53.5635|-1.0750|KKS;Kirkby|53.4864|-2.9028|KIR;Kirkby Stephen|54.4551|-2.3686|KSW;Kirkby in Ashfield|53.0998|-1.2533|KKB;Kirkby-In-Furness|54.2329|-3.1872|KBF;Kirkcaldy|56.1120|-3.1670|KDY;Kirkconnel|55.3875|-3.9988|KRK;Kirkdale|53.4409|-2.9811|KKD;Kirkham & Wesham|53.7869|-2.8834|KKM;Kirkhill|55.8142|-4.1688|KKH;Kirknewton|55.8889|-3.4335|KKN;Kirkstall Forge|53.8253|-1.6271|KLF;Kirkwood|55.8542|-4.0483|KWD;Kirton Lindsey|53.4853|-0.5936|KTL;Kiveton Bridge|53.3409|-1.2671|KIV;Kiveton Park|53.3370|-1.2401|KVP;Knaresborough|54.0088|-1.4705|KNA;Knebworth|51.8670|-0.1871|KBW;Knighton|52.3450|-3.0422|KNI;Knockholt|51.3457|0.1309|KCK;Knottingley|53.7065|-1.2592|KNO;Knucklas|52.3598|-3.0969|KNU;Knutsford|53.3020|-2.3721|KNF;Kyle of Lochalsh|57.2802|-5.7139|KYL;Ladybank|56.2742|-3.1216|LDY;Ladywell|51.4563|-0.0194|LAD;Laindon|51.5676|0.4241|LAI;Lairg|58.0019|-4.3999|LRG;Lake|50.6462|-1.1665|LKE;Lakenheath|52.4475|0.5339|LAK;Lamphey|51.6671|-4.8733|LAM;Lanark|55.6735|-3.7724|LNK;Lancaster|54.0486|-2.8079|LAN;Lancing|50.8270|-0.3231|LAC;Landywood|52.6571|-2.0207|LAW;Langbank|55.9247|-4.5863|LGB;Langho|53.8048|-2.4488|LHO;Langley|51.5078|-0.5409|LNY;Langley Green|52.4935|-2.0054|LGG;Langley Mill|53.0182|-1.3310|LGM;Langside|55.8210|-4.2763|LGS;Langwathby|54.6944|-2.6636|LGW;Langwith - Whaley Thorns|53.2329|-1.2089|LAG;Lapford|50.8571|-3.8107|LAP;Lapworth|52.3418|-1.7258|LPW;Larbert|56.0221|-3.8298|LBT;Largs|55.7925|-4.8670|LAR;Larkhall|55.7386|-3.9750|LRH;Laurencekirk|56.8371|-2.4648|LAU;Lawrence Hill|51.4582|-2.5642|LWH;Layton|53.8356|-3.0302|LAY;Lazonby & Kirkoswald|54.7508|-2.7037|LZB;Lea Bridge|51.5668|-0.0371|LEB;Lea Green|53.4267|-2.7251|LEG;Lea Hall|52.4807|-1.7865|LEH;Leagrave|51.9053|-0.4591|LEA;Lealholm|54.4605|-0.8255|LHM;Leamington Spa|52.2846|-1.5358|LMS;Leasowe|53.4080|-3.0996|LSW;Leatherhead|51.2991|-0.3330|LHD;Ledbury|52.0450|-2.4257|LED;Lee|51.4497|0.0144|LEE;Leeds|53.7944|-1.5486|LDS;Leicester|52.6321|-1.1236|LEI;Leigh (Kent)|51.1941|0.2112|LIH;Leigh-on-Sea|51.5412|0.6395|LES;Leighton Buzzard|51.9160|-0.6769|LBZ;Lelant|50.1839|-5.4362|LEL;Lelant Saltings|50.1786|-5.4412|LTS;Lenham|51.2345|0.7072|LEN;Lenzie|55.9214|-4.1539|LNZ;Leominster|52.2258|-2.7304|LEO;Letchworth Garden City|51.9803|-0.2294|LET;Leuchars|56.3748|-2.8939|LEU;Leven|56.1923|-3.0020|LEV;Levenshulme|53.4449|-2.1930|LVM;Lewes|50.8703|0.0125|LWS;Lewisham|51.4656|-0.0140|LEW;Leyland|53.6989|-2.6871|LEY;Leyton Midland Road|51.5694|-0.0073|LEM;Leytonstone High Road|51.5637|0.0083|LER;Lichfield City|52.6803|-1.8254|LIC;Lichfield Trent Valley|52.6869|-1.8000|LTV;Lidlington|52.0414|-0.5590|LID;Limehouse|51.5129|-0.0390|LHS;Lincoln Central|53.2261|-0.5398|LCN;Lingfield|51.1764|-0.0072|LFD;Lingwood|52.6219|1.4897|LGD;Linlithgow|55.9764|-3.5958|LIN;Liphook|51.0712|-0.8001|LIP;Liskeard|50.4468|-4.4695|LSK;Liss|51.0443|-0.8930|LIS;Lisvane & Thornhill|51.5444|-3.1853|LVT;Little Kimble|51.7522|-0.8085|LTK;Little Sutton|53.2855|-2.9431|LTT;Littleborough|53.6430|-2.0947|LTL;Littlehampton|50.8102|-0.5465|LIT;Littlehaven|51.0795|-0.3083|LVN;Littleport|52.4623|0.3164|LTP;Liverpool Central|53.4042|-2.9795|LVC;Liverpool Lime Street|53.4073|-2.9777|LIV;Liverpool South Parkway|53.3577|-2.8897|LPY;Livingston North|55.9017|-3.5434|LSN;Livingston South|55.8716|-3.5015|LVG;Llanaber|52.7414|-4.0772|LLA;Llanbedr|52.8204|-4.1096|LBR;Llanbister Road|52.3363|-3.2132|LLT;Llanbradach|51.6041|-3.2331|LNB;Llandaf|51.5085|-3.2292|LLN;Llandanwg|52.8362|-4.1236|LDN;Llandecwyn|52.9210|-4.0566|LLC;Llandeilo|51.8852|-3.9868|LLL;Llandovery|51.9951|-3.8032|LLV;Llandrindod|52.2427|-3.3796|LLO;Llandudno|53.3203|-3.8278|LLD;Llandudno Junction|53.2840|-3.8091|LLJ;Llandybie|51.8209|-4.0037|LLI;Llanelli|51.6738|-4.1611|LLE;Llanfairfechan|53.2573|-3.9833|LLF;Llanfairpwll|53.2209|-4.2093|LPG;Llangadog|51.9403|-3.8932|LLG;Llangammarch|52.1142|-3.5551|LLM;Llangennech|51.6911|-4.0790|LLH;Llangynllo|52.3502|-3.1613|LGO;Llanharan|51.5376|-3.4417|LLR;Llanhilleth|51.7000|-3.1342|LTH;Llanishen|51.5330|-3.1818|LLS;Llanrwst|53.1391|-3.7947|LWR;Llansamlet|51.6615|-3.8855|LAS;Llantwit Major|51.4096|-3.4814|LWM;Llanwrda|51.9626|-3.8717|LNR;Llanwrtyd|52.1046|-3.6324|LNW;Llwyngwril|52.6666|-4.0880|LLW;Llwynypia|51.6334|-3.4533|LLY;Loch Awe|56.4018|-5.0417|LHA;Loch Eil Outward Bound|56.8554|-5.1929|LHE;Lochailort|56.8810|-5.6635|LCL;Locheilside|56.8560|-5.2904|LCS;Lochgelly|56.1349|-3.3135|LCG;Lochluichart|57.6218|-4.8090|LCC;Lochwinnoch|55.7872|-4.6157|LHW;Lockerbie|55.1224|-3.3538|LOC;Lockwood|53.6348|-1.8008|LCK;London Blackfriars|51.5107|-0.1036|BFR;London Bridge|51.5050|-0.0851|LBG;London Cannon Street|51.5105|-0.0906|CST;London Charing Cross|51.5075|-0.1237|CHX;London Euston|51.5289|-0.1342|EUS;London Fenchurch Street|51.5113|-0.0774|FST;London Fields|51.5415|-0.0576|LOF;London Kings Cross|51.5324|-0.1230|KGX;London Liverpool Street|51.5182|-0.0814|LST;London Marylebone|51.5244|-0.1636|MYB;London Paddington|51.5171|-0.1773|PAD;London Road (Brighton)|50.8368|-0.1367|LRB;London Road (Guildford)|51.2407|-0.5651|LRD;London St Pancras International|51.5327|-0.1270|STP;London Victoria|51.4947|-0.1446|VIC;London Waterloo|51.5028|-0.1128|WAT;London Waterloo East|51.5045|-0.1081|WAE;Long Buckby|52.2944|-1.0861|LBK;Long Eaton|52.8850|-1.2873|LGE;Long Preston|54.0167|-2.2553|LPR;Longbeck|54.5893|-1.0310|LGK;Longbridge|52.3970|-1.9808|LOB;Longcross|51.3853|-0.5951|LNG;Longfield|51.3965|0.3000|LGF;Longniddry|55.9762|-2.8886|LND;Longport|53.0421|-2.2167|LPT;Longton|52.9900|-2.1372|LGN;Looe|50.3592|-4.4560|LOO;Lostock|53.5730|-2.4943|LOT;Lostock Gralam|53.2677|-2.4652|LTG;Lostock Hall|53.7243|-2.6871|LOH;Lostwithiel|50.4071|-4.6661|LOS;Loughborough|52.7796|-1.1965|LBO;Loughborough Junction|51.4663|-0.1022|LGJ;Low Moor|53.7501|-1.7524|LMR;Lowdham|53.0064|-0.9982|LOW;Lower Sydenham|51.4251|-0.0337|LSY;Lowestoft|52.4742|1.7500|LWT;Ludlow|52.3711|-2.7160|LUD;Luton|51.8825|-0.4141|LUT;Luton Airport Parkway|51.8728|-0.3961|LTN;Luxulyan|50.3904|-4.7484|LUX;Lydney|51.7143|-2.5305|LYD;Lye|52.4599|-2.1160|LYE;Lymington Pier|50.7581|-1.5293|LYP;Lymington Town|50.7611|-1.5371|LYT;Lympstone Commando|50.6626|-3.4410|LYC;Lympstone Village|50.6486|-3.4314|LYM;Lytham|53.7391|-2.9642|LTM;Macclesfield|53.2593|-2.1214|MAC;Machynlleth|52.5952|-3.8548|MCN;Maesteg|51.6097|-3.6550|MST;Maesteg (Ewenny Road)|51.6053|-3.6483|MEW;Maghull|53.5065|-2.9308|MAG;Maghull North|53.5167|-2.9213|MNS;Maiden Newton|50.7802|-2.5697|MDN;Maidenhead|51.5186|-0.7225|MAI;Maidstone Barracks|51.2773|0.5141|MDB;Maidstone East|51.2776|0.5199|MDE;Maidstone West|51.2703|0.5158|MDW;Malden Manor|51.3846|-0.2611|MAL;Mallaig|57.0055|-5.8306|MLG;Malton|54.1319|-0.7977|MLT;Malvern Link|52.1258|-2.3196|MVL;Manchester Airport|53.3652|-2.2720|MIA;Manchester Oxford Road|53.4740|-2.2425|MCO;Manchester Piccadilly|53.4772|-2.2301|MAN;Manchester United Football Club|53.4631|-2.2914|MUF;Manchester Victoria|53.4880|-2.2425|MCV;Manea|52.4978|0.1778|MNE;Manningtree|51.9491|1.0449|MNG;Manor Park|51.5523|0.0453|MNP;Manor Road|53.3950|-3.1700|MNR;Manorbier|51.6603|-4.7928|MRB;Manors|54.9727|-1.6063|MAS;Mansfield|53.1422|-1.1982|MFT;Mansfield Woodhouse|53.1636|-1.2017|MSW;March|52.5601|0.0913|MCH;Marden|51.1754|0.4930|MRN;Margate|51.3849|1.3717|MAR;Market Harborough|52.4804|-0.9089|MHR;Market Rasen|53.3840|-0.3368|MKR;Markinch|56.2004|-3.1308|MNC;Marks Tey|51.8807|0.7824|MKT;Marlow|51.5710|-0.7665|MLW;Marple|53.4008|-2.0572|MPL;Marsden|53.6032|-1.9302|MSN;Marsh Barton|50.7044|-3.5215|MBT;Marske|54.5874|-1.0189|MSK;Marston Green|52.4672|-1.7556|MGN;Martin Mill|51.1706|1.3480|MTM;Martins Heron|51.4077|-0.7254|MAO;Marton|54.5442|-1.1984|MTO;Maryhill|55.8975|-4.3011|MYH;Maryland|51.5458|0.0061|MYL;Maryport|54.7113|-3.4941|MRY;Matlock|53.1381|-1.5590|MAT;Matlock Bath|53.1226|-1.5569|MTB;Mauldeth Road|53.4337|-2.2089|MAU;Maxwell Park|55.8377|-4.2885|MAX;Maybole|55.3546|-4.6854|MAY;Maze Hill|51.4829|0.0033|MZH;Meadowhall|53.4171|-1.4141|MHS;Meldreth|52.0907|0.0085|MEL;Melksham|51.3798|-2.1445|MKM;Melton|52.1044|1.3382|MES;Melton Mowbray|52.7606|-0.8856|MMO;Menheniot|50.4262|-4.4094|MEN;Menston|53.8924|-1.7355|MNN;Meols|53.3994|-3.1543|MEO;Meols Cop|53.6461|-2.9754|MEC;Meopham|51.3864|0.3570|MEP;Meridian Water|51.6100|-0.0501|MRW;Merryton|55.7490|-3.9775|MEY;Merstham|51.2642|-0.1496|MHM;Merthyr Tydfil|51.7445|-3.3774|MER;Merthyr Vale|51.6866|-3.3366|MEV;Metheringham|53.1389|-0.3914|MGM;Metrocentre|54.9589|-1.6649|MCE;Mexborough|53.4910|-1.2886|MEX;Micheldever|51.1825|-1.2604|MIC;Micklefield|53.7888|-1.3261|MIK;Middlesbrough|54.5791|-1.2345|MBR;Middlewood|53.3601|-2.0835|MDL;Midgham|51.3961|-1.1783|MDG;Milford (Surrey)|51.1632|-0.6369|MLF;Milford Haven|51.7160|-5.0415|MFH;Mill Hill (Lancs)|53.7354|-2.5014|MLH;Mill Hill Broadway|51.6127|-0.2488|MIL;Millbrook (Bedfordshire)|52.0542|-0.5324|MLB;Millbrook (Hants)|50.9114|-1.4338|MBK;Milliken Park|55.8248|-4.5342|MIN;Millom|54.2108|-3.2711|MLM;Mills Hill|53.5509|-2.1715|MIH;Milngavie|55.9409|-4.3143|MLN;Milton Keynes Central|52.0342|-0.7748|MKC;Minffordd|52.9260|-4.0849|MFF;Minster|51.3292|1.3171|MSR;Mirfield|53.6716|-1.6927|MIR;Mistley|51.9436|1.0816|MIS;Mitcham Eastfields|51.4077|-0.1548|MTC;Mitcham Junction|51.3929|-0.1573|MIJ;Mobberley|53.3299|-2.3333|MOB;Monifieth|56.4802|-2.8182|MON;Monks Risborough|51.7358|-0.8293|MRS;Montpelier|51.4682|-2.5885|MTP;Montrose|56.7129|-2.4721|MTS;Moorfields|53.4085|-2.9892|MRF;Moorgate|51.5183|-0.0891|MOG;Moorside|53.5164|-2.3527|MSD;Moorthorpe|53.5949|-1.3048|MRP;Morar|56.9690|-5.8221|MRR;Morchard Road|50.8318|-3.7764|MRD;Morden South|51.3957|-0.1992|MDS;Morecambe|54.0703|-2.8685|MCM;Moreton (Dorset)|50.7012|-2.3141|MTN;Moreton (Merseyside)|53.4073|-3.1132|MRT;Moreton-In-Marsh|51.9922|-1.7003|MIM;Morfa Mawddach|52.7077|-4.0316|MFA;Morley|53.7506|-1.5892|MLY;Morpeth|55.1625|-1.6829|MPT;Mortimer|51.3719|-1.0360|MOR;Mortlake|51.4681|-0.2674|MTL;Moses Gate|53.5560|-2.4009|MSS;Moseley Village|52.4477|-1.8848|MOV;Moss Side|53.7648|-2.9430|MOS;Mossley (Manchester)|53.5150|-2.0413|MSL;Mossley Hill|53.3786|-2.9148|MSH;Mosspark|55.8407|-4.3472|MPK;Moston|53.5233|-2.1710|MSO;Motherwell|55.7919|-3.9952|MTH;Motspur Park|51.3950|-0.2392|MOT;Mottingham|51.4403|0.0500|MTG;Mottisfont & Dunbridge|51.0340|-1.5469|DBG;Mouldsworth|53.2320|-2.7325|MLD;Moulsecoomb|50.8465|-0.1191|MCB;Mount Florida|55.8268|-4.2611|MFL;Mount Vernon|55.8405|-4.1327|MTV;Mountain Ash|51.6818|-3.3767|MTA;Muir of Ord|57.5177|-4.4602|MOO;Muirend|55.8105|-4.2739|MUI;Musselburgh|55.9335|-3.0725|MUB;Mytholmroyd|53.7295|-1.9818|MYT;Nafferton|54.0113|-0.3856|NFN;Nailsea & Backwell|51.4197|-2.7497|NLS;Nairn|57.5802|-3.8718|NRN;Nantwich|53.0635|-2.5189|NAN;Narberth|51.7995|-4.7271|NAR;Narborough|52.5717|-1.2032|NBR;Navigation Road|53.3954|-2.3435|NVR;Neath|51.6623|-3.8073|NTH;Needham Market|52.1526|1.0555|NMT;Neilston|55.7828|-4.4272|NEI;Nelson|53.8345|-2.2142|NEL;Neston|53.2917|-3.0630|NES;Netherfield|52.9614|-1.0794|NET;Nethertown|54.4562|-3.5656|NRT;Netley|50.8750|-1.3419|NTL;New Barnet|51.6485|-0.1730|NBA;New Beckenham|51.4170|-0.0355|NBC;New Brighton|53.4374|-3.0480|NBN;New Clee|53.5745|-0.0608|NCE;New Cross|51.4763|-0.0330|NWX;New Cross Gate|51.4753|-0.0404|NXG;New Cumnock|55.4022|-4.1834|NCK;New Eltham|51.4380|0.0709|NEH;New Holland|53.7020|-0.3602|NHL;New Hythe|51.3124|0.4551|NHE;New Lane|53.6113|-2.8676|NLN;New Malden|51.4040|-0.2558|NEM;New Mills Central|53.3649|-2.0056|NMC;New Mills Newtown|53.3595|-2.0082|NMN;New Milton|50.7558|-1.6583|NWM;New Pudsey|53.8047|-1.6805|NPD;New Southgate|51.6139|-0.1426|NSG;Newark Castle|53.0800|-0.8132|NCT;Newark Northgate|53.0814|-0.7995|NNG;Newbridge|51.6654|-3.1432|NBE;Newbury|51.3976|-1.3226|NBY;Newbury Racecourse|51.3987|-1.3070|NRC;Newcastle|54.9683|-1.6160|NCL;Newcourt|50.7027|-3.4726|NCO;Newcraighall|55.9330|-3.0907|NEW;Newhaven Harbour|50.7898|0.0552|NVH;Newhaven Town|50.7949|0.0546|NVN;Newington|51.3536|0.6668|NGT;Newmarket|52.2383|0.4073|NMK;Newport (Essex)|51.9799|0.2153|NWE;Newport (South Wales)|51.5888|-3.0004|NWP;Newquay|50.4144|-5.0751|NQY;Newsham|55.1028|-1.5240|NWH;Newstead|53.0700|-1.2220|NSD;Newton|55.8188|-4.1336|NTN;Newton Abbot|50.5302|-3.5992|NTA;Newton Aycliffe|54.6138|-1.5897|NAY;Newton St Cyres|50.7788|-3.5886|NTC;Newton for Hyde|53.4567|-2.0675|NWN;Newton-Le-Willows|53.4531|-2.6129|NLW;Newton-On-Ayr|55.4740|-4.6260|NOA;Newtongrange|55.8647|-3.0689|NEG;Newtonmore|57.0591|-4.1189|NWR;Newtown (Powys)|52.5123|-3.3114|NWT;Ninian Park|51.4765|-3.2014|NNP;Nitshill|55.8115|-4.3601|NIT;Norbiton|51.4123|-0.2841|NBT;Norbury|51.4114|-0.1218|NRB;Normans Bay|50.8261|0.3896|NSB;Normanton|53.7004|-1.4235|NOR;North Berwick|56.0566|-2.7310|NBW;North Camp|51.2755|-0.7312|NCM;North Dulwich|51.4542|-0.0883|NDL;North Fambridge|51.6486|0.6817|NFA;North Llanrwst|53.1441|-3.8028|NLR;North Queensferry|56.0124|-3.3947|NQU;North Road|54.5357|-1.5539|NRD;North Sheen|51.4653|-0.2866|NSH;North Walsham|52.8169|1.3846|NWA;North Wembley|51.5624|-0.3034|NWB;Northallerton|54.3325|-1.4414|NTR;Northampton|52.2374|-0.9067|NMP;Northfield|52.4081|-1.9647|NFD;Northfleet - Cooper Arms|51.4464|0.3241|NFL;Northolt Park|51.5578|-0.3598|NLT;Northumberland Park (London)|51.6016|-0.0536|NUM;Northumberland Park (Tyne and Wear)|55.0330|-1.5200|NOP;Northwich|53.2614|-2.4968|NWI;Norwich|52.6263|1.3077|NRW;Norwood Junction|51.3970|-0.0752|NWD;Nottingham|52.9473|-1.1450|NOT;Nuneaton|52.5268|-1.4642|NUN;Nunhead|51.4668|-0.0524|NHD;Nunthorpe|54.5283|-1.1702|NNT;Nutbourne|50.8463|-0.8835|NUT;Nutfield|51.2270|-0.1324|NUF;Oakengates|52.6931|-2.4502|OKN;Oakham|52.6719|-0.7340|OKM;Oakleigh Park|51.6376|-0.1662|OKL;Oban|56.4122|-5.4746|OBN;Ockendon|51.5217|0.2904|OCK;Ockley|51.1516|-0.3362|OLY;Okehampton|50.7323|-3.9964|OKE;Okehampton Interchange|50.7434|-3.9762|OKI;Old Hill|52.4710|-2.0559|OHL;Old Roan|53.4869|-2.9511|ORN;Old Street|51.5256|-0.0876|OLD;Oldfield Park|51.3792|-2.3802|OLF;Olton|52.4385|-1.8043|OLT;Ore|50.8669|0.5916|ORE;Ormskirk|53.5696|-2.8809|OMS;Orpington|51.3735|0.0890|ORP;Orrell|53.5305|-2.7090|ORR;Orrell Park|53.4620|-2.9629|OPK;Otford|51.3129|0.1972|OTF;Oulton Broad North|52.4777|1.7162|OUN;Oulton Broad South|52.4695|1.7074|OUS;Outwood|53.7153|-1.5104|OUT;Overpool|53.2842|-2.9248|OVE;Overton|51.2541|-1.2600|OVR;Oxenholme Lake District|54.3052|-2.7222|OXN;Oxford|51.7535|-1.2700|OXF;Oxford Parkway|51.8037|-1.2751|OXP;Oxshott|51.3361|-0.3625|OXS;Oxted|51.2578|-0.0046|OXT;Paddock Wood|51.1825|0.3895|PDW;Padgate|53.4055|-2.5565|PDG;Paignton|50.4347|-3.5644|PGN;Paisley Canal|55.8402|-4.4228|PCN;Paisley Gilmour Street|55.8474|-4.4243|PYG;Paisley St James|55.8522|-4.4425|PYJ;Palmers Green|51.6187|-0.1102|PAL;Pangbourne|51.4852|-1.0905|PAN;Pannal|53.9585|-1.5328|PNL;Pantyffynnon|51.7788|-3.9975|PTF;Par|50.3557|-4.7046|PAR;Parbold|53.5909|-2.7707|PBL;Park Street|51.7257|-0.3407|PKT;Parkstone (Dorset)|50.7230|-1.9478|PKS;Parson Street|51.4330|-2.6085|PSN;Partick|55.8699|-4.3094|PTK;Parton|54.5704|-3.5808|PRN;Patchway|51.5258|-2.5626|PWY;Patricroft|53.4847|-2.3579|PAT;Patterton|55.7904|-4.3349|PTT;Peartree|52.8976|-1.4723|PEA;Peckham Rye|51.4700|-0.0694|PMR;Pegswood|55.1783|-1.6437|PEG;Pemberton|53.5304|-2.6702|PEM;Pembrey & Burry Port|51.6841|-4.2490|PBY;Pembroke|51.6731|-4.9064|PMB;Pembroke Dock|51.6939|-4.9376|PMD;Pen-Y-Bont|52.2743|-3.3216|PNY;Penally|51.6591|-4.7224|PNA;Penarth|51.4358|-3.1747|PEN;Pencoed|51.5239|-3.5014|PCD;Pengam|51.6702|-3.2300|PGM;Penge East|51.4193|-0.0541|PNE;Penge West|51.4175|-0.0607|PNW;Penhelig|52.5457|-4.0352|PHG;Penistone|53.5256|-1.6227|PNS;Penkridge|52.7236|-2.1194|PKG;Penmaenmawr|53.2706|-3.9235|PMW;Penmere|50.1504|-5.0833|PNM;Penrhiwceiber|51.6702|-3.3601|PER;Penrhyndeudraeth|52.9286|-4.0649|PRH;Penrith|54.6620|-2.7588|PNR;Penryn|50.1706|-5.1115|PYN;Pensarn|52.8305|-4.1113|PES;Penshurst|51.1973|0.1732|PHR;Pentre-Bach|51.7250|-3.3624|PTB;Penychain|52.9030|-4.3384|PNC;Penyffordd|53.1426|-3.0548|PNF;Penzance|50.1224|-5.5320|PNZ;Perranwell|50.2164|-5.1119|PRW;Perry Barr|52.5164|-1.9020|PRY;Pershore|52.1307|-2.0724|PSH;Perth|56.3915|-3.4384|PTH;Peterborough|52.5746|-0.2503|PBO;Petersfield|51.0065|-0.9417|PTR;Petts Wood|51.3886|0.0746|PET;Pevensey & Westham|50.8159|0.3253|PEV;Pevensey Bay|50.8177|0.3432|PEB;Pewsey|51.3422|-1.7707|PEW;Pilning|51.5565|-2.6272|PIL;Pineapple Road|52.4303|-1.9078|PIR;Pinhoe|50.7381|-3.4696|PIN;Pitlochry|56.7026|-3.7361|PIT;Pitsea|51.5602|0.5080|PSE;Pleasington|53.7310|-2.5441|PLS;Plockton|57.3336|-5.6659|PLK;Pluckley|51.1565|0.7466|PLC;Plumley|53.2748|-2.4196|PLM;Plumpton|50.9285|-0.0598|PMP;Plumstead|51.4898|0.0840|PLU;Plymouth|50.3778|-4.1434|PLY;Pokesdown|50.7312|-1.8267|POK;Polegate|50.8211|0.2467|PLG;Polesworth|52.6258|-1.6107|PSW;Pollokshaws East|55.8246|-4.2875|PWE;Pollokshaws West|55.8239|-4.3014|PWW;Pollokshields East|55.8411|-4.2693|PLE;Pollokshields West|55.8376|-4.2762|PLW;Polmont|55.9845|-3.7145|PMT;Polsloe Bridge|50.7313|-3.5018|POL;Ponders End|51.6427|-0.0345|PON;Pont-Y-Pant|53.0650|-3.8625|PYP;Pontarddulais|51.7169|-4.0454|PTD;Pontefract Baghill|53.6915|-1.3034|PFR;Pontefract Monkhill|53.6987|-1.3047|PFM;Pontefract Tanshelf|53.6940|-1.3189|POT;Pontlottyn|51.7466|-3.2790|PLT;Pontyclun|51.5238|-3.3921|PYC;Pontypool and New Inn|51.6973|-3.0135|PPL;Pontypridd|51.5993|-3.3418|PPD;Poole|50.7193|-1.9836|POO;Poppleton|53.9760|-1.1484|POP;Port Glasgow|55.9335|-4.6905|PTG;Port Sunlight|53.3485|-2.9983|PSL;Port Talbot Parkway|51.5924|-3.7817|PTA;Portchester|50.8488|-1.1250|PTC;Porth|51.6125|-3.4076|POR;Porthmadog|52.9310|-4.1353|PTM;Portlethen|57.0613|-2.1281|PLN;Portslade|50.8360|-0.2049|PLD;Portsmouth & Southsea|50.7982|-1.0907|PMS;Portsmouth Arms|50.9570|-3.9513|PMA;Portsmouth Harbour|50.7967|-1.1088|PMH;Portway Park & Ride|51.4881|-2.6876|PRI;Possilpark & Parkhouse|55.8901|-4.2584|PPK;Potters Bar|51.6974|-0.1927|PBR;Poulton-Le-Fylde|53.8481|-2.9902|PFY;Poynton|53.3504|-2.1345|PYT;Prees|52.8996|-2.6898|PRS;Prescot|53.4235|-2.7990|PSC;Prestatyn|53.3365|-3.4072|PRT;Prestbury|53.2935|-2.1455|PRB;Preston|53.7557|-2.7072|PRE;Preston Park|50.8461|-0.1548|PRP;Prestonpans|55.9528|-2.9755|PST;Prestwick International Airport|55.5090|-4.6141|PRA;Prestwick Town|55.5017|-4.6139|PTW;Priesthill & Darnley|55.8120|-4.3430|PTL;Princes Risborough|51.7177|-0.8441|PRR;Prittlewell|51.5506|0.7106|PRL;Prudhoe|54.9661|-1.8641|PRU;Pulborough|50.9576|-0.5165|PUL;Purfleet|51.4814|0.2366|PFL;Purley|51.3373|-0.1136|PUR;Purley Oaks|51.3470|-0.0988|PUO;Putney|51.4609|-0.2153|PUT;Pwllheli|52.8882|-4.4162|PWL;Pye Corner|51.5813|-3.0412|PYE;Pyle|51.5254|-3.6977|PYL;Quakers Yard|51.6607|-3.3228|QYD;Queenborough|51.4159|0.7498|QBR;Queens Park (Glasgow)|55.8353|-4.2670|QPK;Queens Park (London)|51.5339|-0.2050|QPW;Queens Road Peckham|51.4740|-0.0576|QRP;Queenstown Road (Battersea)|51.4752|-0.1463|QRB;Quintrell Downs|50.4041|-5.0288|QUI;Radcliffe (Nottinghamshire)|52.9488|-1.0370|RDF;Radlett|51.6853|-0.3171|RDT;Radley|51.6856|-1.2404|RAD;Radyr|51.5166|-3.2490|RDR;Rainford|53.5171|-2.7886|RNF;Rainham (Essex)|51.5167|0.1906|RNM;Rainham (Kent)|51.3666|0.6117|RAI;Rainhill|53.4171|-2.7664|RNH;Ramsgate|51.3411|1.4052|RAM;Ramsgreave & Wilpshire|53.7800|-2.4781|RGW;Rannoch|56.6861|-4.5770|RAN;Rauceby|52.9853|-0.4560|RAU;Ravenglass for Eskdale|54.3558|-3.4095|RAV;Ravensbourne|51.4143|-0.0076|RVB;Ravensthorpe|53.6756|-1.6557|RVN;Rawcliffe|53.6889|-0.9613|RWC;Rayleigh|51.5895|0.6002|RLG;Raynes Park|51.4090|-0.2305|RAY;Reading|51.4592|-0.9723|RDG;Reading Green Park|51.4267|-1.0014|RGP;Reading West|51.4546|-0.9907|RDW;Rectory Road|51.5587|-0.0684|REC;Redbridge|50.9195|-1.4696|RDB;Redcar Central|54.6160|-1.0703|RCC;Redcar East|54.6091|-1.0519|RCE;Reddish North|53.4497|-2.1568|RDN;Reddish South|53.4359|-2.1590|RDS;Redditch|52.3063|-1.9452|RDC;Redhill|51.2401|-0.1656|RDH;Redland|51.4688|-2.5989|RDA;Redruth|50.2331|-5.2259|RED;Reedham (London)|51.3311|-0.1234|RHM;Reedham (Norfolk)|52.5644|1.5595|REE;Reigate|51.2416|-0.2035|REI;Renton|55.9706|-4.5862|RTN;Reston|55.8499|-2.1926|RSN;Retford|53.3140|-0.9460|RET;Rhiwbina|51.5211|-3.2145|RHI;Rhoose Cardiff Airport|51.3872|-3.3494|RIA;Rhosneigr|53.2348|-4.5058|RHO;Rhyl|53.3184|-3.4891|RHL;Rhymney|51.7591|-3.2895|RHY;Ribblehead|54.2058|-2.3609|RHD;Rice Lane|53.4575|-2.9631|RIL;Richmond|51.4632|-0.3004|RMD;Rickmansworth|51.6404|-0.4730|RIC;Riddlesdown|51.3326|-0.0994|RDD;Ridgmont|52.0266|-0.5949|RID;Riding Mill|54.9491|-1.9719|RDM;Risca & Pontymister|51.6058|-3.0920|RCA;Rishton|53.7638|-2.4202|RIS;Robertsbridge|50.9856|0.4687|RBR;Robroyston|55.8869|-4.1744|RRN;Roby|53.4100|-2.8560|ROB;Rochdale|53.6106|-2.1528|RCD;Roche|50.4189|-4.8307|ROC;Rochester|51.3892|0.5073|RTR;Rochford|51.5813|0.7020|RFD;Rock Ferry|53.3728|-3.0108|RFY;Rogart|57.9890|-4.1582|ROG;Rogerstone|51.5954|-3.0662|ROR;Rolleston|53.0655|-0.9001|ROL;Roman Bridge|53.0443|-3.9213|RMB;Romford|51.5747|0.1826|RMF;Romiley|53.4140|-2.0893|RML;Romsey|50.9926|-1.4927|ROM;Roose|54.1152|-3.1946|ROO;Rose Grove|53.7867|-2.2823|RSG;Rose Hill Marple|53.3962|-2.0765|RSH;Rosyth|56.0454|-3.4263|ROS;Rotherham Central|53.4317|-1.3610|RMC;Rotherhithe|51.5008|-0.0520|ROE;Roughton Road|52.9178|1.2992|RNR;Rowlands Castle|50.8925|-0.9573|RLN;Rowley Regis|52.4773|-2.0309|ROW;Roy Bridge|56.8882|-4.8365|RYB;Roydon|51.7754|0.0365|RYN;Royston|52.0535|-0.0267|RYS;Ruabon|52.9872|-3.0433|RUA;Rufford|53.6344|-2.8080|RUF;Rugby|52.3790|-1.2503|RUG;Rugeley Town|52.7547|-1.9370|RGT;Rugeley Trent Valley|52.7695|-1.9303|RGL;Runcorn|53.3387|-2.7392|RUN;Runcorn East|53.3279|-2.6655|RUE;Ruskington|53.0416|-0.3801|RKT;Ruswarp|54.4699|-0.6278|RUS;Rutherglen|55.8304|-4.2128|RUT;Ryde Esplanade|50.7330|-1.1596|RYD;Ryde Pier Head|50.7390|-1.1604|RYP;Ryde St Johns Road|50.7242|-1.1566|RYR;Ryder Brow|53.4570|-2.1740|RRB;Rye|50.9526|0.7310|RYE;Rye House|51.7694|0.0055|RYH;Salford Central|53.4829|-2.2555|SFD;Salford Crescent|53.4865|-2.2757|SLD;Salfords|51.2014|-0.1621|SAF;Salhouse|52.6756|1.3914|SAH;Salisbury|51.0706|-1.8064|SAL;Saltaire|53.8386|-1.7908|SAE;Saltash|50.4071|-4.2094|STS;Saltburn|54.5834|-0.9752|SLB;Saltcoats|55.6336|-4.7848|SLT;Saltmarshe|53.7221|-0.8092|SAM;Salwick|53.7815|-2.8180|SLW;Sandal & Agbrigg|53.6628|-1.4806|SNA;Sandbach|53.1501|-2.3935|SDB;Sanderstead|51.3487|-0.0930|SNR;Sandhills|53.4295|-2.9920|SDL;Sandhurst|51.3464|-0.8039|SND;Sandling|51.0902|1.0660|SDG;Sandown|50.6571|-1.1625|SAN;Sandplace|50.3876|-4.4648|SDP;Sandwell & Dudley|52.5084|-2.0113|SAD;Sandwich|51.2700|1.3422|SDW;Sandy|52.1249|-0.2807|SDY;Sankey for Penketh|53.3925|-2.6511|SNK;Sanquhar|55.3710|-3.9247|SQH;Sarn|51.5385|-3.5895|SRR;Saundersfoot|51.7220|-4.7181|SDF;Saunderton|51.6758|-0.8256|SDR;Sawbridgeworth|51.8146|0.1602|SAW;Saxilby|53.2672|-0.6640|SXY;Saxmundham|52.2153|1.4900|SAX;Scarborough|54.2791|-0.4062|SCA;Scotscalder|58.4828|-3.5521|SCT;Scotstounhill|55.8850|-4.3530|SCH;Scunthorpe|53.5862|-0.6510|SCU;Sea Mills|51.4795|-2.6497|SML;Seaburn|54.9296|-1.3867|SEB;Seaford|50.7729|0.0999|SEF;Seaforth & Litherland|53.4656|-3.0048|SFL;Seaham|54.8391|-1.3464|SEA;Seamer|54.2407|-0.4170|SEM;Seascale|54.3963|-3.4852|SSC;Seaton Carew|54.6580|-1.2001|SEC;Seaton Delaval|55.0747|-1.5384|SEJ;Seer Green & Jordans|51.6095|-0.6078|SRG;Selby|53.7829|-1.0634|SBY;Selhurst|51.3922|-0.0887|SRS;Sellafield|54.4166|-3.5103|SEL;Selling|51.2773|0.9411|SEG;Selly Oak|52.4419|-1.9356|SLY;Settle|54.0669|-2.2807|SET;Seven Kings|51.5640|0.0963|SVK;Seven Sisters|51.5825|-0.0749|SVS;Sevenoaks|51.2764|0.1819|SEV;Severn Beach|51.5599|-2.6642|SVB;Severn Tunnel Junction|51.5843|-2.7773|STJ;Shadwell|51.5113|-0.0569|SDE;Shalford|51.2143|-0.5668|SFR;Shanklin|50.6338|-1.1798|SHN;Shawfair|55.9177|-3.0902|SFI;Shawford|51.0222|-1.3277|SHW;Shawlands|55.8290|-4.2925|SHL;Sheerness-On-Sea|51.4406|0.7584|SSS;Sheffield|53.3784|-1.4621|SHF;Shelford|52.1495|0.1398|SED;Shenfield|51.6306|0.3306|SNF;Shenstone|52.6390|-1.8445|SEN;Shepherds Bush|51.5060|-0.2180|SPB;Shepherds Well|51.1883|1.2300|SPH;Shepley|53.5888|-1.7048|SPY;Shepperton|51.3971|-0.4475|SHP;Shepreth|52.1146|0.0315|STH;Sherborne|50.9440|-2.5130|SHE;Sherburn-In-Elmet|53.7975|-1.2329|SIE;Sheringham|52.9414|1.2108|SHM;Shettleston|55.8536|-4.1596|SLS;Shieldmuir|55.7774|-3.9579|SDM;Shifnal|52.6660|-2.3717|SFN;Shildon|54.6262|-1.6367|SHD;Shiplake|51.5112|-0.8825|SHI;Shipley|53.8336|-1.7736|SHY;Shippea Hill|52.4302|0.4123|SPP;Shipton|51.8660|-1.5926|SIP;Shirebrook|53.2041|-1.2026|SHB;Shirehampton|51.4842|-2.6792|SHH;Shireoaks|53.3248|-1.1682|SRO;Shirley|52.4035|-1.8456|SRL;Shoeburyness|51.5314|0.7946|SRY;Sholing|50.8967|-1.3644|SHO;Shoreditch High Street|51.5233|-0.0745|SDC;Shoreham (Kent)|51.3321|0.1888|SEH;Shoreham-By-Sea|50.8344|-0.2717|SSE;Shortlands|51.4059|0.0022|SRT;Shotton|53.2135|-3.0377|SHT;Shotts|55.8186|-3.7991|SHS;Shrewsbury|52.7119|-2.7494|SHR;Sidcup|51.4344|0.1033|SID;Sileby|52.7311|-1.1094|SIL;Silecroft|54.2260|-3.3343|SIC;Silkstone Common|53.5354|-1.5630|SLK;Silver Street|51.6154|-0.0674|SLV;Silverdale|54.1693|-2.8038|SVR;Singer|55.9077|-4.4060|SIN;Sittingbourne|51.3421|0.7351|SIT;Skegness|53.1430|0.3339|SKG;Skewen|51.6615|-3.8468|SKE;Skipton|53.9587|-2.0259|SKI;Slade Green|51.4677|0.1903|SGR;Slaithwaite|53.6242|-1.8806|SWT;Slateford|55.9267|-3.2435|SLA;Sleaford|52.9953|-0.4102|SLR;Sleights|54.4609|-0.6625|SLH;Slough|51.5119|-0.5918|SLO;Small Heath|52.4637|-1.8593|SMA;Smallbrook Junction|50.7115|-1.1550|SAB;Smethwick Galton Bridge|52.5018|-1.9806|SGB;Smethwick Rolfe Street|52.4963|-1.9699|SMR;Smithy Bridge|53.6328|-2.1141|SMB;Snaith|53.6932|-1.0277|SNI;Snodland|51.3305|0.4489|SDA;Snowdown|51.2149|1.2132|SWO;Soham|52.3350|0.3281|SOJ;Sole Street|51.3832|0.3782|SOR;Solihull|52.4146|-1.7889|SOL;Somerleyton|52.5102|1.6523|SYT;South Acton|51.4998|-0.2697|SAT;South Bank|54.5840|-1.1763|SBK;South Bermondsey|51.4880|-0.0545|SBM;South Croydon|51.3629|-0.0934|SCY;South Elmsall|53.5952|-1.2853|SES;South Greenford|51.5333|-0.3364|SGN;South Gyle|55.9365|-3.2994|SGL;South Hampstead|51.5414|-0.1788|SOH;South Kenton|51.5701|-0.3084|SOK;South Merton|51.4035|-0.2058|SMO;South Milford|53.7824|-1.2511|SOM;South Ruislip|51.5567|-0.3988|SRU;South Tottenham|51.5804|-0.0718|STO;South Wigston|52.5824|-1.1340|SWS;South Woodham Ferrers|51.6496|0.6065|SOF;Southall|51.5060|-0.3775|STL;Southampton Airport Parkway|50.9506|-1.3636|SOA;Southampton Central|50.9077|-1.4140|SOU;Southampton Town Quay|50.8950|-1.4058|STQ;Southbourne|50.8483|-0.9076|SOB;Southbury|51.6484|-0.0530|SBU;Southease|50.8313|0.0307|SEE;Southend Airport|51.5699|0.7053|SIA;Southend Central|51.5374|0.7117|SOC;Southend East|51.5392|0.7312|SOE;Southend Victoria|51.5429|0.7115|SOV;Southminster|51.6609|0.8354|SMN;Southport|53.6466|-3.0022|SOP;Southwick|50.8325|-0.2371|SWK;Sowerby Bridge|53.7079|-1.9076|SOW;Spalding|52.7884|-0.1567|SPA;Spean Bridge|56.8899|-4.9216|SBR;Spital|53.3399|-2.9939|SPI;Spondon|52.9123|-1.4106|SPO;Spooner Row|52.5351|1.0861|SPN;Spring Road|52.4439|-1.8367|SRI;Springburn|55.8819|-4.2302|SPR;Springfield|56.2949|-3.0529|SPF;Squires Gate|53.7770|-3.0502|SQU;St Albans|51.7505|-0.3277|SAC;St Albans Abbey|51.7447|-0.3424|SAA;St Andrews Road|51.5124|-2.6964|SAR;St Annes-On-The-Sea|53.7532|-3.0290|SAS;St Austell|50.3396|-4.7893|SAU;St Bees|54.4925|-3.5913|SBS;St Budeaux Ferry Road|50.4012|-4.1867|SBF;St Budeaux Victoria Road|50.4022|-4.1878|SBV;St Columb Road|50.3990|-4.9409|SCR;St Denys|50.9220|-1.3882|SDN;St Erth|50.1706|-5.4439|SER;St Germans|50.3944|-4.3088|SGM;St Helens Central|53.4527|-2.7300|SNH;St Helens Junction|53.4335|-2.6999|SHJ;St Helier|51.3895|-0.1989|SIH;St Ives|50.2088|-5.4772|SIV;St James Street|51.5812|-0.0322|SJS;St James' Park|50.7311|-3.5232|SJP;St Johns|51.4691|-0.0222|SAJ;St Keyne|50.4228|-4.4633|SKN;St Leonards Warrior Square|50.8559|0.5603|SLQ;St Margarets (Herts)|51.7878|0.0008|SMT;St Margarets (London)|51.4552|-0.3202|SMG;St Mary Cray|51.3947|0.1057|SMY;St Michaels|53.3759|-2.9535|STM;St Neots|52.2314|-0.2472|SNO;St Peters|54.9107|-1.3839|STZ;Stafford|52.8036|-2.1226|STA;Staines|51.4323|-0.5029|SNS;Stallingborough|53.5872|-0.1834|SLL;Stalybridge|53.4841|-2.0642|SYB;Stamford|52.6478|-0.4801|SMD;Stamford Hill|51.5750|-0.0763|SMH;Stanford-Le-Hope|51.5142|0.4229|SFO;Stanlow & Thornton|53.2780|-2.8413|SNT;Stansted Airport|51.8890|0.2616|SSD;Stansted Mountfitchet|51.9015|0.1996|SST;Staplehurst|51.1719|0.5506|SPU;Stapleton Road|51.4674|-2.5663|SRD;Starbeck|53.9990|-1.5011|SBE;Starcross|50.6277|-3.4478|SCS;Staveley|54.3756|-2.8190|SVL;Stechford|52.4852|-1.8110|SCF;Steeton & Silsden|53.9001|-1.9448|SON;Stepps|55.8901|-4.1404|SPS;Stevenage|51.9018|-0.2071|SVG;Stevenston|55.6343|-4.7501|STV;Stewartby|52.0690|-0.5208|SWR;Stewarton|55.6821|-4.5182|STT;Stirling|56.1197|-3.9343|STG;Stockport|53.4055|-2.1630|SPT;Stocksfield|54.9468|-1.9172|SKS;Stocksmoor|53.5943|-1.7235|SSM;Stockton|54.5697|-1.3178|STK;Stoke Mandeville|51.7879|-0.7843|SKM;Stoke Newington|51.5651|-0.0724|SKW;Stoke-On-Trent|53.0080|-2.1811|SOT;Stone|52.9083|-2.1550|SNE;Stone Crossing|51.4514|0.2634|SCG;Stonebridge Park|51.5441|-0.2762|SBP;Stonegate|51.0202|0.3640|SOG;Stonehaven|56.9669|-2.2253|STN;Stonehouse|51.7460|-2.2795|SHU;Stoneleigh|51.3637|-0.2475|SNL;Stourbridge Junction|52.4476|-2.1339|SBJ;Stourbridge Town|52.4556|-2.1419|SBT;Stow|55.6919|-2.8668|SOI;Stowmarket|52.1901|1.0007|SMK;Stranraer|54.9096|-5.0248|STR;Stratford (London)|51.5413|-0.0035|SRA;Stratford International|51.5448|-0.0087|SFA;Stratford-upon-Avon|52.1949|-1.7163|SAV;Stratford-upon-Avon Parkway|52.2064|-1.7307|STY;Strathcarron|57.4226|-5.4292|STC;Strawberry Hill|51.4392|-0.3393|STW;Streatham|51.4258|-0.1315|STE;Streatham Common|51.4186|-0.1361|SRC;Streatham Hill|51.4383|-0.1281|SRH;Streethouse|53.6762|-1.3993|SHC;Strines|53.3749|-2.0335|SRN;Stromeferry|57.3522|-5.5508|STF;Strood|51.3966|0.5003|SOO;Stroud|51.7444|-2.2187|STD;Sturry|51.3010|1.1216|STU;Styal|53.3481|-2.2403|SYA;Sudbury & Harrow Road|51.5545|-0.3167|SUD;Sudbury Hill Harrow|51.5584|-0.3361|SDH;Sudbury (Suffolk)|52.0363|0.7356|SUY;Sugar Loaf|52.0821|-3.6858|SUG;Summerston|55.8988|-4.2922|SUM;Sunbury|51.4183|-0.4174|SUU;Sunderland|54.9062|-1.3824|SUN;Sundridge Park|51.4140|0.0215|SUP;Sunningdale|51.3921|-0.6332|SNG;Sunnymeads|51.4699|-0.5589|SNY;Surbiton|51.3924|-0.3039|SUR;Surrey Quays|51.4934|-0.0478|SQE;Sutton (London)|51.3597|-0.1909|SUO;Sutton Coldfield|52.5648|-1.8252|SUT;Sutton Common|51.3755|-0.1968|SUC;Sutton Parkway|53.1141|-1.2455|SPK;Swale|51.3890|0.7468|SWL;Swanley|51.3927|0.1676|SAY;Swanscombe - George & Dragon|51.4490|0.3116|SWM;Swansea|51.6257|-3.9404|SWA;Swanwick|50.8757|-1.2658|SNW;Sway|50.7845|-1.6099|SWY;Swaythling|50.9411|-1.3765|SWG;Swinderby|53.1693|-0.7027|SWD;Swindon|51.5657|-1.7853|SWI;Swineshead|52.9696|-0.1863|SWE;Swinton (Manchester)|53.5148|-2.3374|SNN;Swinton (South Yorks)|53.4856|-1.3056|SWN;Sydenham|51.4277|-0.0542|SYD;Sydenham Hill|51.4326|-0.0801|SYH;Syon Lane|51.4817|-0.3251|SYL;Syston|52.6941|-1.0825|SYS;Tackley|51.8812|-1.2972|TAC;Tadworth|51.2916|-0.2360|TAD;Taffs Well|51.5412|-3.2639|TAF;Tain|57.8147|-4.0518|TAI;Tal-Y-Cafn|53.2284|-3.8186|TLC;Talsarnau|52.9043|-4.0682|TAL;Talybont|52.7729|-4.0971|TLB;Tame Bridge Parkway|52.5523|-1.9760|TAB;Tamworth|52.6374|-1.6871|TAM;Taplow|51.5235|-0.6815|TAP;Tattenham Corner|51.3088|-0.2425|TAT;Taunton|51.0233|-3.1027|TAU;Taynuilt|56.4309|-5.2398|TAY;Teddington|51.4243|-0.3330|TED;Teesside Airport|54.5181|-1.4253|TEA;Teignmouth|50.5480|-3.4947|TGM;Telford Central|52.6811|-2.4412|TFC;Templecombe|51.0016|-2.4173|TMC;Tenby|51.6729|-4.7073|TEN;Teynham|51.3336|0.8071|TEY;Thames Ditton|51.3891|-0.3392|THD;Thanet Parkway|51.3308|1.3618|THP;Thatcham|51.3938|-1.2430|THA;Thatto Heath|53.4366|-2.7594|THH;The Hawthorns|52.5057|-1.9650|THW;The Lakes|52.3591|-1.8447|TLK;Theale|51.4334|-1.0750|THE;Theobalds Grove|51.6922|-0.0352|TEO;Thetford|52.4192|0.7453|TTF;Thirsk|54.2285|-1.3726|THI;Thornaby|54.5592|-1.3017|TBY;Thorne North|53.6163|-0.9720|TNN;Thorne South|53.6033|-0.9553|TNS;Thornford|50.9107|-2.5791|THO;Thornliebank|55.8111|-4.3117|THB;Thornton Abbey|53.6543|-0.3230|TNA;Thornton Heath|51.3992|-0.1010|TTH;Thorntonhall|55.7683|-4.2506|THT;Thorpe Bay|51.5377|0.7619|TPB;Thorpe Culvert|53.1231|0.1998|TPC;Thorpe-Le-Soken|51.8479|1.1604|TLS;Three Bridges|51.1175|-0.1611|TBD;Three Oaks|50.9010|0.6132|TOK;Thurgarton|53.0292|-0.9622|THU;Thurnscoe|53.5455|-1.3084|THC;Thurso|58.5901|-3.5275|THS;Thurston|52.2497|0.8083|TRS;Tilbury Town|51.4629|0.3537|TIL;Tile Hill|52.3952|-1.5973|THL;Tilehurst|51.4713|-1.0298|TLH;Tipton|52.5304|-2.0655|TIP;Tir-Phil|51.7209|-3.2464|TIR;Tisbury|51.0610|-2.0788|TIS;Tiverton Parkway|50.9175|-3.3600|TVP;Todmorden|53.7136|-2.1000|TOD;Tolworth|51.3768|-0.2801|TOL;Ton Pentre|51.6479|-3.4858|TPN;Tonbridge|51.1911|0.2697|TON;Tondu|51.5475|-3.5952|TDU;Tonfanau|52.6138|-4.1239|TNF;Tonypandy|51.6198|-3.4490|TNP;Tooting|51.4198|-0.1613|TOO;Topsham|50.6860|-3.4637|TOP;Torquay|50.4611|-3.5430|TQY;Torre|50.4727|-3.5462|TRR;Totnes|50.4356|-3.6883|TOT;Tottenham Court Road|51.5153|-0.1325|TCR;Tottenham Hale|51.5883|-0.0599|TOM;Totton|50.9177|-1.4831|TTN;Town Green|53.5428|-2.9045|TWN;Trafford Park|53.4548|-2.3117|TRA;Trefforest|51.5919|-3.3250|TRF;Trefforest Estate|51.5682|-3.2902|TRE;Trehafod|51.6097|-3.3806|TRH;Treherbert|51.6716|-3.5358|TRB;Treorchy|51.6574|-3.5060|TRY;Trimley|51.9767|1.3194|TRM;Tring|51.8003|-0.6223|TRI;Troed-Y-Rhiw|51.7120|-3.3464|TRD;Troon|55.5427|-4.6555|TRN;Trowbridge|51.3200|-2.2143|TRO;Truro|50.2640|-5.0642|TRU;Tulloch|56.8840|-4.7015|TUL;Tulse Hill|51.4397|-0.1051|TUH;Tunbridge Wells|51.1301|0.2624|TBW;Turkey Street|51.6732|-0.0470|TUR;Tutbury & Hatton|52.8643|-1.6821|TUT;Tweedbank|55.6059|-2.7590|TWB;Twickenham|51.4503|-0.3291|TWI;Twyford|51.4754|-0.8631|TWY;Ty Croes|53.2225|-4.4740|TYC;Ty Glas|51.5217|-3.1971|TGS;Tygwyn|52.8937|-4.0786|TYG;Tyndrum Lower|56.4336|-4.7134|TYL;Tyseley|52.4539|-1.8386|TYS;Tywyn|52.5854|-4.0934|TYW;Uckfield|50.9687|0.0966|UCK;Uddingston|55.8237|-4.0863|UDD;Ulceby|53.6195|-0.3006|ULC;Ulleskelf|53.8533|-1.2144|ULL;Ulverston|54.1919|-3.0973|ULV;Umberleigh|50.9967|-3.9822|UMB;University (Birmingham)|52.4516|-1.9362|UNI;Uphall|55.9190|-3.5019|UHA;Upholland|53.5282|-2.7413|UPL;Upminster|51.5593|0.2519|UPM;Upper Halliford|51.4132|-0.4308|UPH;Upper Holloway|51.5637|-0.1293|UHL;Upper Tyndrum|56.4346|-4.7036|UTY;Upper Warlingham|51.3086|-0.0778|UWL;Upton|53.3864|-3.0841|UPT;Upwey|50.6484|-2.4667|UPW;Urmston|53.4482|-2.3534|URM;Uttoxeter|52.8968|-1.8565|UTT;Valley|53.2813|-4.5634|VAL;Vauxhall|51.4858|-0.1227|VXH;Virginia Water|51.4013|-0.5624|VIR;Waddon|51.3673|-0.1174|WDO;Wadhurst|51.0734|0.3125|WAD;Wainfleet|53.1054|0.2348|WFL;Wakefield Kirkgate|53.6790|-1.4883|WKK;Wakefield Westgate|53.6822|-1.5056|WKF;Walkden|53.5198|-2.3957|WKD;Wallasey Grove Road|53.4280|-3.0698|WLG;Wallasey Village|53.4230|-3.0692|WLV;Wallington|51.3602|-0.1506|WLT;Wallyford|55.9405|-3.0148|WAF;Walmer|51.2032|1.3825|WAM;Walsall|52.5843|-1.9852|WSL;Walsden|53.6965|-2.1048|WDN;Waltham Cross|51.6848|-0.0268|WLC;Walthamstow Central|51.5831|-0.0197|WHC;Walthamstow Queens Road|51.5814|-0.0241|WMW;Walton (Merseyside)|53.4563|-2.9658|WAO;Walton-On-Thames|51.3729|-0.4143|WAL;Walton-On-The-Naze|51.8466|1.2682|WON;Wanborough|51.2446|-0.6676|WAN;Wandsworth Common|51.4461|-0.1635|WSW;Wandsworth Road|51.4700|-0.1384|WWR;Wandsworth Town|51.4608|-0.1877|WNT;Wanstead Park|51.5518|0.0261|WNP;Wapping|51.5044|-0.0560|WPE;Warblington|50.8534|-0.9672|WBL;Ware|51.8081|-0.0287|WAR;Wareham|50.6929|-2.1153|WRM;Wargrave|51.4982|-0.8766|WGV;Warminster|51.2067|-2.1775|WMN;Warnham|51.0933|-0.3292|WNH;Warrington Bank Quay|53.3859|-2.6032|WBQ;Warrington Central|53.3919|-2.5924|WAC;Warrington West|53.3937|-2.6369|WAW;Warwick|52.2869|-1.5822|WRW;Warwick Parkway|52.2860|-1.6123|WRP;Water Orton|52.5184|-1.7435|WTO;Waterbeach|52.2627|0.1966|WBC;Wateringbury|51.2497|0.4223|WTR;Waterloo (Merseyside)|53.4750|-3.0255|WLO;Watford High Street|51.6522|-0.3925|WFH;Watford Junction|51.6639|-0.3961|WFJ;Watford North|51.6751|-0.3903|WFN;Watlington|52.6727|0.3827|WTG;Watton-At-Stone|51.8565|-0.1194|WAS;Waun-Gron Park|51.4883|-3.2297|WNG;Wavertree Technology Park|53.4051|-2.9230|WAV;Wedgwood|52.9518|-2.1711|WED;Weeley|51.8530|1.1152|WEE;Weeton|53.9233|-1.5813|WET;Welham Green|51.7363|-0.2100|WMG;Welling|51.4650|0.1019|WLI;Wellingborough|52.3039|-0.6765|WEL;Wellington (Shropshire)|52.7014|-2.5167|WLN;Welshpool|52.6580|-3.1394|WLP;Welwyn Garden City|51.8009|-0.2038|WGC;Welwyn North|51.8242|-0.1920|WLW;Wem|52.8563|-2.7188|WEM;Wembley Central|51.5523|-0.2967|WMB;Wembley Stadium|51.5540|-0.2850|WCX;Wemyss Bay|55.8763|-4.8893|WMS;Wendover|51.7619|-0.7478|WND;Wennington|54.1235|-2.5875|WNN;West Allerton|53.3691|-2.9070|WSA;West Brompton|51.4873|-0.1953|WBP;West Byfleet|51.3394|-0.5055|WBY;West Calder|55.8538|-3.5670|WCL;West Croydon|51.3785|-0.1018|WCY;West Drayton|51.5098|-0.4725|WDT;West Dulwich|51.4404|-0.0906|WDU;West Ealing|51.5131|-0.3208|WEA;West Ham|51.5281|0.0046|WEH;West Hampstead|51.5473|-0.1920|WHD;West Hampstead Thameslink|51.5486|-0.1924|WHP;West Horndon|51.5679|0.3407|WHR;West Kilbride|55.6968|-4.8514|WKB;West Kirby|53.3732|-3.1838|WKI;West Malling|51.2921|0.4187|WMA;West Norwood|51.4316|-0.1035|WNW;West Ruislip|51.5695|-0.4370|WRU;West Runton|52.9355|1.2455|WRN;West St Leonards|50.8532|0.5400|WLD;West Sutton|51.3663|-0.2045|WSU;West Wickham|51.3815|-0.0147|WWI;West Worthing|50.8181|-0.3930|WWO;Westbury|51.2663|-2.1997|WSB;Westcliff|51.5374|0.6921|WCF;Westcombe Park|51.4842|0.0186|WCB;Westenhanger|51.0949|1.0382|WHA;Wester Hailes|55.9144|-3.2838|WTA;Westerfield|52.0811|1.1662|WFI;Westerton|55.9048|-4.3351|WES;Westgate-On-Sea|51.3814|1.3384|WGA;Westhoughton|53.5558|-2.5238|WHG;Weston Milton|51.3486|-2.9422|WNM;Weston-Super-Mare|51.3445|-2.9723|WSM;Wetheral|54.8837|-2.8320|WRL;Weybridge|51.3614|-0.4581|WYB;Weymouth|50.6159|-2.4549|WEY;Whaley Bridge|53.3303|-1.9847|WBR;Whalley|53.8242|-2.4122|WHE;Whatstandwell|53.0831|-1.5043|WTS;Whifflet|55.8538|-4.0186|WFF;Whimple|50.7683|-3.3542|WHM;Whinhill|55.9384|-4.7467|WNL;Whiston|53.4139|-2.7964|WHN;Whitby|54.4843|-0.6145|WTB;Whitchurch (Cardiff)|51.5206|-3.2222|WHT;Whitchurch (Hampshire)|51.2376|-1.3387|WCH;Whitchurch (Shropshire)|52.9680|-2.6715|WTC;White Hart Lane|51.6046|-0.0708|WHL;White Notley|51.8393|0.5953|WNY;Whitechapel|51.5198|-0.0601|ZLW;Whitecraigs|55.7903|-4.3103|WCR;Whitehaven|54.5529|-3.5868|WTH;Whitland|51.8180|-4.6145|WTL;Whitley Bridge|53.6991|-1.1589|WBD;Whitlocks End|52.3918|-1.8515|WTE;Whitstable|51.3577|1.0344|WHI;Whittlesea|52.5496|-0.1181|WLE;Whittlesford Parkway|52.1036|0.1657|WLF;Whitton|51.4495|-0.3578|WTN;Whitwell|53.2800|-1.2002|WWL;Whyteleafe|51.3099|-0.0810|WHY;Whyteleafe South|51.3035|-0.0777|WHS;Wick|58.4418|-3.0980|WCK;Wickford|51.6150|0.5191|WIC;Wickham Market|52.1514|1.3987|WCM;Widdrington|55.2414|-1.6162|WDD;Widnes|53.3785|-2.7336|WID;Widney Manor|52.3962|-1.7736|WMR;Wigan North Western|53.5434|-2.6330|WGN;Wigan Wallgate|53.5454|-2.6338|WGW;Wigton|54.8294|-3.1644|WGT;Wildmill|51.5198|-3.5803|WMI;Willesden Junction|51.5322|-0.2435|WIJ;Williamwood|55.7940|-4.2905|WLM;Willington|52.8534|-1.5641|WIL;Wilmcote|52.2226|-1.7555|WMC;Wilmslow|53.3271|-2.2260|WML;Wilnecote|52.6108|-1.6795|WNE;Wimbledon|51.4220|-0.2052|WIM;Wimbledon Chase|51.4102|-0.2148|WBO;Winchelsea|50.9339|0.7025|WSE;Winchester|51.0673|-1.3206|WIN;Winchfield|51.2845|-0.9073|WNF;Winchmore Hill|51.6339|-0.1013|WIH;Windermere|54.3795|-2.9033|WDM;Windsor & Eton Central|51.4833|-0.6106|WNC;Windsor & Eton Riverside|51.4863|-0.6058|WNR;Winnersh|51.4308|-0.8780|WNS;Winnersh Triangle|51.4368|-0.8918|WTI;Winsford|53.1905|-2.4947|WSF;Wishaw|55.7722|-3.9263|WSH;Willenhall|52.5819|-2.0547|WIA;Witham|51.8059|0.6394|WTM;Witley|51.1331|-0.6460|WTY;Witton|52.5122|-1.8839|WTT;Wivelsfield|50.9644|-0.1207|WVF;Wivenhoe|51.8566|0.9562|WIV;Woburn Sands|52.0182|-0.6541|WOB;Woking|51.3185|-0.5578|WOK;Wokingham|51.4119|-0.8430|WKM;Woldingham|51.2895|-0.0510|WOH;Wolverhampton|52.5880|-2.1202|WVH;Wolverton|52.0660|-0.8048|WOL;Wombwell|53.5174|-1.4163|WOM;Wood End|52.3441|-1.8444|WDE;Wood Street|51.5873|-0.0022|WST;Woodbridge|52.0903|1.3179|WDB;Woodgrange Park|51.5492|0.0447|WGR;Woodhall|55.9314|-4.6566|WDL;Woodhouse|53.3638|-1.3574|WDH;Woodlesford|53.7570|-1.4433|WDS;Woodley|53.4292|-2.0933|WLY;Woodmansterne|51.3191|-0.1539|WME;Woodsmoor|53.3861|-2.1413|WSR;Wool|50.6815|-2.2208|WOO;Woolston|50.8990|-1.3766|WLS;Woolwich|51.4920|0.0706|WWC;Woolwich Arsenal|51.4898|0.0699|WWA;Woolwich Dockyard|51.4911|0.0549|WWD;Wootton Wawen|52.2658|-1.7846|WWW;Worcester Foregate Street|52.1953|-2.2208|WOF;Worcester Park|51.3816|-0.2454|WCP;Worcester Shrub Hill|52.1950|-2.2093|WOS;Worcestershire Parkway|52.1562|-2.1597|WOP;Workington|54.6451|-3.5586|WKG;Worksop|53.3116|-1.1229|WRK;Worle|51.3580|-2.9097|WOR;Worplesdon|51.2879|-0.5824|WPL;Worstead|52.7773|1.4043|WRT;Worthing|50.8188|-0.3759|WRH;Wrabness|51.9395|1.1717|WRB;Wraysbury|51.4577|-0.5419|WRY;Wrenbury|53.0193|-2.5961|WRE;Wressle|53.7728|-0.9237|WRS;Wrexham Central|53.0463|-2.9996|WXC;Wrexham General|53.0506|-3.0015|WRX;Wye|51.1855|0.9292|WYE;Wylam|54.9750|-1.8141|WYM;Wylde Green|52.5456|-1.8315|WYL;Wymondham|52.5654|1.1181|WMD;Wythall|52.3801|-1.8655|WYT;Yalding|51.2267|0.4122|YAL;Yardley Wood|52.4210|-1.8546|YRD;Yarm|54.4938|-1.3515|YRM;Yate|51.5414|-2.4322|YAE;Yatton|51.3910|-2.8278|YAT;Yeoford|50.7768|-3.7261|YEO;Yeovil Junction|50.9248|-2.6122|YVJ;Yeovil Pen Mill|50.9445|-2.6135|YVP;Yetminster|50.8957|-2.5738|YET;Ynyswen|51.6650|-3.5215|YNW;Yoker|55.8928|-4.3875|YOK;York|53.9580|-1.0932|YRK;Yorton|52.8090|-2.7365|YRT;Ystrad Mynach|51.6405|-3.2418|YSM;Ystrad Rhondda|51.6436|-3.4669|YSR"
    .split(';')
    .map(r => {
      const [n, a, b, c] = r.split('|');
      return {name: n, lat: +a, lon: +b, crs: c, type: 'station'};
    });
const nearSt = (p, max) =>
  STATIONS.map(s => ({...s, d: hav(p, s)}))
    .filter(s => s.d <= max)
    .sort((a, b) => a.d - b.d);

/* Turns typed text (postcode, town, landmark) into a point in the UK. */
async function geocode(q) {
  q = q.trim();
  if (/^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i.test(q)) {
    const j = await getJSON('https://api.postcodes.io/postcodes/' + encodeURIComponent(q.replace(/\s+/g, '')));
    return {lat: j.result.latitude, lon: j.result.longitude, label: j.result.postcode};
  }
  const j = await getJSON(
    'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=gb&q=' + encodeURIComponent(q)
  );
  if (!j.length) throw new Error('Couldn’t find that place in the UK. Try a postcode.');
  return {lat: +j[0].lat, lon: +j[0].lon, label: j[0].display_name.split(',').slice(0, 2).join(',')};
}

const PROFILES = {
  hike: ['hiking-mountain', 'shortest'],
  road: ['fastbike-lowtraffic', 'fastbike', 'trekking'],
  trail: ['mtb-zossebart', 'trekking']
};
/* Asks BRouter for a route through the given points; falls back to the OSRM servers if every BRouter profile fails.
   alt picks one of BRouter's alternative routes. Returns {coords, km, ascent, rural, check}. */
async function route(pts, act, alt) {
  alt = alt | 0;
  const ll = pts.map(p => p.lon.toFixed(5) + ',' + p.lat.toFixed(5));
  let lastErr;
  for (const prof of profOK[act] ? [profOK[act]] : PROFILES[act]) {
    try {
      const j = await getJSON(
        `https://brouter.de/brouter?lonlats=${ll.join('|')}&profile=${prof}&alternativeidx=${alt}&format=geojson`
      );
      const f = j.features[0];
      profOK[act] = prof;
      return {
        coords: f.geometry.coordinates.map(c => [c[1], c[0], c[2]]),
        km: +f.properties['track-length'] / 1000,
        ascent: +f.properties['filtered ascend'] || 0,
        rural: ruralShare(f.properties.messages),
        check: typeof routeCheck === 'function' ? routeCheck(f.properties.messages, act) : null
      };
    } catch (e) {
      lastErr = e;
      if (alt || /position|not mapped|island|no track/i.test(e.message)) throw e;
    }
  }
  try {
    const svc = act === 'hike' ? 'routed-foot' : 'routed-bike';
    const j = await getJSON(
      `https://routing.openstreetmap.de/${svc}/route/v1/driving/${ll.join(';')}?overview=full&geometries=geojson`
    );
    const r = j.routes[0];
    return {coords: r.geometry.coordinates.map(c => [c[1], c[0]]), km: r.distance / 1000, ascent: null};
  } catch (e) {
    throw lastErr || e;
  }
}

const RURAL = {
  track: 1,
  path: 1,
  bridleway: 1,
  byway: 1,
  unclassified: 0.8,
  tertiary: 0.5,
  tertiary_link: 0.5,
  cycleway: 0.6,
  steps: 0.5,
  road: 0.5,
  service: 0.3,
  secondary: 0.2,
  secondary_link: 0.2,
  primary: 0.1,
  primary_link: 0.1,
  residential: 0,
  living_street: 0,
  pedestrian: 0,
  trunk: 0,
  trunk_link: 0
};
/* Share of the route (0–1) on countryside paths and lanes, read from BRouter's per-segment way tags. */
function ruralShare(m) {
  if (!Array.isArray(m) || m.length < 2) return null;
  const H = m[0],
    di = H.indexOf('Distance'),
    wi = H.indexOf('WayTags');
  if (di < 0 || wi < 0) return null;
  let tot = 0,
    ru = 0;
  for (const row of m.slice(1)) {
    const d = +row[di] || 0,
      w = String(row[wi] || ''),
      hw = (w.match(/highway=(\w+)/) || [])[1];
    const v = hw === 'footway' ? (/sidewalk|crossing/.test(w) ? 0 : 0.7) : (RURAL[hw] ?? 0.5);
    tot += d;
    ru += d * v;
  }
  return tot ? ru / tot : null;
}
const BANDS = {
  hike: {easy: [0, 80], mod: [80, 200], hard: [200, 1e4]},
  road: {easy: [0, 35], mod: [35, 75], hard: [75, 1e4]},
  trail: {easy: [0, 50], mod: [50, 110], hard: [110, 1e4]}
};
/* Feet of climbing per mile: how hilly a route is. */
const fpm = r => (r.ascent == null ? null : (r.ascent * 3.281) / Math.max(0.1, r.km / KM));
/* The options that decide which of several candidate routes is best. */
function prefs() {
  return {diff: val('diff'), country: $('#country').checked, act: val('act')};
}
/* Scores a candidate route against what was asked for: lower is better. Penalises missing the distance
   (asym: going over counts more than falling short), the wrong hilliness, too little countryside, and (round
   routes) ground walked twice. */
function quality(r, T, P, asym) {
  const e = asym ? (r.km > T ? ((r.km - T) / T) * 1.6 : (T - r.km) / T) : Math.abs(r.km - T) / T;
  let q = e * 2;
  const f = fpm(r);
  if (P.diff !== 'any' && f != null) {
    const [lo, hi] = BANDS[P.act][P.diff];
    q += (f < lo ? (lo - f) / Math.max(lo, 30) : f > hi ? (f - hi) / hi : 0) * (P.diff === 'hard' ? 0.9 : 0.6);
    if (P.diff === 'hard') q -= Math.min(f, 400) / 4000;
  }
  if (P.country && r.rural != null) q += (1 - r.rural) * 0.6;
  if (r.rep) q += (r.rep / r.km) * 2.5; // loops only: ground walked twice (10% repeated counts like 12% off the distance)
  return q;
}

/* ---------- planners ---------- */
async function fit(make, target, act, label, quiet, go = route) {
  let s = 1,
    off = 0,
    best = null,
    fails = 0;
  for (let i = 0; i < (quiet ? 4 : 6); i++) {
    if (!quiet) statusMsg(`${label} (attempt ${i + 1})…`, 'busy');
    let r;
    try {
      r = await go(make(s, off), act);
    } catch (e) {
      if (++fails > 3) throw e;
      off += 40;
      continue;
    }
    const err = Math.abs(r.km - target) / target;
    if (!best || err < best.err) best = {...r, err};
    if (err < 0.05) break;
    s *= clamp(target / r.km, 0.55, 1.8);
  }
  if (!best) throw new Error('No route found from here. Try a different start point.');
  return best;
}
/* Round trip: a rough diamond of waypoints around a centre on the chosen bearing, scaled until the distance fits. */
function planRound(T, act, brg, q) {
  const r0 = T / (2 * Math.PI * 1.25);
  return fit(
    (s, o) => {
      const b = brg + o,
        c = dest(start, b, r0 * s);
      return [start, dest(c, b - 90, r0 * s), dest(c, b, r0 * s), dest(c, b + 90, r0 * s), start];
    },
    T,
    act,
    'Drawing your loop',
    q,
    routeLoop
  );
}
/* A loop through the given points, without dead-end branches where it can: if the route walks up a path to a turning
   point and back down the same way, that turning point moves to the junction the branch leaves from and the loop is
   planned once more, kept if it repeats less. Adds rep: km walked twice (see src/loop.ts). fit() then rescales the
   loop to the distance, so a trimmed loop still comes out the right length. */
async function routeLoop(pts, act) {
  let r = await route(pts, act);
  r.rep = Loop.repeatKm(r.coords);
  const sp = r.rep > 0.2 && r.rep / r.km > 0.06 ? Loop.spurs(r.coords, pts) : []; // small repeats aren’t worth a second request
  if (sp.length) {
    const p2 = pts.slice();
    sp.forEach(x => (p2[x.at] = x.base));
    try {
      const r2 = await route(p2, act);
      r2.rep = Loop.repeatKm(r2.coords);
      if (r2.rep < r.rep) r = r2;
    } catch (e) {}
  }
  return r;
}
/* Straight out on a bearing until the route distance fits (used for half way & back and one-way trips). */
function planLine(T, act, brg, label, q) {
  return fit((s, o) => [start, dest(start, brg + o, (T / 1.3) * s)], T, act, label, q);
}
/* When difficulty or countryside matters, plans several routes on different bearings at once and keeps the best by
   quality(). Otherwise plans one, and for a loop that still doubles back, two more on other bearings. */
async function best(fn, T, brg, fixed, loop) {
  const P = prefs(),
    n = P.diff === 'any' && !P.country ? 1 : P.diff === 'hard' ? 5 : 3;
  if (n === 1) {
    const r = await fn(brg, false);
    // a loop that still doubles back by more than 8%: try two other directions as well and keep the best
    if (!loop || !(r.rep / r.km > 0.08)) return r;
    statusMsg('Looking for a loop that doesn’t double back…', 'busy');
    const more = await Promise.allSettled([brg + 120, brg + 240].map(b => fn(fixed ? brg + (b - brg) / 4 : b, true)));
    const ok = [r, ...more.filter(x => x.status === 'fulfilled').map(x => x.value)];
    ok.forEach(x => (x.q = quality(x, T, P)));
    return ok.sort((a, b) => a.q - b.q)[0];
  }
  const brs = fixed
    ? (n === 5 ? [-50, -25, 0, 25, 50] : [-35, 0, 35]).map(x => brg + x)
    : Array.from({length: n}, (_, i) => brg + (i * 360) / n);
  statusMsg(
    `Comparing ${n} routes to find the best ${P.diff === 'hard' ? 'hilly ' : P.diff === 'easy' ? 'flat ' : ''}${P.country ? 'countryside ' : ''}option…`,
    'busy'
  );
  const res = await Promise.allSettled(brs.map(b => fn(b, true)));
  const ok = res.filter(r => r.status === 'fulfilled').map(r => r.value);
  if (!ok.length) throw res[0].reason;
  ok.forEach(r => (r.q = quality(r, T, P)));
  return ok.sort((a, b) => a.q - b.q)[0];
}
/* Full distance: finds a station (or town) about the right distance away and routes to it, so you can get home. */
async function planToEnd(T, act, brg, anyDir, kind) {
  statusMsg(
    kind === 'town'
      ? 'Finding towns and villages at about the right distance…'
      : 'Finding stations at about the right distance…',
    'busy'
  );
  let cand = STATIONS.map(s => ({...s, d: hav(start, s)})).filter(s => s.d > T / 2.4 && s.d < T / 1.02);
  if (kind === 'town') {
    try {
      const j = await overpass(
        `node["place"~"^(town|village)$"](around:${Math.round(T * 1000)},${start.lat},${start.lon});out;`
      );
      cand = cand.concat(
        j.elements
          .filter(e => e.tags && e.tags.name && e.lat)
          .map(e => ({name: e.tags.name, lat: e.lat, lon: e.lon, type: e.tags.place, d: hav(start, e)}))
          .filter(s => s.d > T / 2.4 && s.d < T / 1.02)
      );
    } catch (e) {}
  }
  if (!cand.length) return null;
  cand.forEach(s => {
    const est = s.d * 1.3;
    s.score =
      Math.abs(est - T * 0.95) +
      (est > T * 1.05 ? (est - T) * 2 : 0) +
      (anyDir ? 0 : (angDiff(brgTo(start, s), brg) / 180) * T * 0.8) +
      Math.random() * T * 0.08;
  });
  cand.sort((a, b) => a.score - b.score);
  const P = prefs();
  let best = null;
  for (let k = 0; k < 3; k++) {
    const batch = cand.slice(k * 4, k * 4 + 4);
    if (!batch.length) break;
    statusMsg(`Checking routes to ${batch.map(c => c.name).join(', ')}…`, 'busy');
    const res = await Promise.allSettled(
      batch.map(s => route([start, s], act).then(r => ({...r, err: quality(r, T, P, true), place: s})))
    );
    for (const r of res) if (r.status === 'fulfilled' && (!best || r.value.err < best.err)) best = r.value;
    if (best && best.err < 0.2 && ((P.diff === 'any' && !P.country) || k > 0)) break;
  }
  return best;
}
function setRadio(n, v) {
  const el = document.querySelector(`input[name=${n}][value="${v}"]`);
  if (el) el.checked = true;
}

/* "Are you sure?" before anything is deleted or replaced. Resolves true when confirmed. */
function confirmBox(msg, ok = 'Delete') {
  return new Promise(done => {
    const ov = document.createElement('div');
    ov.className = 'cfm-ov';
    ov.innerHTML = `<div class="cfm" role="alertdialog" aria-modal="true" aria-labelledby="cfmMsg"><p id="cfmMsg">${esc(msg)}</p><div class="cfm-btns"><button type="button" class="pill" data-cf="0">Cancel</button><button type="button" class="pill cfm-ok" data-cf="1">${esc(ok)}</button></div></div>`;
    const close = v => {
      ov.remove();
      done(v);
    };
    ov.addEventListener('click', e => {
      const b = e.target.closest('[data-cf]');
      if (b) close(b.dataset.cf === '1');
      else if (e.target === ov) close(false);
    });
    document.body.appendChild(ov);
    ov.querySelector('[data-cf="0"]').focus();
  });
}
