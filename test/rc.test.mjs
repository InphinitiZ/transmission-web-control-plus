import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox, webkit } from 'playwright-core';
import { connect, fixtures, metainfo } from './lab.mjs';

const engines = { chrome: chromium, firefox, webkit };
const engine = process.env.TWC_ENGINE || 'chrome';

async function setup(t, fixture, mobile = false) {
  const rpc = await connect(fixture);
  const origin = 'http://127.0.0.1:' + fixture.port;
  const browser = await engines[engine].launch({ channel: engine === 'chrome' ? 'chrome' : undefined, timeout: 30000 });
  t.diagnostic(engine + ' ' + browser.version());
  const hashes = [];
  const ids = [];
  const errors = [];
  t.after(async () => {
    await browser.close();
    if (hashes.length) await rpc('torrent-remove', { ids: hashes, 'delete-local-data': false });
    assert.deepEqual(errors, []);
  });
  const page = await browser.newPage({
    locale: 'zh-CN', hasTouch: mobile, isMobile: mobile && engine !== 'firefox',
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => errors.push(error.message));
  const state = { calls: [], intercept: null };
  await page.route('**/*', route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.endsWith('/rpc')) {
      const body = JSON.parse(req.postData() || '{}');
      const method = body.method || 'challenge';
      const args = body.arguments || {};
      state.calls.push(method);
      const override = state.intercept?.(method, args);
      if (override === 'offline') return route.abort();
      if (override === false) return route.continue();
      if (override) return route.fulfill(override);
      if (!['session-get', 'session-stats', 'free-space', 'torrent-get', 'challenge'].includes(method)) {
        const allowed = ['torrent-set', 'torrent-start', 'torrent-stop'].includes(method) &&
          Array.isArray(args.ids) && args.ids.length && args.ids.every(id => hashes.includes(id) || ids.includes(id));
        if (!allowed) {
          errors.push('Unexpected change: ' + method);
          return route.abort();
        }
      }
    }
    return route.continue();
  });
  await page.addInitScript(() => {
    localStorage['transmission-web-control.system'] = JSON.stringify({
      defaultSelectNode: 'torrent-all', autoReload: false,
    });
  });
  const open = () => page.goto(origin + '/transmission/web/index' + (mobile ? '.mobile' : '') + '.html?lang=zh-CN');
  const read = async () => (await rpc('torrent-get', { ids: hashes,
    fields: ['id', 'name', 'status', 'hashString', 'uploadLimited', 'uploadLimit', 'peer-limit', 'metadataPercentComplete'] })).torrents;
  async function add() {
    const name = 'RC-' + randomUUID();
    const row = (await rpc('torrent-add', { metainfo: metainfo(name), paused: true }))['torrent-added'];
    hashes.push(row.hashString);
    ids.push(row.id);
    return name;
  }
  return { page, state, rpc, hashes, ids, read, add, open };
}

for (const fixture of fixtures) {
  const version = fixture.version;
  test(version + ' • connection challenge, outage, recovery and empty list', async t => {
    const { page, state, open, rpc, hashes, add } = await setup(t, fixture, engine === 'webkit');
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
    state.intercept = null;
    await page.waitForFunction(() => transmission.torrents.count > 0 && !system.reloading);
  });

  if (engine !== 'webkit') test(version + ' • server labels coexist with local labels and respect other clients', async t => {
    const { page, state, open, rpc, hashes, add } = await setup(t, fixture);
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

  if (engine !== 'webkit') test(version + ' • multi-select, partial limit edits and failure recovery', async t => {
    const { page, state, open, rpc, hashes, add, read } = await setup(t, fixture);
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

  if (engine !== 'webkit') test(version + ' • upload a file and recover the settings button', async t => {
    const { page, state, open, hashes, read } = await setup(t, fixture);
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
    await add.locator('#torrent_upload_file').setInputFiles({
      name: name + '.torrent', mimeType: 'application/x-bittorrent', buffer: Buffer.from(data, 'base64'),
    });
    const response = page.waitForResponse(r => r.url().endsWith('/rpc') && r.request().postData()?.includes('torrent-add'));
    await add.locator('#torrent-button-ok').click();
    const row = (await (await response).json()).arguments['torrent-added'];
    hashes.push(row.hashString);
    assert.equal(row.name, name);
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

  if (engine === 'webkit') test(version + ' • mobile magnet, resume and pause', async t => {
    const { page, state, open, hashes, ids, read } = await setup(t, fixture, true);
    const hash = randomBytes(20).toString('hex');
    const url = 'magnet:?xt=urn:btih:' + hash + '&dn=RC-' + hash;
    state.intercept = (method, args) => {
      if (method === 'torrent-add' && args.filename === url && args.paused === true) return false;
    };
    await open();
    await page.locator('#count-all').waitFor();
    await page.locator('a[href="#navPanel"]').click();
    await page.locator('a[onclick="showAddTorrent();"]').click();
    await page.locator('#torrent-url').fill(url);
    const added = page.waitForResponse(r => r.url().endsWith('/rpc') && r.request().postData()?.includes('torrent-add'));
    await page.locator('button[onclick="addUrl();"]').click();
    const row = (await (await added).json()).arguments['torrent-added'];
    assert.equal(row.hashString, hash);
    hashes.push(hash);
    ids.push(row.id);
    assert.equal((await read())[0].metadataPercentComplete, 0);
    await page.waitForFunction(id => transmission.torrents.all[id] && !system.reloading, row.id);
    await page.locator('#count-all').click();
    await page.evaluate(() => { system.config.autoReload = true; system.config.reloadStep = 1000; });
    for (const [button, active] of [['start', true], ['pause', false]]) {
      await page.locator('label[for="torrent-' + row.id + '"]').click();
      await page.locator('#toolbar_' + button).click();
      await page.waitForFunction(({ id, active }) => !system.reloading &&
        (transmission.torrents.all[id].status !== 0) === active, { id: row.id, active });
      assert.equal((await read())[0].status !== 0, active);
    }
  });
}
