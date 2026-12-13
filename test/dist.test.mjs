import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { JSDOM, VirtualConsole } from 'jsdom';
import { build } from '../scripts/build.mjs';
import { mockTransport } from './rpc.mjs';

const { version } = JSON.parse(readFileSync('package.json'));
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex');

function manifest(root) {
  return readdirSync(root, { recursive: true }).sort()
    .filter(file => statSync(join(root, file)).isFile())
    .map(file => [file, hash(join(root, file))]);
}

test('distribution matches an independent clean build, including file names and bytes', t => {
  const temp = mkdtempSync(join(tmpdir(), 'twc-build-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  build(temp);
  assert.deepEqual(manifest('dist'), manifest(temp));
  assert.equal(hash('dist/LICENSE'), hash('LICENSE'));
});

test('all advertised languages and the torrent table definition are packaged', () => {
  const json = file => JSON.parse(readFileSync('dist/tr-web-control/' + file, 'utf8'));
  const languages = Object.keys(json('i18n.json'));
  assert.ok(languages.includes('zh-CN') && languages.includes('en'));
  for (const language of languages) {
    assert.ok(json('i18n/' + language.replace('-', '_') + '.json').system, language);
  }
  const en = json('i18n/en.json');
  for (const language of ['en', 'zh_CN', 'zh_TW']) {
    const strings = json('i18n/' + language + '.json');
    assert.equal(strings.torrent.fields.sequential_download, strings.sequential.title);
    assert.equal(strings.torrent.fields.group, strings.bandwidth.title);
    assert.equal(strings.torrent.fields.serverLabels, strings.serverLabels.title);
    for (const dialog of [s => s.dialog['system-replaceTracker'], s => s.serverLabels, s => s.bandwidth, s => s.sequential, s => s.selection, s => s.pieces, s => s.trackerTiers, s => s.network]) {
      for (const [key, value] of Object.entries(dialog(en))) {
        const localized = dialog(strings)[key];
        assert.ok(localized, language + ' ' + key);
        assert.deepEqual(localized.match(/%[a-z]/g), value.match(/%[a-z]/g), language + ' ' + key);
      }
    }
  }
  assert.ok(json('template/torrent-fields.json').fields.length);
});

for (const entry of ['index.html', 'index.mobile.html']) {
  test(entry + ' loads its packaged assets and starts with the mock daemon', async t => {
    const errors = [];
    const virtualConsole = new VirtualConsole();
    virtualConsole.on('jsdomError', error => errors.push(error.cause ?? error));
    const { window } = new JSDOM(readFileSync(join('dist', entry), 'utf8'), {
      url: 'https://twc.invalid/transmission/web/' + entry + '?lang=zh-CN',
      runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole,
    });
    t.after(() => window.close());
    const { document } = window;
    const desktop = entry === 'index.html';
    for (const module of ['public', 'transmission', 'transmission.torrents', 'sequential', 'inspector', 'pieces', 'tracker-tiers', 'tracker-editor', ...(desktop ? ['network'] : []), 'refresh', desktop ? 'system' : 'system.mobile']) {
      assert.ok(document.querySelector(`script[src^="tr-web-control/script/min/${module}.min.js?v="]`), module);
    }
    if (!desktop) window.scrollTo = () => {}; // jsdom has no viewport.
    for (const asset of document.querySelectorAll('script[src], link[href], img[src]')) {
      const url = new URL(asset.src || asset.href);
      assert.ok(url.href.startsWith('https://twc.invalid/transmission/web/'), url.href);
      const file = join('dist', url.pathname.slice('/transmission/web/'.length));
      assert.ok(statSync(file).isFile(), file);
      if (/\.(js|css)$/.test(file)) {
        assert.equal(url.searchParams.get('v'), hash(file).slice(0, 12), file);
      }
    }
    let mock;
    for (const script of document.scripts) {
      const src = script.getAttribute('src')?.split('?')[0];
      const code = src ? readFileSync(join('dist', src), 'utf8') : script.textContent;
      window.eval(code + '\n//# sourceURL=' + (src || entry));
      if (!mock && window.jQuery) {
        mock = mockTransport(window, 'dist');
        // jsdom cannot evaluate CSS media queries. Let jQuery Mobile enhance the real listview.
        if (!desktop) window.jQuery(document).one('mobileinit', () => {
          window.jQuery.support.mediaquery = true;
        });
      }
    }

    for (let i = 0; i < 200; i++) {
      await delay(10);
      if (errors.length) throw errors[0];
      if (mock.errors.length) throw mock.errors[0];
      if (desktop ? document.querySelector('#m_list')?.textContent.includes('Demo 12')
        : document.querySelector('#count-all')?.textContent === '2') break;
    }
    assert.equal(window.system.version, version);
    assert.equal(window.system.serverConfig?.['rpc-version'], 17);
    const requested = () => mock.calls.filter(req => req.method === 'torrent-get').at(-1).arguments;
    assert.equal(requested().fields.includes('labels'), desktop);
    assert.equal(requested().fields.includes('group'), desktop);
    assert.equal(Boolean(window.transmission.bandwidth), desktop);
    assert.ok(!mock.calls.some(request => request.method === 'group-get'));
    assert.equal(window.transmission.torrents.all[12].name, 'Demo 12');
    assert.ok(!requested().fields.includes('sequential_download'));
    assert.equal(mock.challenges, 1);
    assert.ok(document.title.includes(version));
    if (desktop) {
      assert.equal(window.system.expandIpInfoUrl('flag/%ip', '192.0.2.1'), 'flag/192.0.2.1');
      assert.match(document.querySelector('#m_list .datagrid').textContent, /Demo 12/);
      assert.ok(document.querySelector('.bandwidth-manage'));
      assert.ok(document.querySelector('#m_list.no-sequential'));
      mock.rpcVersion = 19;
      await window.system.reloadData();
      assert.equal(requested().ids, undefined);
      assert.ok(requested().fields.includes('sequential_download'));
      assert.equal(document.querySelector('#m_list.no-sequential'), null);
      mock.rpcVersion = 18;
      await window.system.reloadData();
      assert.ok(requested().fields.includes('sequential_download'));
      mock.rpcVersion = 17;
      await window.system.reloadData();
      assert.equal(requested().ids, undefined);
      assert.ok(!requested().fields.includes('sequential_download'));
      assert.ok(document.querySelector('#m_list.no-sequential'));
      mock.rpcVersion = 15;
      await window.system.reloadData();
      assert.equal(requested().ids, undefined);
      assert.ok(!requested().fields.includes('labels'));
      assert.ok(document.querySelector('#m_list.no-server-labels'));
      assert.equal(window.system.panel.left.tree('find', 'server-labels'), null);
      assert.ok(!requested().fields.includes('group'));
      assert.ok(document.querySelector('#m_list.no-bandwidth-groups'));
      assert.equal(window.system.panel.left.tree('find', 'bandwidth'), null);
      mock.rpcVersion = 16;
      await window.system.reloadData();
      assert.ok(requested().fields.includes('labels'));
      assert.ok(!requested().fields.includes('group'));
      assert.equal(document.querySelector('#m_list.no-server-labels'), null);
      assert.ok(window.system.panel.left.tree('find', 'sl-empty'));
      const add = window.jQuery('<div><table><tr><td><input id="chkautostart"></td></tr></table></div>');
      window.system.addServerLabelField(add);
      assert.equal(add.find('.add-server-labels').length, 0);
      mock.rpcVersion = 17;
      await window.system.reloadData();
      assert.equal(requested().ids, undefined);
      assert.ok(requested().fields.includes('group'));
      assert.ok(document.querySelector('.bandwidth-manage'));
    } else {
      assert.equal(document.querySelector('#count-all').textContent, '2');
      const name = 'Example "demo" <HD> & archive';
      const outer = window.system.getTorrentNameBar({ name, status: 0, error: 0 });
      const marker = window.jQuery(outer);
      assert.equal(marker.attr('title'), name);
      assert.equal(marker.text(), name);
      window.system.showContent({ page: 'torrent-list', type: 'torrent-list', data: 'all' });
      assert.match(document.querySelector('#torrent-list').textContent, /Demo 12/);
    }
  });
}
