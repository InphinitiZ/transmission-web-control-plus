import { isAdd, addResult } from './wire.mjs';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fixtures } from './lab.mjs';
import { isolated } from './isolated.mjs';
import { engine, setup } from './ui.mjs';

for (const fixture of fixtures) {
  test(fixture.version + ' • sequential defaults, overrides and selection in ' + engine, async t => {
    const { rpc, page, open, hashes, add, state } = await setup(t, isolated(fixture));
    const first = await add();
    const writes = [];
    state.intercept = (method, args) => {
      if (method === 'torrent-set' || method === 'session-set' || method === 'torrent-add') {
        writes.push({ method, args });
      }
      if (method === 'session-set' && typeof args.sequential_download === 'boolean' &&
          Object.keys(args).length === 1) return false;
      if (method === 'torrent-add' && args.paused && hashes.some(hash =>
        args.filename === 'magnet:?xt=urn:btih:' + hash)) return false;
    };

    const row = page.locator('#m_list .datagrid-view2 tr.datagrid-row').filter({ hasText: first });
    const settings = page.locator('#toolbar_config');
    const checkbox = page.locator('#default-sequential');
    const save = page.locator('#system-config-button-save');
    const addButton = page.locator('#toolbar_add_torrents');
    const dialog = page.locator('#dialog-torrent-add');
    const selector = dialog.locator('.add-sequential');
    const editor = page.locator('#dialog-sequential');
    const setDefault = async value => {
      await settings.click();
      assert.equal(await checkbox.isChecked(), !value);
      await checkbox.setChecked(value);
      await save.click();
      await save.waitFor({ state: 'hidden' });
      assert.equal((await rpc('session-get')).sequential_download, value);
    };
    const rightClick = async () => {
      await row.locator('td[field=name]').click({ button: 'right' });
      await page.locator('#bandwidth').waitFor();
    };
    await open();
    await row.waitFor();
    if (fixture.rpc < 18) {
      assert.ok(!await row.locator('[field=sequential_download]').isVisible());
      await settings.click();
      await save.waitFor();
      assert.equal(await checkbox.count(), 0);
      await page.locator('#system-config-button-cancel').click();
      await addButton.click();
      await dialog.locator('.add-server-labels').waitFor();
      assert.equal(await selector.count(), 0);
      await dialog.locator('#torrent-button-cancel').click();
      await rightClick();
      assert.equal(await page.locator('#sequential').count(), 0);
      assert.deepEqual(writes, []);
      return;
    }

    const snapshot = async () => {
      const { torrents } = await rpc('torrent-get', { ids: hashes, fields: ['hashString', 'status', 'labels',
        'wanted', 'priorities', 'group', 'uploadLimit', 'sequential_download', 'sequential_download_from_piece'] });
      return hashes.map(hash => torrents.find(row => row.hashString === hash));
    };
    const addMagnet = async choice => {
      const hash = randomBytes(20).toString('hex');
      hashes.push(hash);
      await addButton.click();
      await dialog.locator('#torrent_url').fill('magnet:?xt=urn:btih:' + hash);
      assert.equal(await selector.inputValue(), 'inherit');
      assert.match(await selector.locator('option:checked').textContent(), /当前开启/);
      if (choice) await selector.selectOption(choice);
      const reply = page.waitForResponse(r => isAdd(r.request()));
      await dialog.locator('#torrent-button-ok').click();
      assert.equal((await addResult(await reply))['torrent-added'].hashString, hash);
    };

    assert.equal(await row.locator('[field=sequential_download]').innerText(), '关闭');
    await setDefault(true);
    assert.equal((await snapshot())[0].sequential_download, false);
    await addMagnet();
    await addMagnet('off');
    const adds = writes.filter(w => w.method === 'torrent-add');
    assert.ok(!('sequential_download' in adds[0].args));
    assert.equal(adds[1].args.sequential_download, false);
    await setDefault(false);
    assert.deepEqual((await snapshot()).map(r => r.sequential_download), [false, true, false]);
    await rpc('torrent-set', { ids: [hashes[0]], 'priority-high': [0], 'files-unwanted': [1],
      uploadLimit: 81, labels: ['keep'] });
    for (let i = 0; i < 50 && (await snapshot()).some(row => row.status !== 0); i++) await delay(100);
    const before = await snapshot();
    assert.ok(before.every(r => r.status === 0));
    assert.deepEqual(before[0].priorities, [1, 0]);
    assert.deepEqual(before[0].wanted.map(Boolean), [true, false]);
    await page.evaluate(async () => { system.lastSnapshot = 0; await system.reloadData(); });
    async function edit() {
      await page.evaluate(() => system.control.torrentlist.datagrid('checkAll'));
      await rightClick();
      await page.locator('#sequential').click();
      await editor.locator('li').nth(2).waitFor();
    }
    await edit();
    await editor.getByText('开启顺序下载', { exact: true }).dblclick();
    await editor.locator('[role=status]').filter({ hasText: '已更新 2 个' }).waitFor();
    assert.deepEqual(await snapshot(), before.map(r => ({ ...r, sequential_download: true })));
    await editor.locator('button').first().click();
    await row.locator('[field=sequential_download]').filter({ hasText: '开启' }).waitFor();
    await edit();
    await rpc('torrent-set', { ids: [hashes[0]], sequential_download: false });
    await editor.getByText('关闭顺序下载', { exact: true }).click();
    await editor.locator('li').filter({ hasText: '跳过' }).waitFor();
    assert.deepEqual(await snapshot(), before.map(r => ({ ...r, sequential_download: false })));
    assert.deepEqual(writes.filter(w => w.method === 'session-set').map(w => w.args),
      [{ sequential_download: true }, { sequential_download: false }]);
    assert.deepEqual(writes.filter(w => w.method === 'torrent-set').map(({ args }) => ({ ...args, ids: args.ids.sort() })),
      [{ ids: [hashes[0], hashes[2]].sort(), sequential_download: true },
        { ids: hashes.slice(1).sort(), sequential_download: false }]);
  });
}
