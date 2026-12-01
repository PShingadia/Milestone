/* Milestone · ai.js: Ask Claude: the AI route assistant.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
/* ---------- Ask Claude: AI route assistant (Claude via the Supabase "coach" function) ---------- */
const AI = {
  turn: 0,
  url: 'https://ueugtaozmvxwjhdffkib.supabase.co',
  key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVldWd0YW96bXZ4d2poZGZma2liIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4MDEwMzEsImV4cCI6MjExMTM3NzAzMX0.aUukdDhqUoJGmU4dtoZphrQ5N_hLP37dCBpcaB8jQCA',
  client: null,
  busy: false,
  used: null,
  limit: 20,
  hist: [],
  speak: true
};
try {
  const s = JSON.parse(localStorage.getItem('milestone-ai') || '{}');
  AI.hist = s.hist || [];
  if (s.speak === false) AI.speak = false;
  if (s.limit) AI.limit = s.limit;
} catch (e) {}
function aiSave() {
  try {
    localStorage.setItem('milestone-ai', JSON.stringify({hist: AI.hist.slice(-16), speak: AI.speak, limit: AI.limit}));
  } catch (e) {}
}
function loadSupabase() {
  return new Promise((ok, bad) => {
    if (window.supabase) return ok();
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js';
    s.onload = () => ok();
    s.onerror = () => bad(new Error('Couldn’t load the sign-in library. Check your signal.'));
    document.head.appendChild(s);
  });
}
async function aiClient() {
  if (AI.client) return AI.client;
  await loadSupabase();
  AI.client = window.supabase.createClient(AI.url, AI.key, {
    auth: {persistSession: true, autoRefreshToken: true, storageKey: 'milestone-auth'}
  });
  return AI.client;
}
async function aiSession() {
  const c = await aiClient();
  const {data} = await c.auth.getSession();
  return data.session;
}
function aiShowAuth(show, msg) {
  $('#aiAuth').hidden = !show;
  $('#aiAsk').hidden = show;
  if (msg != null) $('#aiAuthMsg').textContent = msg;
}
async function aiAuthState() {
  try {
    const s = await aiSession();
    $('#aiWho').textContent = s ? 'Signed in as ' + s.user.email : '';
    $('#aiOut').hidden = !$('#aiOut').innerHTML;
    aiShowAuth(false);
    $('#aiSignOut').hidden = !s;
    return s;
  } catch (e) {
    return null;
  }
}
function aiFmt(t) {
  return esc(t)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .split(/\n+/)
    .filter(Boolean)
    .map(l => '<p>' + l.replace(/^[-•]\s+/, '• ') + '</p>')
    .join('');
}
/* How many Ask Claude requests are left today. */
function aiUsage() {
  const u =
    AI.used != null
      ? Math.max(0, AI.limit - AI.used) + ' of ' + AI.limit + ' AI requests left today'
      : AI.limit + ' AI requests a day';
  $('#aiUse').textContent = u + ' · uses your Claude API credit';
}
function aiOut(html, cls) {
  const o = $('#aiOut');
  o.hidden = false;
  o.className = 'aiout' + (cls ? ' ' + cls : '');
  o.innerHTML = html;
}
/* What Claude is told about the current plan and options. */
function aiState() {
  const S = {
    act: val('act'),
    trip: val('trip'),
    finish: val('ret'),
    difficulty: val('diff'),
    direction: {any: 'any', 0: 'N', 90: 'E', 180: 'S', 270: 'W'}[val('dir')],
    countryside: $('#country').checked,
    cafe: $('#wantCafe').checked ? {on: true, where: val('cafeWhere')} : {on: false},
    pub: $('#wantPub').checked ? {on: true, where: val('pubWhere')} : {on: false},
    miles: +$('#miles').value || null,
    leave: $('#leaveIn').value || 'now',
    destination: val('trip') === 'to' && DEST ? DEST.name : null,
    back: val('trip') === 'to' ? val('toback') === 'back' : null,
    style: val('trip') === 'to' ? val('tostyle') : null,
    stay: STAYON(),
    // only meaningful for an overnight trip
    ...(STAYON() && {
      stay_where: val('trip') === 'to' && val('toback') === 'one' ? val('stayWhere') : null,
      day1_miles: STAYWAYON() ? +$('#stayMi').value || null : null,
      stop_for_night: STAYWAYON() && STAYWAY ? STAYWAY.name : null,
      leave2: $('#leave2In').value || '09:00'
    })
  };
  const L =
    last && last.data
      ? {
          title: $('#resTitle').textContent,
          miles: +(last.km / KM).toFixed(1),
          climb_ft: last.asc == null ? null : Math.round(last.asc * 3.281),
          hours: last.hours ? +last.hours.toFixed(1) : null,
          finish: last.data.place ? last.data.place.name : null,
          via: (last.data.vias || []).map(v => v.name),
          stops: (last.data.stopRes || []).filter(o => o.pick).map(o => ({kind: o.kind, name: o.pick.name})),
          overnight: aiNight(last.data)
        }
      : null;
  return {
    settings: S,
    start: start
      ? {label: $('#startIn').value || 'set on map', lat: +start.lat.toFixed(4), lon: +start.lon.toFixed(4)}
      : null,
    via: AIVIA.map(v => v.name),
    last_route: L,
    location_available: !!navigator.geolocation
  };
}
/* The two days of an overnight route, for Claude: where the night is and how Day 1 and Day 2 split. */
function aiNight(d) {
  if (!d || !d.stay) return null;
  const night = stayNight(d),
    f = stayDay1Frac(d),
    h = last.hours ? stayHours(d, last.hours) : null,
    mi = x => +((last.km * x) / KM).toFixed(1);
  return {
    night_at: night ? night.name || 'turnaround point' : null,
    place_to_stay: d.stayAt ? d.stayAt.name : null,
    day1: {miles: mi(f), hours: h ? +h.h1.toFixed(1) : null},
    day2: {miles: mi(1 - f), hours: h ? +h.h2.toFixed(1) : null, leave: d.leave2 || '09:00'}
  };
}

/* Your current position (one GPS fix). */
function hereNow() {
  return new Promise((ok, bad) => {
    if (!navigator.geolocation) return bad(new Error('Location isn’t available here.'));
    navigator.geolocation.getCurrentPosition(
      p => ok({lat: p.coords.latitude, lon: p.coords.longitude}),
      e => bad(new Error('Couldn’t get your location: ' + e.message)),
      {enableHighAccuracy: true, timeout: 15000}
    );
  });
}
/* Applies a plan from Claude: sets the options and places, ready to plan. */
async function aiApply(p) {
  if (p.fresh) {
    for (const [n, v] of [
      ['trip', 'round'],
      ['ret', 'train'],
      ['diff', 'any'],
      ['dir', 'any'],
      ['cafeWhere', 'half'],
      ['pubWhere', 'end']
    ])
      setRadio(n, v);
    $('#country').checked = false;
    $('#wantCafe').checked = false;
    $('#wantPub').checked = false;
    $('#leaveIn').value = '';
    // a new trip is a day trip unless Claude says otherwise
    setRadio('stay', 'no');
    setRadio('stayWhere', 'there');
    $('#leave2In').value = '09:00';
    $('#stayMi').dataset.own = '';
    STAYWAY = null;
    AIVIA = [];
    aiViaChanged();
    if (helpLayer) helpLayer.clearLayers();
  }
  if (p.activity) setRadio('act', p.activity);
  if (p.trip) setRadio('trip', p.trip);
  if (p.finish) setRadio('ret', p.finish);
  if (p.difficulty) setRadio('diff', p.difficulty);
  if (p.direction) setRadio('dir', {any: 'any', N: '0', E: '90', S: '180', W: '270'}[p.direction]);
  if (typeof p.countryside === 'boolean') $('#country').checked = p.countryside;
  if (p.cafe) {
    $('#wantCafe').checked = p.cafe.on;
    if (p.cafe.on) setRadio('cafeWhere', p.cafe.where);
  }
  if (p.pub) {
    $('#wantPub').checked = p.pub.on;
    if (p.pub.on) setRadio('pubWhere', p.pub.where);
  }
  if (p.leave) $('#leaveIn').value = p.leave;
  if (p.miles) setMiles(p.miles);
  if (p.via) {
    AIVIA = p.via.map(v => ({name: v.name, query: v.query}));
    aiViaChanged();
  }
  if (p.fresh) {
    setRadio('tostyle', 'direct');
    setRadio('toback', 'one');
  }
  if (p.style) setRadio('tostyle', p.style);
  if (typeof p.back === 'boolean') setRadio('toback', p.back ? 'back' : 'one');
  if (typeof p.stay === 'boolean') setRadio('stay', p.stay ? 'yes' : 'no');
  if (p.stay_where) {
    setRadio('stay', 'yes');
    setRadio('stayWhere', p.stay_where);
  }
  if (p.day1_miles) {
    $('#stayMi').value = p.day1_miles;
    $('#stayMi').dataset.own = '1';
    STAYWAY = null; // a different Day 1 distance means a different place to stop
  }
  if (p.leave2) $('#leave2In').value = p.leave2;
  if (p.destination && p.destination.query) {
    statusMsg('Finding ' + p.destination.query.split(',')[0] + '…', 'busy');
    try {
      const near = start || null,
        items = await placeSearch(p.destination.query, near),
        x = items.find(i => i.lat != null);
      const g = x ? {lat: x.lat, lon: x.lon, label: x.label} : await geocode(p.destination.query);
      setDest({lat: g.lat, lon: g.lon, name: p.destination.name || g.label || p.destination.query});
      setRadio('trip', 'to');
    } catch (e) {
      statusMsg('I couldn’t find ' + p.destination.query + '.', 'err');
    }
  }
  syncUI();
  if (p.start && p.start.use === 'here') {
    statusMsg('Finding you…', 'busy');
    const g = await hereNow();
    setStart(g, 'My location');
    $('#clrBtn').hidden = false;
  } else if (p.start && p.start.use === 'query') {
    statusMsg('Finding your start…', 'busy');
    const g = await geocode(p.start.query);
    setStart(g, g.label);
    $('#clrBtn').hidden = false;
  }
}
function aiViaChanged() {
  const box = $('#aiVia');
  if (!box) return;
  box.innerHTML = AIVIA.map(
    (v, i) =>
      `<span class="chip viachip">★ Via ${esc(v.name)}<button type="button" data-unvia="${i}" aria-label="Remove ${esc(v.name)}">×</button></span>`
  ).join('');
  box.hidden = !AIVIA.length;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-unvia]');
  if (!b) return;
  AIVIA.splice(+b.dataset.unvia, 1);
  aiViaChanged();
});
/* lost? guide back onto the route, back to the start, or to the finish, from GPS */
let helpLayer = null;
const compass = b =>
  ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][
    Math.round((((b % 360) + 360) % 360) / 45) % 8
  ];
function nearestOn(coords, p) {
  let bi = 0,
    bd = 1e9;
  for (let i = 0; i < coords.length; i++) {
    const d = hav(p, {lat: coords[i][0], lon: coords[i][1]});
    if (d < bd) {
      bd = d;
      bi = i;
    }
  }
  return {i: bi, d: bd};
}
const distTxt = km => (km < 1 ? Math.round((km * 1000) / 10) * 10 + ' metres' : (km / KM).toFixed(1) + ' miles');
async function aiHelp(kind) {
  if (!last || !last.coords)
    return 'There’s no route loaded yet, so I can’t guide you. Plan or open a saved route first.';
  statusMsg('Finding where you are…', 'busy');
  const me = await hereNow();
  if (!helpLayer) helpLayer = L.layerGroup().addTo(map);
  helpLayer.clearLayers();
  if (youMarker) youMarker.setLatLng([me.lat, me.lon]);
  else
    youMarker = L.circleMarker([me.lat, me.lon], {
      radius: 8,
      color: '#fff',
      weight: 3,
      fillColor: '#3d8bff',
      fillOpacity: 1
    }).addTo(map);
  const act = last.act,
    speed = SPEED[act],
    c = last.coords,
    n = nearestOn(c, me);
  let target, label;
  if (kind === 'back') {
    target = last.data.start;
    label = 'your start';
  } else if (kind === 'finish') {
    target = last.end;
    label = last.data.place ? last.data.place.name : 'the finish';
  } else {
    if (n.d < 0.05) {
      const ahead = c[Math.min(c.length - 1, n.i + 12)],
        b = brgTo(me, {lat: ahead[0], lon: ahead[1]});
      statusMsg('');
      return `You’re on the route. Keep heading ${compass(b)}; you’ve done about ${Math.round((n.i / Math.max(1, c.length - 1)) * 100)}% of it.`;
    }
    const j = Math.min(c.length - 1, n.i + Math.max(2, Math.round(c.length * 0.01)));
    target = {lat: c[j][0], lon: c[j][1]};
    label = 'the route';
  }
  let r = null;
  try {
    r = await route([me, target], act === 'hike' ? 'hike' : act);
  } catch (e) {}
  const pts = r
    ? r.coords.map(x => [x[0], x[1]])
    : [
        [me.lat, me.lon],
        [target.lat, target.lon]
      ];
  L.polyline(pts, {color: '#3d8bff', weight: 6, dashArray: '8 10'}).addTo(helpLayer);
  map.fitBounds(L.polyline(pts.concat([[me.lat, me.lon]])).getBounds(), {padding: [60, 40], maxZoom: 17});
  const km = r ? r.km : hav(me, target) * 1.3,
    step = pts[Math.min(pts.length - 1, 4)],
    b = brgTo(me, {lat: step[0], lon: step[1]}),
    mins = Math.max(1, Math.round((km / speed) * 60));
  statusMsg('');
  return (
    (kind === 'rejoin' ? `You’re about ${distTxt(n.d)} off the route. ` : '') +
    `Head ${compass(b)} for about ${distTxt(km)}, roughly ${mins} minute${mins === 1 ? '' : 's'}, to reach ${label}. I’ve drawn the way on the map in blue.` +
    (kind === 'rejoin' ? ' Tap Follow me to watch your position.' : '')
  );
}
/* A short spoken/written summary of the planned route. */
function routeSummary() {
  if (!last || !last.data) return '';
  const d = last.data,
    mi = (last.km / KM).toFixed(1),
    ft = last.asc == null ? null : Math.round(last.asc * 3.281);
  const t = last.hours ? fmtTime(last.hours) : '';
  const stops = (d.stopRes || []).filter(o => o.pick).map(o => (o.kind === 'pub' ? 'Pub: ' : 'Café: ') + o.pick.name);
  return (
    `${$('#resTitle').textContent}: ${mi} miles` +
    (ft != null ? `, ${ft.toLocaleString()} ft of climbing` : '') +
    (t ? `, about ${t}` : '') +
    '.' +
    ((d.vias || []).length ? ' Via ' + d.vias.map(v => v.name).join(' and ') + '.' : '') +
    (stops.length ? ' ' + stops.join('. ') + '.' : '') +
    aiNightSay(d)
  );
}
/* "Night at X. Day 1 is 14.2 miles, Day 2 is 11.8 miles." */
function aiNightSay(d) {
  const n = aiNight(d);
  if (!n) return '';
  return (
    ` Night at ${n.place_to_stay || n.night_at || 'your stop'}.` +
    (n.day2.miles > 0.1 ? ` Day 1 is ${n.day1.miles} miles, Day 2 is ${n.day2.miles} miles.` : '')
  );
}
/* Sends your request to Claude (through the Supabase function) and acts on the reply. */
async function aiSend(text, spoken) {
  text = (text || '').trim();
  if (!text || AI.busy) return;
  let s;
  try {
    s = await aiSession();
  } catch (e) {
    aiOut(aiFmt(e.message), 'err');
    return;
  }
  if (!s) {
    aiShowAuth(
      true,
      'Sign in with your Momentum email and password to use Claude in Milestone. You only need to do this once.'
    );
    AI.pending = {text, spoken};
    return;
  }
  AI.busy = true;
  $('#aiSend').disabled = true;
  $('#aiIn').value = '';
  if (spoken || AI.speak) unlockVoice();
  aiOut('<p class="aiq">“' + esc(text) + '”</p><p><span class="spin"></span> Thinking…</p>');
  try {
    const c = await aiClient();
    const r = await c.functions.invoke('coach', {
      body: {
        mode: 'route',
        text,
        summary: aiState(),
        messages: AI.hist.slice(-12),
        limit: AI.limit,
        today: new Date().toLocaleString('en-GB', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit'
        })
      }
    });
    let data = r.data;
    if (r.error) {
      let j = {};
      try {
        j = await r.error.context.json();
      } catch (e) {}
      if (r.error.context && r.error.context.status === 404)
        j.message = 'Claude isn’t set up in Milestone yet (the “coach” function is missing in Supabase).';
      if (j.error === 'limit') AI.used = AI.limit;
      throw new Error(j.message || 'Claude isn’t reachable right now. Try again shortly.');
    }
    AI.used = data.used;
    aiUsage();
    AI.hist.push(
      {role: 'user', text},
      {
        role: 'assistant',
        text: data.text + (data.plan ? '\n[settings applied: ' + JSON.stringify(data.plan) + ']' : '')
      }
    );
    aiSave();
    aiOut('<p class="aiq">“' + esc(text) + '”</p>' + aiFmt(data.text));
    const say = [data.text];
    AI.busy = false;
    $('#aiSend').disabled = false;
    const myTurn = ++AI.turn;
    if (data.plan && data.plan.help) {
      const h = await aiHelp(data.plan.help).catch(e => e.message);
      $('#aiOut').insertAdjacentHTML('beforeend', '<p class="aires">' + esc(h) + '</p>');
      say.push(h);
    } else if (data.plan) {
      await aiApply(data.plan);
      if (data.plan.go !== false && STAYWAYON() && !STAYWAY) {
        // a night on the way needs a place to stop first: show the choices, he picks one, then plans
        const t = 'Pick where to stop for the night below, then tap Plan my route.';
        $('#aiOut').insertAdjacentHTML('beforeend', '<p class="aires">' + esc(t) + '</p>');
        say.push(t);
        moreOpen(true);
        syncUI();
        stayFind();
        setTimeout(() => $('#stayFind').scrollIntoView({block: 'start', behavior: 'smooth'}), 50);
      } else if (data.plan.go !== false) {
        await plan();
        if (myTurn !== AI.turn) return;
        const sum = routeSummary();
        if (last && sum) {
          $('#aiOut').insertAdjacentHTML('beforeend', '<p class="aires">' + esc(sum) + '</p>');
          say.push(sum);
        } else {
          const st = $('#status').textContent;
          if (st) {
            $('#aiOut').insertAdjacentHTML('beforeend', '<p class="aires err">' + esc(st) + '</p>');
            say.push(st);
          }
        }
      }
    }
    if (spoken || AI.speak) voiceSay(say.join(' '));
  } catch (e) {
    aiOut('<p class="aiq">“' + esc(text) + '”</p>' + aiFmt(e.message || 'Something went wrong.'), 'err');
    if (spoken || AI.speak) voiceSay(e.message || '');
  } finally {
    AI.busy = false;
    $('#aiSend').disabled = false;
  }
}
$('#aiForm').addEventListener('submit', e => {
  e.preventDefault();
  aiSend($('#aiIn').value, false);
});
$('#aiIn').addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer:fine)').matches) {
    e.preventDefault();
    $('#aiForm').requestSubmit();
  }
});
$('#aiLogin').addEventListener('submit', async e => {
  e.preventDefault();
  const em = $('#aiEmail').value.trim(),
    pw = $('#aiPass').value;
  if (!em || !pw) return;
  $('#aiAuthMsg').textContent = 'Signing in…';
  try {
    const c = await aiClient();
    const {error} = await c.auth.signInWithPassword({email: em, password: pw});
    if (error) throw error;
    $('#aiPass').value = '';
    aiShowAuth(false, '');
    await aiAuthState();
    const p = AI.pending;
    AI.pending = null;
    if (p) aiSend(p.text, p.spoken);
  } catch (err) {
    $('#aiAuthMsg').textContent = /invalid/i.test(err.message || '')
      ? 'Email or password not recognised. Use the same details as Momentum.'
      : err.message || 'Couldn’t sign in.';
  }
});
$('#aiCancel').addEventListener('click', () => {
  AI.pending = null;
  aiShowAuth(false, '');
});
$('#aiSignOut').addEventListener('click', async () => {
  try {
    const c = await aiClient();
    await c.auth.signOut();
  } catch (e) {}
  $('#aiWho').textContent = '';
  $('#aiSignOut').hidden = true;
});
$('#aiSpeak').checked = AI.speak;
$('#aiSpeak').addEventListener('change', () => {
  AI.speak = $('#aiSpeak').checked;
  aiSave();
  if (!AI.speak) voiceStop();
});
document.querySelectorAll('[data-aiex]').forEach(b =>
  b.addEventListener('click', () => {
    $('#aiIn').value = b.dataset.aiex;
    $('#aiIn').focus();
  })
);

/* voice: speak a request (iPhone speech recognition) and hear the answer (built-in British voice) */
const V = {rec: null, watch: 0, fails: 0};
function voiceOk() {
  return 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}
function unlockVoice() {
  if (!voiceOk()) return;
  try {
    if (!speechSynthesis.speaking && !speechSynthesis.pending) {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      speechSynthesis.speak(u);
    }
  } catch (e) {}
}
function voiceStop() {
  if (voiceOk())
    try {
      speechSynthesis.cancel();
    } catch (e) {}
}
function voiceSay(t) {
  if (!voiceOk() || !t) return;
  voiceStop();
  const u = new SpeechSynthesisUtterance(
    String(t)
      .replace(/\*\*/g, '')
      .replace(/(\d)\s?ft\b/g, '$1 feet')
      .replace(/(\d)\s?mi\b/g, '$1 miles')
      .replace(/(\d+)h (\d+)m\b/g, '$1 hours $2 minutes')
      .replace(/(\d+)h\b/g, '$1 hours')
      .replace(/(\d+) min\b/g, '$1 minutes')
  );
  const vs = speechSynthesis.getVoices(),
    gb = vs.filter(v => /^en[-_]GB/i.test(v.lang)),
    v = gb.find(x => /Daniel|Arthur|Serena|Kate/.test(x.name)) || gb[0];
  if (v) {
    u.voice = v;
    u.lang = v.lang;
  } else u.lang = 'en-GB';
  try {
    speechSynthesis.speak(u);
  } catch (e) {}
}
function micStop() {
  const r = V.rec;
  V.rec = null;
  clearTimeout(V.watch);
  if (r) {
    r.onresult = r.onerror = r.onend = null;
    try {
      r.abort();
    } catch (e) {}
  }
  $('#aiMic').classList.remove('on');
  $('#aiMic').textContent = '🎙';
}
$('#aiMic').addEventListener('click', () => {
  if (V.rec) {
    micStop();
    return;
  }
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!R || V.fails >= 2) {
    $('#aiIn').focus();
    statusMsg('Tap the 🎤 on your keyboard to speak, then tap Ask.');
    return;
  }
  unlockVoice();
  voiceStop();
  const rec = new R();
  V.rec = rec;
  let heard = '';
  rec.lang = 'en-GB';
  rec.interimResults = true;
  rec.continuous = false;
  $('#aiMic').classList.add('on');
  $('#aiMic').textContent = '■';
  statusMsg('Listening… say where and how far.');
  rec.onresult = ev => {
    if (V.rec !== rec) return;
    heard = Array.from(ev.results)
      .map(r => r[0].transcript)
      .join('');
    $('#aiIn').value = heard;
  };
  rec.onerror = ev => {
    if (V.rec !== rec) return;
    if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
      micStop();
      statusMsg('Allow the microphone and Speech Recognition for Safari in iPhone Settings.', 'err');
    }
  };
  rec.onend = () => {
    if (V.rec !== rec) return;
    micStop();
    const t = heard.trim();
    if (t) {
      V.fails = 0;
      statusMsg('');
      aiSend(t, true);
    } else statusMsg('Didn’t catch that. Tap 🎙 to try again.');
  };
  V.watch = setTimeout(() => {
    if (V.rec !== rec) return;
    const t = heard.trim();
    micStop();
    if (t) {
      aiSend(t, true);
    } else {
      V.fails++;
      statusMsg(
        V.fails >= 2
          ? 'Voice input isn’t working here: use the 🎤 on your keyboard instead.'
          : 'Didn’t catch that. Tap 🎙 to try again.'
      );
    }
  }, 12000);
  setTimeout(() => {
    if (V.rec !== rec) return;
    try {
      rec.start();
    } catch (e) {
      micStop();
      statusMsg('Tap 🎙 to try again.');
    }
  }, 0);
});
aiUsage();
aiViaChanged();
/* send problems caught on the phone to your Supabase account (needs the Ask Claude sign-in) */
if (window.ErrorLog)
  window.ErrorLog.setSender(async batch => {
    const s = await aiSession();
    if (!s) throw new Error('not signed in');
    const c = await aiClient();
    const r = await c.from('docs').upsert(
      batch.map(x => ({user_id: s.user.id, col: 'errors', id: x.id, data: x, updated_at: new Date().toISOString()})),
      {onConflict: 'user_id,col,id'}
    );
    if (r.error) throw r.error;
  });
