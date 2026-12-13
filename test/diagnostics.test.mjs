import assert from 'node:assert/strict';
import test from 'node:test';
import { fixtures } from './lab.mjs';
import { isolated } from './isolated.mjs';
import { engine, setup } from './ui.mjs';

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
      await open();
      if (mobile) {
        await page.locator('#count-all').click();
        await page.locator('label[for="torrent-' + ids[0] + '"]').click();
      } else {
        await page.locator('#m_list .datagrid-view2 tr.datagrid-row').filter({ hasText: name })
          .locator('input[type=checkbox]').click();
      }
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
