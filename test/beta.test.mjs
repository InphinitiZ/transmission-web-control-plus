import assert from 'node:assert/strict';
import test from 'node:test';
import { fixtures, metainfo } from './lab.mjs';
import { isolated } from './isolated.mjs';
import { engine, setup } from './ui.mjs';

for (const fixture of fixtures) {
  test(fixture.version + ' • cross-page selection, filter changes and combined edits in ' + engine, async t => {
    const { rpc, hashes, page, state, open } = await setup(t, isolated(fixture));
    const names = Array.from({ length: 12 }, (_, i) => 'Beta-' + String(i + 1).padStart(2, '0') +
      (i === 0 ? ' <HD> & "Film"' : ''));
    for (const [i, name] of names.entries()) {
      const result = await rpc('torrent-add', { metainfo: metainfo(name), paused: true, labels: [i < 11 ? 'A' : 'B'] });
      hashes.push(result['torrent-added'].hashString);
    }
    await rpc('group-set', { name: 'Media', 'speed-limit-down-enabled': true, 'speed-limit-down': 400 });
    state.intercept = method => method === 'group-get' ? false : undefined;
    await page.addInitScript(() => {
      localStorage['transmission-web-control.system'] = JSON.stringify({
        defaultSelectNode: 'torrent-all', autoReload: false, pageSize: 10,
      });
    });
    await open();
    const rows = page.locator('#m_list .datagrid-view2 tr.datagrid-row');
    const row = index => rows.filter({ hasText: names[index].split(' ')[0] });
    const check = index => row(index).locator('input[type=checkbox]').click();
    const right = index => row(index).locator('[field=name]').click({ button: 'right' });
    const nav = name => page.locator('.tree-title').filter({ hasText: new RegExp('^' + name + ' \\(') }).click();
    const next = () => page.locator('#m_list .pagination-next').click();
    const checked = () => page.evaluate(() => system.checkedRows.map(row => row.hashString).sort());
    const refresh = () => page.evaluate(async () => { system.lastSnapshot = 0; await system.reloadData(); });
    const panel = page.locator('#selection-summary');
    const labels = page.locator('.server-label-editor');
    const quick = key => panel.locator('[data-action="' + key + '"]');
    await nav('A');
    await check(1);
    await next();
    await row(10).waitFor();
    assert.deepEqual(await checked(), [hashes[1]]);
    await nav('B');
    await row(11).waitFor();
    assert.deepEqual(await checked(), []);
    await right(11);
    await page.locator('#serverLabels').click();
    await labels.locator('li').waitFor();
    assert.deepEqual(await labels.locator('li strong').allTextContents(), [names[11]]);
    await labels.locator('[type=button]').click();
    await nav('A');
    assert.equal(await row(0).locator('[field=name]').innerText(), names[0]);
    await check(0);
    await right(1);
    assert.deepEqual(await checked(), [hashes[1]]);
    await page.locator('#serverLabels').click();
    await labels.locator('li').waitFor();
    await labels.locator('[type=button]').click();
    await check(0);
    await next();
    await check(10);
    assert.deepEqual(await checked(), [hashes[0], hashes[1], hashes[10]].sort());
    await page.locator('#button-cancel-checked').click();
    assert.deepEqual(await checked(), []);
    assert.equal(await panel.isVisible(), false);

    // Removing the last item on page two should immediately show a valid page.
    await check(10);
    await rpc('torrent-set', { ids: [hashes[10]], labels: ['B'] });
    await refresh();
    assert.equal(await rows.count(), 10);
    assert.deepEqual(await checked(), []);
    assert.equal(await page.evaluate(() => system.control.torrentlist.datagrid('options').pageNumber), 1);
    await nav('全部');
    await check(0);
    await next();
    await check(10);
    const expected = [hashes[0], hashes[10]].sort();
    assert.deepEqual(await checked(), expected);
    assert.ok((await panel.innerText()).includes(names[0]));
    await quick('serverLabels').click();
    await labels.locator('li').nth(1).waitFor();
    await labels.locator('[name=label]').fill('Together');
    await labels.locator('[type=submit]').click();
    await labels.locator('.label-summary').filter({ hasText: '已保存 2 项' }).waitFor();
    await labels.locator('[type=button]').click();
    await quick('bandwidth').click();
    const group = page.locator('.bandwidth-editor');
    await group.locator('li').nth(1).waitFor();
    await group.locator('[name=group]').selectOption('Media');
    await group.locator('[name=assign]').click();
    await group.locator('[role=status]').filter({ hasText: '已更新 2 个' }).waitFor();
    await group.locator('[name=close]').click();
    if (fixture.rpc >= 18) {
      await quick('sequential').click();
      const editor = page.locator('.sequential-editor');
      await editor.getByText('开启顺序下载', { exact: true }).click();
      await editor.locator('[role=status]').filter({ hasText: '已更新 2 个' }).waitFor();
      await editor.locator('button').first().click();
    } else assert.equal(await quick('sequential').count(), 0);
    const { torrents } = await rpc('torrent-get', { ids: hashes,
      fields: ['hashString', 'labels', 'group', ...(fixture.rpc >= 18 ? ['sequential_download'] : [])] });
    assert.equal(torrents.length, 12);
    for (const torrent of torrents) {
      const changed = expected.includes(torrent.hashString);
      assert.equal(torrent.group, changed ? 'Media' : '');
      if (fixture.rpc >= 18) assert.equal(torrent.sequential_download, changed);
      const original = hashes.indexOf(torrent.hashString) < 10 ? 'A' : 'B';
      assert.deepEqual(torrent.labels.sort(), changed ? [original, 'Together'] : [original]);
    }
    await nav('Media');
    assert.deepEqual(await checked(), []);
    assert.equal(await rows.count(), 2);
    await nav('Together');
    assert.equal(await rows.count(), 2);

    const search = key => page.evaluate(key => system.searchTorrents(key), key);
    await search('Beta-01');
    await check(0);
    await search('<HD>');
    assert.deepEqual(await checked(), []);
    assert.equal(await rows.count(), 1);
    assert.ok((await page.locator('.tree-title').allTextContents()).some(text => text.includes('<HD> (1)')));
    await check(0);
    await rpc('torrent-remove', { ids: [hashes[0]], 'delete-local-data': false });
    await refresh();
    assert.equal(await rows.count(), 0);
    assert.deepEqual(await checked(), []);
    await search('Beta-12');
    await check(11);
    await search('No such task');
    assert.deepEqual(await checked(), []);
    assert.equal(await rows.count(), 0);
  });

  test(fixture.version + ' • stopping in-flight label edits preserves pending tasks in ' + engine, async t => {
    const { rpc, hashes, page, open, add } = await setup(t, isolated(fixture));
    const names = [await add(), await add()];
    await open();
    for (const name of names) {
      await page.locator('#m_list .datagrid-view2 tr.datagrid-row').filter({ hasText: name })
        .locator('input[type=checkbox]').click();
    }
    await page.locator('#selection-summary [data-action=serverLabels]').click();
    const form = page.locator('.server-label-editor');
    await form.locator('li').nth(1).waitFor();
    await form.locator('[name=label]').fill('Partial');
    const gate = Promise.withResolvers();
    const writing = request => request.url().endsWith('/rpc') &&
      JSON.parse(request.postData() || '{}').method === (fixture.rpc >= 18 ? 'torrent_set' : 'torrent-set');
    await page.route('**/rpc', async route => {
      if (writing(route.request())) await gate.promise;
      await route.fallback();
    });
    const message = form.locator('[role=status]');
    try {
      await Promise.all([page.waitForRequest(writing), form.locator('[type=submit]').click()]);
      assert.equal(await message.textContent(), '已处理 0 / 2 项');
      await form.getByText('停止后续操作', { exact: true }).click();
      assert.equal(await message.textContent(), '正在核对当前任务…');
    } finally {
      gate.resolve();
    }
    await message.filter({ hasText: '已保存 1 项，剩余 1 项未执行' }).waitFor();
    assert.deepEqual(await form.locator('li > span').allTextContents(), ['已保存', '已停止，未执行']);
    await form.locator('[type=button]').click();
    const { torrents } = await rpc('torrent-get', { ids: hashes, fields: ['name', 'labels'] });
    assert.deepEqual(torrents.find(row => row.name === names[0]).labels, ['Partial']);
    assert.deepEqual(torrents.find(row => row.name === names[1]).labels, []);
  });
}
