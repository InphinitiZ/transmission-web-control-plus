import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSync } from 'esbuild';

const { outputFiles } = buildSync({
  entryPoints: ['prototype/src/sorting.ts'],
  format: 'esm',
  bundle: true,
  write: false,
});
const { keys, sortTasks, changeRule, validSorting, columnText } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
);
const rule = (key, descending = false) => ({ key, descending });
const ids = (rows, primary, secondary, pinIssues = false) =>
  sortTasks(rows, { primary, secondary, pinIssues }).map((r) => r.id);

test('every list key orders its own value in both directions without mutating the source', () => {
  const a = {
    id: 1,
    name: 'Data 2',
    status: 'downloading',
    size: 2048,
    done: 512,
    down: 1,
    up: 2,
    eta: 100,
    shareRatio: 2,
    sent: 12,
    downloaded: 80,
    added: 25,
    completed: 60,
    activity: 75,
    peers: 1,
    seeders: 13,
    leechers: 4,
    queue: 0,
    directory: '/volume2',
  };
  const b = {
    id: 2,
    name: 'Data 10',
    status: 'seeding',
    size: 1024,
    done: 1024,
    down: 0,
    up: 3,
    eta: 80,
    shareRatio: 1,
    sent: 65,
    downloaded: 2,
    added: 10,
    completed: 90,
    activity: 55,
    peers: 0,
    seeders: 32,
    leechers: 1,
    queue: 5,
    directory: '/volume10',
  };
  const input = Object.freeze([Object.freeze(a), Object.freeze(b)]);
  const first = {
    name: 1,
    size: 2,
    done: 1,
    status: 1,
    down: 2,
    up: 1,
    sent: 2,
    eta: 2,
    added: 2,
    completed: 1,
    activity: 2,
    downloaded: 2,
    uploaded: 1,
    left: 2,
    peers: 2,
    seeders: 1,
    leechers: 2,
    queue: 1,
    directory: 1,
  };
  assert.deepEqual(keys, Object.keys(first));
  for (const key of keys) {
    assert.equal(ids(input, rule(key))[0], first[key], key);
    assert.equal(ids(input, rule(key, true))[1], first[key], key);
  }
  assert.equal(columnText(a, 'left'), '1.50 GB');
  assert.equal(columnText(a, 'queue'), '1');
  assert.equal(columnText(a, 'downloaded'), '80.0 MB');
  assert.equal(columnText(a, 'uploaded'), '12.0 MB');
  assert.equal(sortTasks(input, { pinIssues: false }), input);
});

test('unknown dates, ETA, ratios and peer totals stay last even when descending', () => {
  const rows = [
    { id: 1, completed: 0, seeders: -1, eta: Infinity, shareRatio: -1 },
    { id: 2, completed: 100, seeders: 0, eta: 0, shareRatio: 0 },
    { id: 3, completed: 200, seeders: 3, eta: 60, shareRatio: -2 },
  ];
  for (const key of ['completed', 'seeders', 'eta', 'sent']) {
    assert.deepEqual(ids(rows, rule(key)), [2, 3, 1]);
    assert.deepEqual(ids(rows, rule(key, true)), [3, 2, 1]);
  }
  assert.equal(columnText(rows[0], 'completed'), '—');
  assert.equal(columnText(rows[0], 'seeders'), '—');
  assert.equal(columnText(rows[1], 'seeders'), '0');
});

test('pinning groups issues first and breaks ties only on the chosen secondary key', () => {
  const rows = [
    { id: 1, added: 6, peers: 0 },
    { id: 2, added: 3, peers: 1, warning: { label: 'warning' } },
    { id: 3, added: 8, peers: 1 },
    { id: 4, added: 6, peers: 0 },
    { id: 5, added: 4, peers: 0, status: 'error' },
  ];
  assert.deepEqual(ids(rows, rule('peers'), rule('added', true)), [1, 4, 5, 3, 2]);
  assert.deepEqual(ids(rows, rule('peers'), rule('added', true), true), [5, 2, 1, 4, 3]);
  assert.deepEqual(ids(rows, undefined, undefined, true), [2, 5, 1, 3, 4]);
});

test('invalid or duplicate saved criteria are rejected and removing the primary clears both', () => {
  const saved = { primary: rule('uploaded'), secondary: rule('added'), pinIssues: true };
  assert.ok(validSorting(saved));
  assert.ok(validSorting({ pinIssues: false }));
  for (const value of [
    null,
    {},
    { ...saved, primary: rule('constructor') },
    { ...saved, primary: { key: 'added' } },
    { ...saved, secondary: saved.primary },
    { ...saved, primary: undefined },
    { ...saved, pinIssues: 'yes' },
  ])
    assert.ok(!validSorting(value));
  const next = changeRule(saved, 'primary', rule('added'));
  assert.equal(next.secondary, undefined);
  assert.equal(changeRule(saved, 'primary').secondary, undefined);
  assert.equal(saved.secondary.key, 'added');
});
