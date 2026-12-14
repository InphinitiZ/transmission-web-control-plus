import assert from 'node:assert/strict';
import test from 'node:test';
import { fixtures } from './lab.mjs';
import { isolated } from './isolated.mjs';
import { engine, setup } from './ui.mjs';

async function selectTorrent(page, open, mobile, id, name) {
  await open();
  if (mobile) {
    await page.locator('label[for="torrent-' + id + '"]').click();
    assert.equal(await page.locator('#page-title').innerText(), '全部');
  } else {
    await page.locator('#m_list .datagrid-view2 tr.datagrid-row').filter({ hasText: name })
      .locator('input[type=checkbox]').click();
  }
}

const success = args => ({ json: { result: 'success', arguments: args } });
for (const fixture of fixtures) {
  for (const mobile of [false, true]) {
    test(fixture.version + ' • piece sources on ' + (mobile ? 'mobile' : 'desktop') + ' in ' + engine, async t => {
      const { page, open, hashes, ids, add, state } = await setup(t, isolated(fixture), mobile);
      const name = await add();
      const reads = [];
      let mock;
      state.intercept = (method, args) => {
        if (!args.fields?.includes('availability')) return;
        reads.push(args);
        if (mock) return success({ torrents: [mock] });
      };
      await selectTorrent(page, open, mobile, ids[0], name);
      const button = page.locator(mobile ? '#toolbar_pieces' : '#selection-summary [data-action=pieceAvailability]');
      const panel = page.locator('#inspector-pieces');
      const refresh = panel.locator('.piece-refresh');
      const rows = panel.locator('tbody tr');
      assert.equal(reads.length, 0);
      await button.click();
      await rows.first().waitFor();
      assert.equal(reads.length, 1);
      assert.deepEqual(reads[0].ids, hashes);
      assert.equal(reads[0].fields.includes('files'), fixture.rpc >= 18);
      assert.match(await panel.innerText(), /任务已暂停/);
      assert.equal(await rows.locator('.absent').count(), 1);
      if (fixture.rpc >= 18) {
        assert.match(await rows.innerText(), /one\.txt/);
        assert.match(await rows.innerText(), /two\.txt/);
      } else assert.equal(await rows.locator('td').count(), 2);
      const availability = Array(200).fill(-1);
      availability[36] = 3;
      availability[183] = 0;
      mock = { name, hashString: hashes[0], status: 4, metadataPercentComplete: 1,
        availability, pieceCount: 200, ...(fixture.rpc >= 18 ? {
          files: [{ name: '<svg onload=alert(1)>', length: 1, begin_piece: 0, end_piece: 200 }], wanted: [true]
        } : {}) };
      await refresh.click();
      await rows.nth(1).waitFor();
      assert.equal(await rows.first().locator('.available').innerText(), '3 个节点');
      assert.equal(await rows.last().locator('td').first().innerText(), '184');
      assert.equal(await panel.locator('svg').count(), 0);
      assert.equal(await panel.locator('.piece-map i').count(), 200);
      assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      const filter = panel.locator('select');
      await filter.selectOption('all');
      assert.equal(await rows.count(), 25);
      await panel.getByText('下一页', { exact: true }).click();
      assert.equal(await rows.first().locator('td').first().innerText(), '26');
      await filter.selectOption('absent');
      assert.equal(await rows.count(), 1);
      availability[183] = 1;
      await refresh.click();
      await panel.getByText('没有符合条件的分片').waitFor();
      assert.equal(await panel.locator('.piece-map .absent').count(), 0);
      if (fixture.rpc >= 18) {
        mock = { ...mock, pieceCount: 1, availability: [0], files: Array.from({ length: 77 }, (_, i) =>
          ({ name: 'part-' + i, length: 1, begin_piece: 0, end_piece: 1 })) };
        await refresh.click();
        const more = rows.locator('button');
        await more.waitFor();
        assert.equal(await rows.locator('div').count(), 10);
        await more.click();
        assert.equal(await rows.locator('div').count(), 20);
      }
      mock = { ...mock, metadataPercentComplete: 0, pieceCount: 0, availability: [] };
      await refresh.click();
      await panel.getByText(/等待种子元数据/).waitFor();
      assert.equal(await panel.locator('.piece-map').isVisible(), false);
      await panel.locator('.inspect-close').click();
      await panel.waitFor({ state: 'detached' });
      assert.deepEqual(state.calls.filter(method => method.endsWith('-set')), []);
    });
  }
}

for (const fixture of fixtures) {
  for (const mobile of [false, true]) {
    test(fixture.version + ' • tracker tiers on ' + (mobile ? 'mobile' : 'desktop') + ' in ' + engine, async t => {
      const { page, open, hashes, ids, add, state, rpc } = await setup(t, isolated(fixture), mobile);
      const announce = 'https://site.example.invalid/secret-original/announce?passkey=secret-one';
      const added = 'https://another.example.invalid/secret-new/announce?passkey=secret-two';
      const fallback = 'https://backup.example.invalid/announce';
      const name = await add({ announce });
      const list = async () => (await rpc('torrent-get', { ids: hashes, fields: ['trackerList'] })).torrents[0].trackerList;
      const before = await list();
      assert.equal(before, announce + '\n\n' + fallback + '\n');
      const writes = [];
      state.intercept = (method, args) => {
        if (method === 'torrent-set') writes.push(args);
      };
      await selectTorrent(page, open, mobile, ids[0], name);
      const button = page.locator(mobile ? '#toolbar_tiers' : '#selection-summary [data-action=trackerTiers]');
      const panel = page.locator('#inspector-trackerTiers');
      const rows = panel.locator('.tier-row');
      const groups = panel.locator('.tier-group');
      const preview = panel.locator('button.tier-preview');
      const save = panel.locator('.tier-save');
      const consent = panel.locator('.tier-consent input');
      const enter = async value => {
        const input = panel.locator('#tracker-new-address');
        assert.equal(await input.getAttribute('type'), 'password');
        assert.equal(await input.inputValue(), '');
        await input.fill(value);
        await panel.locator('.tier-accept').click();
      };
      await button.click();
      await rows.nth(1).waitFor();
      assert.match(await panel.innerText(), /私有种子/);
      assert.ok(await preview.isDisabled());
      await panel.locator('.tier-up').last().click();
      assert.match(await rows.first().innerText(), /backup\.example/);
      await rows.first().locator('select').selectOption('1');
      assert.equal(await groups.count(), 1);
      await rows.last().locator('select').selectOption('1');
      assert.equal(await groups.count(), 2);
      await groups.last().locator('.tier-removeGroup').click();
      assert.equal(await groups.count(), 1);
      await panel.locator('.tier-undo').click();
      assert.equal(await groups.count(), 2);
      await rows.first().locator('.tier-edit').click();
      await enter(fallback);
      await panel.getByText('地址已存在。').waitFor();
      await panel.locator('.tier-cancel').click();
      await panel.locator('.tier-newGroup').click();
      await enter(added);
      await preview.click();
      await panel.locator('.tier-back').click();
      await preview.click();
      assert.ok(await save.isDisabled());
      assert.doesNotMatch(await panel.evaluate(el => el.outerHTML), /secret-|passkey/);
      assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      assert.equal(await list(), before);
      assert.deepEqual(writes, []);
      await consent.check();
      await save.click();
      await panel.getByText(/已保存分组/).waitFor();
      const expected = before + '\n' + added + '\n';
      assert.equal(await list(), expected);
      assert.deepEqual(writes, [{ ids: hashes, trackerList: expected }]);
      await panel.locator('.tier-reload').click();
      await groups.nth(2).waitFor();
      await groups.last().locator('.tier-removeGroup').click();
      await preview.click();
      await rpc('torrent-set', { ids: hashes, trackerList: before });
      await save.click();
      await panel.getByText(/已有变化/).waitFor();
      assert.equal(writes.length, 1);
      assert.equal(await list(), before);
      await panel.locator('.inspect-close').click();
      await panel.waitFor({ state: 'detached' });
      if (!mobile) {
        await page.evaluate(() => system.panel.layout_body.layout('expand', 'south'));
        await page.locator('#torrent-attribute-tabs').waitFor();
        // A refresh can retain the selected row. Clicking it again deselects
        // the task before the newly expanded panel has loaded its details.
        const row = page.locator('#m_list .datagrid-view2 tr.datagrid-row').filter({ hasText: name });
        if (!await row.evaluate(el => el.classList.contains('datagrid-row-selected'))) {
          await row.locator('td[field=name]').click();
        }
        await page.locator('#torrent-attribute-value-name').filter({ hasText: name }).waitFor();
        await page.locator('#piece-inspect').click();
        await page.locator('#inspector-pieces .inspect-close').click();
        await page.locator('#torrent-attribute-tabs .tabs-title').nth(1).click();
        await page.locator('#torrent-attribute-servers').getByText(/site\.example/).first().waitFor();
        assert.doesNotMatch(await page.content(), /secret-original|secret-one/);
        await page.locator('#tracker-tiers-open').click();
        await groups.nth(1).waitFor();
        await panel.locator('.inspect-close').click();
      }
      assert.doesNotMatch(await page.evaluate(() => JSON.stringify(localStorage)), /secret-|passkey/);
    });
  }

  test(fixture.version + ' • public defaults stay separate from per-torrent addresses in ' + engine, async t => {
    const { page, open, hashes, ids, add, state, rpc } = await setup(t, isolated(fixture));
    const url = 'https://default.example.invalid/announce';
    const defaults = (await rpc('session-get'))['default-trackers'];
    await rpc('session-set', { 'default-trackers': url });
    t.after(() => rpc('session-set', { 'default-trackers': defaults }));
    const name = await add({ isPrivate: false });
    await add();
    await selectTorrent(page, open, false, ids[0], name);
    const panel = page.locator('#inspector-trackerTiers');
    const button = page.locator('#selection-summary [data-action=trackerTiers]');
    await button.click();
    await panel.getByText('公开种子', { exact: true }).waitFor();
    assert.doesNotMatch(await panel.innerText(), /default\.example/);
    await panel.locator('.tier-up').last().click();
    await panel.locator('.tier-preview').click();
    assert.equal(await panel.locator('.tier-consent').count(), 0);
    await panel.locator('.tier-save').click();
    await panel.getByText(/已保存分组/).waitFor();
    await panel.locator('.inspect-close').click();
    await panel.waitFor({ state: 'detached' });
    const read = async hash => (await rpc('torrent-get', { ids: [hash], fields: ['name', 'trackerList'] })).torrents[0];
    assert.doesNotMatch((await read(hashes[0])).trackerList, /default\.example/);
    const before = await read(hashes[1]);
    await page.reload();
    await page.locator('#m_list .datagrid-view2 tr.datagrid-row').filter({ hasText: before.name })
      .locator('input[type=checkbox]').click();
    await button.click();
    await panel.locator('.tier-newGroup').click();
    await panel.locator('#tracker-new-address').fill(url);
    await panel.locator('.tier-accept').click();
    await panel.locator('.tier-preview').click();
    await panel.locator('.tier-consent input').check();
    await panel.locator('.tier-save').click();
    await panel.getByText(/公共默认列表/).waitFor();
    assert.equal(state.calls.filter(m => m === 'torrent-set').length, 1);
    assert.deepEqual(await read(hashes[1]), before);
  });
}

for (const fixture of fixtures) {
  test(fixture.version + ' • encryption preference round trip in ' + engine, async t => {
    const { page, open, rpc, state } = await setup(t, isolated(fixture));
    const original = (await rpc('session-get')).encryption;
    t.after(() => rpc('session-set', { encryption: original }));
    const writes = [];
    state.intercept = (method, args, wire) => {
      if (method === 'session-set' && Object.keys(args).length === 1 &&
          args.encryption === (fixture.rpc >= 18 ? 'allowed' : 'tolerated')) {
        writes.push(wire.method);
        return false;
      }
    };
    await open();
    await page.waitForFunction(() => window.system?.uiIsInitialized && !system.reloading);
    const saved = await page.evaluate(() => transmission.saveSession({ encryption: 'tolerated' }));
    assert.equal(saved.encryption, 'tolerated');
    assert.equal((await rpc('session-get')).encryption, 'tolerated');
    assert.deepEqual(writes, [fixture.rpc >= 18 ? 'session_set' : 'session-set']);
  });

  test(fixture.version + ' • network tests keep draft ports separate from settings in ' + engine, async t => {
    const { page, open, rpc, state } = await setup(t, isolated(fixture));
    const initial = await rpc('session-get');
    const port = initial['peer-port'];
    const draft = port === 51414 ? 51415 : 51414;
    const modern = fixture.rpc >= 18;
    const choice = modern ? { preferred_transports: ['tcp', 'utp'] } : { 'utp-enabled': !initial['utp-enabled'] };
    const restore = modern ? { preferred_transports: initial.preferred_transports } : { 'utp-enabled': initial['utp-enabled'] };
    t.after(() => rpc('session-set', { 'peer-port': port, ...restore }));
    const tests = [], writes = [];
    let mode = 'offline-daemon';
    state.intercept = (method, args) => {
      if (method === 'port-test') {
        tests.push(args);
        // Only disposable daemons on internal Docker networks run a real test.
        if (mode === 'offline-daemon') return false;
        if (mode === 'offline-browser') return 'offline';
        if (mode === 'rejected') return { json: { result: 'refused secret-test-value' } };
        if (mode === 'invalid') return success({ ip_protocol: 'other', 'port-is-open': null });
        return success({ ...args, 'port-is-open': args.ip_protocol !== 'ipv6' });
      }
      if (method === 'session-set') {
        writes.push(args);
        if (args['peer-port'] === draft && Object.keys(args).length === 2 &&
            Object.entries(choice).every(([key, value]) => JSON.stringify(value) === JSON.stringify(args[key]))) return false;
      }
    };
    await open();
    await page.locator('#status_version').filter({ hasText: fixture.version }).waitFor();
    const settings = async () => {
      await page.locator('#toolbar_config').click();
      await page.locator('#system-config-tabs .tabs-title').nth(1).click();
      await page.locator('#network-tests').waitFor();
    };
    await settings();
    const input = page.locator('#peer-port');
    const test = page.locator('#system-config-test-port');
    const save = page.locator('#system-config-button-save');
    const results = page.locator('.port-results');
    const selector = page.locator('#preferred-transports');
    const utp = page.locator('#utp-enabled');
    assert.equal(await selector.isVisible(), modern);
    assert.equal(await utp.isVisible(), !modern);
    assert.equal(await page.locator('#port-test-ipv4').isVisible(), modern);
    assert.equal(await page.locator('#port-test-ipv6').isVisible(), modern);
    assert.equal(await input.inputValue(), String(port));
    await input.fill(String(draft));
    await page.locator('.port-hint').filter({ hasText: new RegExp('尚未保存.*' + port) }).waitFor();
    await test.click();
    await results.getByText(/无响应/).first().waitFor();
    assert.doesNotMatch(await results.innerText(), /关闭/);
    assert.deepEqual(tests.splice(0), modern ? [{ ip_protocol: 'ipv4' }, { ip_protocol: 'ipv6' }] : [{}]);
    mode = 'success';
    await test.dblclick();
    await results.locator('[data-status=open]').waitFor();
    assert.match(await results.innerText(), new RegExp(port + '.*开放'));
    assert.equal(await results.locator('[data-status=closed]').count(), modern ? 1 : 0);
    assert.deepEqual(tests.splice(0), modern ? [{ ip_protocol: 'ipv4' }, { ip_protocol: 'ipv6' }] : [{}]);
    if (modern) {
      await page.locator('#port-test-ipv6').click();
      await results.locator('[data-status=closed]').waitFor();
      assert.equal(await results.locator('[data-status=open]').count(), 0);
      await page.locator('#port-test-ipv4').click();
      await results.locator('[data-status=open]').waitFor();
      assert.deepEqual(tests.splice(0), [{ ip_protocol: 'ipv6' }, { ip_protocol: 'ipv4' }]);
    }
    for (const [behavior, status] of [['offline-browser', 'offline'], ['rejected', 'failed'], ['invalid', 'invalid']]) {
      mode = behavior;
      await test.click();
      await results.locator('[data-status=' + status + ']').first().waitFor();
      assert.doesNotMatch(await results.innerText(), /关闭|secret-test-value/);
    }
    assert.equal((await rpc('session-get'))['peer-port'], port);
    assert.equal(await input.inputValue(), String(draft));
    await input.fill('70000');
    await save.click();
    await results.locator('[data-status=invalidPort]').waitFor();
    assert.deepEqual(writes, []);
    await input.fill(String(draft));
    if (modern) await selector.selectOption('tcp,utp');
    else await utp.setChecked(choice['utp-enabled']);
    await save.click();
    await save.waitFor({ state: 'hidden' });
    assert.deepEqual(writes, [{ 'peer-port': draft, ...choice }]);
    const saved = await rpc('session-get');
    assert.equal(saved['peer-port'], draft);
    if (modern) assert.deepEqual(saved.preferred_transports, choice.preferred_transports);
    else assert.equal(saved['utp-enabled'], choice['utp-enabled']);
    await settings();
    if (modern) assert.equal(await selector.inputValue(), 'tcp,utp');
    assert.equal(await input.inputValue(), String(draft));
    await page.locator('#system-config-button-cancel').click();
    assert.equal(writes.length, 1);
  });
}

test('large tracker lists only expand the active destination menu in ' + engine, async t => {
  const { page, open, ids, add, hashes, state } = await setup(t, isolated(fixtures[1]));
  const name = await add();
  const trackerList = Array.from({ length: 180 }, (_, i) => 'https://tracker' + i + '.invalid/announce').join('\n\n');
  state.intercept = (method, args) => {
    if (method === 'torrent-get' && args.fields.includes('trackerList')) {
      return success({ torrents: [{ hashString: hashes[0], name, trackerList, isPrivate: false, metadataPercentComplete: 1 }] });
    }
  };
  await selectTorrent(page, open, false, ids[0], name);
  await page.locator('#selection-summary [data-action=trackerTiers]').click();
  const panel = page.locator('#inspector-trackerTiers');
  const pickers = panel.locator('.tier-row select');
  await pickers.nth(179).waitFor({ state: 'attached' });
  assert.equal(await panel.locator('option').count(), 180);
  await pickers.nth(7).focus();
  assert.equal(await pickers.nth(7).locator('option').count(), 180);
  await pickers.nth(160).focus();
  assert.equal(await panel.locator('option').count(), 359);
  await pickers.nth(160).selectOption('0');
  assert.equal(await panel.locator('.tier-group').count(), 179);
  assert.match(await panel.locator('.tier-group').first().innerText(), /tracker160\.invalid/);
  await panel.locator('.inspect-close').click();
  assert.ok(!state.calls.includes('torrent-set'));
});
