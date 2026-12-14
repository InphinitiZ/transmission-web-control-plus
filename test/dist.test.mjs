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

test('both classic entries link to the packaged live UI with a static escape route', () => {
  for (const entry of ['index.html', 'index.mobile.html', 'modern.html']) {
    const html = readFileSync(join('dist', entry), 'utf8');
    const { window } = new JSDOM(html);
    const doc = window.document;
    assert.ok(doc.querySelector('script[src*="/ui-switch.js?v="]'));
    if (entry === 'modern.html') {
      assert.equal(doc.documentElement.dataset.live, version);
      assert.equal(doc.querySelector('#app a').getAttribute('href'), 'index.html');
      for (const script of doc.querySelectorAll('script[src]')) {
        const [path, stamp] = script.getAttribute('src').split('?v=');
        assert.equal(stamp, hash(join('dist', path)).slice(0, 12));
      }
    } else {
      const expected = entry === 'index.html' ? 'modern.html' : 'modern.html?from=mobile';
      assert.equal(doc.querySelector('#switch-modern').getAttribute('href'), expected);
    }
    window.close();
  }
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

test('returning through the browser cache remembers the visible UI for this Web directory only', t => {
  const { window } = new JSDOM('', {
    url: 'https://twc.invalid/nas/web/modern.html?from=mobile',
    runScripts: 'outside-only',
  });
  t.after(() => window.close());
  const key = 'twc.ui./nas/web/';
  const other = 'twc.ui./other/web/';
  window.localStorage.setItem(other, 'classic');
  window.document.documentElement.dataset.live = version;
  window.eval(readFileSync('dist/tr-web-control/script/ui-switch.js', 'utf8'));
  assert.equal(window.localStorage.getItem(key), 'modern');
  // The user switched to classic, then pressed Back. A bfcache restore
  // fires pageshow without running the script again.
  window.localStorage.setItem(key, 'classic');
  window.dispatchEvent(new window.PageTransitionEvent('pageshow', { persisted: true }));
  assert.equal(window.localStorage.getItem(key), 'modern');
  assert.equal(window.localStorage.getItem(other), 'classic');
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
    // Old builds saved the last tree selection and reused it on every visit.
    window.localStorage['transmission-web-control.system'] = JSON.stringify({ defaultSelectNode: 'paused' });
    for (const module of ['public', 'rpc-wire', 'transmission', 'transmission.torrents', 'sequential', 'inspector', 'pieces', 'tracker-tiers', 'tracker-editor', ...(desktop ? ['network'] : []), 'refresh', desktop ? 'system' : 'system.mobile']) {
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
    assert.equal(desktop ? window.system.panel.left.tree('getSelected')?.id
      : window.system.currentContentConfig?.data, 'downloading');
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
      window.system.config.autoReload = false;
      await t.test('identical snapshots keep cells while real edits update only their rows',
        () => checkGridRefresh(window, mock));
      await t.test('idle polls keep the view, refresh statistics and recheck errors',
        () => checkIdleRefresh(window, mock));
      await t.test('local label changes and sorting survive idle and active polls',
        () => checkViewChanges(window, mock));
    } else {
      assert.equal(document.querySelector('#count-all').textContent, '2');
      assert.equal(document.querySelector('#page-title').textContent, '下载中');
      assert.match(document.querySelector('#torrent-list').textContent, /Demo 12/);
      window.system.showContent('home');
      await window.system.reloadData();
      assert.equal(window.system.currentContentPage, 'home');
      const name = 'Example "demo" <HD> & archive';
      const outer = window.system.getTorrentNameBar({ name, status: 0, error: 0 });
      const marker = window.jQuery(outer);
      assert.equal(marker.attr('title'), name);
      assert.equal(marker.text(), name);
      window.system.showContent({ page: 'torrent-list', type: 'torrent-list', data: 'all' });
      assert.match(document.querySelector('#torrent-list').textContent, /Demo 12/);
      await window.system.reloadData();
      assert.equal(window.system.currentContentConfig.data, 'all');
    }
    Object.defineProperty(window, 'localStorage', {
      get() { throw new window.DOMException('Blocked', 'SecurityError'); },
    });
    assert.doesNotThrow(() => {
      window.system.readConfig();
      window.system.saveConfig();
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(mock.errors, []);
  });
}

async function checkGridRefresh({ system, document }, mock) {
  const grid = system.control.torrentlist;
  const cell = i => document.querySelector('#m_list .datagrid-view2 tr[datagrid-row-index="' + i + '"] td');
  const full = async () => {
    system.lastSnapshot = 0;
    await system.reloadData();
  };
  await full();
  grid.datagrid('checkRow', 0);
  const first = cell(0), second = cell(1);
  assert.ok(first && second);
  await full();
  assert.ok(first === cell(0) && second === cell(1), 'unchanged cells were replaced');
  assert.equal(system.checkedRows.length, 1);

  mock.rows[1].rateDownload = 256;
  await system.reloadData();
  assert.ok(first === cell(0) && second !== cell(1));
  assert.equal(grid.datagrid('getRows')[1].rateDownload, 256);
  const updated = cell(1);
  mock.rows[0].labels = ['Work'];
  await full();
  assert.ok(first !== cell(0) && updated === cell(1));
  assert.equal(grid.datagrid('getRows')[0].serverLabels[0], 'Work');
  const tagged = cell(0);
  mock.rows[0].trackerStats[0].id++;
  await full();
  assert.ok(tagged !== cell(0) && updated === cell(1));
  assert.equal(grid.datagrid('getRows')[0].trackerStats[0].id, 38);
  assert.equal(grid.datagrid('getChecked')[0].id, 11);
  mock.rpcVersion = 15;
  await system.reloadData();
  assert.ok(!('serverLabels' in grid.datagrid('getRows')[0]));
  assert.ok(!('serverLabels' in grid.datagrid('getChecked')[0]));
  mock.rpcVersion = 17;
  await system.reloadData();
  grid.datagrid('clearChecked');
}

async function checkIdleRefresh({ system, transmission }, mock) {
  const list = transmission.torrents;
  const grid = system.control.torrentlist;
  system.searchTorrents('Demo');
  const before = grid.datagrid('getData').originalRows;
  const results = list.searchResult;
  const calls = mock.calls.length;
  mock.recentIds = [];
  mock.downloadSpeed = 2048;
  mock.freeSpace = 2 * 1024 ** 3;
  const oldSpeed = system.serverSessionStats.downloadSpeed;
  system.currentTorrentId = 11;
  const details = [], originalDetails = system.getTorrentInfos;
  system.getTorrentInfos = id => details.push(id);
  await system.reloadData();
  system.getTorrentInfos = originalDetails;
  system.currentTorrentId = 0;
  assert.deepEqual(details, [11]);
  assert.notEqual(system.serverSessionStats.downloadSpeed, oldSpeed);
  assert.equal(system.serverSessionStats.downloadSpeed, mock.downloadSpeed);
  assert.equal(system.serverConfig['download-dir-free-space'], mock.freeSpace);
  assert.deepEqual(mock.calls.slice(calls).map(req => req.method),
    ['session-get', 'session-stats', 'torrent-get', 'free-space']);
  assert.ok(grid.datagrid('getData').originalRows === before, 'idle poll rebuilt the list');
  assert.ok(list.searchResult === results, 'idle poll repeated the search');

  // A due error can be the only change, or coexist with another changed row.
  mock.rows[1].error = 3;
  mock.recentIds = [12];
  await system.reloadData();
  mock.rows[1].rateDownload = 300;
  mock.recentIds = [];
  await system.reloadData();
  assert.equal(grid.datagrid('getRows')[1].rateDownload, 300);
  mock.rows[1].error = 0;
  mock.rows[0].rateDownload = 400;
  mock.recentIds = [11];
  await system.reloadData();
  assert.equal(grid.datagrid('getRows')[0].rateDownload, 400);
  assert.equal(grid.datagrid('getRows')[1].error, 0);
  assert.equal(list.error.length, 0);
}

async function checkViewChanges({ system, transmission }, mock) {
  const grid = system.control.torrentlist;
  const rows = () => grid.datagrid('getRows');
  const hash = mock.rows[0].hashString;
  mock.recentIds = [];
  system.config.labels = [{ name: 'Offline', color: '#abc' }];
  system.config.labelMaps[hash] = [0];
  grid.refresh();
  await system.reloadData();
  assert.equal(rows().find(row => row.hashString === hash).labels[0], 0);
  assert.equal(Object.values(transmission.trackers)[0].count, 2);
  delete system.config.labelMaps[hash];
  grid.refresh();
  await system.reloadData();
  assert.equal(rows().find(row => row.hashString === hash).labels, null);

  grid.datagrid('sort', { sortName: 'rateDownload', sortOrder: 'asc' });
  assert.ok(rows()[0].rateDownload <= rows()[1].rateDownload);
  grid.datagrid('checkRow', 1);
  const checked = rows()[1].hashString;
  const id = rows()[1].id;
  const body = grid.datagrid('getPanel').find('.datagrid-view2 .datagrid-body')[0];
  body.scrollTop = 55;
  system.lastSnapshot = 0;
  await system.reloadData();
  assert.equal(body.scrollTop, 55);
  assert.equal(grid.datagrid('getChecked')[0].hashString, checked);
  mock.rows.find(row => row.id === id).rateDownload = 1;
  mock.recentIds = [id];
  await system.reloadData();
  assert.equal(rows()[0].id, id);
  assert.equal(rows()[0].rateDownload, 1);
  assert.equal(grid.datagrid('getChecked')[0].hashString, checked);
}
