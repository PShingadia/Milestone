/* Built from src/ by `npm run build` (the trip model, as the global TripModel). Do not edit by hand. */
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
    const split = splitAt(p, pr, o.turnM), bounds = p.days === 2 ? [[0, split], [split, pr.total]] : [[0, pr.total]], rawAsc = bounds.map(([a, b]) => ascentBetween(pr, a, b)), rawSum = rawAsc.every((x) => x !== null) ? rawAsc.reduce((s, x) => s + x, 0) : null, asc = rawAsc.map((x) => {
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

  // src/browser.ts
  globalThis.TripModel = exports_trip;
})();
