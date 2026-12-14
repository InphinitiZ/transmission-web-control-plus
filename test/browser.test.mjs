import { isolated } from './isolated.mjs';
import { readRequest, replyFor } from './wire.mjs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { engine as browserName, launch } from './ui.mjs';
import { connect, fixtures, metainfo } from './lab.mjs';

for (const target of fixtures) {
  test('Transmission ' + target.version + ' • Tracker replacement in ' + browserName, async t => {
    const fixture = isolated(target);
    const rpc = await connect(fixture);
    const origin = 'http://127.0.0.1:' + fixture.port;
    const token = randomUUID();
    const oldUrl = 'https://old.example.invalid/' + token + '/announce';
    const newUrl = 'https://new.example.invalid/' + token + '/announce';
    const hashes = [];
    const browser = await launch();
    t.after(async () => {
      await browser.close();
      if (hashes.length) await rpc('torrent-remove', { ids: hashes, 'delete-local-data': false });
    });
    for (const letter of ['A', 'B']) {
      const name = 'TWC-' + token + '-' + letter;
      const result = await rpc('torrent-add', { metainfo: metainfo(name, letter === 'B', oldUrl), paused: true });
      assert.ok(result['torrent-added']?.hashString);
      hashes.push(result['torrent-added'].hashString);
    }
    async function lists() {
      const { torrents } = await rpc('torrent-get', { ids: hashes, fields: ['hashString', 'trackerList'] });
      return hashes.map(hash => torrents.find(row => row.hashString === hash).trackerList);
    }
    const before = await lists();
    const expected = before.map(list => list.replace(oldUrl, newUrl));
    const page = await browser.newPage({ locale: 'zh-CN' });
    page.setDefaultTimeout(8000);
    const errors = [];
    const writes = [];
    let denied;
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname.endsWith('/rpc') && request.postData()) {
        const wire = JSON.parse(request.postData());
        const body = readRequest(wire);
        if (body.method === 'torrent-set') {
          const ids = body.arguments.ids;
          if (ids?.length !== 1 || !hashes.includes(ids[0])) {
            errors.push('Unexpected write outside the test pair');
            return route.abort();
          }
          writes.push(ids[0]);
          if (ids[0] === denied) return route.fulfill({ json: replyFor(wire, { result: 'denied ' + newUrl }) });
        }
      }
      return route.continue();
    });

    const from = page.locator('#old-tracker-url');
    const to = page.locator('#new-tracker-url');
    const ok = page.locator('#replaceTracker-button-ok');
    const tasks = page.locator('.tracker-tasks li');
    const status = text => page.locator('.tracker-message').filter({ hasText: text }).waitFor();
    async function open() {
      await page.locator('#toolbar_plugin').hover();
      await page.locator('#menu-plugin-tracker-replace').click();
      assert.equal(await from.inputValue(), '');
    }
    async function preview(source, target, count, doubleClick = false) {
      await from.fill(source);
      await to.fill(target);
      if (doubleClick) await ok.dblclick();
      else await ok.click();
      await status(count ? '匹配 ' + count + ' 个任务' : '未找到符合条件');
      assert.equal(await tasks.count(), count);
      const consent = page.locator('.tracker-consent input');
      assert.equal(await consent.isVisible(), count > 0);
      if (count) {
        assert.ok(await ok.isDisabled());
        assert.match(await tasks.first().innerText(), /私有种子/);
        await consent.check();
        assert.ok(await ok.isEnabled());
      }
    }
    await page.goto(origin + '/transmission/web/index.html?lang=zh-CN');
    await page.locator('.tree-title').filter({ hasText: /全部 \(\d+\)/ }).first().click();
    await page.locator('#m_list').getByText('TWC-' + token + '-B').first().waitFor();
    await open();
    await preview(newUrl, oldUrl, 0);
    await preview(oldUrl, newUrl, 2, true);
    await to.fill(newUrl + '?changed');
    assert.equal(await ok.innerText(), '预览匹配');
    await preview(oldUrl, newUrl, 2);
    assert.deepEqual(writes, []);
    await ok.click();
    await status(/成功 2\s+跳过 0\s+失败 0/);
    assert.deepEqual(writes.splice(0).sort(), [...hashes].sort());
    assert.deepEqual(await lists(), expected);
    await page.locator('#replaceTracker-button-cancel').click();
    await open();

    // Simulate a rejected write for B only. The daemon still handles all reads and A's write.
    denied = hashes[1];
    await preview(newUrl, oldUrl, 2);
    await ok.click();
    await status(/成功 1\s+跳过 0\s+失败 1/);
    assert.equal(await tasks.count(), 1);
    assert.match(await tasks.innerText(), /写入失败.*-B/);
    assert.ok(!(await page.locator('.tracker-replace').innerText()).includes(newUrl));
    assert.deepEqual(writes.splice(0).sort(), [...hashes].sort());
    assert.deepEqual(await lists(), [before[0], expected[1]]);

    // A different client edits B after preview. Confirmation must leave that edit intact.
    denied = undefined;
    await preview(newUrl, oldUrl, 1);
    await rpc('torrent-set', { ids: [hashes[1]], trackerList: before[1] });
    await ok.click();
    await status(/成功 0\s+跳过 1\s+失败 0/);
    assert.match(await tasks.innerText(), /列表已变化.*-B/);
    assert.deepEqual(writes, []);
    assert.deepEqual(await lists(), before);

    // Both daemons merge trackers across protocols when host and path match.
    await preview(oldUrl, 'udp://backup.example.invalid:80/announce', 2);
    await ok.click();
    await status(/成功 0\s+跳过 2\s+失败 0/);
    assert.equal(await tasks.filter({ hasText: '合并不同分组' }).count(), 2);
    assert.deepEqual(writes, []);
    assert.deepEqual(await lists(), before);

    // In a shared tier the daemon can change the position of the new URL.
    const peer = 'https://peer.example.invalid/' + token;
    const next = 'https://next.example.invalid/' + token;
    await rpc('torrent-set', { ids: [hashes[1]], trackerList: newUrl + '\n' + peer + '\n' });
    const initial = (await lists())[1];
    await preview(newUrl, next, 1);
    await ok.click();
    await status(/成功 1\s+跳过 0\s+失败 0/);
    const updated = (await lists())[1];
    assert.deepEqual(updated.trimEnd().split('\n').sort(), [peer, next].sort());
    if (updated !== initial.replace(newUrl, next)) assert.match(await tasks.innerText(), /调整了组内顺序/);
    assert.deepEqual(writes.splice(0), [hashes[1]]);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(origin + '/transmission/web/index.mobile.html?lang=zh-CN');
    await page.locator('#torrent-list').getByText('TWC-' + token + '-B').first().waitFor();
    assert.equal(await page.locator('#page-title').innerText(), '全部');
    await page.locator('[data-icon=home]').click();
    await page.locator('#count-all').filter({ hasText: /[1-9]/ }).click();
    await page.locator('#torrent-list').getByText('TWC-' + token + '-B').first().waitFor();
    assert.deepEqual(errors, []);
  });
}

for (const target of fixtures) {
  test('Transmission ' + target.version + ' • folder selection and refresh in ' + browserName, async t => {
    const fixture = isolated(target);
    const rpc = await connect(fixture);
    const origin = 'http://127.0.0.1:' + fixture.port;
    const token = randomUUID();
    const base = fixture.directory + '/' + token;
    const hashes = [];
    const browser = await launch();
    t.after(async () => {
      await browser.close();
      if (hashes.length) await rpc('torrent-remove', { ids: hashes, 'delete-local-data': false });
    });
    const dirs = ['下载', '下载/电影', '下载电影', '下载/电影/片单', '另一个/电影', '书籍 & <新书>'];
    const names = dirs.map((_, i) => 'Folders-' + token + '-' + i);
    for (const [i, dir] of dirs.entries()) {
      const result = await rpc('torrent-add', {
        metainfo: metainfo(names[i]), paused: true, 'download-dir': base + '/' + dir,
      });
      hashes.push(result['torrent-added'].hashString);
    }
    const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', route => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname.endsWith('/rpc') && req.postData()) {
        const { method } = readRequest(JSON.parse(req.postData()));
        if (!['session-get', 'session-stats', 'free-space', 'torrent-get'].includes(method)) {
          errors.push('Unexpected RPC in folder UI: ' + method);
          return route.abort();
        }
      }
      return route.continue();
    });
    await page.addInitScript(hash => {
      const key = 'transmission-web-control.system';
      if (localStorage[key]) return;
      localStorage[key] = JSON.stringify({
        defaultSelectNode: 'folders-5LiL6L2955S15b2x', autoReload: false, pageSize: 50,
        labels: [{ name: '保留标签', color: '#345678' }], labelMaps: { [hash]: [0] },
      });
      localStorage['dictionary.folders'] = '/saved';
    }, hashes[0]);

    const selected = () => page.locator('.tree-node-selected .tree-title');
    const title = name => page.locator('.tree-title').filter({ hasText: new RegExp('^' + name + ' \\(') });
    async function rows(indices) {
      const expected = indices.map(i => names[i]).sort();
      const actual = await page.evaluate(() => system.control.torrentlist.datagrid('getRows').map(r => r.name).sort());
      assert.deepEqual(actual, expected);
    }
    async function expand() {
      await page.waitForFunction(() => window.system?.uiIsInitialized);
      await page.evaluate(() => {
        const tree = system.panel.left;
        tree.tree('expandAll', tree.tree('find', 'folders').target);
      });
    }
    async function counts(node, count) {
      await node.filter({ hasText: '(' + count + ')' }).waitFor();
      assert.equal(await node.locator('.nav-total-size').textContent(), count ? '[' + count + '.00 KB]' : '[0 B]');
    }
    await page.goto(origin + '/transmission/web/index.html?lang=zh-CN');
    await expand();
    assert.match(await selected().textContent(), /^全部/);
    assert.equal(await title('电影').count(), 2);
    await title('电影').filter({ hasText: '(2)' }).click();
    await rows([1, 3]);
    await title('电影').filter({ hasText: '(1)' }).click();
    await rows([4]);
    await counts(title('下载电影'), 1);
    await title('下载电影').click();
    await rows([2]);
    await page.locator('.tree-title').filter({ hasText: /^书籍 & <新书>/ }).click();
    await rows([5]);
    await counts(title('下载'), 3);
    await title('下载').click();
    await rows([0, 1, 3]);
    assert.equal(await page.evaluate(() => system.currentListDir), base + '/下载');

    // Change only the local preference, with periodic refresh disabled.
    async function toggleSubfolders() {
      await page.locator('#toolbar_config').click();
      await page.locator('#system-config-tabs .tabs-title').filter({ hasText: '额外设置' }).click();
      await page.locator('#hide-subfolders + .switchbutton').click();
      await page.locator('#system-config-button-save').click();
      await page.locator('#system-config-button-save').waitFor({ state: 'hidden' });
    }
    await toggleSubfolders();
    await counts(title('下载'), 1);
    await rows([0]);
    await page.reload();
    await expand();
    assert.match(await selected().textContent(), /^全部/);
    await rows([0, 1, 2, 3, 4, 5]);
    await title('下载').click();
    await rows([0]);
    const prefs = await page.evaluate(() => JSON.parse(localStorage['transmission-web-control.system']));
    assert.equal(prefs.pageSize, 50);
    assert.equal(prefs.hideSubfolders, true);
    assert.equal(prefs.labels[0].name, '保留标签');
    assert.deepEqual(prefs.labelMaps[hashes[0]], [0]);
    assert.equal(await page.evaluate(() => localStorage['dictionary.folders']), '/saved');

    // Move only a temporary torrent via a separate RPC client, then refresh the open page.
    await rpc('torrent-set-location', { ids: [hashes[1]], location: base + '/下载', move: false });
    await page.locator('#toolbar_reload').click();
    await counts(title('下载'), 2);
    await rows([0, 1]);
    await counts(title('另一个'), 0);
    await title('另一个').click();
    await rows([]);
    await toggleSubfolders();
    await counts(title('另一个'), 1);
    await rows([4]);
    await title('片单').click();
    await rows([3]);
    await rpc('torrent-remove', { ids: [hashes[3]], 'delete-local-data': false });
    hashes.splice(3, 1);
    await page.locator('#toolbar_reload').click();
    await selected().filter({ hasText: /^全部/ }).waitFor();
    assert.equal(await title('片单').count(), 0);
    assert.equal(await title('电影').count(), 1);
    assert.deepEqual(errors, []);
  });
}
