// Browser-only regression coverage. The route guard serves dist and local
// fixture replies exclusively, including in failure and recovery scenarios.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { workload } from './benchmark-rpc.mjs';
import { launch } from './ui.mjs';

const origin = 'http://127.0.0.1:41234';
const base = origin + '/transmission/web/';
async function fixture(t, count, locale = 'zh-CN') {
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
      if (state.torrents && message.method === 'torrent_get') {
        const table = Array.isArray(message.params.ids)
          ? null
          : JSON.parse(rpc(state.phase, message, true).body).result.torrents;
        const torrents = state.torrents(message.params, table);
        return route.fulfill({ json: { jsonrpc: '2.0', id: message.id, result: { torrents } } });
      }
      if (state.files && message.method === 'torrent_get' && message.params.fields.includes('file_stats')) {
        const [hash_string] = message.params.ids;
        const row = {
          hash_string,
          name: 'Files',
          file_stats: [{ wanted: true, priority: 0, bytes_completed: state.files.bytes }],
        };
        if (message.params.fields.includes('files')) {
          row.files = [{ name: 'one.bin', length: 1024 }];
          row.metadata_percent_complete = 1;
        } else {
          state.files.reads++;
          assert.deepEqual(message.params.fields, ['hash_string', 'name', 'file_stats']);
        }
        return route.fulfill({ json: { jsonrpc: '2.0', id: message.id, result: { torrents: [row] } } });
      }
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
      if (state.files && message.method === 'torrent_get' && state.phase === 'changed') {
        const reply = JSON.parse(body);
        const [fields, row] = reply.result.torrents;
        row[fields.indexOf('left_until_done')] -= 256;
        body = JSON.stringify(reply);
      }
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
      if (ms === 5000) {
        window.pollDetails = fn;
        return 124;
      }
      if (ms !== 2000) return set(fn, ms, ...args);
      window.poll = fn;
      return 123;
    };
  });
  const rows = page.locator('.task');
  const open = async () => {
    state.phase = 'initial';
    await page.goto(base + 'modern.html');
  };
  return { page, rows, state, open };
}

// Tests for ordering, paging and bulk actions exercise the whole library.
async function demo(t, count, locale) {
  const { page, rows, state, open } = await fixture(t, count, locale);
  const load = async () => {
    await open();
    await rows.first().waitFor();
    if (page.viewportSize().width <= 960) await page.locator('.nav-toggle').click();
    await page.locator('.sidebar nav>button').first().click();
  };
  await load();
  return { page, rows, state, load };
}

test('opening uses the first complete list, including stalled downloads, exactly once per visit', async (t) => {
  const { page, rows, state, open } = await fixture(t, 100);
  const title = page.locator('h1');
  const current = page.locator('nav>button[aria-current=true]');
  const refresh = async () => {
    await page.getByRole('button', { name: '刷新任务' }).click();
    await page.locator('[aria-label="刷新任务"]:enabled').waitFor();
  };
  let downloading = true;
  let empty = false;
  state.torrents = (_, [keys, seed, waiting, paused, stalled]) => {
    if (empty) return [keys];
    for (const [row, status] of [[seed, 6], [waiting, 3], [paused, 0], [stalled, downloading ? 4 : 2]]) {
      row[keys.indexOf('status')] = status;
      row[keys.indexOf('rate_download')] = 0;
    }
    seed[keys.indexOf('rate_upload')] = 512;
    return [keys, seed, waiting, paused, stalled];
  };
  await open();
  await rows.first().waitFor();
  assert.equal(await title.innerText(), '下载中');
  assert.match(await current.innerText(), /下载中\s*1/);
  assert.deepEqual(await rows.locator('.status-pill').allInnerTexts(), ['下载中']);
  assert.equal(await rows.locator('.down-cell').innerText(), '—');
  await page.locator('nav>button').first().click();
  await refresh();
  assert.equal(await title.innerText(), '全部任务');
  assert.equal(await rows.count(), 4);
  await page.locator('nav>button').filter({ hasText: '已暂停' }).click();
  await refresh();
  assert.equal(await title.innerText(), '已暂停');
  downloading = false;
  await open();
  await rows.first().waitFor();
  assert.equal(await title.innerText(), '全部任务');
  assert.equal(await rows.count(), 4);
  downloading = true;
  await refresh();
  assert.equal(await title.innerText(), '全部任务');
  await page.setViewportSize({ width: 390, height: 844 });
  await open();
  await rows.first().waitFor();
  assert.equal(await title.innerText(), '下载中');
  downloading = false;
  await refresh();
  assert.equal(await title.innerText(), '下载中');
  assert.equal(await rows.count(), 0);
  empty = true;
  await open();
  await page.locator('.connection').waitFor({ state: 'hidden' });
  assert.equal(await title.innerText(), '全部任务');
  empty = false;
  downloading = true;
  await refresh();
  assert.equal(await title.innerText(), '全部任务');
  assert.equal(await rows.count(), 4);
});

test('a failed read defers the default and an explicit choice during connection always wins', async (t) => {
  const { page, rows, state, open } = await fixture(t, 100);
  for (const choice of ['auto', 'all', 'paused', 'search']) {
    state.offline = true;
    await open();
    const retry = page.getByRole('button', { name: '重试' });
    await retry.waitFor();
    assert.equal(await page.locator('h1').innerText(), '任务列表');
    assert.equal(await page.locator('nav>button[aria-current=true], .count, .list .empty').count(), 0);
    if (choice === 'all') await page.locator('nav>button').first().click();
    if (choice === 'paused') await page.locator('nav>button').filter({ hasText: '已暂停' }).click();
    if (choice === 'search') await page.getByLabel('搜索任务', { exact: true }).fill('00005');
    state.offline = false;
    await retry.click();
    await rows.first().waitFor();
    const expected = { auto: '下载中', all: '全部任务', paused: '已暂停', search: '全部任务' };
    assert.equal(await page.locator('h1').innerText(), expected[choice]);
    if (choice === 'search') assert.match(await rows.innerText(), /00005/);
  }
});

test('warnings preserve transfer states, filter separately, and clear on a successful tracker recheck', async (t) => {
  const { page, rows, state, load } = await demo(t, 100);
  const sensitive = 'https://user:never-render@private.invalid/secret-path/announce?passkey=never-render';
  const failed = {
    host: 'private.invalid',
    announce_state: 1,
    has_announced: true,
    last_announce_succeeded: false,
    last_announce_result: 'Could not connect to tracker ' + sensitive,
  };
  let recovered;
  const checked = [];
  state.torrents = ({ ids, fields }, table) => {
    if (Array.isArray(ids)) {
      assert.deepEqual(fields, ['id', 'hash_string', 'tracker_stats']);
      checked.push(...ids);
      return [recovered];
    }
    if (ids === 'recently_active') return table;
    const [keys, one, two, three, four, five, six, seven, eight, nine] = table;
    const stats = keys.indexOf('tracker_stats');
    recovered = { id: 1, hash_string: one[keys.indexOf('hash_string')], tracker_stats: one[stats] };
    one[stats] = [failed, failed];
    two[stats][0] = failed; // one tracker still works
    three[stats] = [{ ...failed, has_announced: false, last_announce_result: '' }];
    four[stats] = [];
    five[stats] = [{ ...failed, announce_state: 0 }];
    for (const [row, error, message] of [
      [six, 1, 'Tracker timed out ' + sensitive],
      [seven, 2, sensitive],
      [eight, 3, 'Permission denied /never-render'],
      [nine, 1, '<img onerror=never-render>'],
    ]) {
      row[keys.indexOf('error')] = error;
      row[keys.indexOf('error_string')] = message;
    }
    return table;
  };
  await load();
  const first = rows.first();
  assert.equal(await first.locator('.status-pill').innerText(), '下载中');
  assert.match(await first.locator('.name-cell button').getAttribute('title'), /Tracker 警告.*无法连接到 Tracker/);
  assert.deepEqual(await page.locator('.task.warning .warning-reason').allInnerTexts(), [
    '无法连接到 Tracker',
    'Tracker 响应超时',
    'Tracker 警告',
  ]);
  assert.deepEqual(await page.locator('.task.error .warning-reason').allInnerTexts(), [
    'Tracker 错误',
    '文件访问权限不足',
  ]);
  assert.doesNotMatch(await page.content(), /never-render|secret-path/);
  const nav = (label) => page.locator('.sidebar nav>button').filter({ hasText: label });
  assert.equal(await nav('有警告').locator('small').innerText(), '3');
  assert.equal(await nav('有错误').locator('small').innerText(), '2');
  await nav('下载中').click();
  assert.equal(await rows.count(), 5);
  await nav('有警告').click();
  assert.equal(await rows.count(), 3);
  await first.getByRole('checkbox').check();
  await first.locator('.name-cell button').click();
  await page.locator('.task-notice.warning').waitFor();
  state.phase = 'changed';
  await page.evaluate(() => window.poll());
  await page.locator('.task-notice').waitFor({ state: 'detached' });
  assert.deepEqual(checked, [1]);
  assert.equal(await rows.count(), 2);
  assert.equal(await page.locator('.selection').count(), 0);
  await page.getByLabel('关闭详情').click();
  await nav('全部任务').click();
  await first.locator('.file-icon').waitFor();
  assert.equal(await first.locator('.warning-reason').count(), 0);
  await page.getByLabel('筛选', { exact: true }).click();
  await page.getByLabel('筛选状态').selectOption('warning');
  assert.equal(await rows.count(), 2);
  assert.equal(await page.locator('h1').innerText(), '有警告');
  assert.equal(await first.locator('.status-pill').innerText(), '做种中');
});

test('Active counts actual traffic once, follows speed changes, and leaves idle seeds pausable', async (t) => {
  const { page, rows, state, load } = await demo(t, 100);
  state.torrents = ({ ids }, table) => {
    const [keys, ...data] = table;
    for (const row of data) {
      const id = row[keys.indexOf('id')];
      row[keys.indexOf('rate_download')] = id === 21 || (id === 1 && !ids) ? 1024 : 0;
      row[keys.indexOf('rate_upload')] = id === 2 || id === 21 ? 1024 : 0;
    }
    return table;
  };
  await load();
  const nav = (label) => page.locator('.sidebar nav>button').filter({ hasText: label });
  const active = nav('活动中');
  assert.equal(await active.locator('small').innerText(), '3');
  await active.click();
  assert.deepEqual(await rows.locator('.status-pill').allInnerTexts(), ['下载中', '做种中', '下载中']);
  await rows.first().getByRole('checkbox').check();
  state.phase = 'changed';
  await page.evaluate(() => window.poll());
  await page.locator('.selection').waitFor({ state: 'detached' });
  assert.equal(await active.locator('small').innerText(), '2');
  assert.equal(await rows.count(), 2);
  await nav('做种中').click();
  await rows.nth(1).getByRole('checkbox').check();
  assert.ok(await page.getByRole('button', { name: '暂停', exact: true }).isEnabled());
  await page.getByLabel('筛选', { exact: true }).click();
  await page.getByRole('button', { name: '正在传输' }).click();
  assert.equal(await rows.count(), 1);
  assert.match(await rows.first().innerText(), /00002/);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByLabel('切换侧栏').click();
  await active.click();
  assert.equal(await rows.count(), 2);
  assert.equal(await page.locator('h1').innerText(), '活动中');
});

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

test('two-key sorting works across pages, follows updates and preserves selection and issue priority', async (t) => {
  const { page, rows, load, state } = await demo(t, 100);
  state.torrents = ({ ids }, table) => {
    const [keys, ...data] = table;
    if (!ids) {
      data[5][keys.indexOf('error')] = 1;
      data[7][keys.indexOf('error')] = 3;
    } else data[0][keys.indexOf('peers_connected')] = 99;
    return table;
  };
  await load();
  const click = (name) => page.getByRole('button', { name, exact: true }).click();
  const menu = page.locator('.sort-menu');
  const sort = (label, value) => menu.getByRole('combobox', { name: label }).selectOption(value);
  const first = async (id) =>
    assert.match(await rows.first().innerText(), new RegExp(String(id).padStart(5, '0')));
  await page.getByLabel('每页任务数').selectOption('10');
  await click('下一页');
  await first(11);
  await rows.first().getByRole('checkbox').check();
  await click('排序');
  await sort('优先按', 'peers');
  await sort('再按', 'queue');
  await click('再按 · 升序');
  await first(81);
  assert.match(await rows.first().locator('.sort-value').innerText(), /已连接节点.*2/);
  assert.equal(await page.locator('.page[aria-current]').innerText(), '1');
  assert.match(await page.locator('.selection').innerText(), /1/);
  await menu.getByLabel('警告和错误置顶').check();
  await first(8);
  assert.equal(await rows.nth(1).locator('.warning-reason').innerText(), 'Tracker 警告');
  await click('完成');
  await load();
  await first(8);
  await click('排序');
  await menu.getByLabel('警告和错误置顶').uncheck();
  await click('完成');
  await first(81);
  state.phase = 'changed';
  await page.evaluate(() => window.poll());
  await rows
    .first()
    .getByText(/已连接节点.*99/)
    .waitFor();
  await first(1);
  await click('排序');
  await click('恢复默认排序');
  await click('完成');
  assert.equal(await page.locator('.sort-value').count(), 0);
  await click('下一页');
  await first(11);
});

test('extra columns reuse the saved layout, sync with the sort menu and collapse on phones', async (t) => {
  const { page, rows, load } = await demo(t, 100);
  await page.evaluate(() => {
    const key = 'twc.modern./transmission/web/.';
    localStorage.setItem(
      key + 'order',
      JSON.stringify(['size', 'name', 'done', 'status', 'down', 'up', 'sent', 'eta']),
    );
    localStorage.setItem(
      key + 'sort',
      JSON.stringify({ primary: { key: 'unknown', descending: true }, pinIssues: false }),
    );
  });
  await load();
  const click = (name) => page.getByRole('button', { name, exact: true }).click();
  const head = page.locator('.table-head');
  assert.equal(await head.locator('.size-cell').evaluate((el) => el.style.order), '0');
  await click('列设置');
  for (const key of [
    'added',
    'completed',
    'activity',
    'seeders',
    'leechers',
    'queue',
    'uploaded',
    'downloaded',
    'directory',
  ]) {
    await page.locator('.column-menu .' + key + '-toggle input').check();
  }
  await page.keyboard.press('Escape');
  const row = rows.first();
  assert.equal(await row.locator('.completed-cell').innerText(), '—');
  assert.equal(await row.locator('.seeders-cell').innerText(), '64');
  assert.equal(await row.locator('.leechers-cell').innerText(), '2');
  assert.equal(await row.locator('.queue-cell').innerText(), '1');
  assert.equal(await row.locator('.directory-cell').innerText(), '/bench/volume-1/set-1');
  await head.locator('.added-cell button').click();
  assert.equal(await head.locator('.added-cell').getAttribute('aria-sort'), 'ascending');
  assert.match(await row.innerText(), /00100/);
  await load();
  assert.equal(await head.locator('.extra-cell').count(), 9);
  await page.setViewportSize({ width: 320, height: 690 });
  await row.locator('.sort-value').waitFor();
  assert.equal(await head.locator('.extra-cell').count(), 0);
  assert.match(await row.locator('.sort-value').innerText(), /添加时间.*2023-/);
  await click('排序');
  assert.equal(await page.getByRole('combobox', { name: '优先按' }).inputValue(), 'added');
  await click('优先按 · 升序');
  await click('完成');
  assert.match(await row.innerText(), /00001/);
  assert.ok(await page.locator('.list').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  await page.setViewportSize({ width: 1440, height: 900 });
  await head.locator('.added-cell').waitFor();
  assert.equal(await head.locator('.added-cell').getAttribute('aria-sort'), 'descending');
  await click('列设置');
  await click('恢复默认列');
  assert.equal(await head.locator('.extra-cell').count(), 0);
  assert.equal(await head.locator('.size-cell').evaluate((el) => el.style.order), '1');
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
  for (const width of [320, 360, 390, 760, 768, 962, 1024, 1101, 1151, 1280, 1440]) {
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
  // The sidebar comes back at 1600px and the drawer shares the remaining width.
  for (const width of [1101, 1281, 1440, 1600, 1740, 1900, 2048]) {
    await page.setViewportSize({ width, height: 810 });
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    assert.deepEqual(
      await page
        .locator('.list,.toolbar,.inspector,.detail-body')
        .evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.className)),
      [],
      String(width),
    );
  }
  await click('Close details');
  await page.setViewportSize({ width: 320, height: 620 });
  await page.getByLabel('Page size').selectOption('10');
  await click('Next');
  assert.match(await page.locator('.page[aria-current]').innerText(), /^2\s*\/\s*1000$/);
  assert.ok(await page.locator('.list-footer').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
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

test('progress-only updates leave the file draft intact and skip inactive polls', async (t) => {
  const { page, rows, state } = await demo(t, 100);
  state.files = { bytes: 256, reads: 0 };
  await rows.first().locator('.name-cell button').click();
  await page.getByRole('tab', { name: '文件' }).click();
  const file = page.locator('.file-row').filter({ hasText: 'one.bin' });
  await file.getByText(/25%/).waitFor();
  await file.getByRole('combobox').selectOption('1');
  await page.evaluate(() => window.pollDetails());
  state.phase = 'changed';
  state.files.bytes = 512;
  await page.evaluate(() => window.poll());
  await page.waitForFunction(() => !document.querySelector('[aria-label="刷新任务"]').disabled);
  await page.evaluate(() => window.pollDetails());
  await file.getByText(/50%/).waitFor();
  await page.evaluate(() => window.pollDetails());
  assert.equal(await file.getByRole('combobox').inputValue(), '1');
  assert.ok(await page.getByRole('button', { name: '保存文件设置' }).isEnabled());
  assert.equal(state.files.reads, 1);
});

test('the live UI opens with storage disabled and leaves the classic escape link usable', async (t) => {
  const { page, load } = await demo(t, 100);
  await page.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Disabled', 'SecurityError');
      },
    }),
  );
  await load();
  await page.getByRole('button', { name: '切换深色模式' }).click();
  assert.ok(await page.locator('.app.dark .task').first().isVisible());
  assert.equal(await page.locator('a.classic').getAttribute('href'), 'index.html');
});
