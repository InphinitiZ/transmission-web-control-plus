import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import test, { before, after } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fixtures } from './lab.mjs';
import { engine, setup } from './ui.mjs';

// Groups outlive their last member. Always create fresh daemons, never use the demo ports.
const project = 'twc-groups-' + randomUUID();
const compose = (...args) => execFileSync('docker',
  ['compose', '-p', project, '-f', 'compose.test.yaml', '-f', '-', ...args], {
    encoding: 'utf8', input: `services:
  web:
    ports: !override ["127.0.0.1::9405", "127.0.0.1::9415"]
  tr405:
    volumes: ["./dist:/twc:ro"]
  tr415:
    volumes: ["./dist:/twc:ro"]
`,
  }).trim();
before(() => { compose('up', '-d', '--no-build', '--pull', 'never', '--wait', '--wait-timeout', '60'); });
after(() => { compose('down'); });

for (const fixture of fixtures) {
  test(fixture.version + ' • shared limits and batch membership in ' + engine, async t => {
    const address = compose('port', 'web', String(fixture.port));
    assert.match(address, /^127\.0\.0\.1:\d+$/);
    const port = Number(address.split(':')[1]);
    assert.ok(!fixtures.some(other => other.port === port));
    const { page, state, hashes, rpc, open, add } = await setup(t, { ...fixture, port });
    const group = '电影 & <HD>';
    const writes = [];
    state.intercept = (method, args) => {
      if (method === 'group-get') return false;
      if (method === 'group-set' || method === 'torrent-set') writes.push({ method, args });
      if (method === 'group-set' && args.name === group) return false;
    };
    const a = await add(), b = await add(), c = await add();
    await rpc('torrent-set', { ids: [hashes[0]], uploadLimited: true, uploadLimit: 112, labels: ['保留'] });
    await rpc('torrent-set', { ids: [hashes[1]], downloadLimited: true, downloadLimit: 233 });
    const read = async () => {
      const { torrents } = await rpc('torrent-get', { ids: hashes, fields: ['hashString', 'group',
        'uploadLimited', 'uploadLimit', 'downloadLimited', 'downloadLimit', 'honorsSessionLimits', 'labels', 'status'] });
      return hashes.map(hash => torrents.find(row => row.hashString === hash));
    };
    // A paused add may still be waiting for the initial file check.
    let original = await read();
    for (let i = 0; i < 50 && original.some(row => row.status !== 0); i++) {
      await delay(100);
      original = await read();
    }
    assert.ok(original.every(row => row.status === 0));
    const row = name => page.locator('#m_list .datagrid-view2 tr.datagrid-row').filter({ hasText: name });
    const form = page.locator('.bandwidth-editor');
    const control = name => form.locator('[name="' + name + '"]');
    const status = text => form.locator('[role=status]').filter({ hasText: text }).waitFor();
    const close = () => control('close').click();
    const save = form.locator('[type=submit]');
    const manage = page.locator('.bandwidth-manage');
    const edit = async () => {
      await page.evaluate(() => system.control.torrentlist.datagrid('uncheckAll'));
      for (const name of [a, b]) await row(name).locator('input[type=checkbox]').click();
      await row(a).locator('td[field=name]').click({ button: 'right' });
      await page.locator('#bandwidth').click();
      await form.locator('li').nth(1).waitFor();
      assert.equal(await control('group').inputValue(), group);
    };
    await open();
    await row(c).waitFor();
    assert.ok(!state.calls.includes('group-get'));
    await manage.click();
    await control('name').fill(group);
    await control('speed-limit-up-enabled').check();
    await control('speed-limit-up').fill('0');
    assert.ok(await save.isDisabled());
    await control('speed-limit-up').fill('127');
    await control('speed-limit-down-enabled').check();
    await control('speed-limit-down').fill('300');
    await control('honor').uncheck();
    await save.click();
    await status('已保存并核对');
    assert.deepEqual(await read(), original);
    const expected = { name: group, honorsSessionLimits: false, 'speed-limit-up-enabled': true,
      'speed-limit-up': 127, 'speed-limit-down-enabled': true, 'speed-limit-down': 300 };
    assert.deepEqual((await rpc('group-get')).group, [expected]);
    await close();
    await edit();
    await control('speed-limit-up-enabled').uncheck();
    assert.ok(await control('assign').isDisabled());
    await save.click();
    await status('已保存并核对');
    assert.deepEqual(writes[1].args, { name: group, 'speed-limit-up-enabled': false });
    await control('assign').dblclick();
    await status('已更新 2 个');
    await close();
    assert.deepEqual(await read(), original.map((row, i) => i < 2 ? { ...row, group } : row));
    const title = page.locator('.tree-title').filter({ hasText: group });
    await title.filter({ hasText: '(2)' }).click();
    await row(c).waitFor({ state: 'detached' });
    assert.equal(await row(a).locator('td[field=group]').innerText(), group);
    assert.equal(await page.locator('hd').count(), 0);
    await edit();
    await control('remove').click();
    await status('已更新 2 个');
    await close();
    await row(c).waitFor();
    assert.equal(await title.count(), 0);
    assert.deepEqual(await read(), original);
    assert.equal(writes.length, 4);
    for (const [i, target] of [group, ''].entries()) {
      const { method, args } = writes[i + 2];
      assert.equal(method, 'torrent-set');
      assert.deepEqual({ ...args, ids: args.ids.sort() }, { ids: hashes.slice(0, 2).sort(), group: target });
    }
    await manage.click();
    await control('group').locator('option').filter({ hasText: group }).waitFor({ state: 'attached' });
    assert.equal(await control('speed-limit-up').inputValue(), '127');
    assert.ok(!await control('speed-limit-up-enabled').isChecked());
    await control('honor').check();
    await rpc('group-set', { name: group, 'speed-limit-down': 222 });
    await save.click();
    await status('已变化');
    assert.equal(writes.length, 4);
    assert.deepEqual((await rpc('group-get')).group,
      [{ ...expected, 'speed-limit-up-enabled': false, 'speed-limit-down': 222 }]);
  });
}
