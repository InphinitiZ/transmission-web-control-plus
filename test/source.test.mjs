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
  for (const file of ['jquery/jquery-1.12.4.min', 'jquery/Base64', 'public', 'transmission', 'transmission.torrents']) {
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
  return { client, mock, call };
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
  assert.ok(!mock.calls[1].arguments.fields.includes('downloadDir'));
  assert.deepEqual(Object.keys(list.all), ['12']);
  assert.equal(list.all[12].downloadDir, '/demo');
  assert.equal(list.all[12].rateDownload, 512);
  assert.equal(list.totalSize, 4096);
  assert.equal(list.count, 1);
});
