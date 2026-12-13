import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

// Inspect the actual POST before any browser test routing or fixture conversion.
async function fixture(t, version = '6.0.1') {
  const { window } = new JSDOM('', { runScripts: 'outside-only' });
  t.after(() => window.close());
  for (const name of ['jquery/jquery-1.12.4.min', 'rpc-wire', 'transmission']) {
    window.eval(readFileSync('src/tr-web-control/script/' + name + '.js', 'utf8'));
  }
  const client = window.transmission;
  const calls = [];
  const challenge = (opts, token = 'first', hint = version) => opts.error({
    status: 409,
    getResponseHeader: name => name === 'X-Transmission-Session-Id' ? token : hint,
  }, 'error');
  const server = { calls, client, challenge };
  window.jQuery.ajax = opts => {
    if (!opts.data) return challenge(opts);
    const body = JSON.parse(opts.data);
    calls.push({ body, token: opts.headers['X-Transmission-Session-Id'] });
    return server.respond(body, opts);
  };
  await new Promise((resolve, reject) => client.init({}, resolve, reject));
  return server;
}

const success = (opts, id, result = {}) => opts.success({ jsonrpc: '2.0', id, result });
const rejected = (opts, id, code, data) => opts.success({
  jsonrpc: '2.0', id, error: { code, message: 'private failure detail', data },
});

test('409 version hint selects JSON-RPC and a stripped header upgrades only after session-get', async t => {
  for (const version of ['6.0.0', '6.0.1', null, 'not-a-version', '5.3.0']) {
    const server = await fixture(t, version);
    const modern = version?.startsWith('6.');
    server.respond = (body, opts) => {
      if (body.method === 'session_get') return success(opts, body.id, { rpc_version: 19, rpc_version_semver: '6.0.1' });
      if (body.method === 'session-get') return opts.success({ result: 'success', arguments: { 'rpc-version': 19 } });
      success(opts, body.id, { current_stats: { downloaded_bytes: 10 }, torrent_count: 1 });
    };
    const session = await server.client.rpc('session-get');
    assert.equal(session['rpc-version'], 19);
    assert.equal(server.calls[0].body.method, modern ? 'session_get' : 'session-get');
    const stats = await server.client.rpc('session-stats');
    assert.equal(stats['current-stats'].downloadedBytes, 10);
    const { body } = server.calls[1];
    assert.deepEqual(body, { jsonrpc: '2.0', id: modern ? 2 : 1, method: 'session_stats', params: {} });
  }
});

test('older daemons keep legacy envelopes, including writes', async t => {
  const server = await fixture(t, null);
  server.respond = (_, opts) => opts.success({ result: 'success', arguments: { 'rpc-version': 17 } });
  await server.client.rpc('session-get');
  await server.client.rpc('torrent-stop', { ids: [7] });
  assert.deepEqual(server.calls[1].body, { tag: '', method: 'torrent-stop', arguments: { ids: [7] } });
});

test('only unsupported session reads negotiate down, once per session', async t => {
  for (const legacy of [true, false]) {
    const server = await fixture(t);
    server.respond = (body, opts) => {
      if (!body.jsonrpc) return opts.success({ result: 'success', arguments: { 'rpc-version': 19 } });
      if (legacy) return opts.success({ result: 'method name not recognized', arguments: {} });
      return rejected(opts, body.id, -32601);
    };
    await server.client.rpc('session-get');
    await server.client.rpc('session-get');
    await server.client.rpc('torrent-start', { ids: [2] });
    assert.deepEqual(server.calls.map(c => c.body.method), ['session_get', 'session-get', 'session-get', 'torrent-start']);
  }
});

test('a failed or mismatched session read cannot silently change protocols', async t => {
  const server = await fixture(t);
  for (const [kind, respond] of [
    ['invalid', ({ id }, opts) => rejected(opts, id + 1, -32601)],
    ['rejected', ({ id }, opts) => rejected(opts, id, -32602)],
    ['offline', (_, opts) => opts.error({ status: 0 }, 'timeout')],
  ]) {
    const count = server.calls.length;
    server.respond = respond;
    await assert.rejects(server.client.rpc('session-get'), { message: kind });
    assert.equal(server.calls.length, count + 1);
    assert.equal(server.client.jsonRpc, true);
  }
});

test('table headers and nested data map to UI fields without changing user text', async t => {
  const server = await fixture(t);
  const text = 'recently_active/seed_Ratio-中文';
  const fields = ['id', 'name', 'downloadDir', 'trackerStats', 'fileStats', 'files', 'peers', 'labels', 'peer-limit'];
  const header = ['id', 'name', 'download_dir', 'tracker_stats', 'file_stats', 'files', 'peers', 'labels', 'peer_limit'];
  server.respond = (body, opts) => {
    assert.deepEqual(body.params, { fields: header, ids: 'recently_active', format: 'table' });
    success(opts, body.id, { torrents: [header, [1, text, text, [{ last_announce_result: text, downloader_count: 5 }],
      [{ bytes_completed: 99 }], [{ begin_piece: 2, end_piece: 7, name: text }],
      [{ is_utp: true, peer_id: text, client_name: text }], [text], 22]], removed: [2] });
  };
  const data = await server.client.rpc('torrent-get', { fields, format: 'table', ids: 'recently-active' });
  assert.deepEqual(data.torrents[0], fields);
  assert.deepEqual(JSON.parse(JSON.stringify(data.torrents[1])), [1, text, text,
    [{ lastAnnounceResult: text, downloader_count: 5 }], [{ bytesCompleted: 99 }],
    [{ begin_piece: 2, end_piece: 7, name: text }], [{ isUTP: true, peer_id: text, clientName: text }], [text], 22]);
});

test('session, group, free space, uploads and duplicate replies preserve method-specific names', async t => {
  const server = await fixture(t);
  const { client } = server;
  const file = 'https://example.invalid/peer_limit/AB-cd?x=foo_bar';
  const hash = 'f'.repeat(40);
  server.respond = (body, opts) => success(opts, body.id, {
    session_get: { rpc_version: 19, cache_size_mib: 8, seed_ratio_limit: 2, download_dir: '/home/a_b',
      preferred_transports: ['utp', 'tcp'], sequential_download: true, units: { speed_units: ['kB/s'] } },
    group_get: { group: [{ name: 'my_group', speed_limit_up: 10, honors_session_limits: true }] },
    free_space: { size_bytes: 12, total_size: 24 },
    torrent_add: { torrent_duplicate: { hash_string: hash, name: 'seed_ratio_limit' } },
  }[body.method]);
  const session = await client.rpc('session-get');
  assert.equal(session['cache-size-mb'], 8);
  assert.equal(session.seedRatioLimit, 2);
  assert.equal(session['download-dir'], '/home/a_b');
  assert.equal(session.units['speed-units'][0], 'kB/s');
  assert.equal(session.preferred_transports[0], 'utp');
  const [group] = (await client.rpc('group-get')).group;
  assert.ok(group.honorsSessionLimits && group['speed-limit-up'] === 10);
  assert.equal((await client.rpc('free-space'))['size-bytes'], 12);
  const added = await new Promise(resolve => client.addTorrentFromUrl(file, '/path_under', false, resolve));
  assert.equal(added.status, 'duplicate');
  assert.equal(added.torrent.hashString, hash);
  assert.deepEqual(server.calls.at(-1).body.params, { filename: file, download_dir: '/path_under', paused: true });
  await client.rpc('torrent-set', { ids: [hash], trackerList: file, 'peer-limit': 5, labels: ['recently-active'] });
  assert.deepEqual(server.calls.at(-1).body.params, { ids: [hash], tracker_list: file, peer_limit: 5, labels: ['recently-active'] });
  await client.rpc('session-set', { 'cache-size-mb': 64, seedRatioLimited: false, 'alt-speed-enabled': true });
  assert.deepEqual(server.calls.at(-1).body.params, { cache_size_mib: 64, seed_ratio_limited: false, alt_speed_enabled: true });
});

test('translate encryption values and file selection flags only in their protocol context', async t => {
  const server = await fixture(t);
  server.respond = (body, opts) => {
    if (body.method === 'session_set') {
      assert.deepEqual(body.params, { encryption: 'allowed', download_dir: 'tolerated' });
      return success(opts, body.id);
    }
    if (body.method === 'session_get') return success(opts, body.id, { encryption: 'allowed', download_dir: 'allowed' });
    const torrents = body.params.format === 'table'
      ? [['name', 'wanted', 'file_stats'], ['allowed', [true, false], [{ wanted: true }]]]
      : [{ name: 'allowed', wanted: [true, false], file_stats: [{ wanted: true }] }];
    success(opts, body.id, { torrents });
  };
  await server.client.rpc('session-set', { encryption: 'tolerated', 'download-dir': 'tolerated' });
  const session = await server.client.rpc('session-get');
  assert.equal(session.encryption, 'tolerated');
  assert.equal(session['download-dir'], 'allowed');
  const fields = ['name', 'wanted', 'fileStats'];
  const { torrents: rows } = await server.client.rpc('torrent-get', { fields });
  const { torrents: table } = await server.client.rpc('torrent-get', { fields, format: 'table' });
  assert.deepEqual(JSON.parse(JSON.stringify(rows)), [{ name: 'allowed', wanted: [1, 0], fileStats: [{ wanted: true }] }]);
  assert.deepEqual(JSON.parse(JSON.stringify(table)), [fields, ['allowed', [1, 0], [{ wanted: true }]]]);
});

test('concurrent responses are matched to their own request even in reverse order', async t => {
  const server = await fixture(t);
  const pending = [];
  server.respond = (body, opts) => pending.push(() => success(opts, body.id, { path: body.params.path }));
  const requests = ['/one', '/two'].map(path => server.client.rpc('free-space', { path }));
  pending.reverse().forEach(finish => finish());
  assert.notEqual(server.calls[0].body.id, server.calls[1].body.id);
  assert.deepEqual((await Promise.all(requests)).map(r => r.path), ['/one', '/two']);
});

test('never replay ambiguous writes, invalid IDs, errors or partial envelopes', async t => {
  const server = await fixture(t);
  for (const [kind, respond] of [
    ['offline', (_, opts) => opts.error({ status: 0 }, 'timeout')],
    ['auth', (_, opts) => opts.error({ status: 403 }, 'error')],
    ['rejected', ({ id }, opts) => rejected(opts, id, -32601)],
    ['invalid', ({ id }, opts) => success(opts, id + 1)],
    ['invalid', ({ id }, opts) => success(opts, String(id))],
    ['invalid', ({ id }, opts) => opts.success({ id, result: {} })],
    ['invalid', ({ id }, opts) => opts.success({ jsonrpc: '2.0', id, result: {}, error: {} })],
    ['invalid', ({ id }, opts) => opts.success({ jsonrpc: '2.0', id, error: {} })],
    ['invalid', ({ id }, opts) => success(opts, id, null)],
    ['invalid', (_, opts) => opts.success({ result: 'method name not recognized' })],
  ]) {
    const count = server.calls.length;
    server.respond = respond;
    await assert.rejects(server.client.rpc('torrent-add', { filename: 'secret' }), { message: kind });
    assert.equal(server.calls.length, count + 1);
    assert.equal(server.calls.at(-1).body.method, 'torrent_add');
  }
  server.respond = ({ id }, opts) => rejected(opts, id, 7, { error_string: 'No Response (0) private' });
  await assert.rejects(server.client.rpc('port-test'), { message: 'noResponse' });
});

test('retry a challenged write only once, preserving payload and ID', async t => {
  const server = await fixture(t);
  server.respond = (body, opts) => server.calls.length === 1 ? server.challenge(opts, 'second', null) : success(opts, body.id);
  await server.client.rpc('torrent-set', { ids: [11], labels: ['a'] });
  assert.deepEqual(server.calls.map(row => row.token), ['first', 'second']);
  assert.deepEqual(server.calls[0].body, server.calls[1].body);
  assert.ok(server.client.jsonRpc);
  server.respond = (body, opts) => server.challenge(opts, 'third');
  await assert.rejects(server.client.rpc('torrent-set', { ids: [11] }), { message: 'invalid' });
  assert.equal(server.calls.length, 4);
});
