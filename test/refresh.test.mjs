import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fixtures } from './lab.mjs';
import { isolated } from './isolated.mjs';
import { engine, setup } from './ui.mjs';

for (const fixture of fixtures) {
  for (const mobile of [false, true]) {
    test(fixture.version + ' • tracker polling in ' + engine + (mobile ? ' mobile' : ' desktop'), async t => {
      const { page, state, rpc, open, add, ids, hashes, read } = await setup(t, isolated(fixture), mobile);
      await add();
      await add();
      // Wait until private, paused samples finish their initial file checks.
      for (let retry = 0; retry < 50; retry++) {
        if ((await read()).every(row => row.status === 0)) break;
        await delay(100);
      }
      assert.deepEqual((await read()).map(row => row.status), [0, 0]);
      const reads = [];
      state.intercept = (method, args) => {
        if (method === 'torrent-get') reads.push(args);
      };
      await open();
      await page.waitForFunction(() => !system.reloading && transmission.torrents.count === 2);
      assert.equal(reads[0].format, 'table');
      assert.ok(reads[0].fields.includes('trackerStats'));
      const poll = async seconds => {
        reads.length = 0;
        await page.evaluate(async seconds => {
          system.lastSnapshot = Date.now() - 61000;
          system.lastTrackerSnapshot = Date.now() - seconds * 1000;
          await system.reloadData();
          if (!system.lastSnapshot || document.querySelector('#rpc-connection-error')) throw new Error('Failed poll');
        }, seconds);
      };
      await poll(61);
      assert.equal(reads.length, 1);
      assert.equal(reads[0].format, 'table');
      assert.ok(!reads[0].fields.includes('trackerStats'));

      // editDate has second resolution. Simulate a separate client changing one task.
      await delay(1100);
      await rpc('torrent-set', { ids: [hashes[0]], trackerList: 'https://updated.invalid/announce' });
      await poll(61);
      assert.equal(reads.length, 2);
      assert.ok(!reads[0].fields.includes('trackerStats'));
      assert.deepEqual(reads[1].ids, [ids[0]]);
      assert.deepEqual(reads[1].fields, ['id', 'hashString', 'trackerStats']);
      const site = await page.evaluate(() => {
        const tracker = Object.values(transmission.trackers).find(item => item.host.split(':')[0] === 'updated.invalid');
        return { id: tracker.nodeid, hashes: tracker.torrents.map(row => row.hashString) };
      });
      assert.deepEqual(site.hashes, [hashes[0]]);
      if (!mobile) {
        assert.ok(await page.evaluate(id => !!system.panel.left.tree('find', id), site.id));
        reads.length = 0;
        await page.locator('#toolbar_reload').click();
        await page.waitForFunction(() => !system.reloading && !!system.lastSnapshot);
        assert.ok(reads[0].fields.includes('trackerStats'));
      }
      await poll(121);
      assert.equal(reads.length, 1);
      assert.ok(reads[0].fields.includes('trackerStats'));
      assert.equal(reads[0].ids, undefined);
    });
  }
}
