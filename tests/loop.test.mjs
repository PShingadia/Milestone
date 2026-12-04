/* Tests for the round-route checks (src/loop.ts): repeated ground and dead-end branches at turning points.
   Pure logic, no browser. Part of npm test. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/loop.ts';

const LAT = 51.29,
  LON = -0.75,
  DY = 1 / 111.2, // degrees of latitude per km
  DX = 1 / (111.32 * Math.cos((LAT * Math.PI) / 180)); // degrees of longitude per km at this latitude
/* a point x km east and y km north of the start */
const P = (x, y) => [LAT + y * DY, LON + x * DX];
/* a path through the corners (in km), with a point every 20 m like a router line */
function path(...corners) {
  const c = [];
  for (let i = 1; i < corners.length; i++) {
    const [x0, y0] = corners[i - 1],
      [x1, y1] = corners[i],
      n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 0.02));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) c.push(P(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n));
  }
  return c;
}
const pt = (x, y) => ({lat: LAT + y * DY, lon: LON + x * DX});
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a.toFixed(3)} vs ${b}`);

test('a clean loop repeats nothing and has no branches', () => {
  const c = path([0, 0], [2, 0], [2, 2], [0, 2], [0, 0]);
  near(L.repeatKm(c), 0, 0.03, 'repeated km');
  assert.deepEqual(L.spurs(c, [pt(0, 0), pt(2, 0), pt(2, 2), pt(0, 2), pt(0, 0)]), []);
});

test('a dead-end branch to a turning point counts once as repeated, and its junction is found', () => {
  // round the square, but the turning point at (2, 1) sits 0.5 km off the east side, up a dead end
  const c = path([0, 0], [2, 0], [2, 1], [2.5, 1], [2, 1], [2, 2], [0, 2], [0, 0]);
  near(L.repeatKm(c), 0.5, 0.06, 'repeated km');
  const sp = L.spurs(c, [pt(0, 0), pt(2.5, 1), pt(0, 2), pt(0, 0)]);
  assert.equal(sp.length, 1);
  assert.equal(sp[0].at, 1);
  near(sp[0].km, 0.5, 0.05, 'branch length');
  near(L.km([sp[0].base.lat, sp[0].base.lon], P(2, 1)), 0, 0.05, 'junction distance from (2, 1)');
});

test('a shared lane out of the start and back is repeated ground', () => {
  // 1 km up a lane, round a square, back down the same lane
  const c = path([0, 0], [0, 1], [1, 1], [1, 2], [0, 2], [0, 1], [0, 0]);
  near(L.repeatKm(c), 1, 0.06, 'repeated km');
});

test('a short wiggle at a turning point is not reported as a branch', () => {
  const c = path([0, 0], [2, 0], [2.08, 0], [2, 0], [2, 2], [0, 2], [0, 0]);
  assert.deepEqual(L.spurs(c, [pt(0, 0), pt(2.08, 0), pt(0, 2), pt(0, 0)]), []);
});

test('a parallel path 60 m away is not counted as the same path', () => {
  // out along y = 0, back along y = 0.06 (two field-edge paths side by side)
  const c = path([0, 0], [2, 0], [2, 0.06], [0, 0.06], [0, 0]);
  near(L.repeatKm(c), 0, 0.03, 'repeated km');
});
