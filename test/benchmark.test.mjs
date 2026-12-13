import assert from 'node:assert/strict';
import test from 'node:test';
import { speed, workload } from './benchmark-rpc.mjs';

function request(fields, incremental = false) {
  const args = { fields };
  if (incremental) args.ids = 'recently-active';
  return { method: 'torrent-get', arguments: args };
}

const torrents = reply => JSON.parse(reply.body).arguments.torrents;

test('benchmark snapshots agree with the idle and 5% incremental responses', () => {
  const rpc = workload(100);
  const fields = ['id', 'hashString', 'name', 'status', 'rateDownload'];
  const snapshot = request(fields);
  const recent = request(fields, true);
  const initial = torrents(rpc('initial', snapshot, true));
  assert.equal(initial.length, 100);
  assert.equal(initial.filter(row => row.name.includes('Survey')).length, 10);
  assert.equal(initial.filter(row => row.status === 0).length, 20);
  assert.deepEqual(JSON.parse(rpc('idle', recent, true).body).arguments, { torrents: [], removed: [] });
  const changes = torrents(rpc('changed', recent, true));
  assert.deepEqual(changes.map(row => row.id), [1, 21, 41, 61, 81]);
  for (const row of changes) {
    assert.equal(initial[row.id - 1].rateDownload, speed);
    assert.deepEqual(row, { ...initial[row.id - 1], rateDownload: 2 * speed });
    initial[row.id - 1] = row;
  }
  assert.deepEqual(torrents(rpc('full', snapshot, true)), initial);
});

test('benchmark projects requested fields and accounts for tracker bytes in UTF-8', () => {
  const rpc = workload(100);
  const full = request(['id', 'name', 'trackerStats']);
  const compact = request(['id', 'name']);
  const reply = rpc('initial', full, true);
  const smaller = rpc('initial', compact, true);
  assert.deepEqual(Object.keys(torrents(smaller)[0]), ['id', 'name']);
  assert.equal(torrents(reply)[0].trackerStats.length, 2);
  assert.equal(reply.body.length - smaller.body.length, reply.trackerBytes);
  assert.ok(reply.trackerBytes > 0);
  assert.equal(smaller.trackerBytes, 0);
  assert.ok(reply.body.length > reply.body.toString().length);
  assert.equal(rpc('initial', full).body, reply.body);
});

test('benchmark rejects unexpected requests, writes and cache misses in timed runs', () => {
  const rpc = workload(100);
  assert.throws(() => rpc('idle', request(['id']), true), assert.AssertionError);
  assert.throws(() => rpc('initial', request(['unknown']), true), /Unsupported field/);
  assert.throws(() => rpc('initial', { method: 'torrent-set' }, true), /Unexpected RPC/);
  assert.throws(() => rpc('initial', request(['id'])), /Unwarmed request/);
});

test('table byte counts include the header but never count it as a torrent', () => {
  const rpc = workload(100);
  const table = fields => ({ method: 'torrent-get', arguments: { fields, format: 'table' } });
  const fields = ['id', 'editDate', 'name', 'rateDownload'];
  const lean = rpc('full', table(fields), true);
  const renewed = rpc('renew', table([...fields, 'trackerStats']), true);
  assert.equal(lean.rows, 100);
  assert.equal(renewed.rows, 100);
  assert.equal(renewed.body.length - lean.body.length, renewed.trackerBytes);
  assert.deepEqual(torrents(lean)[0], fields);
  assert.deepEqual(torrents(renewed).map(row => row.slice(0, -1)), torrents(lean));
});
