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
    ROAD: () => ROAD,
    SCENIC: () => SCENIC,
    fromRoute: () => fromRoute,
    keepRoute: () => keepRoute,
    leaveDay: () => leaveDay,
    nightOnWay: () => nightOnWay,
    overnightPlanned: () => overnightPlanned,
    prefs: () => prefs,
    setChoices: () => setChoices,
    shapeSig: () => shapeSig,
    ui: () => ui
  });

  // src/itinerary.ts
  var exports_itinerary = {};
  __export(exports_itinerary, {
    day1Share: () => day1Share,
    daysOf: () => daysOf,
    hook: () => hook,
    nightLabel: () => nightLabel,
    nightOf: () => nightOf,
    render: () => render2,
    view: () => view
  });

  // src/ready.ts
  var exports_ready = {};
  __export(exports_ready, {
    render: () => render3,
    seen: () => seen,
    show: () => show2
  });

  // src/glance.ts
  var exports_glance = {};
  __export(exports_glance, {
    html: () => html
  });

  // src/askClaude.ts
  var exports_askClaude = {};
  __export(exports_askClaude, {
    choicesFrom: () => choicesFrom,
    clean: () => clean,
    describe: () => describe,
    needsOk: () => needsOk,
    revision: () => revision,
    state: () => state,
    summary: () => summary
  });

  // src/loop.ts
  var exports_loop = {};
  __export(exports_loop, {
    km: () => km,
    repeatKm: () => repeatKm,
    spurs: () => spurs
  });

  // src/bin.ts
  var exports_bin = {};
  __export(exports_bin, {
    DAYS: () => DAYS,
    MAX: () => MAX,
    add: () => add,
    merge: () => merge,
    prune: () => prune,
    take: () => take,
    when: () => when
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
  var q = (sel) => document.querySelector(sel);
  var input = (id) => q("#" + id);
  function prefs() {
    const mi = +(input("day1Mi")?.value || 0), own = val("day1") === "own" && mi > 0;
    return {
      act: val("act") || "hike",
      trip: val("trip") || "round",
      back: val("toback") === "back",
      days: val("days") === "2" ? 2 : 1,
      finishStay: val("finish") === "stay",
      day1: own ? mi * M_PER_MILE : "auto",
      leave: null,
      nextLeave: input("leave2In")?.value || "09:00",
      returnTo: null
    };
  }
  var leaveDay = () => input("leaveDay")?.value || "";
  var overnightPlanned = () => {
    const p = prefs();
    return p.days === 2 && (p.trip === "half" || p.trip === "to");
  };
  var nightOnWay = () => {
    const p = prefs();
    return p.days === 2 && p.trip === "to" && !p.back;
  };
  function setChoices(c) {
    if (c.days)
      setRadio("days", String(c.days));
    if (c.finishStay != null)
      setRadio("finish", c.finishStay ? "stay" : "home");
    if (c.day1Mi !== undefined) {
      setRadio("day1", c.day1Mi ? "own" : "auto");
      input("day1Mi").value = c.day1Mi ? String(c.day1Mi) : "";
      STAYWAY = null;
    }
    if (c.nextLeave)
      input("leave2In").value = c.nextLeave;
    keep();
  }
  function fromRoute(d) {
    return {
      ...DEFAULT_PREFS,
      ...fromLegacy({
        trip: d.trip,
        toback: d.back ? "back" : "one",
        stay: !!d.stay,
        stayWhere: d.stayWay ? "way" : "there",
        act: d.act,
        leave2: d.leave2
      })
    };
  }
  var KEY = "milestone-np";
  function keep() {
    const s = {
      days: val("days") === "2" ? "2" : "1",
      finish: val("finish") === "stay" ? "stay" : "home",
      day1: val("day1") === "own" ? "own" : "auto",
      day1Mi: input("day1Mi")?.value || ""
    };
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {}
  }
  function restore() {
    let s = {};
    try {
      s = JSON.parse(localStorage.getItem(KEY) || "{}");
    } catch {
      s = {};
    }
    if (!s.days) {
      let old = {};
      try {
        old = JSON.parse(localStorage.getItem("milestone") || "{}");
      } catch {
        old = {};
      }
      const p = fromLegacy(old);
      s = { days: p.days === 2 ? "2" : "1", finish: p.finishStay ? "stay" : "home", day1: "auto", day1Mi: "" };
    }
    setRadio("days", s.days || "1");
    setRadio("finish", s.finish || "home");
    setRadio("day1", s.day1 || "auto");
    input("day1Mi").value = s.day1Mi || "";
  }
  var TRIP_NAME = { round: "Round", half: "Half way & back", full: "Full distance", to: "To a place" };
  var ACT_LABEL = { hike: "Hike", road: "Road bike", trail: "Trail bike" };
  var show = (id, on) => {
    const e = q("#" + id);
    if (e)
      e.hidden = !on;
  };
  var text = (id, t) => {
    const e = q("#" + id);
    if (e)
      e.textContent = t;
  };
  function ui() {
    keep();
    const p = prefs(), two = p.days === 2, ends = endsAtStart(p), half = p.trip === "half", there = p.trip === "to" && p.back, dest = DEST ? DEST.name : "your destination";
    const mi = Number(input("miles")?.value) || 0, perDay = two && p.trip !== "to" && mi ? ` ${mi} mi is about ${Math.round(mi / 2)} a day.` : "";
    text("daysHint", two ? "Walk or ride over two days, with a night in between." + perDay : "One day of walking or riding.");
    show("day1Blk", two);
    show("day1Pick", !half && !there);
    show("day1Own", !half && !there && val("day1") === "own");
    text("day1Hint", half ? "You stay at the turnaround and come back on Day 2." : there ? `You stay at ${dest} and come back on Day 2.` : val("day1") === "own" ? "Day 1 ends about this far along. After planning, you choose where to stay there." : "Day 1 ends about half way by time, so a hilly start makes it shorter. After planning, you choose where to stay there.");
    show("finishPick", !ends);
    text("finishHint", ends ? "You finish back at the start, so there’s no journey home to plan." : p.finishStay ? "Stay near the finish and head home the next morning. After planning, you choose where." : "Trains, buses and taxis home from the finish are shown after planning.");
    show("leave2Row", nights(p) > 0);
    text("distToHint", roughly(p));
    text("distLbl", two ? "How far (both days)" : "How far");
    const diff = { easy: "Easy", mod: "Moderate", hard: "Challenging" }, dirs = { 0: "Head north", 90: "Head east", 180: "Head south", 270: "Head west" }, leaveAt = input("leaveIn")?.value, leaveDay2 = input("leaveDay")?.value, now = new Date, today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`, dayTxt = leaveDay2 && leaveDay2 !== today ? new Date(leaveDay2 + "T12:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) + " " : "";
    text("moreSum", [
      p.trip === "to" ? "To " + (DEST ? DEST.name : "a place") + (p.back ? " and back" : "") : TRIP_NAME[p.trip],
      two ? "2 days" : "1 day",
      leaveAt || dayTxt ? "leaving " + dayTxt + (leaveAt || "") : "leaving now",
      staysAtFinish(p) ? "stay at the finish" : "",
      diff[val("diff")] || "",
      input("country").checked ? "Countryside" : "",
      dirs[val("dir")] || ""
    ].filter(Boolean).join(" · "));
    const TO = p.trip === "to", from = (input("startIn")?.value || "pinned start").split(",")[0], miles = input("miles")?.value;
    text("planSum", [
      start ? "From " + from : "Set your start",
      ACT_LABEL[p.act],
      TO ? "To " + (DEST ? DEST.name : "a place") + (p.back ? " and back" : "") : TRIP_NAME[p.trip],
      TO ? "" : miles ? miles + " mi" : "Distance not set",
      two ? "Two days" : "Single day",
      staysAtFinish(p) ? "Stay at the finish" : ""
    ].filter(Boolean).join(" · "));
  }
  var ROAD = 1.25;
  var SCENIC = 1.33;
  function roughly(p) {
    if (!start && !DEST)
      return "Choose your start and where you’re going to see roughly how far it is.";
    if (!start)
      return "Choose your start to see roughly how far it is.";
    if (!DEST)
      return "Choose where you’re going to see roughly how far it is.";
    const from = (input("startIn")?.value || "").split(",")[0], each = hav(start, DEST) * ROAD / 1.609344, scenic = val("tostyle") === "scenic", whole = each * (p.back ? 2 : 1), r = (x) => x < 20 ? Math.round(x) : Math.round(x / 5) * 5, range = (x) => scenic ? `${r(x)}–${r(x * SCENIC)}` : String(r(x));
    let t = `${/my location|pinned/i.test(from) || !from ? "From here" : from} to ${DEST.name} is about ${range(each)} miles`;
    if (p.back)
      t += ` each way, ${range(whole)} there and back`;
    if (p.days === 2)
      t += `: about ${range(whole / 2)} a day over two days`;
    return t + ". You’ll get the exact distance when you plan.";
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
    if (!d || PLANNING || d.shape !== shapeSig() || optSig() === d.sig)
      return false;
    const p = prefs(), throughNight = !!(d.night || d.stayAt), sameDay1 = !!d.np && d.np.days === 2 && JSON.stringify(d.np.day1) === JSON.stringify(p.day1);
    let base = d;
    if (throughNight && !(p.days === 2 && sameDay1)) {
      const pre = d.night ? d.preNight : undefined, names = (v) => (v || []).filter((x) => !x.night).map((x) => x.name).join("|");
      if (!pre || names(pre.vias) !== names(d.vias))
        return false;
      base = { ...pre, night: null, preNight: undefined };
      statusMsg("Day 1 changed, so choose where to stay again near the new end of Day 1.");
    }
    const nd = {
      ...base,
      np: p,
      stay: nights(p) > 0,
      stayWay: STAYWAYON(),
      leave2: input("leave2In")?.value || "09:00",
      leave: +leaveDate(),
      sig: optSig()
    };
    if (p.days === 1)
      nd.night = null;
    if (!staysAtFinish(p))
      nd.finStay = null;
    render(nd, false, true);
    return true;
  }
  function laterDayTime() {
    const day = input("leaveDay"), time = input("leaveIn"), now = new Date, today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    if (day.value > today && !time.value)
      time.value = "09:00";
  }
  function init() {
    restore();
    input("leaveDay").min = new Date().toISOString().slice(0, 10);
    document.addEventListener("change", (e) => {
      const t = e.target;
      if (!t.closest || !t.closest("#planCard"))
        return;
      if (STAYWAY && ["days", "day1"].includes(t.name))
        STAYWAY = null;
      if (t.id === "leaveDay")
        laterDayTime();
      syncUI();
      setTimeout(keepRoute, 0);
    });
    input("day1Mi")?.addEventListener("input", () => {
      STAYWAY = null;
      syncUI();
    });
    input("leaveNow")?.addEventListener("click", () => setTimeout(keepRoute, 0));
    let startTouched = 0;
    const touch = () => startTouched = Date.now();
    input("startIn")?.addEventListener("focus", touch);
    input("locBtn")?.addEventListener("click", touch);
    const w = window, oldMoved = w.startMoved;
    w.startMoved = (prev) => {
      const r = oldMoved(prev);
      if (Date.now() - startTouched < 120000)
        setTimeout(() => q("#startBlk")?.scrollIntoView({ block: "start", behavior: "smooth" }), 350);
      return r;
    };
    syncUI();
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
    const p = { ...d.np || fromRoute(d), leave: d.leave ?? null, act: d.act, trip: d.trip, back: !!d.back }, w = walked(d), pr = profileOf(w.coords, w.totalM), trip = buildTrip(p, pr, { now: Date.now(), ascentM: w.ascM, splitM: p.days === 2 ? fixedSplit(d, pr, w.coords) : undefined }), label = (d.label || "").split(",")[0], startName = (/my location|pinned/i.test(label) || !label ? d.start?.name : label) || label || "your start", end = w.coords[w.coords.length - 1], finishName = d.trip === "to" && !d.back && d.dest ? d.dest.name : d.trip === "full" ? d.place && d.place.name || "the finish" : startName;
    let nightAt = null;
    if (p.days === 2) {
      const named = nightStayOf(d) || (d.trip === "to" && d.back ? d.dest || null : null), at = pt(pr, w.coords, trip.days[0].toM);
      nightAt = named ? { lat: named.lat, lon: named.lon, name: named.name } : { ...at, name: d.trip === "half" ? "the turnaround" : "the end of Day 1", along: `about ${miles(trip.days[0].toM)} mi along` };
    }
    return { d, p, pr, trip, nightAt, finishAt: { lat: end[0], lon: end[1], name: finishName }, startName };
  }
  var VIEWS = new WeakMap;
  var viewOf = (d) => {
    let v = VIEWS.get(d);
    if (!v || v.p.days !== (d.np?.days ?? v.p.days))
      VIEWS.set(d, v = view(d));
    return v;
  };
  function daysOf(d) {
    const t = viewOf(d).trip, mi = t.days.length === 2 ? splitMiles(t.days[0].toM, t.totalM) : [miles(t.totalM)];
    return t.days.map((day, i) => {
      const s = new Date(day.departs);
      return {
        n: day.n,
        mi: +mi[i],
        ft: day.ascentM == null ? 0 : Math.round(day.ascentM * 3.281),
        h: day.movingS / 3600,
        date: `${s.getFullYear()}-${String(s.getMonth() + 1).padStart(2, "0")}-${String(s.getDate()).padStart(2, "0")}`
      };
    });
  }
  var day1Share = (d) => {
    const t = viewOf(d).trip;
    return t.days.length === 2 ? t.days[0].toM / t.totalM : 1;
  };
  function nightOf(d) {
    const v = viewOf(d);
    if (v.trip.days.length === 2) {
      const s = nightStay(v);
      return s ? { lat: s.lat, lon: s.lon, name: s.name } : v.nightAt;
    }
    if (!v.trip.nights.length)
      return null;
    const f = d.finStay;
    return f ? { lat: f.lat, lon: f.lon, name: f.name } : v.finishAt;
  }
  var dateTxt = (t) => new Date(t).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  var timeTxt = (t) => new Date(t).toTimeString().slice(0, 5);
  var feet = (m) => m == null ? "climbing unknown" : Math.round(m * 3.281).toLocaleString("en-GB") + " ft";
  var nightStay = (v) => nightStayOf(v.d);
  var nightLabel = (v) => nightStay(v)?.name || null;
  var drawn = () => document.dispatchEvent(new Event("tripdrawn"));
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
    const fix = v.trip.advice === "try-two-days" ? `<button type="button" class="pill" data-make-two>${ic("bed")}Make it two days</button>` : "Set Day 1 nearer half way under Plan your trip, then re-plan.";
    return `<p class="iwarn"><b>That’s about ${hm(day.movingS)} of ${ACT_VERB[v.p.act]}</b>, more than one day should be. ${fix}</p>`;
  }
  function dayHtml(v, i) {
    const day = v.trip.days[i], [m1, m2] = splitMiles(v.trip.days[0].toM, v.trip.totalM), mi = v.trip.days.length === 2 ? i ? m2 : m1 : miles(v.trip.totalM), { from, to } = dayEnds(v, i), nextDay = new Date(day.arrives).toDateString() !== new Date(day.departs).toDateString();
    return `<div class="iday" data-day="${i}">
    <p class="ihead">Day ${day.n} · ${dateTxt(day.departs)}</p>
    <b class="iroute">${esc(from)} → ${esc(to)}</b>
    <p class="imet">${mi} mi · ${feet(day.ascentM)} · ${hm(day.movingS)} moving</p>
    <p class="itime">Sets off ${timeTxt(day.departs)} · arrives about ${timeTxt(day.arrives)}${nextDay ? " the next day" : ""}</p>
    ${stopsHtml(v, i)}<p class="iwx" id="iwx${i}">Weather: checking…</p>${tooLongHtml(v, i)}</div>`;
  }
  function alongOf(v, p) {
    const co = walked(v.d).coords;
    let best = 0, bd = Infinity;
    co.forEach((c, k) => {
      const g = hav({ lat: c[0], lon: c[1] }, p);
      if (g < bd) {
        bd = g;
        best = k;
      }
    });
    return { m: v.pr.at[best], offKm: bd };
  }
  function whereTxt(v, p) {
    const a = alongOf(v, p), off = a.offKm / 1.609344;
    return `${miles(a.m)} mi in · ${off < 0.1 ? "on the route" : off.toFixed(1) + " mi off the route"}`;
  }
  function finishTxt(v, p) {
    const off = hav(v.finishAt, p) / 1.609344;
    return off < 0.1 ? "at the finish" : off.toFixed(1) + " mi from the finish";
  }
  function stopsHtml(v, i) {
    const day = v.trip.days[i], fromM = i ? v.trip.days[0].toM : 0;
    const on = (v.d.vias || []).filter((s) => !s.night).map((s) => ({ s, m: alongOf(v, s).m })).filter((x) => x.m >= fromM && x.m <= day.toM).sort((a, b) => a.m - b.m);
    if (!on.length)
      return "";
    return `<p class="istops">${on.map((x) => `${stopDot(stopKind(x.s))}${esc(x.s.name)} · ${miles(x.m - fromM)} mi in`).join("<br>")}</p>`;
  }
  var HOTELS = null;
  function hotelPins(d) {
    if (!HOTELS)
      HOTELS = L.layerGroup().addTo(map);
    HOTELS.clearLayers();
    if (!d || !d.c)
      return;
    const vias = d.vias || [];
    [nightStayOf(d), d.finStay || null].forEach((p) => {
      if (!p || vias.some((x) => hav(x, p) < 0.05))
        return;
      L.marker([p.lat, p.lon], { icon: stopPin("stay"), title: p.name, zIndexOffset: 400 }).addTo(HOTELS).bindPopup(`<div class="poipop"><b>${esc(p.name)}</b><div class="ppsub">Your place to stay</div></div>`);
    });
  }
  function nightHtml(v, kind, n) {
    const night = v.trip.nights.find((x) => x.kind === kind);
    if (!night)
      return "";
    const chosen = kind === "between" ? nightStay(v) : v.d.finStay || null, where = kind === "between" ? v.nightAt?.name || "the end of Day 1" : v.finishAt.name, head = `Night ${n} · ${dateTxt(night.date)} · ${kind === "between" ? "between the days" : "at the finish"}`;
    return `<div class="inight" data-kind="${kind}">
    <p class="ihead">${head}</p>
    ${chosen ? `<div class="stayyours">${stayRow(chosen, 0, {
      dist: `Your stay tonight · ${kind === "between" ? whereTxt(v, chosen) : finishTxt(v, chosen)} · chosen, not booked`
    })}</div>
           <button type="button" class="pill" data-stay-change="${kind}">${ic("search")}Choose another place</button>` : `<b class="iroute">Choose where to stay near ${esc(where)}</b>${kind === "between" && v.nightAt?.along ? `<p class="imet">Day 1 ends ${esc(v.nightAt.along)}.</p>` : ""}`}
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
    <button type="button" class="pill" data-see-home>${ic("train")}See Getting home</button></div>`;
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
    hotelPins(d);
    if (!d || !d.c) {
      s.hidden = true;
      q2("#npStep2").hidden = true;
      drawn();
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
    q2("#itinBody").innerHTML = parts.join("") + `<div class="pills" style="margin-top:14px">${followId == null ? `<button type="button" class="pill hot" data-track>${ic("nav")}Track my progress</button>` : ""}<button type="button" class="pill" data-bed-near>${ic("bed")}Find a bed near me</button><button type="button" class="pill" data-reset-all>${ic("reset")}Reset all options</button></div>`;
    bedsLend(q2("#itinBody"));
    drawn();
    s.hidden = false;
    q2("#npStep2").hidden = false;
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
        drawn();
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
      const slow = setTimeout(() => {
        const t = box()?.querySelector(".status span:last-child");
        if (gen === LISTS.gen && t)
          t.textContent = "Still looking: the map data service is slow today…";
      }, 8000);
      try {
        const ref = { ...at }, rows = await staySearch([ref], kind === "between" && !nightStay(v) ? 5000 : 2500, ref);
        let list = rows;
        if (!list.length)
          list = await staySearch([ref], 1e4, ref);
        if (gen !== LISTS.gen || !box())
          return;
        const mine = kind === "between" ? nightStay(v) : v.d.finStay || null;
        if (mine)
          list = list.filter((p) => !(p.name === mine.name && hav(p, mine) < 0.1));
        if (kind === "between")
          list = list.slice(0, 8).map((p) => ({ p, m: alongOf(v, p).m })).sort((x, y) => x.m - y.m).map((x) => x.p);
        LISTS[kind === "between" ? "night" : "final"] = list;
        box().innerHTML = list.length ? list.slice(0, 8).map((p, i) => stayRow(p, i, {
          pick: kind === "between" ? "night" : "final",
          btn: "Stay here",
          dist: kind === "between" ? whereTxt(v, p) : finishTxt(v, p)
        })).join("") : `<p class="note">No places to stay on the map near ${esc(at.name)}. ${kind === "between" ? "Try a different Day 1 distance under Plan your trip." : "Try Booking.com or Google for the area."}</p>`;
      } catch {
        if (gen === LISTS.gen && box())
          box().innerHTML = '<p class="note">Places to stay didn’t load: the map data services are busy. <button type="button" class="pill" data-stay-retry>Try again</button></p>';
      } finally {
        clearTimeout(slow);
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
    if (!t.closest)
      return;
    const b = t.closest("[data-stay]");
    if (b && (b.dataset.stay === "night" || b.dataset.stay === "final")) {
      const list = b.dataset.stay === "night" ? LISTS.night : LISTS.final, p = list[+(b.dataset.i || 0)];
      if (p) {
        if (b.dataset.stay === "night")
          pickNight(p);
        else
          pickFinal(p);
      }
      return;
    }
    const c = t.closest("[data-stay-change]");
    if (c) {
      const box = q2("#ilist-" + c.dataset.stayChange);
      if (box)
        box.hidden = false;
      c.hidden = true;
      if (CUR)
        fill(CUR);
      return;
    }
    if (t.closest("[data-stay-retry]") && CUR)
      return void fill(CUR);
    if (t.closest("[data-see-home]"))
      return void q2("#homeSec")?.scrollIntoView({ block: "start", behavior: "smooth" });
    if (t.closest("[data-track]")) {
      if (followId == null)
        follow();
      setGo("going");
      q2("#map")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (t.closest("[data-bed-near]"))
      return void bedNear();
    if (t.closest("[data-reset-all]"))
      return void resetOpts();
    if (t.closest("[data-make-two]"))
      document.querySelector('input[name=days][value="2"]')?.click();
  }, true);
  function hook() {
    const w = window, { render: oldRender, plan: oldPlan, clearRoute: oldClear } = w;
    w.render = (d, fresh, keep) => {
      oldRender(d, fresh, keep);
      render2(d);
    };
    w.plan = (opt) => {
      for (const id of ["itinSec", "npStep2", "readySec", "readyStep"]) {
        const e = q2("#" + id);
        if (e)
          e.hidden = true;
      }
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

  // src/glance.ts
  var DOT = { start: ["S", "start"], night: ["H", "stay"], turn: ["↺", "turn"], end: ["F", "end"] };
  var KIND = { pub: "Pub", cafe: "Café" };
  var tenths = (m) => Math.round(m / 160.9344);
  var dur = (s) => {
    const m = Math.max(1, Math.round(s / 60));
    return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : `${m}m`;
  };
  var hhmm = (t) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  var dayTxt = (t) => new Date(t).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }).toUpperCase();
  function along(v, coords, p) {
    let best = 0, bd = Infinity;
    coords.forEach((c, k) => {
      const g = hav({ lat: c[0], lon: c[1] }, p);
      if (g < bd) {
        bd = g;
        best = k;
      }
    });
    return v.pr.at[best];
  }
  var walkedCoords = (d) => d.trip === "half" ? d.c.concat(d.c.slice(0, -1).reverse()) : d.c;
  function points(v) {
    const { d, trip: t } = v, co = walkedCoords(d), T = timeline(v.pr, v.p.act), sAt = (m) => T[indexAt(v.pr, m)], two = t.days.length === 2, split = t.days[0].toM;
    const when = (m) => two && m > split + 1 ? t.days[1].departs + (sAt(m) - sAt(split)) * 1000 : t.days[0].departs + sAt(m) * 1000;
    const pts = [{ k: "start", name: v.startName, m: 0, sub: `Sets off ${hhmm(t.days[0].departs)}` }];
    const stops = (d.vias || []).filter((s) => !s.night);
    for (const s of d.stopRes || [])
      if (s.pick && (s.via || s.where === "end") && !stops.some((x) => x.name === s.pick.name))
        stops.push({ ...s.pick, type: s.kind });
    for (const s of stops) {
      const m = along(v, co, s), type = s.type === "pub" || s.type === "cafe" ? s.type : undefined, o = s.hours ? ohState(s.hours, new Date(when(m))) : { st: "unknown" };
      const open = o.st === "open" ? `open ${o.txt === "Open 24 hours" ? "all day" : o.txt}` : o.st === "closed" ? `closed when you get there${o.txt && o.txt.startsWith("opens") ? ` (${o.txt})` : ""}` : "opening hours not listed";
      pts.push({ k: "stop", name: s.name, m, type, sub: `${type ? KIND[type] : "Stop"} · ${open}`, stop: s.poi ? s : undefined });
    }
    if (two) {
      const at = v.nightAt, chosen = nightName(v);
      pts.push({
        k: "night",
        name: chosen || (at ? at.name : "The end of Day 1"),
        m: split,
        sub: chosen ? "Your stay · chosen, not booked" : "Choose where to stay in Your trip"
      });
    } else if (d.trip === "half")
      pts.push({ k: "turn", name: "Turn round", m: t.totalM / 2, sub: "Head back the same way" });
    else if (d.trip === "to" && d.back && d.dest)
      pts.push({ k: "turn", name: d.dest.name, m: along(v, co, d.dest), sub: "Your destination · head back" });
    const loop = d.trip === "round" || d.trip === "half" || d.trip === "to" && d.back;
    pts.push({
      k: "end",
      name: loop ? `Back at ${v.startName}` : v.finishAt.name,
      m: t.totalM,
      sub: t.nights.some((n) => n.kind === "finish") ? d.finStay ? `Night at ${d.finStay.name} · chosen, not booked` : "Stay the night: choose where in Your trip" : t.home.needed ? "Trains, buses and taxis home under Getting home" : "Finish"
    });
    pts.sort((a, b) => a.m - b.m || order(a) - order(b));
    const scale = t.days.map((dd) => {
      const raw = sAt(dd.toM) - sAt(dd.fromM);
      return raw > 0 ? dd.movingS / raw : 1;
    });
    return { pts, when, secs: (a, b) => (sAt(b) - sAt(a)) * scale[two && b > split + 1 ? 1 : 0] };
  }
  var order = (p) => ({ start: 0, stop: 1, turn: 2, night: 3, end: 4 })[p.k];
  function nightName(v) {
    const d = v.d;
    if (d.night)
      return d.night.name;
    if (d.stayWay || d.trip === "half" || d.trip === "to" && d.back)
      return d.stayAt ? d.stayAt.name : null;
    return null;
  }
  function dot(p) {
    const [l, c] = p.k === "stop" ? p.type === "pub" ? ["P", "pub"] : p.type === "cafe" ? ["C", "cafe"] : ["★", ""] : DOT[p.k];
    return `<span class="gldot ${c}" aria-hidden="true">${l}</span>`;
  }
  function row(p, opt, sub = p.sub) {
    const links = opt.removable && p.stop ? `<p class="gllinks">${poiRows(p.stop).map((r) => r[1]).filter(Boolean).join(" · ")}</p>` : "";
    const right = opt.removable && p.stop ? `<button type="button" class="srm" data-poirm="${esc(p.name)}" aria-label="Remove ${esc(p.name)}">✕</button>` : `<span class="glmi">${miles(p.m)}<small> mi</small></span>`;
    return `<div class="glrow ${p.k}">${dot(p)}<div class="glinfo"><b>${esc(p.name)}</b><small>${esc(sub)}${opt.removable && p.stop ? ` · ${miles(p.m)} mi in` : ""}</small>${links}</div>${right}</div>`;
  }
  var ARROW = '<svg width="32" height="34" viewBox="0 0 32 34" aria-hidden="true"><line x1="16" y1="3" x2="16" y2="28" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"></line><path d="M10.5 23 L16 29.5 L21.5 23" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"></path></svg>';
  var leg = (mi, s) => `<div class="glleg">${ARROW}<span>${mi} mi · ${dur(s)}</span></div>`;
  function html(d, opt = {}) {
    const v = view(d), t = v.trip, { pts, secs } = points(v), two = t.days.length === 2, ni = pts.findIndex((p) => p.k === "night");
    let out = "";
    const dm = splitMiles(t.days[0].toM, t.totalM), day = (i) => `<p class="glday"><span>DAY ${i + 1} · ${dayTxt(t.days[i].departs)}</span><span>${dm[i]} MI</span></p>`;
    if (two)
      out += day(0);
    pts.forEach((p, i) => {
      if (i)
        out += leg(((tenths(p.m) - tenths(pts[i - 1].m)) / 10).toFixed(1), secs(pts[i - 1].m, p.m));
      out += row(p, opt);
      if (i === ni) {
        out += `<p class="glnight">Night 1 · ${esc(p.name)}</p>` + day(1);
        out += row(p, opt, `Sets off ${hhmm(t.days[1].departs)}`);
      }
    });
    return `<div class="glance">${out}</div>`;
  }

  // src/ready.ts
  var q3 = (sel) => document.querySelector(sel);
  var dateTxt2 = (t) => new Date(t).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  var SEEN = 0;
  var seen = () => !!(last && last.data && last.data.t === SEEN);
  function markSeen() {
    if (!last || !last.data || SEEN === last.data.t)
      return;
    SEEN = last.data.t;
    btnUi();
  }
  function show2() {
    q3("#readyStep")?.scrollIntoView({ block: "start", behavior: "smooth" });
    markSeen();
  }
  function todos(v) {
    const t = v.trip, out = [], trip = q3("#itinSec");
    if (optSig() !== PSIG)
      out.push({ text: "Your options have changed since this route was planned: re-plan first.", go: { label: "Re-plan", to: "replan" } });
    for (const n of t.nights) {
      const chosen = n.kind === "between" ? nightLabel(v) : v.d.finStay?.name;
      if (!chosen)
        out.push({
          text: `Choose where to stay on ${dateTxt2(n.date)} night (${n.kind === "between" ? "between the days" : "at the finish"}).`,
          go: { label: "Choose", to: "#itinSec" }
        });
    }
    t.days.forEach((d) => {
      if (d.tooLong)
        out.push({ text: `Day ${d.n} is about ${hm(d.movingS)} of moving: more than one day should be.`, go: { label: "See", to: "#itinSec" } });
    });
    if (trip && trip.querySelector(".iwarn2"))
      out.push({ text: "You finish after dark on at least one day: take lights." });
    if (trip && /forecast doesn’t reach/.test(trip.textContent || ""))
      out.push({ text: "The forecast doesn’t reach your trip yet: check the weather again nearer the day." });
    return out;
  }
  function render3() {
    const sec = q3("#readySec"), step = q3("#readyStep");
    if (!sec || !step)
      return;
    const d = last && last.data;
    sec.hidden = step.hidden = !d;
    if (!d)
      return;
    const v = view(d), t = v.trip, lastDay = t.days[t.days.length - 1], tot = splitMiles(t.days[0].toM, t.totalM)[2], asc = t.ascentM == null ? "climbing unknown" : Math.round(t.ascentM * 3.281).toLocaleString("en-GB") + " ft", nN = t.nights.length;
    const kind = { round: "Round route", half: "Half way & back", full: "Full distance", to: "To " + (d.dest?.name || "a place") }[d.trip], when = t.days.length === 2 ? `${dateTxt2(t.days[0].departs)} – ${dateTxt2(lastDay.departs)}` : dateTxt2(t.days[0].departs), glance = `<b class="iroute">${t.days.length === 2 ? "Two days" : "Single day"} · ${esc(kind)}${d.trip === "to" && d.back ? " and back" : ""}</b>` + `<p class="imet">${when} · ${tot} mi · ${asc} · ${hm(t.movingS)} moving${nN ? ` · ${nN} ${nN === 1 ? "night" : "nights"}` : ""}</p>` + html(d);
    const list = todos(v), booked = t.nights.some((n) => n.kind === "between" ? nightLabel(v) : v.d.finStay);
    const sort = list.length ? list.map((x) => `<div class="rtodo"><span>${esc(x.text)}</span>${x.go ? `<button type="button" class="pill" data-ready-go="${x.go.to}">${x.go.label}</button>` : ""}</div>`).join("") : '<p class="rdone">✓ Nothing left to sort.</p>';
    q3("#readyBody").innerHTML = `<div class="rglance">${glance}</div>` + `<p class="lbl" style="margin-top:14px">Still to sort</p>${sort}` + (booked ? '<p class="note">Places to stay are chosen, not booked: book them before you go.</p>' : "") + `<button type="button" class="pill" data-ready-go="#checkSec" style="margin-top:12px">${ic("up")}Before you go: surface, safety, weather and kit</button>`;
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest?.("[data-ready-go]");
    if (!b)
      return;
    const to = b.dataset.readyGo;
    if (to === "replan")
      return void document.querySelector("#goBtn")?.click();
    q3(to)?.scrollIntoView({ block: "start", behavior: "smooth" });
  });
  document.addEventListener("tripdrawn", render3);
  function watch() {
    const step = q3("#readySec");
    if (!step || typeof IntersectionObserver === "undefined")
      return;
    new IntersectionObserver((es) => es.forEach((x) => x.isIntersecting && markSeen()), { threshold: 0.4 }).observe(step);
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", watch);
  else
    watch();

  // src/askClaude.ts
  var q4 = (sel) => document.querySelector(sel);
  var input2 = (id) => q4("#" + id);
  var DIR = { any: "any", 0: "N", 90: "E", 180: "S", 270: "W" };
  var revision = () => ({ planned: last && last.data.t || 0, options: optSig() });
  function state() {
    const p = prefs(), TO = p.trip === "to";
    const settings = {
      act: p.act,
      trip: p.trip,
      days: p.days,
      finish_stay: staysAtFinish(p),
      day1_miles: p.days === 2 && p.day1 !== "auto" ? +(p.day1 / M_PER_MILE).toFixed(1) : null,
      next_leave: p.nextLeave,
      date: input2("leaveDay")?.value || "today",
      leave: input2("leaveIn")?.value || "now",
      miles: +(input2("miles")?.value || 0) || null,
      finish: val("ret"),
      difficulty: val("diff"),
      direction: DIR[val("dir")],
      countryside: !!input2("country")?.checked,
      cafe: input2("wantCafe")?.checked ? { on: true, where: val("cafeWhere") } : { on: false },
      pub: input2("wantPub")?.checked ? { on: true, where: val("pubWhere") } : { on: false },
      destination: TO && DEST ? DEST.name : null,
      back: TO ? p.back : null,
      style: TO ? val("tostyle") : null
    };
    let route = null;
    if (last && last.data) {
      const d = last.data, v = view(d), t = v.trip, [m1, m2] = splitMiles(t.days[0].toM, t.totalM);
      route = {
        title: q4("#resTitle")?.textContent || "",
        miles: +miles(t.totalM),
        climb_ft: last.asc == null ? null : Math.round(last.asc * 3.281),
        hours: +(t.movingS / 3600).toFixed(1),
        finish: d.place ? d.place.name : null,
        via: (d.vias || []).map((x) => x.name),
        stops: (d.stopRes || []).filter((o) => o.pick).map((o) => ({ kind: o.kind, name: o.pick.name })),
        days: t.days.map((x, i) => ({
          day: x.n,
          miles: t.days.length === 2 ? +(i ? m2 : m1) : +miles(t.totalM),
          hours: +(x.movingS / 3600).toFixed(1),
          sets_off: new Date(x.departs).toString().slice(0, 21),
          too_long: x.tooLong
        })),
        nights: t.nights.map((n) => ({
          kind: n.kind,
          place_to_stay: (n.kind === "between" ? nightLabel(v) : d.finStay?.name) || null,
          near: n.kind === "between" ? v.nightAt?.name || null : v.finishAt.name
        })),
        home: t.home.needed ? { from: t.home.from, leaves: new Date(t.home.leaves).toString().slice(0, 21) } : "no transport needed"
      };
    }
    return {
      settings,
      start: start ? { label: input2("startIn")?.value || "set on map", lat: +start.lat.toFixed(4), lon: +start.lon.toFixed(4) } : null,
      via: AIVIA.map((v) => v.name),
      last_route: route,
      location_available: !!navigator.geolocation
    };
  }
  var HHMM = /^([01]?\d|2[0-3]):[0-5]\d$/;
  var isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
  var str = (s, n) => typeof s === "string" ? s.trim().slice(0, n) : "";
  var oneOf = (v, a) => a.includes(v) ? v : undefined;
  var num = (v, lo, hi) => {
    const n = Number(v);
    return v != null && Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n * 10) / 10)) : undefined;
  };
  function clean(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
      return null;
    const x = raw, help = oneOf(x.help, ["rejoin", "back", "finish"]);
    if (help)
      return { help, go: false };
    const c = { go: x.go !== false };
    if (x.fresh === true)
      c.fresh = true;
    const st = x.start;
    if (st && st.use === "here")
      c.start = { use: "here" };
    else if (st && st.use === "query" && str(st.query, 120))
      c.start = { use: "query", query: str(st.query, 120) };
    c.activity = oneOf(x.activity, ["hike", "road", "trail"]);
    c.miles = num(x.miles, 1, 150);
    c.trip = oneOf(x.trip, ["round", "half", "full", "to"]);
    const dn = x.destination;
    if (dn && str(dn.query, 120))
      c.destination = { name: str(dn.name, 80) || str(dn.query, 80), query: str(dn.query, 120) };
    if (typeof x.back === "boolean")
      c.back = x.back;
    c.style = oneOf(x.style, ["direct", "scenic"]);
    c.finish = oneOf(x.finish, ["train", "town"]);
    c.difficulty = oneOf(x.difficulty, ["any", "easy", "mod", "hard"]);
    if (typeof x.countryside === "boolean")
      c.countryside = x.countryside;
    c.direction = oneOf(x.direction, ["any", "N", "E", "S", "W"]);
    for (const k of ["cafe", "pub"]) {
      const v = x[k];
      if (v && typeof v.on === "boolean")
        c[k] = v.on ? { on: true, where: v.where === "end" ? "end" : "half" } : { on: false };
    }
    if (Array.isArray(x.via))
      c.via = x.via.slice(0, 2).map((v) => ({ name: str(v?.name, 80), query: str(v?.query, 120) })).filter((v) => v.name).map((v) => ({ name: v.name, query: v.query || v.name }));
    if (typeof x.leave === "string" && HHMM.test(x.leave))
      c.leave = x.leave.padStart(5, "0");
    if (x.days === 1 || x.days === 2)
      c.days = x.days;
    if (typeof x.finish_stay === "boolean")
      c.finish_stay = x.finish_stay;
    if (x.day1_miles === null)
      c.day1_miles = null;
    else
      c.day1_miles = num(x.day1_miles, 1, 120);
    if (typeof x.next_leave === "string" && HHMM.test(x.next_leave))
      c.next_leave = x.next_leave.padStart(5, "0");
    if (isDate(x.date))
      c.date = x.date;
    if (typeof x.stay === "boolean")
      c.stay = x.stay;
    c.stay_where = oneOf(x.stay_where, ["there", "way"]);
    if (typeof x.leave2 === "string" && HHMM.test(x.leave2))
      c.leave2 = x.leave2.padStart(5, "0");
    for (const k of Object.keys(c))
      if (c[k] === undefined)
        delete c[k];
    return c;
  }
  function choicesFrom(c, trip, back) {
    const out = c.fresh ? { days: 1, finishStay: false, day1Mi: null, nextLeave: "09:00" } : {};
    if (c.stay !== undefined || c.stay_where) {
      const l = fromLegacy({ trip, toback: back ? "back" : "one", stay: c.stay !== false, stayWhere: c.stay_where || "there" });
      out.days = l.days;
      out.finishStay = l.finishStay;
    }
    if (c.days)
      out.days = c.days;
    if (c.finish_stay !== undefined)
      out.finishStay = c.finish_stay;
    if (c.day1_miles !== undefined) {
      out.day1Mi = c.day1_miles;
      if (c.day1_miles)
        out.days = 2;
    }
    if (c.next_leave || c.leave2)
      out.nextLeave = c.next_leave || c.leave2;
    return out;
  }
  function needsOk(c, asked) {
    if (c.help || c.go === false)
      return false;
    const now = revision(), hasRoute = now.planned > 0;
    if (hasRoute && (now.planned !== asked.planned || now.options !== asked.options))
      return true;
    if (!hasRoute)
      return false;
    return !!(c.fresh || c.start || c.trip && c.trip !== val("trip") || c.destination || c.activity && c.activity !== val("act"));
  }
  function describe(c) {
    const t = [], trip = { round: "a round route", half: "half way & back", full: "full distance, one way", to: "to a place" };
    if (c.fresh)
      t.push("A new trip (your current route is replaced)");
    if (c.start)
      t.push("Start: " + (c.start.use === "here" ? "where you are now" : c.start.query));
    if (c.activity)
      t.push("Activity: " + { hike: "hike", road: "road bike", trail: "trail bike" }[c.activity]);
    if (c.trip)
      t.push("Trip: " + trip[c.trip]);
    if (c.destination)
      t.push("To: " + c.destination.name + (c.back ? " and back" : ""));
    if (c.miles)
      t.push("Distance: " + c.miles + " miles");
    if (c.days)
      t.push(c.days === 2 ? "Two days" : "A single day");
    if (c.finish_stay !== undefined)
      t.push(c.finish_stay ? "Stay at the finish" : "Home the same day");
    if (c.day1_miles)
      t.push("Day 1 about " + c.day1_miles + " miles");
    if (c.date)
      t.push("Setting off " + new Date(c.date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }));
    if (c.leave)
      t.push("Leaving at " + c.leave);
    if (c.next_leave)
      t.push("Next morning at " + c.next_leave);
    if (c.via && c.via.length)
      t.push("Via " + c.via.map((v) => v.name).join(" and "));
    return t.length ? t : ["A change to your trip"];
  }
  function summary() {
    if (!last || !last.data)
      return "";
    const d = last.data, v = view(d), t = v.trip, ft = last.asc == null ? null : Math.round(last.asc * 3.281), stops = (d.stopRes || []).filter((o) => o.pick).map((o) => (o.kind === "pub" ? "Pub: " : "Café: ") + o.pick.name);
    let s = `${q4("#resTitle")?.textContent || "Your route"}: ${miles(t.totalM)} miles` + (ft != null ? `, ${ft.toLocaleString("en-GB")} ft of climbing` : "") + `, about ${hm(t.movingS)}.` + ((d.vias || []).length ? " Via " + (d.vias || []).map((x) => x.name).join(" and ") + "." : "") + (stops.length ? " " + stops.join(". ") + "." : "");
    if (t.days.length === 2) {
      const [m1, m2] = splitMiles(t.days[0].toM, t.totalM), at = nightLabel(v);
      s += (at ? ` Night at ${at}.` : ` Pick where to stay at ${v.nightAt?.name || "the end of Day 1"} in Your trip.`) + ` Day 1 is ${m1} miles, Day 2 is ${m2} miles.`;
    }
    return s;
  }

  // src/loop.ts
  var R2 = 6371;
  var rad2 = (d) => d * Math.PI / 180;
  function km(a, b) {
    const dLat = rad2(b[0] - a[0]), dLon = rad2(b[1] - a[1]), h = Math.sin(dLat / 2) ** 2 + Math.cos(rad2(a[0])) * Math.cos(rad2(b[0])) * Math.sin(dLon / 2) ** 2;
    return 2 * R2 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function toSeg(p, a, b) {
    const kx = Math.cos(rad2(p[0])) * 111.32, ky = 110.57;
    const ax = (a[1] - p[1]) * kx, ay = (a[0] - p[0]) * ky, bx = (b[1] - p[1]) * kx, by = (b[0] - p[0]) * ky;
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy, t = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0;
    return Math.hypot(ax + t * dx, ay + t * dy);
  }
  function along2(c) {
    const s = [0];
    for (let i = 1;i < c.length; i++)
      s.push(s[i - 1] + km(c[i - 1], c[i]));
    return s;
  }
  var NEAR = 0.035;
  function repeatKm(c) {
    if (c.length < 3)
      return 0;
    const s = along2(c), cy = 0.0003, cx = 0.00045, cell = (p) => [Math.round(p[0] / cy), Math.round(p[1] / cx)], grid = new Map;
    const seen = (i) => {
      const [y, x] = cell(c[i]);
      for (let dy = -1;dy <= 1; dy++)
        for (let dx = -1;dx <= 1; dx++)
          for (const j of grid.get(y + dy + "," + (x + dx)) || [])
            if (j + 1 < i && s[i] - s[j + 1] > 0.1 && toSeg(c[i], c[j], c[j + 1]) < NEAR)
              return true;
      return false;
    };
    let rep = 0, prev = false;
    for (let i = 0;i < c.length; i++) {
      const now = seen(i);
      if (now && prev)
        rep += s[i] - s[i - 1];
      prev = now;
      const k = cell(c[i]).join(",");
      const list = grid.get(k);
      if (list)
        list.push(i);
      else
        grid.set(k, [i]);
    }
    return rep;
  }
  function spurs(c, pts, minKm = 0.15) {
    if (c.length < 3 || pts.length < 3)
      return [];
    const s = along2(c), out = [];
    for (let w = 1;w < pts.length - 1; w++) {
      const P = [pts[w].lat, pts[w].lon];
      let k = 0;
      for (let i = 1;i < c.length; i++)
        if (km(c[i], P) < km(c[k], P))
          k = i;
      let a = k, j = k;
      while (a > 0) {
        const p = c[a - 1], reach = s[k] - s[a - 1] + 0.1;
        let hit = false;
        for (let b = Math.max(j, k);b < c.length - 1 && s[b] - s[k] <= reach; b++)
          if (toSeg(p, c[b], c[b + 1]) < NEAR) {
            hit = true;
            j = b;
            break;
          }
        if (!hit)
          break;
        a--;
      }
      const len = s[k] - s[a];
      if (len >= minKm && a > 0)
        out.push({ at: w, base: { lat: c[a][0], lon: c[a][1] }, km: len });
    }
    return out;
  }

  // src/bin.ts
  var DAYS = 30;
  var MAX = 50;
  function prune(bin, now = Date.now()) {
    const cut = now - DAYS * 86400000;
    return bin.filter((x) => x && x.at > cut).slice(0, MAX);
  }
  function add(bin, kind, name, data, now = Date.now()) {
    const id = kind + "-" + now.toString(36) + "-" + Math.random().toString(36).slice(2, 6);
    return prune([{ id, kind, name, at: now, data }, ...bin], now);
  }
  function take(bin, id) {
    const item = bin.find((x) => x.id === id) || null;
    return { item, rest: bin.filter((x) => x.id !== id) };
  }
  function merge(a, b, now = Date.now()) {
    const seen = new Set, out = [];
    for (const x of [...a, ...b].sort((p, q) => q.at - p.at))
      if (x && x.id && !seen.has(x.id)) {
        seen.add(x.id);
        out.push(x);
      }
    return prune(out, now);
  }
  function when(at, now = Date.now()) {
    const d = new Date(at), day = (x) => x.toDateString(), t = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    if (day(d) === day(new Date(now)))
      return "Today " + t;
    if (day(d) === day(new Date(now - 86400000)))
      return "Yesterday " + t;
    return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  }

  // src/browser.ts
  var g = globalThis;
  g.TripModel = exports_trip;
  g.Planner = exports_setup;
  g.Itinerary = exports_itinerary;
  g.Ready = exports_ready;
  g.AskClaude = exports_askClaude;
  g.Glance = exports_glance;
  g.Loop = exports_loop;
  g.Bin = exports_bin;
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", hook);
  else
    hook();
})();
