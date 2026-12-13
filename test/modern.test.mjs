// Browser-only regression coverage. The route guard serves dist and local
// fixture replies exclusively, including in failure and recovery scenarios.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { workload } from './benchmark-rpc.mjs';
import { launch } from './ui.mjs';

const origin = 'http://127.0.0.1:41234';
const base = origin + '/transmission/web/';
async function demo(t, count, locale = 'zh-CN') {
  const browser = await launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale });
  page.setDefaultTimeout(6000);
  const errors = [];
  t.after(async () => {
    await browser.close();
    assert.deepEqual(errors, []);
  });
  page.on('pageerror', (e) => errors.push(e.message));
  const state = { phase: 'initial', offline: false };
  const rpc = workload(count);
  await page.route('**/*', async (route) => {
    try {
      const request = route.request();
      const url = new URL(request.url());
      assert.equal(url.origin, origin);
      if (url.pathname.startsWith('/transmission/web/')) {
        const asset = url.pathname.slice('/transmission/web/'.length);
        if (!['modern.html'].includes(asset) && !/^tr-web-control\/[a-zA-Z0-9./_-]+\.js$/.test(asset))
          return route.abort();
        return route.fulfill({
          body: readFileSync('dist/' + asset),
          contentType: asset.endsWith('.js') ? 'application/javascript' : 'text/html',
        });
      }
      assert.equal(url.pathname, '/transmission/rpc');
      if (state.offline) return route.abort();
      if (!request.postData())
        return route.fulfill({
          status: 409,
          headers: { 'X-Transmission-Session-Id': 'bench', 'X-Transmission-Rpc-Version': '6.0.1' },
        });
      const message = request.postDataJSON();
      if (state.replace && message.method === 'torrent_get' && Array.isArray(message.params.ids)) {
        assert.deepEqual(message.params.ids, [1]);
        return route.fulfill({
          json: {
            jsonrpc: '2.0',
            id: message.id,
            result: { torrents: [{ id: 1, hash_string: 'a'.repeat(40), tracker_stats: [] }] },
          },
        });
      }
      let { body } = rpc(state.phase, message, true);
      if (state.replace && message.method === 'torrent_get') {
        const reply = JSON.parse(body);
        const [fields, row] = reply.result.torrents;
        row[fields.indexOf('hash_string')] = 'a'.repeat(40);
        body = JSON.stringify(reply);
      }
      return route.fulfill({ body, contentType: 'application/json' });
    } catch (error) {
      errors.push(error.message);
      return route.abort();
    }
  });
  await page.addInitScript(() => {
    const set = window.setInterval;
    window.setInterval = (fn, ms, ...args) => {
      if (ms !== 2000) return set(fn, ms, ...args);
      window.poll = fn;
      return 123;
    };
  });
  const rows = page.locator('.task');
  const load = async () => {
    state.phase = 'initial';
    await page.goto(base + 'modern.html');
    await rows.first().waitFor();
  };
  await load();
  return { page, rows, state, load };
}

test('10k tasks keep selection and scroll on deltas, drop reused IDs, filter by all dimensions', async (t) => {
  const { page, rows, state } = await demo(t, 10000);
  const list = page.locator('.list');
  assert.ok((await rows.count()) < 50);
  await rows.first().locator('input').check();
  const scroll = async (fraction) =>
    list.evaluate((el, f) => (el.scrollTop = f * (el.scrollHeight - el.clientHeight)), fraction);
  await scroll(1);
  await page.getByText(/样本 10000/).waitFor();
  const before = await list.evaluate((el) => el.scrollTop);
  state.phase = 'changed';
  await page.evaluate(() => window.poll());
  await page.waitForFunction(() => !document.querySelector('[aria-label="刷新任务"]').disabled);
  assert.equal(await list.evaluate((el) => el.scrollTop), before);
  await scroll(0);
  await page.locator('.task.checked .down-cell').getByText('1 MB/s').waitFor();
  state.replace = true;
  await page.evaluate(() => window.poll());
  await page.locator('.selection').waitFor({ state: 'detached' });
  await page.getByLabel('筛选', { exact: true }).click();
  for (const [key, value] of [
    ['状态', 'downloading'],
    ['标签', 'label-1'],
    ['Tracker', 'site-6.invalid'],
    ['下载目录', '/bench/volume-1/set-1'],
  ]) {
    await page.getByLabel('筛选' + key).selectOption(value);
  }
  assert.equal(await page.locator('.count').textContent(), '83');
  await page.keyboard.press('Escape');
  await page.getByLabel('全选筛选结果').check();
  assert.match(await page.locator('.selection').innerText(), /83/);
  for (const width of [320, 375, 390, 760, 768, 962, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const overflow = await page
      .locator('main,.top,.toolbar,.list,.list-footer')
      .evaluateAll((els) =>
        els
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => [el.className, el.scrollWidth - el.clientWidth]),
      );
    assert.deepEqual(overflow, [], String(width));
  }
});

test('column size, order, visibility and density survive reload and can be restored', async (t) => {
  const { page, load } = await demo(t, 100);
  const size = page.locator('.table-head .size-cell');
  const width = () => size.evaluate((el) => el.offsetWidth);
  const initial = await width();
  const grip = await size.locator('.grip').boundingBox();
  await page.mouse.move(grip.x + 4, grip.y + 10);
  await page.mouse.down();
  await page.mouse.move(grip.x + 74, grip.y + 10, { steps: 4 });
  await page.mouse.up();
  const resized = await width();
  assert.ok(resized >= initial + 69);
  await size.locator('button').dragTo(page.locator('.table-head .status-cell'));
  const order = () => size.evaluate((el) => el.style.order);
  assert.equal(await order(), '3');
  const toggle = () => page.getByLabel('列设置').click();
  await toggle();
  await page.locator('.eta-toggle input').uncheck();
  await page.keyboard.press('Escape');
  await page.getByLabel('偏好设置').click();
  await page.getByLabel('紧凑列表').check();
  await page.getByText('完成', { exact: true }).click();
  await load();
  assert.equal(await width(), resized);
  assert.equal(await order(), '3');
  assert.equal(await page.locator('.eta-cell').count(), 0);
  assert.equal(
    await page
      .locator('.task')
      .first()
      .evaluate((el) => el.offsetHeight),
    39,
  );
  await toggle();
  await page.getByText('恢复默认列').click();
  assert.equal(await width(), initial);
  assert.equal(await order(), '1');
  assert.ok((await page.locator('.eta-cell').count()) > 1);
});

test('localized controls, display preferences, and compact screens survive navigation', async (t) => {
  const { page, load, rows } = await demo(t, 10000, 'zh-HK');
  const click = (name) => page.getByRole('button', { name, exact: true }).click();
  const dialog = page.locator('dialog[open]');
  const language = () => page.locator('html').getAttribute('lang');
  assert.equal(await language(), 'zh-TW');
  await click('偏好設定');
  await dialog.getByLabel('介面語言').selectOption('en');
  await dialog.getByLabel('Dark mode').check();
  await dialog.getByLabel('Compact list').check();
  await dialog.getByLabel('Show transfer chart').uncheck();
  await click('Done');
  await load();
  assert.equal(await language(), 'en');
  assert.ok(await page.locator('.app.dark .list.dense').isVisible());
  assert.equal(await page.locator('.traffic').count(), 0);
  await page.getByLabel('Select all matches').check();
  assert.match(await page.locator('.selection').textContent(), /10000 selected/);
  for (const width of [320, 360, 390, 760, 768, 962, 1024, 1101, 1280, 1440]) {
    await page.setViewportSize({ width, height: 700 });
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    const overflow = await page
      .locator('main,.top,.toolbar,.list,.list-footer')
      .evaluateAll((els) =>
        els
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => [el.className, el.scrollWidth - el.clientWidth]),
      );
    assert.deepEqual(overflow, [], String(width));
  }
  await page.setViewportSize({ width: 320, height: 620 });
  await rows.first().locator('.name-cell button').click();
  await page.getByRole('tab', { name: 'Overview' }).waitFor();
  await click('Close details');
  await click('Preferences');
  await dialog.getByLabel('Language').selectOption('zh-CN');
  await click('完成');
  await load();
  assert.equal(await language(), 'zh-CN');
  assert.ok(await page.getByRole('button', { name: '添加任务' }).isVisible());
});

test('unsupported browser languages default to English', async (t) => {
  const { page } = await demo(t, 100, 'de-DE');
  assert.equal(await page.locator('html').getAttribute('lang'), 'en');
  assert.equal(await page.locator('h1').innerText(), 'All torrents');
});
