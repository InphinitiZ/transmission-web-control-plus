import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { mockTransport } from './rpc.mjs';

function load(t) {
  const { window } = new JSDOM('', {
    url: 'https://twc.invalid/transmission/web/', runScripts: 'outside-only',
  });
  t.after(() => window.close());
  for (const file of ['jquery/jquery-1.12.4.min', 'jquery/Base64', 'public', 'rpc-wire', 'transmission', 'transmission.torrents']) {
    window.eval(readFileSync('src/tr-web-control/script/' + file + '.js', 'utf8'));
  }
  const mock = mockTransport(window, 'src');
  const client = window.transmission;
  // Flush the in-memory transport and report assertion failures even if a callback never runs.
  async function call(start) {
    const results = [];
    start(value => results.push(value));
    await new Promise(resolve => setImmediate(resolve));
    if (mock.errors.length) throw mock.errors[0];
    assert.equal(results.length, 1, 'expected one completion');
    return results[0];
  }
  return { client, mock, window, call };
}

test('session negotiation and a renewed session after HTTP 409', async t => {
  const { client, mock, call } = load(t);
  await call(done => client.init({}, done));
  assert.equal(client.SessionId, mock.token);
  mock.token = 'session-2';
  const session = await call(done => client.getSession(done));
  assert.equal(session['rpc-version'], 17);
  assert.equal(client.SessionId, 'session-2');
  assert.equal(mock.challenges, 2);
  assert.deepEqual(mock.calls.map(r => r.method), ['session-get']);
});

test('initial list, recently-active changes and removal preserve cached fields', async t => {
  const { client, mock, call } = load(t);
  await call(done => client.init({}, done));
  const list = client.torrents;
  await call(done => list.getallids(done));
  assert.equal(mock.calls[0].arguments.ids, undefined);
  assert.deepEqual(Object.keys(list.all), ['11', '12']);
  assert.equal(list.all[12].trackerStats[0].id, 92);
  mock.rows.shift();
  mock.removed = [11];
  mock.rows[0].rateDownload = 512;
  await call(done => list.getallids(done));
  assert.equal(mock.calls[1].arguments.ids, 'recently-active');
  assert.ok(mock.calls[1].arguments.fields.includes('downloadDir'));
  assert.deepEqual(Object.keys(list.all), ['12']);
  assert.equal(list.all[12].downloadDir, '/demo');
  assert.equal(list.all[12].rateDownload, 512);
  assert.equal(list.totalSize, 4096);
  assert.equal(list.count, 1);
});

test('only empty increments preserve indexes, including through an empty library', async t => {
  const { client, mock, call } = load(t);
  await call(done => client.init({}, done));
  const list = client.torrents;
  await list.getallids();
  mock.recentIds = [];
  const before = [list.folders, list.status, client.trackers, list.labelViews];
  const rows = await call(done => list.getallids(done));
  assert.equal(rows.length, 0);
  assert.equal(list.recently.length, 0);
  [list.folders, list.status, client.trackers, list.labelViews].forEach((value, i) => {
    assert.equal(value, before[i], 'index rebuilt on empty response');
  });
  mock.removed = [11, 12];
  mock.rows = [];
  await list.getallids();
  assert.equal(list.count, 0);
  assert.equal(Object.keys(list.folders).length, 0);
  assert.equal(Object.keys(client.trackers).length, 0);
  mock.removed = [];
  const empty = list.folders;
  await list.getallids();
  assert.equal(list.folders, empty);
  await list.getallids(null, null, null, true);
  assert.notEqual(list.folders, empty);
  assert.equal(list.count, 0);
});

async function directoryFixture(t, paths) {
  const { client, mock, call } = load(t);
  await call(done => client.init({}, done));
  mock.rows = paths.map((downloadDir, index) => ({
    ...mock.rows[0], id: index + 1, downloadDir, totalSize: 1024 * (index + 1),
  }));
  const list = client.torrents;
  const refresh = () => call(done => list.getallids(done));
  await refresh();
  const find = path => Object.values(list.folders).find(folder => folder.path === path);
  return { list, mock, refresh, find };
}

test('folder boundaries survive grouping, exact filtering and subtree totals', async t => {
  const { list, find } = await directoryFixture(t, [
    '/下载/电影', '/下载电影', '/下载/电影/新片', '/下载/电影/', '/abc/def', '/abcdef',
    '/other/电影', '/abc//def/season', '/abc/definitely',
  ]);
  assert.equal(Object.keys(list.folders).length, 11);
  const check = (path, ids, direct) => {
    const folder = find(path);
    assert.match(folder.nodeid, /^folders-v2-[\w-]+$/);
    for (const [hide, expected] of [[false, ids], [true, direct]]) {
      const view = list.folderView(folder.nodeid, hide);
      assert.deepEqual(Array.from(view.torrents, item => item.id), expected, path);
      assert.equal(view.size, 1024 * expected.reduce((a, b) => a + b, 0), path);
    }
  };
  check('/下载', [1, 3, 4], []);
  check('/下载/电影', [1, 3, 4], [1, 4]);
  check('/下载电影', [2], [2]);
  check('/abc/def', [5, 8], [5]);
  check('/abcdef', [6], [6]);
  check('/other/电影', [7], [7]);
  assert.equal(find('/下载/电影').parentid, find('/下载').nodeid);
  assert.equal(find('/下载').downDir, '/下载');
});

test('Windows, UNC, relative and literal folder names keep distinct identities', async t => {
  const { list, find } = await directoryFixture(t, [
    'D:\\abc\\def\\', 'D:/abc/def', '\\\\server\\share\\电影', '/server/share/电影',
    'abc/def', '/abc/def', '/a|b', '/ab', '/Aa', '/aa', '/<片单>&🎬', '/a', '/a4', '/',
  ]);
  assert.equal(find('D:/abc/def').torrents.length, 2);
  assert.equal(find('D:/abc').downDir, 'D:\\abc');
  assert.equal(find('D:/').downDir, 'D:\\');
  assert.equal(find('//server/share/电影').downDir, '\\\\server\\share\\电影');
  for (const path of ['//server/share/电影', '/server/share/电影', 'abc/def', '/abc/def',
    '/a|b', '/ab', '/Aa', '/aa', '/<片单>&🎬', '/a', '/a4', '/']) {
    assert.equal(list.folderView(find(path).nodeid, true).torrents.length, 1, path);
  }
});

test('incremental directory changes and removals rebuild only live folder membership', async t => {
  const { list, mock, refresh, find } = await directoryFixture(t, ['/abc/def', '/abcdef', '/keep']);
  const id = find('/keep').nodeid;
  mock.rows[0].downloadDir = '/keep';
  mock.removed = [2];
  mock.rows = mock.rows.slice(0, 1);
  await refresh();
  assert.equal(find('/abc'), undefined);
  assert.equal(find('/abcdef'), undefined);
  assert.equal(find('/keep').nodeid, id);
  assert.equal(find('/keep').size, 4096);
  assert.deepEqual(Array.from(find('/keep').torrents, row => row.id), [1, 3]);
  mock.removed = [1, 3];
  mock.rows = [];
  await refresh();
  assert.equal(Object.keys(list.folders).length, 0);
});

test('distinct Base64 symbols cannot collapse into a single folder ID', async t => {
  // The original encoding turned YWE+, YWE/, YWE= and YWE0 all into YWE0.
  const paths = ['/aa>', '/aa?', '/aa', '/aa4'];
  const { find } = await directoryFixture(t, paths);
  assert.equal(new Set(paths.map(path => find(path).nodeid)).size, paths.length);
  for (const path of paths) assert.equal(find(path).count, 1);
});

test('mobile can skip the folder index without losing cached paths', async t => {
  const { client, mock, call } = load(t);
  client.options.getFolders = false;
  await call(done => client.init({}, done));
  await call(done => client.torrents.getallids(done));
  await call(done => client.torrents.getallids(done));
  assert.ok(!mock.calls[1].arguments.fields.includes('downloadDir'));
  assert.equal(client.torrents.all[11].downloadDir, '/demo');
  assert.equal(Object.keys(client.torrents.folders).length, 0);
});

test('failed refresh keeps the last snapshot and recovery replaces stale rows', async t => {
  const { client, mock, call } = load(t);
  await call(done => client.init({}, done));
  const list = client.torrents;
  await call(done => list.getallids(done));
  mock.intercept = (_, complete) => {
    complete(503, 'Unavailable');
    return true;
  };
  await assert.rejects(list.getallids(), /offline/);
  assert.equal(list.count, 2);
  mock.intercept = null;
  mock.rows = [];
  await list.getallids(null, undefined, undefined, true);
  assert.equal(mock.calls.at(-1).arguments.ids, undefined);
  assert.equal(list.count, 0);
  assert.deepEqual(Object.keys(list.all), []);
  assert.deepEqual(Object.keys(list.datas), []);
  mock.rows = [{ id: 42, name: 'magnet', hashString: 'f'.repeat(40), status: 0, totalSize: 0,
    error: 0, uploadRatio: -1, rateDownload: 0, rateUpload: 0, leftUntilDone: 0 }];
  await list.getallids();
  assert.equal(list.count, 1);
  assert.equal(list.all[42].hashString, 'f'.repeat(40));
  assert.equal(list.totalSize, 0);
});

test('RPC transport handles auth, timeout, rejection and malformed replies without repeating a write', async t => {
  const { client, mock, call } = load(t);
  await call(done => client.init({}, done));
  for (const [status, payload, kind] of [
    [401, '', 'auth'], [403, '', 'auth'], [0, '', 'offline'], [502, '', 'offline'],
    [200, '{"result":"sensitive URL"}', 'rejected'], [200, 'null', 'invalid'], [200, 'bad', 'invalid'],
  ]) {
    const count = mock.calls.length;
    mock.intercept = (_, complete) => {
      complete(status, status ? 'response' : 'timeout', { text: payload });
      return true;
    };
    await assert.rejects(client.rpc('torrent-stop', { ids: [11] }), { message: kind });
    assert.equal(mock.calls.length, count + 1);
  }
});

test('desktop and mobile polling can start empty, recover and coalesce overlapping reads', async t => {
  const { client, mock, window } = load(t);
  const original = mock.rows;
  mock.rows = [];
  let renders = 0;
  const ui = window.system = {
    config: { autoReload: false }, lang: { rpc: { offline: 'Offline', retry: 'Retry' } },
    renderSession(session) { this.serverConfig = session; },
    resetTorrentInfos() { renders++; },
    reloadData: () => client.refresh(),
  };
  window.eval(readFileSync('src/tr-web-control/script/refresh.js', 'utf8'));
  await client.connectUI();
  assert.equal(renders, 1);
  assert.equal(client.torrents.count, 0);
  mock.rows = original;
  await client.refresh();
  assert.equal(client.torrents.count, 2);
  assert.equal(ui.serverSessionStats.downloadSpeed, 256);
  mock.intercept = (req, complete) => {
    if (req.method === 'torrent-get') {
      complete(0, 'timeout');
      return true;
    }
  };
  await client.refresh();
  assert.equal(ui.reloading, false);
  assert.equal(renders, 2);
  assert.ok(window.document.querySelector('#rpc-connection-error'));
  mock.intercept = null;
  await Promise.all([client.refresh(), client.refresh(), client.refresh()]);
  assert.equal(renders, 3);
  assert.equal(mock.calls.at(-1).arguments.ids, undefined);
  assert.equal(window.document.querySelector('#rpc-connection-error'), null);
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(renders, 4);
  assert.equal(mock.calls.at(-1).arguments.ids, 'recently-active');
  assert.deepEqual(mock.errors, []);
});

test('RPC capabilities distinguish labels on existing torrents from labels at add time', t => {
  const { client } = load(t);
  for (const version of [14, 15, 16, 17, 18, 19]) {
    const caps = client.rpcCapabilities({ 'rpc-version': version });
    assert.equal(caps.labels, version >= 16);
    assert.equal(caps.addLabels, version >= 17);
    assert.equal(caps.bandwidthGroups, version >= 17);
    assert.equal(caps.sequentialDownload, version >= 18);
    assert.equal(caps.jsonRpc2, version >= 18);
  }
  assert.equal(client.rpcCapabilities({ 'rpc-version-semver': '5.3.0' }).labels, true);
  assert.equal(client.rpcCapabilities({ rpc_version_semver: '6.0.1' }).jsonRpc2, true);
  assert.equal(client.rpcCapabilities({ 'rpc-version': 15, 'rpc-version-semver': '6.0.1' }).labels, false);
  assert.equal(client.rpcCapabilities({ 'rpc-version-semver': 'invalid' }).labels, false);
});

test('only capable desktop sessions fetch labels and the local column stays independent', async t => {
  const { client, mock, call } = load(t);
  await call(done => client.init({}, done));
  const list = client.torrents;
  mock.rows[0].labels = ['电影', '007'];
  for (const version of [15, 16, 17, 19, 15]) {
    client.capabilities = client.rpcCapabilities({ 'rpc-version': version });
    await list.getallids(null, null, null, true);
    assert.equal(mock.calls.at(-1).arguments.fields.includes('labels'), version >= 16);
    assert.equal(list.all[11].labels, undefined);
    if (version >= 16) assert.deepEqual(Array.from(list.all[11].serverLabels), mock.rows[0].labels);
    else assert.equal(list.all[11].serverLabels, undefined);
  }
  client.capabilities = client.rpcCapabilities({ 'rpc-version': 19 });
  mock.rows[0].labels = ['updated'];
  await list.getallids();
  assert.deepEqual(Array.from(list.all[11].serverLabels), ['updated']);
  client.options.getServerLabels = false;
  await list.getallids();
  assert.ok(!mock.calls.at(-1).arguments.fields.includes('labels'));
});

async function labelFixture(t) {
  const { client, mock, call } = load(t);
  await call(done => client.init({}, done));
  client.capabilities = client.rpcCapabilities({ 'rpc-version': 16 });
  mock.rows[0].labels = ['a', 'Shared'];
  mock.rows[1].labels = ['b'];
  const hashes = mock.rows.map(row => row.hashString);
  const list = client.torrents;
  const preview = await list.readServerLabels(hashes);
  const writes = () => mock.calls.filter(row => row.method === 'torrent-set');
  return { client, mock, list, hashes, preview, writes };
}

test('batch label deltas preserve distinct labels and skip no-ops', async t => {
  const { mock, list, hashes, preview, writes } = await labelFixture(t);
  const result = await list.changeServerLabels(preview, 'add', 'Shared');
  assert.deepEqual(Array.from(result), ['unchanged', 'saved']);
  assert.deepEqual(mock.rows.map(row => row.labels), [['a', 'Shared'], ['b', 'Shared']]);
  assert.deepEqual(writes().map(row => row.arguments), [{ ids: [hashes[1]], labels: ['b', 'Shared'] }]);
  await list.changeServerLabels(await list.readServerLabels(hashes), 'remove', 'Shared');
  assert.deepEqual(mock.rows.map(row => row.labels), [['a'], ['b']]);
  await list.changeServerLabels(await list.readServerLabels([hashes[1]]), 'remove', 'b');
  assert.deepEqual(mock.rows[1].labels, []);
});

test('label writes fail closed for old RPC, empty selections, missing fields and changed tasks', async t => {
  const { client, mock, list, hashes, preview, writes } = await labelFixture(t);
  await assert.rejects(list.readServerLabels([]));
  await assert.rejects(list.readServerLabels(['']));
  await assert.rejects(list.changeServerLabels(preview, 'add', '   '));
  await assert.rejects(list.changeServerLabels(preview, 'replace', 'test'));
  await assert.rejects(list.changeServerLabels([preview[0], preview[0]], 'add', 'test'));
  await assert.rejects(list.changeServerLabels([preview[0], { ...preview[1], labels: null }], 'add', 'test'));
  client.capabilities = client.rpcCapabilities({ 'rpc-version': 15 });
  await assert.rejects(list.changeServerLabels(preview, 'add', 'test'));
  client.capabilities = client.rpcCapabilities({ 'rpc-version': 17 });
  mock.rows[0].labels = ['external'];
  mock.rows.pop();
  assert.deepEqual(Array.from(await list.changeServerLabels(preview, 'add', 'new')), ['changed', 'changed']);
  delete mock.rows[0].labels;
  await assert.rejects(list.readServerLabels([hashes[0]]));
  assert.equal(writes().length, 0);
});

test('uncertain label writes are verified once, never replayed', async t => {
  const { client, mock, list, preview } = await labelFixture(t);
  const rpc = client.rpc.bind(client);
  let writes = 0;
  client.rpc = async (method, args) => {
    if (method !== 'torrent-set') return rpc(method, args);
    if (++writes === 1) await rpc(method, args);
    throw new Error('offline');
  };
  assert.deepEqual(Array.from(await list.changeServerLabels(preview, 'add', 'new')), ['saved', 'failed']);
  assert.equal(writes, 2);
  assert.deepEqual(mock.rows[1].labels, ['b']);
});

test('stopping during a label preflight skips the current and pending writes', async t => {
  const { client, list, preview, writes } = await labelFixture(t);
  const controller = new AbortController();
  const rpc = client.rpc.bind(client);
  client.rpc = async (method, args) => {
    const response = await rpc(method, args);
    controller.abort();
    return response;
  };
  const results = await list.changeServerLabels(preview, 'add', 'new', { signal: controller.signal });
  assert.deepEqual(Array.from(results), ['cancelled', 'cancelled']);
  assert.equal(writes().length, 0);
});

test('stop verifies the outstanding label write once and reports its progress', async t => {
  const { client, list, preview, writes } = await labelFixture(t);
  const controller = new AbortController();
  const rpc = client.rpc.bind(client);
  const calls = [], progress = [];
  client.rpc = async (method, args) => {
    calls.push(method);
    const response = await rpc(method, args);
    if (method === 'torrent-set') {
      controller.abort();
      throw new Error('invalid');
    }
    return response;
  };
  const results = await list.changeServerLabels(preview, 'add', 'new', {
    signal: controller.signal, onProgress: (count, status) => progress.push([count, status]),
  });
  assert.deepEqual(Array.from(results), ['saved', 'cancelled']);
  assert.deepEqual(calls, ['torrent-get', 'torrent-set', 'torrent-get']);
  assert.deepEqual(progress, [[1, 'saved']]);
  assert.equal(writes().length, 1);
});

test('lost access aborts the remaining batch without sending further writes', async t => {
  const { client, list, preview, writes } = await labelFixture(t);
  let calls = 0;
  client.rpc = async () => {
    calls++;
    throw new Error('auth');
  };
  assert.deepEqual(Array.from(await list.changeServerLabels(preview, 'add', 'new')), ['failed', 'failed']);
  assert.equal(calls, 1);
  assert.equal(writes().length, 0);
});

test('server label views count unique tasks, preserve exact names and exclude missing data', async t => {
  const { client, list, mock } = await labelFixture(t);
  mock.rows[0].labels = ['a', 'aa', '电影/剧', '🚲', '__proto__'];
  mock.rows[1].labels = ['a', '电影剧'];
  mock.rows[1].totalSize = 100;
  const reload = () => list.getallids(null, null, null, true);
  const view = name => list.labelViews.get(list.labelId(name));
  await reload();
  assert.equal(view('a').size, 4196);
  assert.equal(view('a').torrents.length, 2);
  for (const name of ['aa', '电影/剧', '🚲', '__proto__']) {
    assert.equal(view(name).torrents[0].id, 11);
    assert.match(list.labelId(name), /^sl-key-[0-9a-f-]+$/);
  }
  assert.equal(view('电影剧').size, 100);
  assert.equal(list.labelViews.get('sl-tagged').size, 4196);
  assert.equal(list.labelViews.get('sl-empty').torrents.length, 0);
  mock.rows[0].labels = [];
  await list.getallids();
  assert.equal(view('aa'), undefined);
  assert.equal(view('a').size, 100);
  assert.equal(list.labelViews.get('sl-empty').size, 4096);
  delete mock.rows[0].labels;
  await reload();
  assert.equal(list.labelViews.get('sl-empty').size, 0);
  assert.equal(list.labelViews.get('sl-unknown').size, 4096);
  client.capabilities = client.rpcCapabilities({ 'rpc-version': 15 });
  await reload();
  assert.equal(list.labelViews.size, 0);
});

test('migration previews only missing local names on selected hashes and preserves browser data', async t => {
  const { mock, list, hashes, preview, writes } = await labelFixture(t);
  const config = {
    labels: [{ name: 'Shared' }, { name: ' 电影 ' }, null, { name: '电影' }, { name: 'other' }],
    labelMaps: { [hashes[0]]: [0, '1', 2, 3, 50, -1], [hashes[1]]: [4] },
  };
  const before = JSON.stringify(config);
  const plan = list.planLabelMigration(preview, config);
  assert.deepEqual(Array.from(plan[0].additions), ['电影']);
  assert.deepEqual(Array.from(plan[1].additions), ['other']);
  assert.equal(writes().length, 0);
  assert.deepEqual(Array.from(await list.changeServerLabels([plan[0]], 'merge')), ['saved']);
  assert.deepEqual(mock.rows.map(row => row.labels), [['a', 'Shared', '电影'], ['b']]);
  assert.equal(JSON.stringify(config), before);
  const next = list.planLabelMigration(await list.readServerLabels(hashes), config);
  mock.rows[1].labels.push('third-party');
  assert.deepEqual(Array.from(await list.changeServerLabels(next, 'merge')), ['unchanged', 'changed']);
  assert.equal(writes().length, 1);
  await assert.rejects(list.changeServerLabels(preview, 'merge'));
});

test('adding URLs only includes normalized labels on RPC 17+ and never patches duplicates', async t => {
  const { client } = load(t);
  const labels = client.parseAddLabels(' 电影,  ,HD，电影, 4 K ');
  assert.deepEqual(Array.from(labels), ['电影', 'HD', '4 K']);
  const calls = [];
  client.exec = (req, done) => {
    calls.push(req);
    done({ result: 'success', arguments: { 'torrent-duplicate': { hashString: 'a'.repeat(40) } } });
  };
  for (const version of [15, 16, 17, 19]) {
    client.capabilities = client.rpcCapabilities({ 'rpc-version': version });
    client.addTorrentFromUrl('https://example.invalid/test', '/demo', false,
      data => assert.equal(data.status, 'duplicate'), labels);
    const args = calls.at(-1).arguments;
    assert.equal(args.paused, true);
    if (version >= 17) assert.deepEqual(Array.from(args.labels), ['电影', 'HD', '4 K']);
    else assert.ok(!('labels' in args));
  }
  client.addTorrentFromUrl('a'.repeat(40), null, false, null, []);
  assert.ok(!('labels' in calls.at(-1).arguments));
  assert.equal(calls.length, 5);
  assert.ok(calls.every(req => req.method === 'torrent-add'));
});

test('sequential add respects explicit false, inheritance and the capability gate', t => {
  const { client } = load(t);
  for (const version of [15, 16, 17, 18, 19]) {
    client.capabilities = client.rpcCapabilities({ 'rpc-version': version });
    for (const choice of [true, false, undefined, 'false', 1]) {
      const args = client.addOptions(['keep'], choice);
      assert.equal('labels' in args, version >= 17);
      if (version >= 18 && typeof choice === 'boolean') assert.equal(args.sequential_download, choice);
      else assert.ok(!('sequential_download' in args));
    }
  }
});

test('session default handles stale values, ignored writes and lost acknowledgements without replay', async t => {
  const { client } = load(t);
  const session = enabled => ({ 'rpc-version': 19, sequential_download: enabled });
  client.capabilities = client.rpcCapabilities(session(false));
  for (const mode of ['changed', 'ignored', 'lost', 'auth', 'ok']) {
    const calls = [];
    let current = mode === 'changed';
    client.rpc = async (method, args) => {
      calls.push(method);
      if (method === 'session-get') return session(current);
      assert.equal(method, 'session-set');
      assert.deepEqual(args, { sequential_download: true });
      if (mode === 'auth') throw new Error('auth');
      current = mode !== 'ignored';
      if (mode === 'lost') throw new Error('offline');
    };
    const saving = client.saveSession({ sequential_download: true }, false);
    if (mode === 'changed' || mode === 'auth') await assert.rejects(saving, { message: mode });
    else if (mode === 'ignored') await assert.rejects(saving, /unverified/);
    else assert.equal((await saving).sequential_download, true);
    assert.equal(calls.filter(method => method === 'session-set').length, mode === 'changed' ? 0 : 1);
  }
  client.capabilities = client.rpcCapabilities({ 'rpc-version': 17 });
  client.rpc = () => assert.fail('unsupported setting sent');
  await assert.rejects(client.saveSession({ sequential_download: true }, false), /invalid/);
});

test('sequential changes skip stale or removed selections and verify only written hashes', async t => {
  const { client } = load(t);
  const list = client.torrents;
  const field = 'sequential_download';
  client.capabilities = client.rpcCapabilities({ 'rpc-version': 18 });
  const rows = Array.from('abcde', name => ({ name, hashString: name.repeat(40), [field]: name !== 'a' }));
  let current = [...rows];
  const writes = [];
  client.rpc = async (method, args) => {
    if (method === 'torrent-get') {
      assert.deepEqual(Array.from(args.fields), ['hashString', 'name', field]);
      return { torrents: current.filter(row => args.ids.includes(row.hashString)).reverse() };
    }
    assert.equal(method, 'torrent-set');
    writes.push(structuredClone(args));
    current = [{ ...rows[3], [field]: false }, rows[4]];
    throw new Error('offline');
  };
  const preview = await list.readSelection(rows.map(row => row.hashString), field);
  current = [rows[0], { ...rows[1], [field]: false }, rows[3], rows[4]];
  assert.deepEqual(Array.from(await list.updateSelection(preview, field, false)),
    ['unchanged', 'changed', 'changed', 'saved', 'failed']);
  assert.deepEqual(writes, [{ ids: [rows[3].hashString, rows[4].hashString], sequential_download: false }]);
});

test('invalid selections and sequential readback types cannot trigger writes', async t => {
  const { client } = load(t);
  const list = client.torrents;
  const row = { hashString: '1'.repeat(40), name: 'One', sequential_download: false };
  const field = 'sequential_download';
  client.rpc = () => assert.fail('unexpected request');
  await assert.rejects(list.updateSelection([row], field, true), /unsupported/);
  client.capabilities = client.rpcCapabilities({ 'rpc-version': 19 });
  await assert.rejects(list.updateSelection([row], 'sequential_download_from_piece', 2), /unsupported/);
  await assert.rejects(list.updateSelection([row], field, 'false'), /invalid/);
  for (const selection of [[], [row, row], [{ ...row, hashString: '' }]]) {
    await assert.rejects(list.updateSelection(selection, field, true), /invalid/);
  }
  for (const value of [undefined, null, 0, 'true']) {
    client.rpc = async method => {
      assert.equal(method, 'torrent-get');
      return { torrents: [{ ...row, [field]: value }] };
    };
    await assert.rejects(list.updateSelection([row], field, true), /invalid/);
  }
});

async function pollingFixture(t, version = 19) {
  const { client, mock, window } = load(t);
  mock.rpcVersion = version;
  const ui = window.system = {
    config: { autoReload: false }, lang: { rpc: { invalid: 'Invalid', retry: 'Retry' } },
    renderSession(session) { this.serverConfig = session; },
    resetTorrentInfos() {},
    reloadData: () => client.refresh(),
  };
  window.eval(readFileSync('src/tr-web-control/script/refresh.js', 'utf8'));
  await client.connectUI();
  const reads = () => mock.calls.filter(req => req.method === 'torrent-get').map(req => req.arguments);
  return { mock, client, ui, list: client.torrents, reads };
}

test('compact polling reuses healthy trackers across deltas and minute snapshots only', async t => {
  const { ui, mock, list, reads } = await pollingFixture(t);
  const initial = reads()[0];
  assert.equal(initial.format, 'table');
  assert.ok(initial.fields.includes('trackerStats') && initial.fields.includes('editDate'));
  const stats = list.all[11].trackerStats;
  mock.rows[0].rateDownload = 777;
  mock.rows[0].peersSendingToUs = 4;
  await ui.reloadData();
  assert.equal(reads()[1].ids, 'recently-active');
  assert.ok(!reads()[1].fields.includes('trackerStats'));
  assert.equal(list.all[11].rateDownload, 777);
  assert.equal(list.all[11].seeder, '1 (4)');
  assert.equal(list.all[11].trackerStats, stats);
  mock.rows[0].trackerStats[0].seederCount = 10;
  ui.lastSnapshot = Date.now() - 61000;
  await ui.reloadData();
  assert.equal(reads().at(-1).ids, undefined);
  assert.ok(!reads().at(-1).fields.includes('trackerStats'));
  assert.equal(list.all[11].trackerStats, stats);
  assert.equal(list.all[11].seeder, '1 (4)');
  ui.lastTrackerSnapshot = Date.now() - 121000;
  await ui.reloadData();
  assert.ok(reads().at(-1).fields.includes('trackerStats'));
  assert.equal(reads().at(-1).ids, undefined);
  assert.equal(list.all[11].seeder, '10 (4)');
  for (const change of [() => mock.token = 'renewed', () => mock.defaults = 'https://new.invalid',
    () => ui.lastSnapshot = 0]) {
    change();
    await ui.reloadData();
    assert.equal(reads().at(-1).ids, undefined);
    assert.ok(reads().at(-1).fields.includes('trackerStats'));
  }
});

test('queued and in-flight announces are rechecked until success or warning', async t => {
  const { ui, mock, list, reads } = await pollingFixture(t);
  const row = mock.rows[0];
  const stat = row.trackerStats[0];
  row.editDate++;
  Object.assign(stat, { announceState: 2, hasAnnounced: false, lastAnnounceSucceeded: false, lastAnnounceResult: '' });
  await ui.reloadData();
  stat.announceState = 3;
  await ui.reloadData();
  assert.deepEqual(reads().at(-1).ids, [row.id]);
  Object.assign(stat, { announceState: 1, hasAnnounced: true, lastAnnounceResult: 'Could not connect to tracker' });
  await ui.reloadData();
  assert.equal(list.all[row.id].warning, 'Could not connect to tracker');
  stat.lastAnnounceSucceeded = true;
  stat.lastAnnounceResult = 'Success';
  await ui.reloadData();
  assert.equal(list.all[row.id].warning, undefined);
  await ui.reloadData();
  assert.equal(reads().at(-1).ids, 'recently-active');
});

test('edited, replaced and unhealthy tasks get matched tracker reads before publishing', async t => {
  const { ui, mock, list, reads, client } = await pollingFixture(t);
  const [one, two] = mock.rows;
  one.editDate++;
  one.trackerStats[0].host = 'other.invalid';
  two.hashString = 'a'.repeat(40);
  two.trackerStats = [];
  await ui.reloadData();
  assert.deepEqual(reads().at(-1).ids, [11, 12]);
  assert.deepEqual(reads().at(-1).fields, ['id', 'hashString', 'trackerStats']);
  assert.equal(list.all[12].trackerStats.length, 0);
  assert.equal(list.all[12].seeder, undefined);
  assert.deepEqual(Object.keys(client.trackers), ['tracker-other-invalid']);
  one.error = 2;
  one.trackerStats[0].lastAnnounceSucceeded = false;
  one.trackerStats[0].lastAnnounceResult = 'failed';
  await ui.reloadData();
  assert.equal(list.warning.length, 1);
  assert.equal(list.all[11].warning, 'failed');
  one.error = 0;
  one.trackerStats[0].lastAnnounceSucceeded = true;
  await ui.reloadData();
  assert.deepEqual(reads().at(-1).ids, [11]);
  assert.equal(list.warning.length, 0);
  assert.ok(!list.all[11].warning);
  one.status = 0;
  one.trackerStats = [];
  await ui.reloadData();
  assert.equal(list.all[11].seeder, undefined);
  assert.equal(Object.keys(client.trackers).length, 0);
});

test('legacy polling keeps object replies and fresh stats without requesting editDate', async t => {
  const { ui, mock, reads, list } = await pollingFixture(t, 15);
  mock.rows[1].trackerStats[0].seederCount = 8;
  await ui.reloadData();
  assert.equal(list.all[12].seeder, '8 (1)');
  for (const args of reads()) {
    assert.equal(args.format, undefined);
    assert.ok(!args.fields.includes('editDate'));
    assert.ok(args.fields.includes('trackerStats'));
  }
});

test('invalid table and mismatched tracker replies never poison the last good snapshot', async t => {
  const { ui, mock, list, reads } = await pollingFixture(t);
  const good = list.all;
  mock.rows[0].editDate++;
  mock.rows[0].rateDownload = 999;
  const badReply = torrents => (req, complete, respond) => {
    if (req.method !== 'torrent-get') return;
    respond({ torrents });
    return true;
  };
  for (const table of [[['id', 'id'], [11, 11]], [['id', 'name'], [11]], [['__proto__']]]) {
    mock.intercept = badReply(table);
    await assert.rejects(list.getallids(null, null, null, true), /invalid/);
    assert.equal(list.all, good);
  }
  mock.intercept = null;
  await ui.reloadData();
  const saved = list.all[11];
  mock.rows[0].editDate++;
  mock.rows[0].rateDownload = 123;
  mock.intercept = (req, complete, respond) => {
    if (!Array.isArray(req.arguments.ids)) return;
    respond({ torrents: [{ id: 11, hashString: 'b'.repeat(40), trackerStats: [] }] });
    return true;
  };
  await ui.reloadData();
  assert.equal(ui.lastSnapshot, 0);
  assert.equal(list.all[11], saved);
  assert.equal(list.all[11].rateDownload, 999);
  mock.intercept = null;
  await ui.reloadData();
  assert.ok(reads().at(-1).fields.includes('trackerStats'));
  assert.equal(list.all[11].rateDownload, 123);
});

test('a challenge inside a compact read discards the old tracker cache', async t => {
  const { mock, list, reads } = await pollingFixture(t);
  mock.rows[0].trackerStats[0].seederCount = 17;
  mock.intercept = (req, complete) => {
    if (req.method !== 'torrent-get') return;
    mock.intercept = null;
    mock.token = 'replacement';
    complete(409, 'Conflict', {}, 'X-Transmission-Session-Id: replacement');
    return true;
  };
  await list.getallids(null, null, null, false, true);
  assert.equal(reads().at(-1).ids, undefined);
  assert.ok(reads().at(-1).fields.includes('trackerStats'));
  assert.equal(list.all[11].seeder, '17 (1)');
});

test('batch tracker misses by ID and hash, regardless of reply order', async t => {
  const { list, client } = await pollingFixture(t);
  const rows = Array.from({ length: 257 }, (_, i) => ({
    id: 100 + i, hashString: (100 + i).toString(16).padStart(40, '0'),
  }));
  const batches = [];
  client.rpc = async (method, args) => {
    assert.equal(method, 'torrent-get');
    batches.push(args.ids.length);
    return { torrents: args.ids.reverse().map(id => ({ id, hashString: rows[id - 100].hashString,
      trackerStats: [{ host: 'site-' + id + '.invalid' }] })) };
  };
  await list.fillTrackerStats(rows);
  assert.deepEqual(batches, [256, 1]);
  for (const row of rows) assert.equal(row.trackerStats[0].host, 'site-' + row.id + '.invalid');
});

test('a server ignoring the table preference can return ordinary objects', async t => {
  const { ui, mock, list, reads } = await pollingFixture(t);
  mock.intercept = req => {
    if (req.method === 'torrent-get') delete req.arguments.format;
  };
  mock.rows[0].rateDownload = 9;
  await ui.reloadData();
  assert.equal(reads().length, 2);
  assert.equal(list.all[11].rateDownload, 9);
  assert.equal(list.all[11].trackerStats[0].id, 37);
});
