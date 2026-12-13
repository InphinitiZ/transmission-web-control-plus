import test from 'node:test';
import assert from 'node:assert/strict';
import { featureClient } from './feature-client.mjs';

const hashString = 'a'.repeat(40);
const a = 'https://one.invalid/secret-a/announce?passkey=secret-b';
const b = 'https://two.invalid/announce';
const c = 'udp://three.invalid:4040/announce';
const d = 'https://public.invalid/announce';
const original = a + '\r\n\r\n' + b + '\r\n';
function fixture(isPrivate = true, version = 19) {
  const client = featureClient('tracker-tiers', version);
  const row = { hashString, name: 'sample', trackerList: original, isPrivate, metadataPercentComplete: 1 };
  const calls = [];
  client.rpc = async (method, args) => {
    calls.push({ method, args });
    if (method === 'session-get') return { 'default-trackers': d + '\n', 'rpc-version': version };
    if (method === 'torrent-get') return { torrents: [{ ...row }] };
    assert.equal(method, 'torrent-set');
    row.trackerList = args.trackerList;
  };
  const api = client.trackerTiers;
  return { row, client, calls, api, read: () => api.read(hashString),
    writes: () => calls.filter(c => c.method === 'torrent-set') };
}

test('group edits preserve full URLs only in the RPC, pin the hash and consume a preview once', async () => {
  const { api, calls, read, writes } = fixture();
  const initial = await read();
  assert.equal(JSON.stringify(initial.tiers), JSON.stringify([[a], [b]]));
  const draft = [[c, b], [a]];
  const plan = api.plan(initial, draft);
  draft[0].pop();
  assert.equal(writes().length, 0);
  assert.equal(plan.privateAdd, true);
  assert.doesNotMatch(JSON.stringify(plan), /secret|passkey/);
  await assert.rejects(plan.apply(), /consent/);
  assert.equal(await plan.apply(true), 'saved');
  assert.deepEqual(JSON.parse(JSON.stringify(writes()[0].args)), { ids: [hashString], trackerList: c + '\n' + b + '\n\n' + a + '\n' });
  assert.ok(calls.filter(c => c.method === 'torrent-get').every(c => c.args.fields.includes('isPrivate')));
  await assert.rejects(plan.apply(true), /expired/);
  assert.equal(writes().length, 1);
});

test('reject empty tiers, duplicate URLs, invalid addresses and cross-tier automatic merges', async () => {
  const { api, read, writes } = fixture();
  const initial = await read();
  for (const tiers of [[[a], []], [[a, b], [b]], [[a], [b, 'https://bad url/']], [['file:///foo']],
    [[b + '\n' + c]], [['https:///x']], [['//invalid']], [[b], ['udp://two.invalid:80/announce?x=1']]]) {
    assert.throws(() => api.plan(initial, tiers));
  }
  assert.throws(() => api.plan(initial, [[a], [b]]), /unchanged/);
  assert.throws(() => api.plan(initial, [[a, b], [a.replace('https:', 'http:')]]), /merge/);
  assert.equal(writes().length, 0);
});

test('private torrents never inherit the public default list, including changes after preview', async () => {
  const { api, read, writes } = fixture();
  const plan = api.plan(await read(), [[a], [d]]);
  await assert.rejects(plan.apply(true), /publicTracker/);
  assert.equal(writes().length, 0);
  const pub = fixture(false);
  const edit = pub.api.plan(await pub.read(), [[b], [c]]);
  assert.equal(edit.privateAdd, false);
  assert.equal(await edit.apply(), 'saved');
  assert.ok(!pub.row.trackerList.includes(d));
});

test('a full deletion is explicit. Moved groups need no new private URL consent', async () => {
  const { api, read, writes } = fixture();
  const move = api.plan(await read(), [[b], [a]]);
  assert.equal(move.privateAdd, false);
  assert.equal(await move.apply(), 'saved');
  const remove = api.plan(await read(), []);
  assert.equal(remove.clear, true);
  await assert.rejects(remove.apply(), /consent/);
  assert.equal(await remove.apply(true), 'saved');
  assert.equal(writes().at(-1).args.trackerList, '');
});

test('older versions, magnets without metadata and changed or missing tasks cannot write groups', async () => {
  const old = fixture(false, 16);
  await assert.rejects(old.read(), /unsupported/);
  assert.equal(old.calls.length, 0);
  for (const changes of [{ isPrivate: false }, { trackerList: c }, { hashString: 'd'.repeat(40) },
    { isPrivate: undefined }, { metadataPercentComplete: 0 }]) {
    const { row, api, read, writes } = fixture();
    const edit = api.plan(await read(), [[b], [a]]);
    Object.assign(row, changes);
    await assert.rejects(edit.apply());
    assert.equal(writes().length, 0);
  }
});

test('verify an ambiguous write once and tolerate reordering only within one tier', async () => {
  for (const [response, expected] of [[b+'\n'+a, 'reordered'], [a+'\n\n'+b, 'unverified'], [b, 'unverified']]) {
    const { client, row, api, read } = fixture(false);
    const edit = api.plan(await read(), [[a,b]]);
    const rpc = client.rpc;
    const trace = [];
    client.rpc = async (method,args) => {
      trace.push(method);
      if (method !== 'torrent-set') return rpc(method,args);
      row.trackerList = response;
      throw new Error('offline');
    };
    if (expected === 'unverified') await assert.rejects(edit.apply(), /unverified/);
    else assert.equal(await edit.apply(), expected);
    assert.deepEqual(trace, ['torrent-get','torrent-set','torrent-get']);
  }
});

test('private paths, query strings, credentials, raw RPC errors and malformed addresses stay out of labels', () => {
  const { api } = fixture();
  assert.equal(api.mask(a), 'https://one.invalid/…');
  assert.equal(api.mask('https://name:secret@one.invalid:8080/key'), 'https://one.invalid:8080/…');
  assert.equal(api.mask(c), 'udp://three.invalid:4040/…');
  assert.doesNotMatch(api.mask('secret'), /secret/);
  assert.doesNotMatch(api.redact('Error ' + a + ' passkey=secret'), /secret/);
});
