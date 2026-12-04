/* Tests for Recently deleted (src/bin.ts): items are kept 30 days, newest first, at most 50, and can be taken back.
   Pure logic, no browser. Part of npm test. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../src/bin.ts';

const NOW = Date.parse('2026-12-04T18:00:00Z'),
  DAY = 864e5;

test('a deleted item goes to the top and can be taken back as it was', () => {
  let bin = B.add([], 'route', 'Crondall loop', {t: 1, km: 9}, NOW - 1000);
  bin = B.add(bin, 'walk', 'Fleet Pond', {id: 'ms-1'}, NOW);
  assert.equal(bin.length, 2);
  assert.equal(bin[0].name, 'Fleet Pond');
  const {item, rest} = B.take(bin, bin[1].id);
  assert.deepEqual(item.data, {t: 1, km: 9});
  assert.equal(rest.length, 1);
});

test('anything older than 30 days is dropped, and no more than 50 are kept', () => {
  const old = {id: 'x', kind: 'route', name: 'old', at: NOW - 31 * DAY, data: null},
    recent = {id: 'y', kind: 'route', name: 'recent', at: NOW - 29 * DAY, data: null};
  assert.deepEqual(B.prune([recent, old], NOW).map(x => x.id), ['y']);
  let bin = [];
  for (let i = 0; i < 60; i++) bin = B.add(bin, 'walk', 'w' + i, null, NOW + i);
  assert.equal(bin.length, B.MAX);
  assert.equal(bin[0].name, 'w59');
});

test('the phone and account copies merge without duplicates', () => {
  const a = B.add([], 'route', 'A', null, NOW - 2000),
    b = B.add(a, 'walk', 'B', null, NOW - 1000);
  const m = B.merge(a, b, NOW);
  assert.deepEqual(m.map(x => x.name), ['B', 'A']);
});

test('taking something not in the bin changes nothing', () => {
  const bin = B.add([], 'route', 'A', null, NOW);
  const {item, rest} = B.take(bin, 'nope');
  assert.equal(item, null);
  assert.equal(rest.length, 1);
});
