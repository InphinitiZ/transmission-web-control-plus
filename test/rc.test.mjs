import { isolated } from './isolated.mjs';
import { isAdd, addResult } from './wire.mjs';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fixtures, metainfo } from './lab.mjs';
import { setup } from './ui.mjs';

for (const fixture of fixtures) {
  const version = fixture.version;
  const sequential = fixture.rpc >= 18;
  const addFields = sequential ? ['labels', 'sequential_download'] : ['labels'];
  async function chooseSequential(dialog, mode = 'on') {
    const choice = dialog.locator('.add-sequential');
    if (sequential) {
      assert.equal(await choice.inputValue(), 'inherit');
      await choice.selectOption(mode);
    } else assert.equal(await choice.count(), 0);
  }
  for (const mobile of [false, true]) test(version + ' • connection challenge, outage, recovery and empty list on ' +
    (mobile ? 'mobile' : 'desktop'), async t => {
    const { page, state, open, rpc, hashes, add } = await setup(t, isolated(fixture), mobile);
    const name = await add();
    const alert = page.locator('#rpc-connection-error');
    state.intercept = method => method === 'challenge' && { status: 401 };
    await open();
    await alert.filter({ hasText: '访问被拒绝' }).waitFor();
    state.intercept = null;
    await alert.locator('button').click();
    await page.waitForFunction(name => Object.values(transmission.torrents.all || {}).some(row => row.name === name), name);
    await page.waitForFunction(() => !system.reloading);
    await alert.waitFor({ state: 'hidden' });
    state.intercept = method => method === 'torrent-get' && 'offline';
    await page.evaluate(() => system.reloadData());
    await alert.filter({ hasText: '连接中断' }).waitFor();
    assert.equal(await page.evaluate(() => system.reloading), false);
    await rpc('torrent-remove', { ids: hashes.splice(0), 'delete-local-data': false });
    let full;
    state.intercept = (method, args) => {
      if (method === 'torrent-get') full = !args.ids;
    };
    await alert.locator('button').click();
    await page.waitForFunction(() => !system.reloading);
    await alert.waitFor({ state: 'hidden' });
    assert.equal(full, true);
    assert.equal(await page.evaluate(name => Object.values(transmission.torrents.all).some(row => row.name === name), name), false);
    const before = state.calls.length;
    state.intercept = method => method === 'session-get' && { status: 409, headers: { 'X-Transmission-Session-Id': 'test-session' } };
    await page.evaluate(() => system.reloadData());
    await alert.waitFor();
    assert.equal(state.calls.slice(before).filter(m => m === 'session-get').length, 2);
    state.intercept = method => {
      if (method === 'torrent-get') return { json: { result: 'success', arguments: { torrents: [] } } };
      if (method === 'session-stats') return { json: { result: 'success', arguments: {
        torrentCount: 0, downloadSpeed: 0, uploadSpeed: 0, 'current-stats': {}, 'cumulative-stats': {},
      } } };
    };
    await page.evaluate(() => { system.config.autoReload = true; system.config.reloadStep = 500; });
    await alert.locator('button').click();
    await page.waitForFunction(() => !system.reloading);
    await alert.waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => transmission.torrents.count), 0);
    // Verify the next refresh with our own task, even on a fresh empty lab.
    const recovered = await add();
    state.intercept = null;
    await page.waitForFunction(name => !system.reloading &&
      Object.values(transmission.torrents.all).some(row => row.name === name), recovered);
  });

  test(version + ' • server labels coexist with local labels and respect other clients', async t => {
    const { page, state, open, rpc, hashes, add } = await setup(t, isolated(fixture));
    const first = await add(), second = await add();
    const set = (i, labels) => rpc('torrent-set', { ids: [hashes[i]], labels });
    const read = async () => {
      const { torrents } = await rpc('torrent-get', { ids: hashes, fields: ['hashString', 'labels'] });
      return hashes.map(hash => torrents.find(row => row.hashString === hash).labels.sort());
    };
    await set(0, ['电影 <HD>']);
    await set(1, ['B']);
    await open();
    const row = name => page.locator('#m_list .datagrid-view2 tr.datagrid-row').filter({ hasText: name });
    await row(first).waitFor();
    await page.evaluate(async hash => {
      system.config.labels = [{ name: '本地', color: '#346699' }];
      system.config.labelMaps[hash] = [0];
      system.saveConfig();
      system.lastSnapshot = 0;
      await system.reloadData();
    }, hashes[0]);
    const cell = row(first).locator('td[field=serverLabels]');
    assert.equal(await cell.innerText(), '电影 <HD>');
    assert.equal(await cell.locator('hd').count(), 0);
    assert.match(await row(first).locator('td[field=labels]').innerText(), /本地/);
    const editor = page.locator('#dialog-serverLabels');
    const edit = async () => {
      await page.evaluate(() => { system.control.torrentlist.datagrid('uncheckAll'); });
      for (const name of [first, second]) await row(name).locator('input[type=checkbox]').click();
      await row(first).locator('td[field=name]').click({ button: 'right' });
      await page.locator('#serverLabels').click();
      await editor.locator('li').nth(1).waitFor();
    };
    await edit();
    await editor.locator('input').fill('Shared');
    const apply = editor.locator('button[type=submit]');
    await apply.dblclick();
    await editor.locator('.label-summary').filter({ hasText: '已保存 2 项' }).waitFor();
    assert.deepEqual(await read(), [['Shared', '电影 <HD>'], ['B', 'Shared']]);
    assert.equal(state.calls.filter(x => x === 'torrent-set').length, 2);
    await editor.locator('button[type=button]').click();
    await cell.filter({ hasText: 'Shared' }).waitFor();
    await edit();
    await editor.locator('[name=action]').selectOption('remove');
    await editor.locator('[name=existing]').selectOption('Shared');
    await set(1, ['edited', 'Shared']);
    await apply.click();
    await editor.locator('li').filter({ hasText: '已跳过' }).waitFor();
    assert.deepEqual(await read(), [['电影 <HD>'], ['Shared', 'edited']]);
    assert.equal(state.calls.filter(x => x === 'torrent-set').length, 3);
    const local = await page.evaluate(() => JSON.parse(localStorage['transmission-web-control.system']));
    assert.deepEqual(local.labelMaps[hashes[0]], [0]);
    assert.equal(local.labels[0].name, '本地');
  });

  test(version + ' • label navigation, colours, counts and local migration', async t => {
    const { page, state, open, rpc, hashes, add } = await setup(t, isolated(fixture));
    const first = await add(), second = await add();
    const set = (i, labels) => rpc('torrent-set', { ids: [hashes[i]], labels });
    await set(0, ['A', '电影 <HD>']);
    await set(1, ['A']);
    await open();
    const title = name => page.locator('.tree-title').filter({ hasText: new RegExp('^' + name + ' \\(') });
    const tasks = () => page.evaluate(() => system.control.torrentlist.datagrid('getRows').map(row => row.name).sort());
    const select = async name => title(name).click();
    const refresh = () => page.evaluate(async () => { system.lastSnapshot = 0; await system.reloadData(); });
    await page.waitForFunction(() => window.system?.uiIsInitialized);
    const snapshot = (await rpc('torrent-get', { fields: ['labels', 'name', 'totalSize'] })).torrents;
    const tagged = snapshot.filter(row => row.labels.length);
    const totalSize = tagged.reduce((size, row) => size + row.totalSize, 0);
    await title('全部已标记').filter({ hasText: '(' + tagged.length + ')' }).waitFor();
    assert.equal(await title('全部已标记').locator('.nav-total-size').innerText(),
      '[' + await page.evaluate(size => formatSize(size), totalSize) + ']');
    assert.equal(await title('电影 <HD>').locator('hd').count(), 0);
    await select('电影 <HD>');
    assert.deepEqual(await tasks(), [first]);
    const colour = page.locator('input.server-label-color[title*="电影"]');
    await colour.evaluate(el => {
      el.value = '#2d9351';
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.reload();
    await page.waitForFunction(() => window.system?.uiIsInitialized);
    assert.equal(await colour.inputValue(), '#2d9351');
    assert.equal(await page.evaluate(() => system.panel.left.tree('getSelected').id), 'torrent-all');
    assert.deepEqual(await tasks(), [first, second].sort());
    await select('电影 <HD>');
    assert.deepEqual(await tasks(), [first]);
    await set(0, ['A']);
    await refresh();
    assert.equal(await title('电影 <HD>').count(), 0);
    assert.equal(await page.evaluate(() => system.panel.left.tree('getSelected').id), 'torrent-all');
    await select('未设置标签');
    assert.deepEqual(await tasks(), snapshot.filter(row => !row.labels.length).map(row => row.name).sort());
    await select('A');
    assert.deepEqual(await tasks(), [first, second].sort());
    await page.evaluate(hashes => {
      system.config.labels = [{ name: 'A' }, { name: '私人分类' }, { name: '保种' }];
      system.config.labelMaps = { [hashes[0]]: [0, 1], [hashes[1]]: [2] };
      system.saveConfig();
    }, hashes);
    const rows = page.locator('#m_list .datagrid-view2 tr.datagrid-row');
    for (const name of [first, second]) await rows.filter({ hasText: name }).locator('input[type=checkbox]').click();
    await rows.first().locator('td[field=name]').click({ button: 'right' });
    await page.locator('#serverLabels').click();
    const editor = page.locator('#dialog-serverLabels');
    await editor.locator('[name=action]').selectOption('merge');
    await editor.locator('.migration-delta').filter({ hasText: '+ 私人分类' }).waitFor();
    assert.equal(state.calls.filter(method => method === 'torrent-set').length, 0);
    await set(1, ['A', 'external']);
    await editor.locator('[type=submit]').click();
    await editor.locator('.label-summary').filter({ hasText: '已保存 1 项' }).waitFor();
    await editor.locator('li').filter({ hasText: '已跳过' }).waitFor();
    await editor.locator('button[type=button]').click();
    const after = await rpc('torrent-get', { ids: hashes, fields: ['hashString', 'labels'] });
    assert.deepEqual(hashes.map(hash => after.torrents.find(row => row.hashString === hash).labels.sort()),
      [['A', '私人分类'], ['A', 'external']]);
    assert.equal(state.calls.filter(method => method === 'torrent-set').length, 1);
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage['transmission-web-control.system']).labelMaps),
      { [hashes[0]]: [0, 1], [hashes[1]]: [2] });
    await select('私人分类');
    assert.deepEqual(await tasks(), [first]);
  });

  test(version + ' • labels from the drop dialog reach the new torrent', async t => {
    const { page, state, rpc, open, hashes } = await setup(t, isolated(fixture));
    const name = 'RC-drop-' + randomUUID();
    const data = metainfo(name);
    state.intercept = (method, args) => {
      if (method === 'torrent-add' && args.metainfo === data && args.paused === true &&
          args['download-dir'] === fixture.directory) return false;
    };
    await open();
    await page.waitForFunction(() => window.system?.uiIsInitialized);
    await page.evaluate(({ name, data }) => {
      const bytes = Uint8Array.from(atob(data), ch => ch.charCodeAt(0));
      system.checkDropFiles([new File([bytes], name + '.torrent')]);
    }, { name, data });
    const dialog = page.locator('#dialog-torrent-addfile');
    await dialog.locator('.add-server-labels').fill('Drop, 测试');
    await chooseSequential(dialog);
    const response = page.waitForResponse(r => isAdd(r.request()));
    await dialog.locator('#torrent-button-ok').click();
    const torrent = (await addResult(await response))['torrent-added'];
    hashes.push(torrent.hashString);
    const result = await rpc('torrent-get', { ids: hashes, fields: addFields });
    assert.deepEqual(result.torrents[0].labels.sort(), ['Drop', '测试']);
    if (sequential) assert.equal(result.torrents[0].sequential_download, true);
    await dialog.waitFor({ state: 'hidden' });
  });

  test(version + ' • labelled batch magnets and duplicate protection', async t => {
    const { page, state, open, hashes, rpc } = await setup(t, isolated(fixture));
    const urls = [0, 1].map(() => {
      const hash = randomBytes(20).toString('hex');
      hashes.push(hash);
      return 'magnet:?xt=urn:btih:' + hash + '&dn=alpha-' + hash;
    });
    state.intercept = (method, args) => {
      if (method === 'torrent-add' && urls.includes(args.filename) && args.paused === true) return false;
    };
    await open();
    await page.waitForFunction(() => window.system?.uiIsInitialized);
    async function submit(input, labels) {
      await page.locator('#toolbar_add_torrents').click();
      const dialog = page.locator('#dialog-torrent-add');
      await dialog.locator('#torrent_url').fill(input);
      await dialog.locator('.add-server-labels').fill(labels);
      await chooseSequential(dialog, input.includes('\n') ? 'on' : 'off');
      const result = page.waitForResponse(response => {
        const body = response.request().postData();
        return isAdd(response.request()) && body.includes(input.split('\n').at(-1));
      });
      await dialog.locator('#torrent-button-ok').click();
      return addResult(await result);
    }
    assert.ok((await submit(urls.join('\n\n'), '归档,alpha'))['torrent-added']);
    assert.ok((await submit(urls[0], '不应覆盖'))['torrent-duplicate']);
    const { torrents } = await rpc('torrent-get', { ids: hashes, fields: addFields });
    assert.equal(torrents.length, 2);
    for (const row of torrents) {
      assert.deepEqual(row.labels.sort(), ['alpha', '归档']);
      if (sequential) assert.equal(row.sequential_download, true);
    }
    assert.ok(!state.calls.includes('torrent-set'));
  });

  test(version + ' • multi-select, partial limit edits and failure recovery', async t => {
    const { page, state, open, rpc, hashes, add, read } = await setup(t, isolated(fixture));
    const first = await add(), second = await add();
    await rpc('torrent-set', { ids: [hashes[1]], uploadLimit: 42, uploadLimited: true });
    await open();
    const select = async name => {
      const row = page.locator('#m_list .datagrid-view2 tr.datagrid-row').filter({ hasText: name });
      await row.waitFor();
      await row.locator('input[type=checkbox]').click();
    };
    await select(first);
    await select(second);
    await page.locator('#toolbar_changeSpeedLimit').click();
    const dialog = page.locator('#dialog-torrent-changeSpeedLimit');
    const ok = dialog.locator('#torrent-button-ok');
    await dialog.locator('#torrent-button-ok:not(.l-btn-disabled)').waitFor();
    assert.equal(await dialog.locator('#checkbox-uploadLimited').evaluate(el => el.indeterminate), true);
    await dialog.locator('#text-peer-limit + .textbox input.textbox-text').fill('37');
    await ok.click();
    await dialog.waitFor({ state: 'hidden' });
    const rows = await read();
    assert.ok(rows.every(row => row['peer-limit'] === 37));
    assert.equal(rows.find(row => row.name === first).uploadLimited, false);
    assert.equal(rows.find(row => row.name === second).uploadLimited, true);
    assert.equal(rows.find(row => row.name === second).uploadLimit, 42);
    await select(first);
    await page.locator('#toolbar_changeSpeedLimit').click();
    await dialog.locator('#torrent-button-ok:not(.l-btn-disabled)').waitFor();
    await dialog.locator('#checkbox-uploadLimited').check();
    await dialog.locator('#text-uploadLimit + .textbox input.textbox-text').fill('57');
    await ok.click();
    await dialog.waitFor({ state: 'hidden' });
    await page.evaluate(() => system.reloadData());
    const after = await read();
    assert.equal(after.find(row => row.name === first).uploadLimit, 57);
    assert.ok(after.every(row => row.uploadLimited));
    assert.equal(after.find(row => row.name === second).uploadLimit, 42);
    await page.evaluate(() => system.panel.layout_body.layout('expand', 'south'));
    await page.locator('#torrent-attribute-tabs').waitFor();
    await page.locator('#m_list .datagrid-view2 tr.datagrid-row').filter({ hasText: first }).locator('td[field=name]').click();
    await page.locator('#torrent-attribute-value-name').filter({ hasText: first }).waitFor();
    assert.equal(await page.locator('#torrent-attribute-value-downloadDir').textContent(), fixture.directory);
    await select(first);
    state.intercept = method => method === 'torrent-start' && { json: { result: 'private test token' } };
    await page.locator('#toolbar_start').click();
    await page.locator('#rpc-action-error').filter({ hasText: '拒绝了本次请求' }).waitFor();
    assert.ok(!(await page.locator('body').innerText()).includes('private test token'));
    assert.ok(!await page.locator('#toolbar_start').evaluate(el => el.classList.contains('l-btn-disabled')));
    assert.equal(state.calls.filter(m => m === 'torrent-start').length, 1);
    assert.ok((await read()).every(row => row.status === 0));
  });

  test(version + ' • upload a file and recover the settings button', async t => {
    const { page, state, open, hashes, read, rpc } = await setup(t, isolated(fixture));
    const name = 'RC-file-' + randomUUID();
    const data = metainfo(name);
    state.intercept = (method, args) => {
      if (method === 'torrent-add' && args.metainfo === data && args.paused === true &&
          args['download-dir'] === fixture.directory) return false;
      if (method === 'session-set') return { status: 503 };
    };
    await open();
    await page.waitForFunction(() => window.system?.uiIsInitialized);
    await page.locator('#toolbar_add_torrents').click();
    const add = page.locator('#dialog-torrent-add');
    await add.locator('.add-server-labels').fill('电影， 4K, 电影');
    await chooseSequential(add);
    await add.locator('#torrent_upload_file').setInputFiles({
      name: name + '.torrent', mimeType: 'application/x-bittorrent', buffer: Buffer.from(data, 'base64'),
    });
    const response = page.waitForResponse(r => isAdd(r.request()));
    await add.locator('#torrent-button-ok').click();
    const row = (await addResult(await response))['torrent-added'];
    hashes.push(row.hashString);
    assert.equal(row.name, name);
    const added = await rpc('torrent-get', { ids: hashes, fields: addFields });
    assert.deepEqual(added.torrents[0].labels.sort(), ['4K', '电影']);
    if (sequential) assert.equal(added.torrents[0].sequential_download, true);
    await page.locator('#m_list').getByText(name).first().waitFor();
    // A newly added paused torrent can still be in the initial verification queue.
    for (let i = 0; i < 50 && (await read())[0].status !== 0; ++i) await delay(100);
    assert.equal((await read())[0].status, 0);
    assert.equal(state.calls.filter(m => m === 'torrent-add').length, 1);
    await page.locator('#toolbar_config').click();
    await page.locator('#start-added-torrents').click();
    await page.locator('#system-config-button-save').click();
    await page.locator('#rpc-action-error').filter({ hasText: '连接中断' }).waitFor();
    await page.locator('#system-config-button-save:not(.l-btn-disabled)').waitFor();
    assert.equal(state.calls.filter(m => m === 'session-set').length, 1);
  });

  test(version + ' • mobile magnet, resume and pause', async t => {
    const { page, state, open, hashes, ids, read, rpc } = await setup(t, isolated(fixture), true);
    const hash = randomBytes(20).toString('hex');
    const url = 'magnet:?xt=urn:btih:' + hash + '&dn=RC-' + hash;
    state.intercept = (method, args) => {
      if (method === 'torrent-add' && args.filename === url && args.paused === true) return false;
    };
    await open();
    await page.waitForFunction(() => !!window.system?.serverConfig && !system.reloading);
    await page.locator('a[href="#navPanel"]').click();
    await page.locator('a[onclick="showAddTorrent();"]').click();
    await page.locator('#torrent-url').fill(url);
    await page.locator('#mobile-server-labels').fill('Mobile,测试');
    assert.equal(await page.locator('#mobile-sequential-field').isVisible(), sequential);
    if (sequential) await page.locator('#mobile-sequential').selectOption('on');
    const added = page.waitForResponse(r => isAdd(r.request()));
    await page.locator('button[onclick="addUrl();"]').click();
    const row = (await addResult(await added))['torrent-added'];
    assert.equal(row.hashString, hash);
    hashes.push(hash);
    ids.push(row.id);
    const labels = await rpc('torrent-get', { ids: hashes, fields: addFields });
    assert.deepEqual(labels.torrents[0].labels.sort(), ['Mobile', '测试']);
    assert.equal((await read())[0].metadataPercentComplete, 0);
    await page.waitForFunction(id => transmission.torrents.all[id] && !system.reloading, row.id);
    await page.locator('#count-all').click();
    const item = page.locator('label[for="torrent-' + row.id + '"]');
    if (sequential) {
      assert.equal(labels.torrents[0].sequential_download, true);
      await item.locator('.sequential-marker').waitFor();
      await item.click();
      await page.locator('#toolbar_sequential').click();
      const popup = page.locator('#mobile-sequential-popup');
      await popup.getByText('关闭顺序下载', { exact: true }).click();
      await popup.locator('[role=status]').filter({ hasText: '已更新 1 个' }).waitFor();
      await popup.locator('button').first().click();
      await popup.waitFor({ state: 'hidden' });
      await item.locator('.sequential-marker').waitFor({ state: 'detached' });
      assert.equal((await rpc('torrent-get', { ids: hashes, fields: addFields })).torrents[0].sequential_download, false);
    }
    await page.evaluate(() => { system.config.autoReload = true; system.config.reloadStep = 1000; });
    for (const [button, active] of [['start', true], ['pause', false]]) {
      await item.click();
      assert.equal(await page.locator('#toolbar_sequential').isVisible(), sequential);
      await page.locator('#toolbar_' + button).click();
      await page.waitForFunction(({ id, active }) => !system.reloading &&
        (transmission.torrents.all[id].status !== 0) === active, { id: row.id, active });
      assert.equal((await read())[0].status !== 0, active);
    }
  });
}
