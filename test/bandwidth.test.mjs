import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const js = name => readFileSync('src/tr-web-control/script/' + name + '.js', 'utf8');
const source = js('transmission.torrents') + '\n' + js('bandwidth');
const group = {
  name: '电影 <HD>', honorsSessionLimits: true, 'speed-limit-up': 127, 'speed-limit-up-enabled': true,
  'speed-limit-down': 0, 'speed-limit-down-enabled': false,
};
const rows = Array.from('abcde', name => ({ name, hashString: name.repeat(40), group: '', totalSize: 11 }));

function setup(transport) {
  const calls = [];
  const transmission = {
    capabilities: { bandwidthGroups: true },
    rpc: async (method, args = {}) => {
      calls.push(structuredClone({ method, args }));
      return transport(method, args);
    },
  };
  runInNewContext(source, { transmission });
  return { calls, transmission, api: transmission.bandwidth };
}

test('desktop group filters use exact names, stable IDs and distinguish missing data from unassigned', () => {
  const { api, transmission } = setup();
  const all = rows.map((row, i) => ({ ...row, group: ['__proto__', 'Film', 'film', '', null][i] }));
  all.push({ ...rows[0], group: 'Film' });
  const views = api.index(all);
  assert.equal(views.size, 5);
  assert.equal(views.get('bw-unknown').size, 11);
  assert.equal(views.get('bw-empty').torrents[0], all[3]);
  for (const name of ['__proto__', 'Film', 'film']) {
    const id = transmission.torrents.viewId('bw', name);
    assert.match(id, /^bw-key-[0-9a-f-]+$/);
    assert.equal(views.get(id).size, name === 'Film' ? 22 : 11);
    assert.equal(api.index([...all].reverse()).get(id).name, name);
  }
});

test('unsupported sessions, invalid hashes, incomplete replies and invalid limits fail closed', async () => {
  const { api, transmission, calls } = setup();
  transmission.capabilities.bandwidthGroups = false;
  assert.equal(api.index(rows).size, 0);
  await assert.rejects(api.readGroups(), /unsupported/);
  await assert.rejects(api.saveGroup(null, group), /unsupported/);
  await assert.rejects(api.moveMembers(rows, null), /unsupported/);
  transmission.capabilities.bandwidthGroups = true;
  for (const ids of [[], [''], ['1'], [rows[0].hashString, rows[0].hashString]]) {
    await assert.rejects(api.readMembers(ids), /invalid/);
  }
  await assert.rejects(api.moveMembers([], null), /invalid/);
  await assert.rejects(api.saveGroup(null, { ...group, name: '   ' }), /invalid/);
  await assert.rejects(api.saveGroup(group, { ...group, name: 'new' }), /invalid/);
  for (const rate of [0, -1, NaN, 1.1, 2 ** 32, '100']) {
    await assert.rejects(api.saveGroup(null, { ...group, 'speed-limit-up': rate }), /invalid|badLimit/);
  }
  assert.equal(calls.length, 0);
  for (const result of [[], [group, group], [{ ...group, honorsSessionLimits: 'false' }]]) {
    const { api } = setup(() => ({ group: result.length ? result : null }));
    await assert.rejects(api.readGroups(), /invalid/);
  }
  for (const torrents of [[], [rows[1]], [rows[0], rows[0]], [{ ...rows[0], group: null }]]) {
    const { api } = setup(() => ({ torrents }));
    await assert.rejects(api.readMembers([rows[0].hashString]), /invalid|changed/);
  }
});

test('create verifies the full result, rejects duplicate names and only sends group fields', async () => {
  const groups = [];
  const { api, calls } = setup((method, args) => {
    if (method === 'group-get') return { group: groups };
    groups.push(args);
  });
  await api.saveGroup(null, { ...group, uploadLimit: 51, ids: [], labels: ['x'] });
  assert.deepEqual(calls[1], { method: 'group-set', args: group });
  await assert.rejects(api.saveGroup(null, group), /changed/);
  await api.saveGroup(group, group);
  assert.equal(calls.filter(c => c.method === 'group-set').length, 1);
});

test('concurrent updates or a removed group block editing and assignment', async () => {
  for (const groups of [[], [{ ...group, 'speed-limit-up': 888 }]]) {
    const { api, calls } = setup(() => ({ group: groups }));
    await assert.rejects(api.saveGroup(group, { ...group, honorsSessionLimits: false }), /changed/);
    await assert.rejects(api.moveMembers(rows, group), /changed/);
    assert.ok(calls.every(c => c.method === 'group-get'));
  }
});

test('unchanged fractional rates are preserved and ambiguous writes get one verification, no replay', async () => {
  const old = { ...group, 'speed-limit-up': 12.5 };
  const draft = { ...old, honorsSessionLimits: false };
  for (const mode of ['applied', 'ignored', 'auth', 'rejected']) {
    let current = old;
    const { api, calls } = setup(method => {
      if (method === 'group-get') return { group: [current] };
      if (mode === 'applied') current = draft;
      if (mode !== 'ignored') throw new Error(mode === 'applied' ? 'offline' : mode);
    });
    const saved = api.saveGroup(old, draft);
    if (mode === 'applied') assert.equal(await saved, draft);
    else await assert.rejects(saved, { message: mode === 'ignored' ? 'failed' : mode });
    assert.deepEqual(calls[1], { method: 'group-set', args: { name: old.name, honorsSessionLimits: false } });
    assert.equal(calls.length, mode === 'auth' || mode === 'rejected' ? 2 : 3);
  }
});

test('batch move skips removed, changed and current tasks, verifies each result even after timeout', async () => {
  const preview = rows.map((row, i) => i === 0 ? { ...row, group: group.name } : row);
  let current = [preview[0], { ...rows[1], group: 'other' }, rows[3], rows[4]];
  const { api, calls } = setup((method, args) => {
    if (method === 'group-get') return { group: [group] };
    if (method === 'torrent-get') return { torrents: current.filter(r => args.ids.includes(r.hashString)).reverse() };
    current = [{ ...rows[3], group: group.name }, rows[4]];
    throw new Error('offline');
  });
  assert.deepEqual(Array.from(await api.moveMembers(preview, group)),
    ['unchanged', 'changed', 'changed', 'saved', 'failed']);
  assert.deepEqual(calls.filter(c => c.method === 'torrent-set'),
    [{ method: 'torrent-set', args: { ids: rows.slice(3).map(r => r.hashString), group: group.name } }]);
});

test('empty batch after recheck never sends an unscoped torrent-set', async () => {
  const { api, calls } = setup(() => ({ torrents: rows.slice(1) }));
  assert.deepEqual(Array.from(await api.moveMembers(rows, null)),
    ['changed', 'unchanged', 'unchanged', 'unchanged', 'unchanged']);
  assert.deepEqual(calls.map(c => c.method), ['torrent-get']);
});
