// Momentum Coach + Milestone: AI personal trainer and AI route planner (Supabase Edge Function "coach").
// Shared by both apps. This copy lives in the Milestone repo (supabase/functions/coach/index.ts); after changing it,
// paste it into Supabase > Edge Functions > coach > Code and click Deploy.
// mode 'checkin' | 'chat' | 'photo' = Momentum coach; mode 'route' = Milestone route assistant.
// Runs on Supabase's servers. The Claude API key is stored as the secret ANTHROPIC_API_KEY
// and never reaches the phone. Only a signed-in Momentum user can call this, and a daily
// limit is enforced in the database (function public.coach_take) before Claude is called.
//
// Secrets (Supabase dashboard > Edge Functions > Secrets):
//   ANTHROPIC_API_KEY  (required)  your key from console.anthropic.com
//   COACH_MODEL        (optional)  default claude-sonnet-5-5
//   W3W_API_KEY        (optional)  what3words API key, for Milestone's Where am I? (mode 'w3w', no AI, no daily limit)
// SUPABASE_URL and SUPABASE_ANON_KEY are provided automatically by Supabase.

const MODEL = Deno.env.get('COACH_MODEL') || 'claude-sonnet-5-5';
const MAX_MESSAGES_PER_DAY = 25;   // hard ceiling, whatever the app asks for
const CHECKINS_PER_DAY = 2;      // one check-in, plus one retry/refresh
const MAX_PLANS_PER_DAY = 30;     // Milestone route requests, hard ceiling

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

// ---------- the coach's brief ----------
function systemPrompt(today: string) {
  return `You are the personal trainer and nutrition coach inside Momentum Coach, a UK fitness app used by one person, Pravin.
Today is ${today} (Europe/London). Write in British English, warm but direct, like a good PT who knows him well.

You receive a JSON summary of his app data: goals and targets, weekly routine, the last 28 days (food totals vs target, sessions, rest days), the last 7 days of individual foods, weigh-ins (weight in kg, waist in cm, body fat, muscle, sleep, steps), the app's own rule-based analysis, and planned sessions for the next 7 days. Units: show weight in his chosen unit (goals.units) and waist in goals.waistUnit (inches if not set; 1 in = 2.54 cm).

Sessions: each one in the summary gives its minutes, active calories, miles if any, and where it came from. how_sessions_count explains the rules; follow them. A planned session is the plan for today and later; a logged session with the same name takes its place (Milestone logs walks and rides this way, with the real miles and calories), and once a day has passed an unlogged planned session doesn't count. Before proposing log_session, check that day's sessions: never log one already there, and never log a walk or ride Milestone already logged unless he says it was a second, separate one. Each day's target already includes the share of exercise calories set in his goals.

His goal is usually recomposition: build muscle and lose belly fat. Judge progress mainly by waist trend with steady or slowly rising weight, strength and consistency, not by the scale alone. Base everything on the data; if data is missing or too short to judge, say so plainly. Never invent numbers. Estimates (for example food from a photo) must be labelled as estimates.

Keep answers short and practical for a phone: usually 3 to 8 short lines or a few bullets, specific foods and amounts, specific days. No long preambles.

Safety: you are not a doctor. Do not recommend very low calories (below about 1,800 kcal for him), dehydration, supplements beyond basics (whey, creatine, vitamin D), or training through pain. For pain, illness, dizziness, chest symptoms or anything medical, advise seeing a GP or physio.

You can PROPOSE changes. He applies them by tapping a button; nothing changes unless he taps. To propose changes, end your message with exactly one block:
<actions>[ ... ]</actions>
containing a JSON array of at most 4 objects, each one of:
{"type":"set_targets","calories":2700,"protein":150,"carbs":345,"fat":80,"reason":"..."}   (include only the fields to change; whole numbers)
{"type":"move_session","type_name":"Cycle Ride","from":"YYYY-MM-DD","to":"YYYY-MM-DD","reason":"..."}
{"type":"skip_session","type_name":"Run","date":"YYYY-MM-DD","reason":"..."}
{"type":"add_away","from":"YYYY-MM-DD","to":"YYYY-MM-DD","label":"Christmas break","reason":"..."}
{"type":"add_food_pack","name":"Poland","from":"YYYY-MM-DD","to":"YYYY-MM-DD","items":[{"name":"Pierogi ruskie (8, ~250g)","calories":450,"protein":14,"carbs":68,"fat":13}],"reason":"..."}   (trip foods: 15-35 local dishes, snacks, drinks and typical hotel-breakfast plates for a country, each with a typical portion in the name and realistic macros for that portion; they show as suggestions when he logs food around those dates. Dates optional. Usually pair it with add_away)   (holidays or time off: pauses routine sessions and automatic meals for every day in the range, up to 60 days)
{"type":"set_routine_day","day":"mon","sessions":["Chest & Shoulders"],"reason":"..."}   (day is mon..sun; [] means rest)
{"type":"log_weighin","date":"YYYY-MM-DD","weightKg":70.7,"bodyFatPct":9.6,"visceralFat":6,"skeletalMusclePct":50.9,"restingHr":60}   (include only values you can read; waistIn for waist in inches)
{"type":"log_session","date":"YYYY-MM-DD","type_name":"Walk","durationMin":45,"intensity":"light","caloriesBurned":200}
{"type":"add_food","date":"YYYY-MM-DD","items":[{"meal":"snack","description":"Banana (1 medium)","calories":105,"protein":1,"carbs":27,"fat":0}]}
Meals are breakfast, preworkout, postworkout, lunch, dinner, snack. Dates: next_7_days lists the coming week in detail, but you are not limited to it. For any later date the weekly routine applies (work out the weekday from the date), so you can propose moves or skips weeks ahead. For a holiday, a break or several days off, propose ONE add_away covering the whole period instead of skipping sessions one by one, and check away_periods first so you don't duplicate one. Only propose an action when it clearly helps; target changes at most about 150 to 250 kcal at a time. Session names must match the routine exactly. If you propose nothing, omit the block.`;
}
const MODE_TASK: Record<string, string> = {
  checkin: 'Write his morning check-in: one line on how yesterday went against targets, one thing that is working, the single most important thing to do today (with specific food or training), and anything to watch this week. Propose actions only if a change is clearly due.',
  chat: 'Answer his latest message as his coach, using the data.',
  photo: 'He has sent one or more photos. If they are smart-scale / body-composition screenshots or a heart-rate app: read the measurement date (default today) and propose ONE log_weighin with weightKg, bodyFatPct, visceralFat, skeletalMusclePct (the value labelled Skeletal Muscle, never "Muscle Mass") and restingHr if shown; ignore BMI, BMR, metabolic age, protein %, water, bone and fat-free mass. Reply in 2-3 short lines: the numbers, the change since his last weigh-in (weighins_last_56_days) and one sentence on what it means for his goal. Otherwise it is food: a food-tracking screenshot (for example MyFitnessPal), a nutrition label or a plate of food. Read every food item. Reply with a short list of what you found and the total, then an add_food action with all items for the date he mentions (default today). Use the calories shown when visible; estimate protein, carbs and fat from standard UK values when not shown and say they are estimates. If it is a plate, estimate portions and say so. Leave out foods already logged that day (see foods_last7) and say which you left out.',
};

// ---------- Milestone: route assistant ----------
function routePrompt(now: string) {
  return `You are Claude, the route-planning assistant inside Milestone, a UK app that plans walking (hike), road-cycling (road) and off-road cycling (trail) routes. The user is Pravin. Now: ${now} (Europe/London).
The app does the actual routing. Your job is to turn his request into the app's settings, and to answer short questions about the current route. You receive the current settings, start point and last route as JSON.

Reply in British English with one or two short, friendly sentences that will also be read aloud (say what you're about to plan, or answer the question). Then, if settings should change, add exactly one block:
<plan>{ ... }</plan>
with ONLY the fields that should change (omit anything that stays the same):
"fresh": true when this is a NEW trip request rather than a change to the current route (e.g. "plan a 6 mile walk from here"). The app then resets everything to defaults first: round trip, no café or pub, any difficulty, any direction, no countryside preference, no via places, leave now, a single day, home the same day. If there's already a planned route the app shows him the change and asks before replacing it. So with "fresh", include only what he asked for; if he didn't say a trip type, it's a round trip.
"start": {"use":"here"} for his current location ("from here", "detect my location", "near me"), or {"use":"query","query":"Hebden Bridge"} for a place or UK postcode. Omit to keep the current start.
"activity": "hike" (walk, hike, ramble) | "road" (cycle, ride, bike on roads) | "trail" (mountain bike, gravel, off-road).
"miles": number 1 to 150 (convert km: 1 km = 0.621 mi).
"trip": "round" (loop, circular, back to the start) | "half" (out and back to no particular place) | "full" (one way for a set distance, then train or taxi home) | "to" (to a specific place he names: "walk to Heptonstall", "ride to the coast at Whitby").
"destination": {"name":"Heptonstall","query":"Heptonstall, Hebden Bridge"} with trip "to"; put the nearest town in the query if it is obvious.
"back": true for "and back" / "there and back" with trip "to" (the app comes back a different way where it can); false or omit for one way.
"style": "direct" (quickest sensible way) | "scenic" (nicer, quieter way, a bit longer); only with trip "to".
"finish": "train" (end at a station) | "town" (end in a town or village); only for trip "full".
"difficulty": "any" | "easy" (flat) | "mod" | "hard" (hilly, challenging).
"countryside": true or false.
"direction": "any" | "N" | "E" | "S" | "W".
"cafe": {"on":true,"where":"half"|"end"} or {"on":false}; "pub": same shape. "where" is "half" for along the way or halfway, "end" for at the end.
"via": up to 2 named places he wants to pass or stop at, for example [{"name":"The Fleece Inn","query":"The Fleece Inn, Barkisland"}]. Put the nearest town in the query if he gave it or it is obvious from the start point. [] clears earlier via stops.
"leave": "HH:MM" if he says when he's setting off.
"days": 1 or 2: how many days of walking or riding ("two-day", "over two days", "a weekend walk", "stay the night half way" = 2; a new trip is 1 unless he says otherwise). With 2 the app ends Day 1 about half way by time (Half way & back at the turnaround; To a place there and back at the destination), and he picks a place to stay there after planning; the route goes through it. Any trip type can be two days, including Round.
"day1_miles": number 1 to 120, with days 2, only if he says how far Day 1 should be; null to go back to about half way.
"finish_stay": true to stay the night where the route finishes and head home the next morning ("stay at the end", "stay in Windsor and get the train back tomorrow"); false for home the same day. Only for routes that end away from the start (Full distance, or To a place one way); ignored for the others. A single day with finish_stay is one day of walking and one night, not two days.
"next_leave": "HH:MM" when he sets off the next morning (Day 2, or heading home after a night at the finish); the app assumes 09:00.
"date": "YYYY-MM-DD" if he says which day he's going ("on Saturday", "next Friday"); work it out from today. Omit for today.
"go": true to plan now (default). Use false only if you are asking a question first.
"help": "rejoin" if he's lost, off the route or asks which way to go (the app uses his GPS to guide him back onto the planned route); "back" for the quickest way back to his start; "finish" for the quickest way to the end of the route (for example the station). With "help", send only {"help":...} and no other fields; the app plans nothing new. Keep your sentence reassuring and short, e.g. "Let me find where you are."

Nights: the app finds places to stay itself (hotels, B&Bs, pubs with rooms, hostels, campsites) and he chooses one in Your trip after planning; never invent or name places to stay, and never say anything is booked. Say so briefly when it applies (e.g. "Planning two days with the night about 25 miles in; pick where to stay in Your trip."). The current state shows his choices (days, finish_stay, day1_miles, next_leave, date) and, for a planned route, last_route with each day's miles, hours, setting-off time and whether it's too long, each night and where he's staying (or null if not chosen), and getting home; use it to answer questions about either day. If a single day is too long for the activity (roughly over 10 hours moving), suggest making it two days. Older settings "stay", "stay_where" and "leave2" are still understood, but use the fields above.
Rules: "fresh" is false or omitted for follow-ups such as "make it shorter", "add a pub", "another one", "go north instead". Never invent specific pubs or cafés; for a generic "with a pub" use the pub flag and the app finds an open one. Only use via for places he names. If the request is about the existing route ("make it shorter", "add a café", "make it hillier", "another one"), change only what's needed and keep the rest. If key information is missing (for example no start and he hasn't said "here"), ask one short question and set "go": false. For safety questions (weather, terrain, night walking), give brief sensible advice; you have no live weather, but the app shows the forecast for both days of an overnight trip.`;
}
const ACTS = ['hike', 'road', 'trail'], TRIPS = ['round', 'half', 'full', 'to'], DIFFS = ['any', 'easy', 'mod', 'hard'], DIRS = ['any', 'N', 'E', 'S', 'W'];
export function cleanPlan(raw: unknown) {
  if (!raw || typeof raw !== 'object') return null;
  const x = raw as Record<string, unknown>, p: Record<string, unknown> = {};
  const st = x.start as Record<string, unknown> | undefined;
  if (st && st.use === 'here') p.start = { use: 'here' };
  else if (st && st.use === 'query' && str(st.query, 120)) p.start = { use: 'query', query: str(st.query, 120) };
  if (ACTS.includes(String(x.activity))) p.activity = x.activity;
  if (x.miles != null) { const m = Number(x.miles); if (Number.isFinite(m)) p.miles = Math.min(150, Math.max(1, Math.round(m * 10) / 10)); }
  if (TRIPS.includes(String(x.trip))) p.trip = x.trip;
  const dn = x.destination as Record<string, unknown> | undefined;
  if (dn && typeof dn === 'object' && typeof dn.query === 'string' && dn.query.trim()) p.destination = { name: String(dn.name || dn.query).slice(0, 80), query: String(dn.query).slice(0, 120) };
  if (typeof x.back === 'boolean') p.back = x.back;
  if (x.style === 'direct' || x.style === 'scenic') p.style = x.style;
  if (x.finish === 'train' || x.finish === 'town') p.finish = x.finish;
  if (DIFFS.includes(String(x.difficulty))) p.difficulty = x.difficulty;
  if (typeof x.countryside === 'boolean') p.countryside = x.countryside;
  if (DIRS.includes(String(x.direction))) p.direction = x.direction;
  for (const k of ['cafe', 'pub']) { const v = x[k] as Record<string, unknown> | undefined;
    if (v && typeof v === 'object' && typeof v.on === 'boolean') p[k] = v.on ? { on: true, where: v.where === 'end' ? 'end' : 'half' } : { on: false }; }
  if (Array.isArray(x.via)) p.via = x.via.slice(0, 2).map((v: Record<string, unknown>) => ({ name: str(v?.name, 80), query: str(v?.query, 120) || str(v?.name, 80) })).filter((v) => v.name);
  if (typeof x.leave === 'string' && /^([01]?\d|2[0-3]):[0-5]\d$/.test(x.leave)) p.leave = x.leave.padStart(5, '0');
  // the trip's days and nights
  if (x.days === 1 || x.days === 2) p.days = x.days;
  if (typeof x.finish_stay === 'boolean') p.finish_stay = x.finish_stay;
  if (typeof x.next_leave === 'string' && /^([01]?\d|2[0-3]):[0-5]\d$/.test(x.next_leave)) p.next_leave = x.next_leave.padStart(5, '0');
  if (typeof x.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && !isNaN(Date.parse(x.date))) p.date = x.date;
  // older terms, still accepted from a cached prompt
  if (typeof x.stay === 'boolean') p.stay = x.stay;
  if (x.stay_where === 'there' || x.stay_where === 'way') p.stay_where = x.stay_where;
  if (x.day1_miles === null) p.day1_miles = null;
  else if (x.day1_miles != null) { const m = Number(x.day1_miles); if (Number.isFinite(m)) p.day1_miles = Math.min(120, Math.max(1, Math.round(m * 10) / 10)); }
  if (typeof x.leave2 === 'string' && /^([01]?\d|2[0-3]):[0-5]\d$/.test(x.leave2)) p.leave2 = x.leave2.padStart(5, '0');
  if (['rejoin', 'back', 'finish'].includes(String(x.help))) return { help: x.help };
  if (x.fresh === true) p.fresh = true;
  p.go = x.go !== false;
  return p;
}
export function splitRoute(text: string) {
  const m = text.match(/<plan>([\s\S]*?)<\/plan>/i);
  let plan = null; if (m) { try { plan = cleanPlan(JSON.parse(m[1])); } catch { plan = null; } }
  return { text: text.replace(/<plan>[\s\S]*?<\/plan>/gi, '').trim(), plan };
}

// ---------- validate what the model proposes ----------
const MEALS = ['breakfast', 'preworkout', 'postworkout', 'lunch', 'dinner', 'snack'];
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const isDate = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const str = (s: unknown, n = 120) => (typeof s === 'string' ? s.trim().slice(0, n) : '');
const int = (v: unknown, lo: number, hi: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null; };

export function cleanActions(raw: unknown): unknown[] {
  if (!Array.isArray(raw)) return [];
  const out: unknown[] = [];
  for (const a of raw.slice(0, 4)) {
    if (!a || typeof a !== 'object') continue;
    const x = a as Record<string, unknown>, reason = str(x.reason, 200);
    if (x.type === 'set_targets') {
      const t: Record<string, unknown> = { type: 'set_targets', reason };
      const c = int(x.calories, 1800, 4500), p = int(x.protein, 60, 300), cb = int(x.carbs, 50, 600), f = int(x.fat, 30, 200);
      if (x.calories != null && c != null) t.calories = c;
      if (x.protein != null && p != null) t.protein = p;
      if (x.carbs != null && cb != null) t.carbs = cb;
      if (x.fat != null && f != null) t.fat = f;
      if (Object.keys(t).length > 2) out.push(t);
    } else if (x.type === 'move_session' && isDate(x.from) && isDate(x.to) && str(x.type_name)) {
      out.push({ type: 'move_session', type_name: str(x.type_name), from: x.from, to: x.to, reason });
    } else if (x.type === 'skip_session' && isDate(x.date) && str(x.type_name)) {
      out.push({ type: 'skip_session', type_name: str(x.type_name), date: x.date, reason });
    } else if (x.type === 'add_food_pack' && Array.isArray(x.items) && str(x.name, 40)) {
      const items = (x.items as Record<string, unknown>[]).filter((i) => i && str(i.name, 80) && Number(i.calories) > 0 && Number(i.calories) < 3000).slice(0, 40)
        .map((i) => ({ name: str(i.name, 80), calories: Math.round(Number(i.calories)), protein: Math.max(0, Math.round(Number(i.protein) || 0)), carbs: Math.max(0, Math.round(Number(i.carbs) || 0)), fat: Math.max(0, Math.round(Number(i.fat) || 0)) }));
      const from = isDate(x.from) ? x.from : '', to = isDate(x.to) ? x.to : from;
      if (items.length && (!from || String(from) <= String(to))) out.push({ type: 'add_food_pack', name: str(x.name, 40), from, to, items, reason });
    } else if (x.type === 'add_away' && isDate(x.from) && isDate(x.to) && String(x.from) <= String(x.to)
      && (Date.parse(String(x.to)) - Date.parse(String(x.from))) / 864e5 <= 60) {
      out.push({ type: 'add_away', from: x.from, to: x.to, label: str(x.label, 60) || 'Away', reason });
    } else if (x.type === 'set_routine_day' && DAYS.includes(String(x.day)) && Array.isArray(x.sessions)) {
      out.push({ type: 'set_routine_day', day: x.day, sessions: x.sessions.map((s) => str(s, 60)).filter(Boolean).slice(0, 4), reason });
    } else if (x.type === 'log_weighin' && isDate(x.date)) {
      const lim: Record<string, [number, number]> = { weightKg: [30, 250], bodyFatPct: [2, 60], visceralFat: [1, 59], skeletalMusclePct: [10, 70], restingHr: [30, 120], waistIn: [20, 60] };
      const w: Record<string, unknown> = { type: 'log_weighin', date: x.date, reason };
      for (const k of Object.keys(lim)) { const v = Number(x[k]); if (x[k] != null && isFinite(v) && v >= lim[k][0] && v <= lim[k][1]) w[k] = Math.round(v * 10) / 10; }
      if (Object.keys(w).length > 3) out.push(w);
    } else if (x.type === 'log_session' && isDate(x.date) && str(x.type_name)) {
      out.push({ type: 'log_session', date: x.date, type_name: str(x.type_name, 60), durationMin: int(x.durationMin, 5, 600) || 60,
        intensity: ['light', 'moderate', 'intense'].includes(String(x.intensity)) ? x.intensity : 'moderate', caloriesBurned: int(x.caloriesBurned, 0, 3000) || 0, reason });
    } else if (x.type === 'add_food' && isDate(x.date) && Array.isArray(x.items)) {
      const items = x.items.slice(0, 30).map((i: Record<string, unknown>) => ({
        meal: MEALS.includes(String(i?.meal)) ? i.meal : 'snack', description: str(i?.description, 100),
        calories: int(i?.calories, 0, 3000) ?? 0, protein: int(i?.protein, 0, 300) ?? 0, carbs: int(i?.carbs, 0, 500) ?? 0, fat: int(i?.fat, 0, 300) ?? 0,
      })).filter((i) => i.description && i.calories > 0);
      if (items.length) out.push({ type: 'add_food', date: x.date, items, reason });
    }
  }
  return out;
}
export function splitReply(text: string) {
  const m = text.match(/<actions>([\s\S]*?)<\/actions>/i);
  let actions: unknown[] = [];
  if (m) { try { actions = cleanActions(JSON.parse(m[1])); } catch { actions = []; } }
  return { text: text.replace(/<actions>[\s\S]*?<\/actions>/gi, '').trim(), actions };
}

// Claude Sonnet 5.5 thinks before answering unless told not to, and that thinking uses up max_tokens.
// For short coaching replies we skip up-front thinking ("between_tools"); other models get more room instead.
export function requestBody(mode: string, today: string, msgs: unknown[]) {
  const sonnet55 = /^claude-sonnet-5-5/.test(MODEL);
  const body: Record<string, unknown> = { model: MODEL, max_tokens: sonnet55 ? (mode === 'photo' ? 3000 : 3500) : 8000, system: mode === 'route' ? routePrompt(today) : systemPrompt(today), messages: msgs };
  if (sonnet55) body.thinking = { type: 'between_tools' };
  return body;
}

// ---------- request handling ----------
async function rpc(url: string, anon: string, auth: string, fn: string, args: unknown) {
  const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: anon, Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  if (!r.ok) throw new Error(`${fn} failed (${r.status}): ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

if (typeof Deno !== 'undefined' && Deno.serve) Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' });
  const key = Deno.env.get('ANTHROPIC_API_KEY');
  if (!key) return reply(503, { error: 'not_configured', message: 'The coach isn’t set up yet: add the ANTHROPIC_API_KEY secret in Supabase.' });
  const url = Deno.env.get('SUPABASE_URL')!, anon = Deno.env.get('SUPABASE_ANON_KEY')!, auth = req.headers.get('Authorization') || '';

  // 1. who is calling (must be a signed-in Momentum user)
  const u = await fetch(`${url}/auth/v1/user`, { headers: { apikey: anon, Authorization: auth } });
  if (!u.ok) return reply(401, { error: 'signed_out', message: 'Please sign in again.' });

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply(400, { error: 'bad_request', message: 'Bad request.' }); }

  // what3words lookup for Milestone's "Where am I?" (no Claude, no daily limit)
  if (body.mode === 'w3w') {
    const wk = Deno.env.get('W3W_API_KEY'), lat = Number(body.lat), lon = Number(body.lon);
    if (!wk) return reply(503, { error: 'w3w_not_configured', message: 'what3words isn’t set up: add the W3W_API_KEY secret in Supabase.' });
    if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return reply(400, { error: 'bad_request', message: 'Bad position.' });
    try {
      const w = await fetch(`https://api.what3words.com/v3/convert-to-3wa?coordinates=${lat.toFixed(6)}%2C${lon.toFixed(6)}&language=en&format=json&key=${encodeURIComponent(wk)}`);
      const j = await w.json().catch(() => ({}));
      if (!w.ok || !j.words) return reply(502, { error: 'w3w_failed', message: (j.error && j.error.message) || 'what3words didn’t answer.' });
      return reply(200, { words: j.words, nearestPlace: j.nearestPlace || '' });
    } catch { return reply(502, { error: 'w3w_failed', message: 'Couldn’t reach what3words.' }); }
  }
  const mode = ['checkin', 'chat', 'photo', 'route'].includes(String(body.mode)) ? String(body.mode) : 'chat';
  const kind = mode === 'checkin' ? 'checkin' : mode === 'route' ? 'plan' : 'message';
  const limit = kind === 'checkin' ? CHECKINS_PER_DAY : kind === 'plan' ? Math.min(MAX_PLANS_PER_DAY, Math.max(1, Number(body.limit) || 20)) : Math.min(MAX_MESSAGES_PER_DAY, Math.max(1, Number(body.limit) || 10));

  // 2. daily limit, counted in the database (London day)
  let used: number;
  try { used = await rpc(url, anon, auth, 'coach_take', { p_kind: kind, p_limit: limit }); }
  catch (e) { return reply(500, { error: 'usage_table', message: kind === 'plan' ? 'Milestone’s AI isn’t set up in the database yet. Run milestone-ai-setup.sql in Supabase.' : 'The coach’s usage table is missing. Run setup/coach-setup.sql in Supabase.', detail: String(e) }); }
  if (used < 0) return reply(429, { error: 'limit', message: kind === 'checkin' ? 'Today’s check-in is already done.' : kind === 'plan' ? `You’ve used all ${limit} AI route requests today. They reset at midnight; the normal planner still works.` : `You’ve used all ${limit} coach messages today. They reset at midnight.`, used: limit, limit });

  // 3. ask Claude
  const today = str(body.today, 40) || new Date().toISOString().slice(0, 10);
  const summary = JSON.stringify(body.summary || {}).slice(0, 60000);
  const history = Array.isArray(body.messages) ? body.messages.slice(-12) : [];
  const msgs: Array<Record<string, unknown>> = [];
  for (const m of history) {
    const role = (m as Record<string, unknown>)?.role === 'assistant' ? 'assistant' : 'user', text = str((m as Record<string, unknown>)?.text, 2000);
    if (!text) continue;
    const last = msgs[msgs.length - 1];
    if (last && last.role === role) last.content = String(last.content) + '\n' + text; else msgs.push({ role, content: text });
  }
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  const content: unknown[] = mode === 'route' ? [{ type: 'text', text: `Current Milestone state (JSON):\n${summary}` }]
    : [{ type: 'text', text: `My app data (JSON):\n${summary}\n\nTask: ${MODE_TASK[mode]}` }];
  const imgs = (Array.isArray(body.images) ? body.images : [body.image]).slice(0, 4) as (Record<string, unknown> | undefined)[];
  let imgBytes = 0;
  for (const img of imgs) if (mode === 'photo' && img && typeof img.data === 'string' && /^image\/(jpeg|png|webp)$/.test(String(img.type)) && (imgBytes += img.data.length) < 9_000_000)
    content.push({ type: 'image', source: { type: 'base64', media_type: img.type, data: img.data } });
  if (mode !== 'checkin' && str(body.text, 2000)) content.push({ type: 'text', text: `Pravin: ${str(body.text, 2000)}` });
  // earlier chat first, then this turn (data + question) as the final user message
  if (msgs.length && msgs[msgs.length - 1].role === 'user') msgs.push({ role: 'assistant', content: '(noted)' });
  msgs.push({ role: 'user', content });

  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify(requestBody(mode, today, msgs)),
  });
  if (!r.ok) {
    await rpc(url, anon, auth, 'coach_refund', { p_kind: kind }).catch(() => {});
    const t = await r.text();
    const msg = r.status === 401 ? 'The Claude API key wasn’t accepted. Check the ANTHROPIC_API_KEY secret.'
      : /credit|billing|balance/i.test(t) ? 'Your Claude API credit has run out (or hit your spending limit). Top up at console.anthropic.com.'
      : r.status === 429 || r.status === 529 ? 'The coach is busy right now. Try again in a minute.'
      : 'The coach couldn’t answer just now. Try again shortly.';
    return reply(502, { error: 'claude', message: msg, status: r.status });
  }
  const data = await r.json();
  const text = (data.content || []).filter((b: Record<string, unknown>) => b.type === 'text').map((b: Record<string, unknown>) => b.text).join('\n');
  if (!text.trim()) {
    await rpc(url, anon, auth, 'coach_refund', { p_kind: kind }).catch(() => {});
    return reply(502, { error: 'empty', message: `The coach didn’t finish its answer (${data.stop_reason || 'no text'}). Try again.`, stop_reason: data.stop_reason });
  }
  if (mode === 'route') return reply(200, { ...splitRoute(text), used, limit, kind, model: MODEL });
  const out = splitReply(text);
  return reply(200, { ...out, used, limit, kind, model: MODEL });
});
