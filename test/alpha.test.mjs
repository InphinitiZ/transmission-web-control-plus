import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { isolated } from './isolated.mjs';
import { fixtures, metainfo } from './lab.mjs';
import { setup } from './ui.mjs';

for (const target of fixtures) {
  test(target.version + ' | a real failed announce warns even with torrent error zero', async (t) => {
    const fixture = isolated(target);
    const { page, add, rpc, hashes } = await setup(t, fixture);
    // No service listens here inside either disposable daemon's network namespace.
    const announce = 'http://127.0.0.1:65534/announce?passkey=never-render';
    await add({ announce });
    await rpc('torrent-set', { ids: hashes, trackerList: announce + '\n' });
    await rpc('torrent-start-now', { ids: hashes });
    const read = async () =>
      (await rpc('torrent-get', { ids: hashes, fields: ['error', 'trackerStats'] })).torrents[0];
    let row = await read();
    for (let i = 0; !row.trackerStats[0].hasAnnounced && i < 80; i++) {
      await delay(100);
      row = await read();
    }
    assert.equal(row.error, 0);
    assert.equal(row.trackerStats[0].lastAnnounceResult, 'Could not connect to tracker');
    await page.goto('http://127.0.0.1:' + fixture.port + '/transmission/web/modern.html');
    const task = page.locator('.task');
    await task.locator('.warning-icon').waitFor();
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
    await page.goto(base);
    await rows.first().waitFor();
    await page.locator('.classic').click();
    await page.locator('#switch-modern').waitFor();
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

test('mobile menu links to modern and back to classic mobile', async (t) => {
  const { open, page, add } = await setup(t, isolated(fixtures[1]), true);
  await add();
  await open();
  await page.locator('a[href="#navPanel"]').first().click();
  await page.locator('#switch-modern').click();
  await page.locator('.task').waitFor();
  await page.locator('.classic').click();
  await page.locator('#navPanel').waitFor({ state: 'attached' });
  assert.match(page.url(), /index\.mobile\.html/);
});
