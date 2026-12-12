import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { connect, fixtures, metainfo } from './lab.mjs';

for (const fixture of fixtures) {
  test('Transmission ' + fixture.version + ' • Tracker replacement in Chrome', async t => {
    const rpc = await connect(fixture);
    const origin = 'http://127.0.0.1:' + fixture.port;
    const token = randomUUID();
    const oldUrl = 'https://old.example.invalid/' + token + '/announce';
    const newUrl = 'https://new.example.invalid/' + token + '/announce';
    const hashes = [];
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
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
        const body = JSON.parse(request.postData());
        if (body.method === 'torrent-set') {
          const ids = body.arguments.ids;
          if (ids?.length !== 1 || !hashes.includes(ids[0])) {
            errors.push('Unexpected write outside the test pair');
            return route.abort();
          }
          writes.push(ids[0]);
          if (ids[0] === denied) return route.fulfill({ json: { result: 'denied ' + newUrl } });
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
    await page.locator('#count-all').filter({ hasText: /[1-9]/ }).click();
    await page.locator('#torrent-list').getByText('TWC-' + token + '-B').first().waitFor();
    assert.deepEqual(errors, []);
  });
}
