import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { isolated } from './isolated.mjs';
import { fixtures, metainfo } from './lab.mjs';
import { setup } from './ui.mjs';

async function openRedirected(page, base, entry) {
  // The directory entry calls location.replace() before its own load event.
  await page.goto(base, { waitUntil: 'commit' });
  await page.waitForURL(base + entry);
}

for (const target of fixtures) {
  test(target.version + ' | both interfaces start with live downloads or the entire library', async (t) => {
    const fixture = isolated(target);
    const { page, add, rpc, hashes, read } = await setup(t, fixture);
    const base = 'http://127.0.0.1:' + fixture.port + '/transmission/web/';
    const first = await add();
    const second = await add();
    const grid = page.locator('#m_list .datagrid-view2 tr.datagrid-row');
    await page.goto(base);
    await grid.nth(1).waitFor();
    assert.match(await page.locator('.tree-node-selected').innerText(), /^全部/);
    await page.locator('#switch-modern').click();
    await page.locator('.task.paused').filter({ hasText: first }).getByRole('checkbox').check();
    assert.equal(await page.locator('h1').innerText(), '全部任务');
    await page.getByRole('button', { name: '开始', exact: true }).click();
    await page.locator('.task.downloading').waitFor();
    assert.equal(await page.locator('.task').count(), 2);
    await openRedirected(page, base, 'modern.html');
    await page.locator('.task.downloading').waitFor();
    assert.equal(await page.locator('h1').innerText(), '下载中');
    assert.equal(await page.locator('.task').count(), 1);
    await page.locator('.classic').click();
    await grid.first().waitFor();
    assert.match(await page.locator('.tree-node-selected').innerText(), /^下载中/);
    assert.equal(await grid.count(), 1);
    assert.match(await grid.innerText(), new RegExp(first));
    await page.locator('.tree-title').filter({ hasText: /^全部 \(/ }).click();
    await page.locator('#toolbar_reload').click();
    await page.waitForFunction(() => !system.reloading);
    await grid.filter({ hasText: second }).waitFor();
    await page.goto(base + 'index.mobile.html');
    const list = page.locator('#torrent-list li[torrentid]');
    await list.first().waitFor();
    assert.equal(await page.locator('#page-title').innerText(), '下载中');
    assert.equal(await list.count(), 1);
    await rpc('torrent-stop', { ids: hashes });
    // Acknowledging torrent-stop can precede the daemon's actual state change.
    for (let i = 0; i < 50 && (await read()).some((row) => row.status !== 0); ++i) await delay(100);
    assert.ok((await read()).every((row) => row.status === 0));
    await page.evaluate(() => system.reloadData());
    assert.equal(await page.locator('#torrent-list').innerText(), '种子列表 (0)');
    assert.equal(await page.locator('#page-title').innerText(), '下载中');
    await page.reload();
    await list.nth(1).waitFor();
    assert.equal(await page.locator('#page-title').innerText(), '全部');
  });

  test(target.version + ' | a real failed announce warns even with torrent error zero', async (t) => {
    const fixture = isolated(target);
    const { page, add, rpc, hashes } = await setup(t, fixture);
    // No service listens here inside either disposable daemon's network namespace.
    const announce = 'http://127.0.0.1:65534/announce?passkey=never-render';
    await add({ announce });
    await rpc('torrent-set', { ids: hashes, trackerList: announce + '\n' });
    await page.goto('http://127.0.0.1:' + fixture.port + '/transmission/web/modern.html');
    const task = page.locator('.task');
    await page.locator('.task.paused').waitFor();
    assert.equal(await task.locator('.warning-icon').count(), 0);
    await task.getByRole('checkbox').check();
    await page.getByRole('button', { name: '开始', exact: true }).click();
    await task.locator('.warning-icon').waitFor();
    const [row] = (await rpc('torrent-get', { ids: hashes, fields: ['error', 'trackerStats'] })).torrents;
    assert.equal(row.error, 0);
    assert.equal(row.trackerStats[0].lastAnnounceResult, 'Could not connect to tracker');
    assert.equal(await task.locator('.status-pill').innerText(), '下载中');
    assert.equal(await task.locator('.warning-reason').innerText(), '无法连接到 Tracker');
    await task.locator('.name-cell button').click();
    assert.match(await page.locator('.task-notice').innerText(), /Tracker 警告.*无法连接到 Tracker/);
    assert.doesNotMatch(await page.content(), /never-render/);
    await rpc('torrent-stop', { ids: hashes });
    await page.locator('.task.paused').waitFor();
    assert.equal(await page.locator('.warning-reason,.task-notice').count(), 0);
  });

  test(target.version + ' | switch between UIs, edit real tasks, handle a disconnect', async (t) => {
    const fixture = isolated(target);
    const { page, rpc, hashes, add, state, read } = await setup(t, fixture);
    const base = 'http://127.0.0.1:' + fixture.port + '/transmission/web/';
    const name = await add();
    const dialog = page.locator('dialog');
    const submit = () => dialog.locator('[type=submit]').click();
    const click = (text) => page.getByRole('button', { name: text, exact: true }).click();
    const rows = page.locator('.task');
    const actual = [];
    let uploaded = false;
    const source = metainfo('Alpha-upload');
    state.intercept = (method, args, wire) => {
      actual.push(wire.method);
      if (method === 'torrent-add' && args.metainfo === source && args.paused && !uploaded) {
        uploaded = true;
        return false;
      }
      if (
        ['torrent-remove', 'torrent-verify'].includes(method) &&
        args.ids?.length === 1 &&
        args.ids[0] === hashes[0] &&
        (method === 'torrent-verify' || args['delete-local-data'] === false)
      )
        return false;
    };
    await page.goto(base);
    await page.locator('#switch-modern').click();
    await rows.first().waitFor();
    assert.match(page.url(), /modern\.html$/);
    assert.ok(actual.includes(target.rpc >= 19 ? 'torrent_get' : 'torrent-get'));
    assert.match(await rows.innerText(), new RegExp(name));
    assert.equal(await rows.locator('.size-cell').innerText(), '1 KB');
    await openRedirected(page, base, 'modern.html');
    await rows.first().waitFor();
    await page.locator('.classic').click();
    // The static switch is visible before the classic page finishes loading.
    await page.locator('#m_list .datagrid-view2 tr.datagrid-row').filter({ hasText: name }).waitFor();
    await page.goto(base);
    await page.locator('#switch-modern').click();
    await rows.getByRole('checkbox').check();
    await click('开始');
    await page.locator('.task.checked:not(.paused)').waitFor();
    await click('暂停');
    await page.locator('.task.checked.paused').waitFor();
    await rows.click({ button: 'right' });
    await page.locator('.row-menu').getByText('限速').click();
    await dialog.getByLabel('上传限速').selectOption('set');
    await dialog.locator('[type=number]').fill('137');
    await submit();
    await dialog.waitFor({ state: 'hidden' });
    const [current] = await read();
    assert.equal(current.uploadLimit, 137);
    assert.equal(current.uploadLimited, true);
    await click('新建标签');
    await dialog.locator('input').fill('Alpha');
    await submit();
    await click('设置标签');
    await dialog.locator('select').selectOption('Alpha');
    await submit();
    await dialog.waitFor({ state: 'hidden' });
    const result = await rpc('torrent-get', { ids: hashes, fields: ['labels'] });
    assert.deepEqual(result.torrents[0].labels, ['Alpha']);
    await click('校验');
    await submit();
    await dialog.waitFor({ state: 'hidden' });
    assert.ok(state.calls.includes('torrent-verify'));
    await click('添加任务');
    await dialog.locator('input[type=file]').setInputFiles({
      name: 'alpha.torrent',
      mimeType: 'application/x-bittorrent',
      buffer: Buffer.from(source, 'base64'),
    });
    await dialog.locator('input[type=checkbox]').uncheck();
    await submit();
    await rows.filter({ hasText: 'Alpha-upload' }).waitFor();
    const added = await rpc('torrent-get', { fields: ['name', 'hashString', 'status'] });
    const item = added.torrents.find((row) => row.name === 'Alpha-upload');
    hashes.push(item.hashString);
    // 4.0.5 can briefly verify a new torrent before entering the paused state.
    await rows.filter({ hasText: 'Alpha-upload' }).getByText('已暂停').waitFor();
    assert.equal((await read()).find((row) => row.hashString === item.hashString).status, 0);
    // Keep a background poll from recovering the connection before Retry is clicked.
    await click('偏好设置');
    await dialog.getByLabel('自动刷新任务（每 2 秒）').uncheck();
    await click('完成');
    const intercept = state.intercept;
    state.intercept = (method) => (method === 'session-get' ? 'offline' : undefined);
    await click('刷新任务');
    await page.locator('.connection').waitFor();
    assert.equal(await rows.count(), 2);
    assert.equal(await page.getByLabel('移除', { exact: true }).isDisabled(), true);
    state.intercept = intercept;
    await click('重试');
    await page.locator('.connection').waitFor({ state: 'hidden' });
    await click('移除');
    await submit();
    await rows.filter({ hasText: name }).waitFor({ state: 'detached' });
    assert.deepEqual(
      (await read()).map((row) => row.name),
      ['Alpha-upload'],
    );
  });
}

test('switching during a locale request works and a missing locale still falls back to English', async (t) => {
  const { page, add, open } = await setup(t, isolated(fixtures[0]));
  const name = await add();
  const locale = '**/easyui-lang-zh_CN.js*';
  const gate = Promise.withResolvers();
  await page.route(locale, async (route) => {
    await gate.promise;
    await route.continue();
  }, { times: 1 });
  try {
    await Promise.all([page.waitForRequest(locale), open()]);
    await page.locator('#switch-modern').click();
    await page.locator('.task').filter({ hasText: name }).waitFor();
  } finally {
    gate.resolve();
  }

  await page.route(locale, (route) => route.fulfill({ status: 404, body: '' }), { times: 1 });
  const [fallback] = await Promise.all([page.waitForResponse('**/easyui-lang-en.js*'), open()]);
  assert.equal(fallback.status(), 200);
  await page.locator('#m_list .datagrid-view2 tr.datagrid-row').filter({ hasText: name }).waitFor();
  assert.equal(await page.evaluate(() => $.fn.pagination.defaults.beforePageText), 'Page');
});

test('mobile remembers the chosen UI even when the modern page loads slowly', async (t) => {
  const fixture = isolated(fixtures[1]);
  const { open, page, add } = await setup(t, fixture, true);
  const base = 'http://127.0.0.1:' + fixture.port + '/transmission/web/';
  const saved = () => page.evaluate(() => localStorage.getItem('twc.ui./transmission/web/'));
  await add();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1',
    });
  });
  await open();
  await page.locator('#torrent-list li[torrentid]').waitFor();
  assert.equal(await saved(), 'classic');
  await page.locator('a[href="#navPanel"]').first().click();
  await page.locator('#switch-modern').click();
  await page.locator('.task').waitFor();
  assert.equal(await saved(), 'modern');
  assert.equal(await page.locator('.classic').getAttribute('href'), 'index.mobile.html');
  const automatic = [];
  const intercept = async (route) => {
    const url = new URL(route.request().url());
    if (route.request().isNavigationRequest()) {
      automatic.push(url.pathname);
      if (url.pathname.endsWith('/modern.html')) await delay(500);
    }
    return route.fallback();
  };
  await page.route('**/*', intercept);
  await openRedirected(page, base, 'modern.html');
  await page.locator('.task').waitFor();
  await page.unroute('**/*', intercept);
  assert.deepEqual(automatic, ['/transmission/web/', '/transmission/web/modern.html']);
  assert.equal(await saved(), 'modern');
  await page.locator('.classic').click();
  await page.locator('#torrent-list li[torrentid]').waitFor();
  assert.match(page.url(), /index\.mobile\.html/);
  assert.equal(await saved(), 'classic');
  await openRedirected(page, base, 'index.mobile.html');
  await page.locator('#torrent-list li[torrentid]').waitFor();
  assert.match(page.url(), /index\.mobile\.html/);
});
