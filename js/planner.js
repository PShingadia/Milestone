/* Built from src/ by `npm run build` (the trip model and new planner screens, as the globals TripModel and Planner). Do not edit by hand. */
(() => {
  var __defProp = Object.defineProperty;
  var __returnValue = (v) => v;
  function __exportSetter(name, newValue) {
    this[name] = __returnValue.bind(null, newValue);
  }
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, {
        get: all[name],
        enumerable: true,
        configurable: true,
        set: __exportSetter.bind(all, name)
      });
  };

  // src/trip.ts
  var exports_trip = {};
  __export(exports_trip, {
    CLIMB_MPH: () => CLIMB_MPH,
    DEFAULT_PREFS: () => DEFAULT_PREFS,
    LONG_DAY_H: () => LONG_DAY_H,
    MIN_DAY_SHARE: () => MIN_DAY_SHARE,
    M_PER_MILE: () => M_PER_MILE,
    SPEED_KMH: () => SPEED_KMH,
    ascentBetween: () => ascentBetween,
    atTime: () => atTime,
    buildTrip: () => buildTrip,
    calendarDays: () => calendarDays,
    canStayAtFinish: () => canStayAtFinish,
    endsAtStart: () => endsAtStart,
    fromLegacy: () => fromLegacy,
    haversine: () => haversine,
    hm: () => hm,
    indexAt: () => indexAt,
    miles: () => miles,
    missing: () => missing,
    movingSeconds: () => movingSeconds,
    nextDayAt: () => nextDayAt,
    nights: () => nights,
    profileOf: () => profileOf,
    splitAt: () => splitAt,
    splitMiles: () => splitMiles,
    staysAtFinish: () => staysAtFinish,
    timeline: () => timeline
  });

  // src/setup.ts
  var exports_setup = {};
  __export(exports_setup, {
    isOn: () => isOn,
    keepRoute: () => keepRoute,
    leaveDay: () => leaveDay,
    prefs: () => prefs,
    setOn: () => setOn,
    shapeSig: () => shapeSig,
    toLegacy: () => toLegacy,
    ui: () => ui
  });

  // src/trip.ts
  var DEFAULT_PREFS = {
    act: "hike",
    trip: "round",
    back: false,
    days: 1,
    finishStay: false,
    day1: "auto",
    leave: null,
    nextLeave: "09:00",
    returnTo: null
  };
  var endsAtStart = (p) => p.trip === "round" || p.trip === "half" || p.trip === "to" && p.back;
  var canStayAtFinish = (p) => !endsAtStart(p);
  var staysAtFinish = (p) => p.finishStay && canStayAtFinish(p);
  var nights = (p) => p.days - 1 + (staysAtFinish(p) ? 1 : 0);
  var SPEED_KMH = { hike: 4.8, road: 24, trail: 14 };
  var CLIMB_MPH = { hike: 600, road: 1000, trail: 700 };
  var LONG_DAY_H = { hike: 10, road: 10, trail: 9 };
  var movingSeconds = (act, distM, ascentM) => (distM / 1000 / SPEED_KMH[act] + (ascentM ?? 0) / CLIMB_MPH[act]) * 3600;
  var R = 6371008.8;
  var rad = (d) => d * Math.PI / 180;
  function haversine(a, b) {
    const dLat = rad(b[0] - a[0]), dLon = rad(b[1] - a[1]), h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function profileOf(coords, totalM) {
    const at = [0], ele = [];
    let run = 0;
    for (let i = 0;i < coords.length; i++) {
      const h = coords[i][2];
      ele.push(typeof h === "number" && Number.isFinite(h) ? h : null);
      if (i) {
        run += haversine([coords[i - 1][0], coords[i - 1][1]], [coords[i][0], coords[i][1]]);
        at.push(run);
      }
    }
    const total = totalM && totalM > 0 ? totalM : run, k = run > 0 ? total / run : 1;
    return { at: at.map((x) => x * k), ele, total, hasEle: ele.length > 0 && ele.every((e) => e !== null) };
  }
  function indexAt(pr, m) {
    let lo = 0, hi = pr.at.length - 1;
    if (m <= 0)
      return 0;
    if (m >= pr.at[hi])
      return hi;
    while (lo < hi) {
      const mid = lo + hi >> 1;
      if (pr.at[mid] < m)
        lo = mid + 1;
      else
        hi = mid;
    }
    return lo;
  }
  function ascentBetween(pr, fromM, toM) {
    if (!pr.hasEle)
      return null;
    const a = indexAt(pr, fromM), b = indexAt(pr, toM);
    let up = 0;
    for (let i = a + 1;i <= b; i++) {
      const d = pr.ele[i] - pr.ele[i - 1];
      if (d > 0)
        up += d;
    }
    return up;
  }
  function timeline(pr, act) {
    const t = [0];
    for (let i = 1;i < pr.at.length; i++) {
      const climb = pr.hasEle ? Math.max(0, pr.ele[i] - pr.ele[i - 1]) : 0;
      t.push(t[i - 1] + movingSeconds(act, pr.at[i] - pr.at[i - 1], climb));
    }
    return t;
  }
  var MIN_DAY_SHARE = 0.05;
  function splitAt(p, pr, turnM) {
    if (p.days === 1)
      return pr.total;
    const lo = pr.total * MIN_DAY_SHARE, hi = pr.total * (1 - MIN_DAY_SHARE), clamp = (m) => Math.min(hi, Math.max(lo, m));
    if (p.day1 !== "auto")
      return clamp(p.day1);
    if (p.trip === "half")
      return clamp(turnM ?? pr.total / 2);
    const t = timeline(pr, p.act), half = t[t.length - 1] / 2, i = t.findIndex((x) => x >= half);
    return clamp(i <= 0 ? pr.total / 2 : pr.at[i]);
  }
  function atTime(t, hhmm) {
    const [h, m] = String(hhmm).split(":").map(Number), d = new Date(t);
    d.setHours(Number.isFinite(h) ? h : 9, Number.isFinite(m) ? m : 0, 0, 0);
    return +d;
  }
  function nextDayAt(t, hhmm) {
    const d = new Date(t);
    d.setDate(d.getDate() + 1);
    return atTime(+d, hhmm);
  }
  var dayStart = (t) => {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    return +d;
  };
  var calendarDays = (a, b) => Math.round((dayStart(b) - dayStart(a)) / 86400000) + 1;
  function buildTrip(p, pr, o) {
    const split = o.splitM != null && p.days === 2 ? o.splitM : splitAt(p, pr, o.turnM), bounds = p.days === 2 ? [[0, split], [split, pr.total]] : [[0, pr.total]], rawAsc = bounds.map(([a, b]) => ascentBetween(pr, a, b)), rawSum = rawAsc.every((x) => x !== null) ? rawAsc.reduce((s, x) => s + x, 0) : null, asc = rawAsc.map((x) => {
      if (o.ascentM == null)
        return x;
      if (x === null || !rawSum)
        return p.days === 1 ? o.ascentM : null;
      return x / rawSum * o.ascentM;
    });
    const days = [];
    let departs = Math.max(o.now, p.leave ?? o.now);
    bounds.forEach(([a, b], i) => {
      const movingS = movingSeconds(p.act, b - a, asc[i]);
      if (i)
        departs = nextDayAt(days[0].departs, p.nextLeave);
      days.push({
        n: i + 1,
        fromM: a,
        toM: b,
        distM: b - a,
        ascentM: asc[i],
        movingS,
        departs,
        arrives: departs + movingS * 1000,
        tooLong: movingS / 3600 > LONG_DAY_H[p.act]
      });
    });
    const lastDay = days[days.length - 1], nightsOut = [];
    if (p.days === 2)
      nightsOut.push({ after: 1, kind: "between", date: days[0].arrives });
    const fin = staysAtFinish(p);
    if (fin)
      nightsOut.push({ after: lastDay.n, kind: "finish", date: lastDay.arrives });
    const home = {
      needed: !(endsAtStart(p) && !p.returnTo) && !o.homeAtFinish,
      leaves: fin ? nextDayAt(lastDay.departs, p.nextLeave) : lastDay.arrives,
      from: fin ? "stay" : "finish"
    };
    const ascentM = asc.every((x) => x !== null) ? asc.reduce((s, x) => s + x, 0) : o.ascentM ?? null;
    return {
      days,
      nights: nightsOut,
      home,
      totalM: pr.total,
      ascentM,
      movingS: days.reduce((s, d) => s + d.movingS, 0),
      calendarDays: calendarDays(days[0].departs, home.leaves),
      advice: !days.some((d) => d.tooLong) ? "ok" : p.days === 1 ? "try-two-days" : "day-too-long"
    };
  }
  var M_PER_MILE = 1609.344;
  var miles = (m) => (m / M_PER_MILE).toFixed(1);
  function splitMiles(day1M, totalM) {
    const t = Math.round(totalM / M_PER_MILE * 10), a = Math.min(t, Math.round(day1M / M_PER_MILE * 10));
    return [(a / 10).toFixed(1), ((t - a) / 10).toFixed(1), (t / 10).toFixed(1)];
  }
  function hm(s) {
    const m = Math.round(s / 60);
    return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
  }
  function missing(p, have) {
    return {
      start: !have.start,
      miles: p.trip !== "to" && !(have.miles && have.miles > 0),
      destination: p.trip === "to" && !have.destination
    };
  }
  function fromLegacy(o) {
    const trip = ["round", "half", "full", "to"].includes(String(o.trip)) ? o.trip : "round", back = trip === "to" && o.toback === "back", stay = o.stay === true || o.stay === "yes", act = ["hike", "road", "trail"].includes(String(o.act)) ? o.act : undefined, out = { trip, back, days: 1, finishStay: false, day1: "auto" };
    if (act)
      out.act = act;
    if (o.leave2 && /^\d{1,2}:\d{2}$/.test(o.leave2))
      out.nextLeave = o.leave2.padStart(5, "0");
    if (!stay || trip === "round")
      return out;
    if (trip === "half" || trip === "to" && back)
      out.days = 2;
    else if (trip === "to" && o.stayWhere === "way") {
      out.days = 2;
      const mi = Number(o.stayMi);
      if (o.stayMiOwn && mi > 0)
        out.day1 = mi * M_PER_MILE;
    } else
      out.finishStay = true;
    return out;
  }

  // src/setup.ts
  var KEY = "milestone-np";
  var q = (sel) => document.querySelector(sel);
  var input = (id) => q("#" + id);
  function load() {
    try {
      return JSON.parse(localStorage.getItem(KEY) || "{}");
    } catch {
      return {};
    }
  }
  function keep() {
    const s = {
      on: isOn(),
      days: val("days") === "2" ? "2" : "1",
      finish: val("finish") === "stay" ? "stay" : "home",
      day1: val("day1") === "own" ? "own" : "auto",
      day1Mi: input("day1Mi")?.value || ""
    };
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {}
  }
  var isOn = () => document.body.classList.contains("np");
  function prefs() {
    const own = val("day1") === "own" && +(input("day1Mi")?.value || 0) > 0;
    return {
      act: val("act") || "hike",
      trip: val("trip") || "round",
      back: val("toback") === "back",
      days: val("days") === "2" ? 2 : 1,
      finishStay: val("finish") === "stay",
      day1: own ? +input("day1Mi").value * M_PER_MILE : "auto",
      leave: null,
      nextLeave: input("leave2In")?.value || "09:00",
      returnTo: null
    };
  }
  function toLegacy(p) {
    let stay = "no", where = "there";
    if (p.days === 2 && (p.trip === "half" || p.trip === "to" && p.back))
      stay = "yes";
    else if (p.days === 2 && p.trip === "to") {
      stay = "yes";
      where = "way";
    }
    const changed = val("stay") !== stay || val("stayWhere") !== where;
    setRadio("stay", stay);
    setRadio("stayWhere", where);
    const mi = input("stayMi");
    if (mi) {
      const own = where === "way" && p.day1 !== "auto";
      if (own)
        mi.value = String(Math.round(p.day1 / M_PER_MILE * 10) / 10);
      if (own || mi.dataset.own === "1")
        STAYWAY = null;
      mi.dataset.own = own ? "1" : "";
    }
    if (changed)
      STAYWAY = null;
  }
  function fromOld() {
    const mi = input("stayMi"), p = fromLegacy({
      trip: val("trip"),
      toback: val("toback"),
      stay: val("stay"),
      stayWhere: val("stayWhere"),
      stayMi: mi ? mi.value : null,
      stayMiOwn: !!mi && mi.dataset.own === "1"
    });
    setRadio("days", String(p.days || 1));
    setRadio("finish", p.finishStay ? "stay" : "home");
    if (typeof p.day1 === "number") {
      setRadio("day1", "own");
      input("day1Mi").value = String(Math.round(p.day1 / M_PER_MILE * 10) / 10);
    }
  }
  var radio = (name, value, label, icon, checked = false) => `<label class="opt row"><input type="radio" name="${name}" value="${value}"${checked ? " checked" : ""}><span>${ic(icon)}${label}</span></label>`;
  function build() {
    const body = q("#planCard .pbody");
    body.insertAdjacentHTML("afterbegin", `<p class="npstep" id="npStep" hidden>Step 1 of 3 · Set up</p>
    <div class="blk" id="daysBlk" hidden>
      <p class="lbl">How long</p>
      <div class="opts two">${radio("days", "1", "Single day", "clock", true)}${radio("days", "2", "Two days", "bed")}</div>
      <p class="hint" id="daysHint"></p>
      <div id="day1Blk" hidden>
        <p class="lbl" style="margin-top:14px">Where Day 1 ends</p>
        <div class="opts two" id="day1Pick">${radio("day1", "auto", "About half way", "route", true)}${radio("day1", "own", "I’ll set the miles", "flag")}</div>
        <div class="stayday" id="day1Own" hidden><span>Day 1 about</span><input type="number" id="day1Mi" min="1" max="150" step="0.5" inputmode="decimal" aria-label="Day 1 miles"><span>miles</span></div>
        <p class="hint" id="day1Hint"></p>
      </div>
    </div>`);
    body.insertAdjacentHTML("beforeend", `<div class="blk" id="finishBlk" hidden>
      <p class="lbl">At the finish</p>
      <div class="opts two" id="finishPick">${radio("finish", "home", "Home the same day", "home", true)}${radio("finish", "stay", "Stay at the finish", "bed")}</div>
      <p class="hint" id="finishHint"></p>
    </div>`);
    const leaveIn = input("leaveIn");
    leaveIn.insertAdjacentHTML("beforebegin", '<input type="date" id="leaveDay" aria-label="Setting off date" hidden>');
    const tripBlk = q("input[name=trip]").closest(".blk"), countryBlk = input("country").closest(".blk");
    tripBlk.id ||= "tripBlk";
    countryBlk.id ||= "countryBlk";
  }
  var ORDER = [
    "npStep",
    "daysBlk",
    "startBlk",
    "actBlk",
    "leaveBlk",
    "tripBlk",
    "toBlk",
    "retBox",
    "distToBlk",
    "distBlk",
    "moreBlk",
    "finishBlk"
  ];
  var MORE = ["diffBlk", "countryBlk", "dirBlk", "stayBlk"];
  var marks = new Map;
  function arrange(on) {
    const body = q("#planCard .pbody"), more = q("#moreBody");
    if (!marks.size)
      [...ORDER, ...MORE, "leave2Row"].forEach((id) => {
        const e = q("#" + id);
        if (!e)
          return;
        const m = document.createComment(id);
        e.before(m);
        marks.set(e, m);
      });
    if (on) {
      ORDER.forEach((id) => {
        const e = q("#" + id);
        if (e)
          body.appendChild(e);
      });
      MORE.forEach((id) => {
        const e = q("#" + id);
        if (e)
          more.appendChild(e);
      });
      const l2 = q("#leave2Row");
      if (l2)
        q("#finishBlk").appendChild(l2);
    } else
      marks.forEach((m, e) => m.after(e));
  }
  var TRIP_NAME = { round: "Round", half: "Half way & back", full: "Full distance", to: "To a place" };
  function ui() {
    if (!isOn())
      return;
    keep();
    const p = prefs(), two = p.days === 2, ends = endsAtStart(p);
    q("#stayBlk").hidden = true;
    q("#daysHint").textContent = two ? "Walk or ride over two days, with a night in between." : "One day of walking or riding.";
    q("#day1Blk").hidden = !two;
    const half = p.trip === "half", there = p.trip === "to" && p.back;
    q("#day1Pick").hidden = half || there;
    q("#day1Own").hidden = half || there || val("day1") !== "own";
    q("#day1Hint").textContent = half ? "You stay at the turnaround and come back on Day 2." : there ? `You stay at ${DEST ? DEST.name : "your destination"} and come back on Day 2.` : val("day1") === "own" ? "Day 1 ends about this far along. After planning, you choose where to stay there." : "Day 1 ends about half way by time, so a hilly start makes it shorter. After planning, you choose where to stay there.";
    q("#finishPick").hidden = ends;
    q("#finishHint").textContent = ends ? "You finish back at the start, so there’s no journey home to plan." : p.finishStay ? "Stay near the finish and head home the next morning. After planning, you choose where." : "Trains, buses and taxis home from the finish are shown after planning.";
    const l2 = q("#leave2Row"), l2l = q("#leave2Lbl");
    if (l2)
      l2.hidden = nights(p) === 0;
    if (l2l)
      l2l.textContent = "Setting off next morning";
    input("leaveDay").hidden = false;
    const lbl = q("#distBlk .lbl");
    if (lbl)
      lbl.textContent = two ? "Total distance (both days)" : "Total distance";
    const sum = q("#moreSum");
    if (sum) {
      const d = { easy: "Easy", mod: "Moderate", hard: "Challenging" }, dirs = { 0: "Head north", 90: "Head east", 180: "Head south", 270: "Head west" };
      sum.textContent = [d[val("diff")] || "", input("country").checked ? "Countryside" : "", dirs[val("dir")] || ""].filter(Boolean).join(" · ") || "Difficulty, countryside and direction";
    }
    const ps = q("#planSum");
    if (ps) {
      const s = input("startIn")?.value || "", TO = p.trip === "to";
      ps.textContent = [
        two ? "Two days" : "Single day",
        start ? "From " + (s || "pinned start").split(",")[0] : "Set your start",
        { hike: "Hike", road: "Road bike", trail: "Trail bike" }[p.act],
        TO ? "To " + (DEST ? DEST.name : "a place") + (p.back ? " and back" : "") : TRIP_NAME[p.trip],
        TO ? "" : input("miles")?.value ? input("miles")?.value + " mi" : "Distance not set",
        !ends && p.finishStay ? "Stay at the finish" : ""
      ].filter(Boolean).join(" · ");
    }
  }
  function shapeSig() {
    const at = (p) => p ? p.lat.toFixed(4) + "," + p.lon.toFixed(4) : "";
    return JSON.stringify([
      at(start),
      val("act"),
      val("trip"),
      val("trip") === "to" ? [at(DEST), val("toback"), val("tostyle")] : input("miles")?.value,
      val("diff"),
      input("country").checked,
      val("dir"),
      val("ret"),
      wantedStops()
    ]);
  }
  function keepRoute() {
    const d = last && last.data;
    if (!isOn() || !d || PLANNING || d.shape !== shapeSig() || optSig() === d.sig)
      return false;
    const p = prefs(), throughNight = !!(d.night || d.stayAt), sameDay1 = !!d.np && d.np.days === 2 && JSON.stringify(d.np.day1) === JSON.stringify(p.day1);
    if (throughNight && !(p.days === 2 && sameDay1))
      return false;
    const nd = {
      ...d,
      np: p,
      stay: STAYON(),
      stayWay: STAYWAYON(),
      leave2: input("leave2In")?.value || "09:00",
      leave: +leaveDate(),
      sig: optSig()
    };
    if (p.days === 1)
      nd.night = null;
    if (!staysAtFinish(p))
      nd.finStay = null;
    if (nd.stayWay && !nd.stayAt)
      nd.day1Km = Math.min(d.km * 0.95, Math.max(0.5, (+(input("stayMi")?.value || 0) || 12) * KM));
    render(nd, false, true);
    return true;
  }
  function setOn(on) {
    document.body.classList.toggle("np", on);
    ["npStep", "daysBlk", "finishBlk"].forEach((id) => q("#" + id).hidden = !on);
    const day = input("leaveDay");
    day.hidden = !on;
    if (!on) {
      day.value = "";
      const lbl = q("#distBlk .lbl");
      if (lbl)
        lbl.textContent = "Total distance";
    }
    arrange(on);
    const sw = input("npOn");
    if (sw)
      sw.checked = on;
    if (on)
      toLegacy(prefs());
    else
      q("#stayBlk").hidden = false;
    syncUI();
    keep();
  }
  function leaveDay() {
    return isOn() ? input("leaveDay")?.value || "" : "";
  }
  function init() {
    build();
    const s = load();
    if (s.days || s.finish) {
      setRadio("days", s.days || "1");
      setRadio("finish", s.finish || "home");
      setRadio("day1", s.day1 || "auto");
      input("day1Mi").value = s.day1Mi || "";
    } else
      fromOld();
    const today = new Date;
    input("leaveDay").min = today.toISOString().slice(0, 10);
    const w = window, { summary: oldSummary, aiApply: oldAi } = w;
    w.summary = () => {
      oldSummary();
      ui();
    };
    const oldStayUi = w.stayFindUi;
    w.stayFindUi = () => {
      oldStayUi();
      ui();
    };
    if (oldAi)
      w.aiApply = async (p) => {
        await oldAi(p);
        if (isOn()) {
          fromOld();
          ui();
        }
      };
    document.addEventListener("change", (e) => {
      const t = e.target;
      if (!isOn() || !t.closest || !t.closest("#planCard"))
        return;
      if (["days", "finish", "day1", "trip", "toback"].includes(t.name) || t.id === "day1Mi")
        toLegacy(prefs());
      if (["days", "finish", "day1"].includes(t.name) || t.id === "day1Mi" || t.id === "leaveDay") {
        keep();
        syncUI();
      }
    }, true);
    document.addEventListener("change", (e) => {
      const t = e.target;
      if (isOn() && t.closest && t.closest("#planCard"))
        setTimeout(keepRoute, 0);
    });
    input("leaveNow")?.addEventListener("click", () => setTimeout(keepRoute, 0));
    let startTouched = 0;
    const touch = () => startTouched = Date.now();
    input("startIn")?.addEventListener("focus", touch);
    input("locBtn")?.addEventListener("click", touch);
    const w2 = window, oldMoved = w2.startMoved;
    w2.startMoved = (prev) => {
      const r = oldMoved(prev);
      if (isOn() && Date.now() - startTouched < 120000)
        setTimeout(() => q("#startBlk")?.scrollIntoView({ block: "start", behavior: "smooth" }), 350);
      return r;
    };
    input("day1Mi")?.addEventListener("input", () => {
      if (!isOn())
        return;
      toLegacy(prefs());
      keep();
      syncUI();
    });
    q("#planCard").insertAdjacentHTML("afterend", `<label class="switch npswitch"><span><b>Try the new planner</b><small>A simpler way to plan, still being built. Turn off to go back.</small></span><input type="checkbox" id="npOn" role="switch"><i></i></label>`);
    input("npOn").addEventListener("change", (e) => setOn(e.target.checked));
    if (s.on)
      setOn(true);
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", init);
  else
    init();

  // src/itinerary.ts
  var q2 = (sel) => document.querySelector(sel);
  var ACT_VERB = { hike: "walking", road: "riding", trail: "riding" };
  function walked(d) {
    if (d.trip !== "half")
      return { coords: d.c, totalM: d.km * 1000, ascM: d.asc };
    return { coords: d.c.concat(d.c.slice(0, -1).reverse()), totalM: d.km * 2000, ascM: d.asc == null ? null : d.asc * 2 };
  }
  var pt = (pr, coords, m) => {
    const c = coords[indexAt(pr, m)];
    return { lat: c[0], lon: c[1] };
  };
  function fixedSplit(d, pr, coords) {
    if (d.trip === "half")
      return d.km * 1000;
    if (d.trip === "to" && d.back)
      return (d.outKm || d.km / 2) * 1000;
    if (d.trip === "to" && d.stayWay && d.day1Km)
      return d.day1Km * 1000;
    const n = d.night;
    if (n) {
      let best = 0, bd = Infinity;
      coords.forEach((c, i) => {
        const g = hav({ lat: c[0], lon: c[1] }, n);
        if (g < bd) {
          bd = g;
          best = i;
        }
      });
      return pr.at[best];
    }
    return;
  }
  function view(d) {
    const p = { ...d.np || prefs(), leave: d.leave ?? null, act: d.act, trip: d.trip, back: !!d.back }, w = walked(d), pr = profileOf(w.coords, w.totalM), trip = buildTrip(p, pr, { now: Date.now(), ascentM: w.ascM, splitM: p.days === 2 ? fixedSplit(d, pr, w.coords) : undefined }), label = (d.label || "").split(",")[0], startName = (/my location|pinned/i.test(label) || !label ? d.start?.name : label) || label || "your start", end = w.coords[w.coords.length - 1], finishName = d.trip === "to" && !d.back && d.dest ? d.dest.name : d.trip === "full" ? d.place && d.place.name || "the finish" : startName;
    let nightAt = null;
    if (p.days === 2) {
      const named = nightStayOf(d) || (d.trip === "to" && d.back ? d.dest || null : null), at = pt(pr, w.coords, trip.days[0].toM);
      nightAt = named ? { lat: named.lat, lon: named.lon, name: named.name } : { ...at, name: d.trip === "half" ? "the turnaround" : "the end of Day 1", along: `about ${miles(trip.days[0].toM)} mi along` };
    }
    return { d, p, pr, trip, nightAt, finishAt: { lat: end[0], lon: end[1], name: finishName }, startName };
  }
  var dateTxt = (t) => new Date(t).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  var timeTxt = (t) => new Date(t).toTimeString().slice(0, 5);
  var feet = (m) => m == null ? "climbing unknown" : Math.round(m * 3.281).toLocaleString("en-GB") + " ft";
  var nightStay = (v) => nightStayOf(v.d);
  function nightStayOf(d) {
    if (d.night)
      return d.night;
    if (d.stayWay || d.trip === "half" || d.trip === "to" && d.back)
      return d.stayAt || null;
    return null;
  }
  var LISTS = { night: [], final: [], gen: 0 };
  var FIN = null;
  function section() {
    let s = q2("#itinSec");
    if (!s) {
      q2("#resCard").insertAdjacentHTML("afterend", `<section id="itinSec" hidden><div class="card"><div class="sechead"><p class="seclbl">${ic("flag")}Your trip</p><p class="secdesc" id="itinDesc"></p></div><div id="itinBody"></div></div></section>`);
      q2("#resCard").insertAdjacentHTML("beforebegin", '<p class="npstep np2" id="npStep2" hidden>Step 2 of 3 · Your trip</p>');
      s = q2("#itinSec");
    }
    return s;
  }
  var endsAtHome = (d) => d.trip === "round" || d.trip === "half" || d.trip === "to" && !!d.back;
  function dayEnds(v, i) {
    const night = nightStay(v)?.name || v.nightAt?.along || v.nightAt?.name, last2 = i === v.trip.days.length - 1, finish = endsAtHome(v.d) ? "back to " + v.startName : v.finishAt.name;
    return {
      from: i ? night || "where you stayed" : v.startName,
      to: last2 ? finish : night || "the end of Day 1"
    };
  }
  function tooLongHtml(v, i) {
    const day = v.trip.days[i];
    if (!day.tooLong)
      return "";
    const fix = v.trip.advice === "try-two-days" ? `<button type="button" class="pill" data-np-two>${ic("bed")}Make it two days</button>` : "Set Day 1 nearer half way under Plan your trip, then re-plan.";
    return `<p class="iwarn"><b>That’s about ${hm(day.movingS)} of ${ACT_VERB[v.p.act]}</b>, more than one day should be. ${fix}</p>`;
  }
  function dayHtml(v, i) {
    const day = v.trip.days[i], [m1, m2] = splitMiles(v.trip.days[0].toM, v.trip.totalM), mi = v.trip.days.length === 2 ? i ? m2 : m1 : miles(v.trip.totalM), { from, to } = dayEnds(v, i), nextDay = new Date(day.arrives).toDateString() !== new Date(day.departs).toDateString();
    return `<div class="iday" data-day="${i}">
    <p class="ihead">Day ${day.n} · ${dateTxt(day.departs)}</p>
    <b class="iroute">${esc(from)} → ${esc(to)}</b>
    <p class="imet">${mi} mi · ${feet(day.ascentM)} · ${hm(day.movingS)} moving</p>
    <p class="itime">Sets off ${timeTxt(day.departs)} · arrives about ${timeTxt(day.arrives)}${nextDay ? " the next day" : ""}</p>
    <p class="iwx" id="iwx${i}">Weather: checking…</p>${tooLongHtml(v, i)}</div>`;
  }
  function nightHtml(v, kind, n) {
    const night = v.trip.nights.find((x) => x.kind === kind);
    if (!night)
      return "";
    const chosen = kind === "between" ? nightStay(v) : v.d.finStay || null, where = kind === "between" ? v.nightAt?.name || "the end of Day 1" : v.finishAt.name, head = `Night ${n} · ${dateTxt(night.date)} · ${kind === "between" ? "between the days" : "at the finish"}`;
    return `<div class="inight" data-kind="${kind}">
    <p class="ihead">${head}</p>
    ${chosen ? `<div class="stayyours">${stayRow(chosen, 0, { dist: "Your stay tonight · chosen, not booked" })}</div>
           <button type="button" class="pill" data-np-change="${kind}">${ic("search")}Choose another place</button>` : `<b class="iroute">Choose where to stay near ${esc(where)}</b>${kind === "between" && v.nightAt?.along ? `<p class="imet">Day 1 ends ${esc(v.nightAt.along)}.</p>` : ""}`}
    <div class="ilist" id="ilist-${kind}"${chosen ? " hidden" : ""}><div class="status"><span class="spin"></span><span>Finding places to stay…</span></div></div>
  </div>`;
  }
  function homeHtml(v) {
    const h = v.trip.home;
    if (!h.needed)
      return `<div class="ihome"><p class="ihead">Getting home</p><b class="iroute">No transport needed</b><p class="imet">You finish back at ${esc(v.startName)}.</p></div>`;
    const from = h.from === "stay" ? v.d.finStay?.name || "where you stay" : v.finishAt.name;
    return `<div class="ihome"><p class="ihead">Getting home · ${dateTxt(h.leaves)}</p><b class="iroute">From ${esc(from)}, from about ${timeTxt(h.leaves)}</b>
    <p class="imet">Trains, buses and taxis are under Getting home below.</p>
    <button type="button" class="pill" data-np-home>${ic("train")}See Getting home</button></div>`;
  }
  var CUR = null;
  var BEDS = null;
  function bedsHome() {
    if (BEDS)
      BEDS.mark.after(BEDS.box);
  }
  function bedsLend(to) {
    if (!BEDS) {
      const box = q2("#tripBeds");
      if (!box)
        return;
      const mark = document.createComment("tripBeds");
      box.before(mark);
      BEDS = { box, mark };
    }
    to.appendChild(BEDS.box);
  }
  function render2(d) {
    const s = section();
    bedsHome();
    if (!isOn() || !d || !d.c) {
      s.hidden = true;
      q2("#npStep2").hidden = true;
      return;
    }
    if (!d.finStay && FIN && staysAtFinish({ ...d.np || prefs(), trip: d.trip, back: !!d.back })) {
      const end = d.c[d.c.length - 1];
      if (hav({ lat: end[0], lon: end[1] }, FIN) < 5)
        d.finStay = FIN;
    }
    const v = CUR = view(d), t = v.trip, nNights = t.nights.length;
    q2("#itinDesc").textContent = [
      t.days.length === 2 ? "Two days" : "Single day",
      nNights ? nNights + (nNights === 1 ? " night" : " nights") : "no nights away",
      t.calendarDays > 1 ? `${dateTxt(t.days[0].departs)} – ${dateTxt(t.home.leaves)}` : dateTxt(t.days[0].departs)
    ].join(" · ");
    let n = 0;
    const parts = [dayHtml(v, 0)];
    if (t.days.length === 2)
      parts.push(nightHtml(v, "between", ++n), dayHtml(v, 1));
    if (t.nights.some((x) => x.kind === "finish"))
      parts.push(nightHtml(v, "finish", ++n));
    parts.push(homeHtml(v));
    q2("#itinBody").innerHTML = parts.join("") + `<div class="pills" style="margin-top:14px">${followId == null ? `<button type="button" class="pill hot" data-np-track>${ic("nav")}Track my progress</button>` : ""}<button type="button" class="pill" data-np-bed>${ic("bed")}Find a bed near me</button><button type="button" class="pill" data-np-reset>${ic("reset")}Reset all options</button></div>`;
    bedsLend(q2("#itinBody"));
    s.hidden = false;
    q2("#npStep2").hidden = false;
    q2("#staySec").hidden = true;
    q2("#tripSec").hidden = !TRIP.live;
    const sh = q2("#stayHomeSec");
    if (sh)
      sh.hidden = true;
    fill(v);
  }
  async function fill(v) {
    const gen = ++LISTS.gen, w = walked(v.d);
    v.trip.days.forEach(async (day, i) => {
      const el = () => q2("#iwx" + i);
      try {
        const at = pt(v.pr, w.coords, day.fromM), j = await weatherFor(at), s = wxSummary(j, day.departs, day.movingS / 3600);
        if (gen !== LISTS.gen || !el())
          return;
        const dark = s && s.sunset && day.arrives > s.sunset;
        el().innerHTML = s ? `${s.tMin === s.tMax ? s.tMin : s.tMin + "–" + s.tMax}°C · rain ${s.rain ?? 0}% · wind ${s.wind} mph${s.sunset ? " · sunset " + timeTxt(s.sunset) : ""}${dark ? ' · <b class="iwarn2">finishes after dark</b>' : ""}` : "Weather: the forecast doesn’t reach this day yet.";
      } catch {
        if (gen === LISTS.gen && el())
          el().textContent = "Weather: couldn’t load the forecast.";
      }
    });
    for (const kind of ["between", "finish"]) {
      const box = () => q2("#ilist-" + kind);
      if (!box() || box().hidden)
        continue;
      const at = kind === "between" ? v.nightAt : v.finishAt;
      if (!at)
        continue;
      try {
        const ref = { ...at }, rows = await staySearch([ref], kind === "between" && !nightStay(v) ? 5000 : 2500, ref);
        let list = rows;
        if (!list.length)
          list = await staySearch([ref], 1e4, ref);
        if (gen !== LISTS.gen || !box())
          return;
        LISTS[kind === "between" ? "night" : "final"] = list;
        box().innerHTML = list.length ? list.slice(0, 8).map((p, i) => stayRow(p, i, {
          pick: kind === "between" ? "np-night" : "np-final",
          btn: "Stay here",
          dist: (hav(p, ref) / 1.609344).toFixed(1) + " mi from " + at.name
        })).join("") : `<p class="note">No places to stay on the map near ${esc(at.name)}. ${kind === "between" ? "Try a different Day 1 distance under Plan your trip." : "Try Booking.com or Google for the area."}</p>`;
      } catch {
        if (gen === LISTS.gen && box())
          box().innerHTML = '<p class="note">Places to stay didn’t load: the map data services are busy. <button type="button" class="pill" data-np-retry>Try again</button></p>';
      }
    }
  }
  var keepPlace = (p) => ({
    name: p.name,
    lat: p.lat,
    lon: p.lon,
    kind: p.kind,
    label: p.label,
    phone: p.phone,
    web: p.web,
    addr: p.addr,
    town: p.town,
    food: p.food
  });
  async function pickNight(p) {
    if (!last || !last.data)
      return;
    const d = last.data, k = keepPlace(p);
    statusMsg("Planning your route via " + k.name + "…", "busy");
    if (d.trip === "half")
      return stayReplan({ stayPick: k });
    if (d.trip === "to" && d.back && DEST) {
      setDest({ lat: k.lat, lon: k.lon, name: DEST.name, stay: k });
      return stayReplan();
    }
    if (d.trip === "to") {
      STAYWAY = k;
      stayFindUi();
      return stayReplan();
    }
    const base = d.preNight || d;
    try {
      const nd = await poiInsert(base, { ...k, night: true });
      nd.night = k;
      nd.preNight = base;
      poiApply(nd);
      statusMsg(k.name + " is your stop for the night. Day 1 ends there.");
    } catch {
      statusMsg("Couldn’t re-route through " + k.name + ". Try another place.", "err");
    }
  }
  function pickFinal(p) {
    if (!last || !last.data)
      return;
    FIN = keepPlace(p);
    last.data.finStay = FIN;
    render2(last.data);
    statusMsg(FIN.name + " is where you stay at the finish.");
  }
  document.addEventListener("click", (e) => {
    const t = e.target;
    if (!t.closest || !isOn())
      return;
    const b = t.closest("[data-stay]");
    if (b && (b.dataset.stay === "np-night" || b.dataset.stay === "np-final")) {
      e.stopImmediatePropagation();
      const list = b.dataset.stay === "np-night" ? LISTS.night : LISTS.final, p = list[+(b.dataset.i || 0)];
      if (p) {
        if (b.dataset.stay === "np-night")
          pickNight(p);
        else
          pickFinal(p);
      }
      return;
    }
    const c = t.closest("[data-np-change]");
    if (c) {
      const box = q2("#ilist-" + c.dataset.npChange);
      if (box)
        box.hidden = false;
      c.hidden = true;
      if (CUR)
        fill(CUR);
      return;
    }
    if (t.closest("[data-np-retry]") && CUR)
      return void fill(CUR);
    if (t.closest("[data-np-home]"))
      return void q2("#homeSec")?.scrollIntoView({ block: "start", behavior: "smooth" });
    if (t.closest("[data-np-track]")) {
      if (followId == null)
        follow();
      setGo("going");
      q2("#map")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (t.closest("[data-np-bed]"))
      return void bedNear();
    if (t.closest("[data-np-reset]"))
      return void resetOpts();
    if (t.closest("[data-np-two]")) {
      setRadio("days", "2");
      document.querySelector('input[name=days][value="2"]')?.dispatchEvent(new Event("change", { bubbles: true }));
      plan();
    }
  }, true);
  function hook() {
    const w = window, { render: oldRender, plan: oldPlan, clearRoute: oldClear } = w;
    w.render = (d, fresh, keep) => {
      oldRender(d, fresh, keep);
      render2(d);
    };
    w.plan = (opt) => {
      const s = q2("#itinSec");
      if (s)
        s.hidden = true;
      if (!last)
        FIN = null;
      return oldPlan(opt);
    };
    w.clearRoute = () => {
      oldClear();
      FIN = null;
      render2(null);
    };
  }

  // src/browser.ts
  var g = globalThis;
  g.TripModel = exports_trip;
  g.Planner = exports_setup;
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", hook);
  else
    hook();
})();
