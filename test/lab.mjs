import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, readFileSync, rmSync } from 'node:fs';

export const fixtures = [
  { port: 9405, version: '4.0.5', rpc: 17, directory: '/downloads/twc-405' },
  { port: 9415, version: '4.1.5', rpc: 19, directory: '/downloads/twc-415' },
];

// Reject unrelated services before allowing any mutations. Never follow redirects.
export async function connect({ port, version, rpc, directory }) {
  const base = 'http://127.0.0.1:' + port + '/transmission/';
  const request = (path, options) => fetch(base + path, {
    redirect: 'error', signal: AbortSignal.timeout(5000), ...options,
  });
  for (const file of ['index.html', 'index.mobile.html', 'modern.html', 'tr-web-control/script/ui-switch.js', 'tr-web-control/script/min/system.min.js',
    'tr-web-control/script/min/inspector.min.js', 'tr-web-control/script/min/pieces.min.js', 'tr-web-control/style/inspector.css',
    'tr-web-control/script/min/tracker-tiers.min.js', 'tr-web-control/script/min/tracker-editor.min.js',
    'tr-web-control/script/min/sequential.min.js', 'tr-web-control/style/sequential.css',
    'tr-web-control/script/min/bandwidth.min.js', 'tr-web-control/template/dialog-bandwidth.html',
    'tr-web-control/script/min/network.min.js', 'tr-web-control/script/min/refresh.min.js', 'tr-web-control/script/min/rpc-wire.min.js', 'tr-web-control/script/min/transmission.min.js',
    'tr-web-control/script/min/transmission.torrents.min.js', 'tr-web-control/template/dialog-system-replaceTracker.html',
    'tr-web-control/template/dialog-system-config.html', 'tr-web-control/template/dialog-torrent-changeSpeedLimit.html',
    'tr-web-control/template/dialog-torrent-add.html', 'tr-web-control/template/torrent-attribute.html', 'tr-web-control/script/min/system.mobile.min.js']) {
    const response = await request('web/' + file);
    assert.equal(response.status, 200, base + file);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.ok(bytes.equals(readFileSync('dist/' + file)), file + ' differs from dist/. Recreate the lab.');
  }
  const challenge = await request('rpc', { method: 'POST' });
  assert.equal(challenge.status, 409);
  const header = 'X-Transmission-Session-Id';
  const session = challenge.headers.get(header);
  assert.ok(session);
  await challenge.body?.cancel();

  async function call(method, args = {}) {
    const response = await request('rpc', {
      method: 'POST',
      headers: { [header]: session, 'Content-Type': 'application/json' },
      body: JSON.stringify({ method, arguments: args }),
    });
    assert.equal(response.status, 200, method);
    const reply = await response.json();
    assert.equal(reply.result, 'success', method + ': ' + reply.result);
    return reply.arguments;
  }
  const config = await call('session-get');
  assert.equal(config.version.split(' ')[0], version);
  assert.equal(config['rpc-version'], rpc);
  assert.equal(config['download-dir'], directory);
  assert.equal(config['config-dir'], '/config');
  for (const key of ['dht-enabled', 'pex-enabled', 'lpd-enabled', 'port-forwarding-enabled', 'start-added-torrents']) {
    assert.equal(config[key], false, key);
  }
  return call;
}

// Encode only the bencode types used by the private, two-file test torrents.
function encode(value) {
  if (typeof value === 'number') return Buffer.from('i' + value + 'e');
  if (typeof value === 'string' || Buffer.isBuffer(value)) {
    return Buffer.concat([Buffer.from(Buffer.byteLength(value) + ':'), Buffer.from(value)]);
  }
  const list = Array.isArray(value);
  const items = list ? value : Object.keys(value).sort().flatMap(key => [key, value[key]]);
  return Buffer.concat([Buffer.from(list ? 'l' : 'd'), ...items.map(encode), Buffer.from('e')]);
}

export function metainfo(name, reverse = false, announce = 'https://old.example.invalid/announce', isPrivate = true) {
  const tiers = [[announce], ['https://backup.example.invalid/announce']];
  if (reverse) tiers.reverse();
  return encode({
    announce: tiers[0][0],
    'announce-list': tiers,
    info: {
      name, ...(isPrivate ? { private: 1 } : {}),
      files: ['one.txt', 'two.txt'].map(file => ({ length: 512, path: [file] })),
      'piece length': 16384,
      pieces: createHash('sha1').update(Buffer.alloc(1024)).digest(),
    },
  }).toString('base64');
}

// A regular build replaces dist/ atomically. Don't leave a running Docker bind
// mount attached to the old directory when someone runs npm run check.
if (process.argv.includes('--snapshot')) {
  rmSync('artifacts/lab-web', { recursive: true, force: true });
  cpSync('dist', 'artifacts/lab-web', { recursive: true });
}

if (process.argv.includes('--seed')) {
  for (const fixture of fixtures) {
    const call = await connect(fixture);
    for (const name of ['TWC-Demo-A', 'TWC-Demo-B']) {
      const result = await call('torrent-add', { metainfo: metainfo(name, name.endsWith('B')), paused: true });
      assert.equal((result['torrent-added'] ?? result['torrent-duplicate']).name, name);
    }
    console.log(fixture.version + '  http://127.0.0.1:' + fixture.port + '/transmission/web/');
  }
}
