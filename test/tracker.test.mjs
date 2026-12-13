import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { mockTransport } from './rpc.mjs';

const oldURL = 'https://tracker.example.invalid/announce';
const newURL = 'https://new.example.invalid/announce?key=demo&x=1';
const backup = 'udp://backup.example.invalid:80/announce';

async function fixture(t, version = 17) {
  const { window } = new JSDOM('', {
    url: 'https://twc.invalid/transmission/web/', runScripts: 'outside-only',
  });
  t.after(() => window.close());
  for (const file of ['jquery/jquery-1.12.4.min', 'rpc-wire', 'transmission', 'transmission.torrents', 'tracker-tiers']) {
    window.eval(readFileSync('src/tr-web-control/script/' + file + '.js', 'utf8'));
  }
  const mock = mockTransport(window, 'src');
  t.after(() => assert.deepEqual(mock.errors, []));
  const client = window.transmission;
  await new Promise(resolve => client.init({}, resolve));
  const preview = (from = oldURL, to = newURL) =>
    client.torrents.previewTrackerReplacement(from, to, version);
  return { mock, preview, writes: () => mock.calls.filter(c => c.method === 'torrent-set').map(c => c.arguments) };
}

test('RPC 17+ previews exact matches across all tasks and preserves each tier and URL', async t => {
  const { mock, preview, writes } = await fixture(t);
  mock.rows[0].trackerList = oldURL + '\n' + backup + '\n\nhttps://third.invalid/a\n';
  mock.rows[1].trackerList = backup + '\n\n' + oldURL + '\n';
  const batch = await preview();
  assert.equal(batch.matches.length, 2);
  assert.equal(writes().length, 0);
  const results = await batch.apply();
  assert.deepEqual(Array.from(results, r => r.status), ['success', 'success']);
  assert.deepEqual(writes(), [
    { ids: [mock.rows[0].hashString], trackerList: newURL + '\n' + backup + '\n\nhttps://third.invalid/a\n' },
    { ids: [mock.rows[1].hashString], trackerList: backup + '\n\n' + newURL + '\n' },
  ]);
  await assert.rejects(batch.apply());
  assert.equal(writes().length, 2);
});

test('legacy RPC uses each tracker ID, including zero, instead of the array position', async t => {
  const { mock, preview, writes } = await fixture(t, 16);
  mock.rows[1].trackers.unshift({ id: 0, tier: 0, announce: backup });
  const batch = await preview();
  const results = await batch.apply();
  assert.ok(results.every(r => r.status === 'success'));
  assert.deepEqual(writes().map(w => w.trackerReplace), [[37, newURL], [92, newURL]]);
  await (await preview(backup, oldURL)).apply();
  assert.deepEqual(writes().at(-1).trackerReplace, [0, oldURL]);
});

test('no match, invalid input and duplicate destinations never cause writes', async t => {
  const { mock, preview, writes } = await fixture(t);
  for (const url of ['', oldURL, newURL + '\n' + backup, 'file:///tmp', 'https://']) {
    await assert.rejects(preview(oldURL, url));
  }
  assert.equal(mock.calls.length, 0);
  assert.equal((await preview(oldURL + '/suffix')).matches.length, 0);
  mock.rows[0].trackerList += newURL + '\n';
  mock.rows[1].trackerList = oldURL + '?token=private\n';
  const batch = await preview();
  assert.equal(batch.matches.length, 1);
  assert.equal((await batch.apply())[0].status, 'skipped');
  assert.equal(writes().length, 0);
});

test('stale previews and removed tasks are skipped even when numeric IDs are reused', async t => {
  const { mock, preview, writes } = await fixture(t);
  const batch = await preview();
  mock.rows[0].trackerList += backup + '\n';
  mock.rows[1].hashString = 'f'.repeat(40);
  const results = await batch.apply();
  assert.deepEqual(Array.from(results, r => r.status), ['skipped', 'skipped']);
  assert.equal(writes().length, 0);
});

test('one failed write cannot hide another success or expose the server error', async t => {
  const { mock, preview, writes } = await fixture(t);
  mock.intercept = (req, complete) => {
    if (req.method === 'torrent-set' && req.arguments.ids[0] === mock.rows[1].hashString) {
      complete(200, 'OK', { text: JSON.stringify({ result: 'denied: ' + newURL }) });
      return true;
    }
  };
  const progress = [];
  const results = await (await preview()).apply(n => progress.push(n));
  assert.deepEqual(progress, [1, 2]);
  assert.equal(writes().length, 2);
  assert.deepEqual(Array.from(results, r => r.status), ['success', 'failed']);
  assert.ok(!JSON.stringify(results).includes(newURL));
});

test('readback detects silent no-ops and resolves an ambiguous network failure without replay', async t => {
  const { mock, preview, writes } = await fixture(t);
  mock.intercept = (req, complete) => {
    if (req.method !== 'torrent-set') return;
    if (req.arguments.ids[0] === mock.rows[0].hashString) {
      complete(200, 'OK', { text: JSON.stringify({ result: 'success' }) });
    } else {
      mock.rows[1].trackerList = req.arguments.trackerList;
      complete(0, 'timeout');
    }
    return true;
  };
  const results = await (await preview()).apply();
  assert.deepEqual(Array.from(results, r => r.status), ['failed', 'success']);
  assert.equal(writes().length, 2);
});

test('failed preview and repeated 409s stop without writing', async t => {
  const { mock, preview, writes } = await fixture(t);
  mock.intercept = (_, complete) => {
    complete(409, 'Conflict', {}, 'X-Transmission-Session-Id: ' + mock.token);
    return true;
  };
  await assert.rejects(preview());
  assert.equal(mock.calls.length, 2);
  assert.equal(writes().length, 0);
});

test('prevent daemon tier merges and recognize a moved replacement within its own tier', async t => {
  const { mock, preview, writes } = await fixture(t);
  const sibling = 'udp://new.example.invalid:80/announce';
  mock.rows[0].trackerList = oldURL + '\n\n' + sibling + '\n';
  mock.rows[1].trackerList = oldURL + '\n' + backup + '\n\nhttps://third.invalid/a\n';
  mock.intercept = (req, complete) => {
    if (req.method !== 'torrent-set') return;
    mock.rows[1].trackerList = backup + '\n' + newURL + '\n\nhttps://third.invalid/a\n';
    complete(200, 'OK', { text: JSON.stringify({ result: 'success' }) });
    return true;
  };
  const results = await (await preview()).apply();
  assert.equal(writes().length, 1);
  assert.deepEqual(writes()[0].ids, [mock.rows[1].hashString]);
  assert.ok(results.some(row => row.status === 'skipped' && row.reason === 'conflict'));
  assert.ok(results.some(row => row.status === 'success' && row.reason === 'reordered'));
});

test('a moved tier, changed backup or missing readback cannot count as success', async t => {
  const { mock, preview } = await fixture(t);
  mock.rows[0].trackerList = oldURL + '\n\n' + backup + '\n';
  mock.rows[1].trackerList = oldURL + '\n' + backup + '\n';
  mock.intercept = (req, complete) => {
    if (req.method !== 'torrent-set') return;
    const row = mock.rows.find(item => item.hashString === req.arguments.ids[0]);
    row.trackerList = row === mock.rows[0] ? backup + '\n\n' + newURL + '\n' : 'https://other.invalid/a\n' + newURL + '\n';
    complete(200, 'OK', { text: JSON.stringify({ result: 'success' }) });
    return true;
  };
  assert.ok((await (await preview()).apply()).every(r => r.reason === 'mismatch'));
  mock.rows[0].trackerList = oldURL + '\n';
  let wrote = false;
  mock.intercept = (req, complete) => {
    if (req.method === 'torrent-set') wrote = true;
    else if (wrote) {
      complete(0, 'timeout');
      return true;
    }
  };
  assert.equal((await (await preview()).apply())[0].reason, 'unverified');
});

test('private batches require consent, skip public defaults and recheck privacy before writing', async t => {
  const { mock, preview, writes } = await fixture(t);
  mock.rows[0].isPrivate = true;
  const plan = await preview();
  assert.equal(plan.matches[0].isPrivate, true);
  await assert.rejects(plan.apply(), /consent/);
  assert.equal(writes().length, 0);
  mock.defaults = newURL;
  mock.rows[1].isPrivate = true;
  const result = await plan.apply(null, true);
  assert.deepEqual(Array.from(result, row => row.reason).sort(), ['changed', 'protected']);
  assert.equal(writes().length, 0);
  mock.defaults = '';
  const next = await preview();
  assert.ok((await next.apply(null, true)).every(row => row.reason === 'success'));
  assert.equal(writes().length, 2);
});

test('ambiguous privacy information never permits a batch replacement', async t => {
  const { mock, preview, writes } = await fixture(t);
  delete mock.rows[0].isPrivate;
  await assert.rejects(preview(), /read/);
  assert.equal(writes().length, 0);
});
