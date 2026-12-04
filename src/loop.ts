/* Round-route checks: how much of a route is walked twice, and the dead-end spurs that cause it.

   A round route is planned through a few turning points placed by geometry. When a turning point lands in a field,
   a wood or a dead end, the router walks up the nearest path to reach it and back down the same way, so the loop
   grows "branches". repeatKm() measures that repeated ground, and spurs() finds where each branch leaves the route,
   so the planner can move the turning point there (onto the junction) and plan again.

   Routes are arrays of [lat, lon, ...] as the router returns them. Distances are in km. */

type Coord = number[];
export interface Spur {
  /** which turning point (index into the points the route was planned through) */
  at: number;
  /** where the branch leaves the route: the junction to move the turning point to */
  base: {lat: number; lon: number};
  /** length of the branch one way */
  km: number;
}

const R = 6371;
const rad = (d: number) => (d * Math.PI) / 180;
/** distance between two points in km */
export function km(a: Coord, b: Coord): number {
  const dLat = rad(b[0] - a[0]),
    dLon = rad(b[1] - a[1]),
    h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** distance from p to the segment a–b in km (flat-earth, fine at path scale) */
function toSeg(p: Coord, a: Coord, b: Coord): number {
  const kx = Math.cos(rad(p[0])) * 111.32,
    ky = 110.57;
  const ax = (a[1] - p[1]) * kx,
    ay = (a[0] - p[0]) * ky,
    bx = (b[1] - p[1]) * kx,
    by = (b[0] - p[0]) * ky;
  const dx = bx - ax,
    dy = by - ay,
    L = dx * dx + dy * dy,
    t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}
/** running distance along the route at each point */
function along(c: Coord[]): number[] {
  const s = [0];
  for (let i = 1; i < c.length; i++) s.push(s[i - 1] + km(c[i - 1], c[i]));
  return s;
}
/** the route is within NEAR km of itself where it retraces a path (GPS-free router lines, so this can be tight) */
const NEAR = 0.035;

/** Repeated ground in km: route walked where it has already been earlier (out-and-back spurs, a shared lane out
    of the village and back). The first time over a path doesn't count, only the second. */
export function repeatKm(c: Coord[]): number {
  if (c.length < 3) return 0;
  const s = along(c),
    cy = 0.0003, // grid of about 33 m by 21–33 m; a point checks its own cell and the eight around it
    cx = 0.00045,
    cell = (p: Coord) => [Math.round(p[0] / cy), Math.round(p[1] / cx)],
    grid = new Map<string, number[]>();
  const seen = (i: number): boolean => {
    const [y, x] = cell(c[i]);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++)
        for (const j of grid.get(y + dy + ',' + (x + dx)) || [])
          // an earlier stretch of the route that ends well back along it (not the last few metres of this one)
          if (j + 1 < i && s[i] - s[j + 1] > 0.1 && toSeg(c[i], c[j], c[j + 1]) < NEAR) return true;
    return false;
  };
  let rep = 0,
    prev = false;
  for (let i = 0; i < c.length; i++) {
    const now = seen(i);
    if (now && prev) rep += s[i] - s[i - 1];
    prev = now;
    const k = cell(c[i]).join(',');
    const list = grid.get(k);
    if (list) list.push(i);
    else grid.set(k, [i]);
  }
  return rep;
}

/** The branches at the turning points: for each turning point (not the start or finish), if the route reaches it
    up a path and comes back down the same one, where that branch starts and how long it is. Only branches of at
    least minKm are reported. */
export function spurs(c: Coord[], pts: {lat: number; lon: number}[], minKm = 0.15): Spur[] {
  if (c.length < 3 || pts.length < 3) return [];
  const s = along(c),
    out: Spur[] = [];
  for (let w = 1; w < pts.length - 1; w++) {
    const P = [pts[w].lat, pts[w].lon];
    let k = 0;
    for (let i = 1; i < c.length; i++) if (km(c[i], P) < km(c[k], P)) k = i;
    // walk back down the way in, while the way out runs alongside it
    let a = k,
      j = k;
    while (a > 0) {
      const p = c[a - 1],
        reach = s[k] - s[a - 1] + 0.1;
      let hit = false;
      for (let b = Math.max(j, k); b < c.length - 1 && s[b] - s[k] <= reach; b++)
        if (toSeg(p, c[b], c[b + 1]) < NEAR) {
          hit = true;
          j = b;
          break;
        }
      if (!hit) break;
      a--;
    }
    const len = s[k] - s[a];
    if (len >= minKm && a > 0) out.push({at: w, base: {lat: c[a][0], lon: c[a][1]}, km: len});
  }
  return out;
}
