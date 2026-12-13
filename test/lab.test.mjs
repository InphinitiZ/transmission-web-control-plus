import { isolated } from './isolated.mjs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { connect, fixtures, metainfo } from './lab.mjs';

for (const fixture of fixtures) {
  test('Transmission ' + fixture.version + ' • WebUI and isolated torrent lifecycle', async t => {
    const rpc = await connect(isolated(fixture));
    const name = 'TWC-Lab-' + randomUUID();
    const added = await rpc('torrent-add', { metainfo: metainfo(name), paused: true });
    const torrent = added['torrent-added'];
    assert.equal(torrent?.name, name);
    assert.match(torrent.hashString, /^[0-9a-f]{40}$/i);
    // The hash ties every write to this run, even if a daemon restarts and reuses IDs.
    const ids = [torrent.hashString];
    const remove = () => rpc('torrent-remove', { ids, 'delete-local-data': false });
    let removed = false;
    t.after(async () => { if (!removed) await remove(); });

    const fields = ['id', 'hashString', 'status', 'files', 'wanted', 'isPrivate',
      'downloadDir', 'uploadLimit', 'uploadLimited', 'trackerList', 'trackerStats'];
    async function waitFor(status) {
      for (let i = 0; i < 50; i++) {
        const { torrents } = await rpc('torrent-get', { ids, fields });
        assert.equal(torrents.length, 1);
        if (torrents[0].status === status) return torrents[0];
        await delay(100);
      }
      assert.fail('Timed out waiting for torrent status ' + status);
    }

    const initial = await waitFor(0);
    assert.equal(initial.downloadDir, fixture.directory);
    assert.equal(initial.isPrivate, true);
    assert.equal(initial.files.length, 2);
    assert.equal(initial.trackerStats.length, 2);
    await rpc('torrent-set', { ids, 'files-unwanted': [1], uploadLimit: 42, uploadLimited: true });
    const changed = await waitFor(0);
    assert.deepEqual(changed.wanted.map(Boolean), [true, false]);
    assert.equal(changed.uploadLimit, 42);
    assert.equal(changed.uploadLimited, true);

    await rpc('torrent-start-now', { ids });
    await waitFor(4);
    await rpc('torrent-stop', { ids });
    await waitFor(0);
    const recent = () => rpc('torrent-get', { ids: 'recently-active', fields: ['hashString'] });
    assert.ok((await recent()).torrents.some(row => row.hashString === torrent.hashString));

    // The same announce URL sits at different positions in the two demo tasks.
    // Validate a tier-preserving replacement on our temporary torrent only.
    const url = 'https://old.example.invalid/announce';
    const lines = initial.trackerList.trimEnd().split('\n');
    assert.deepEqual(lines, [url, '', 'https://backup.example.invalid/announce']);
    const updated = ['https://new.example.invalid/announce', ...lines.slice(1)].join('\n');
    await rpc('torrent-set', { ids, trackerList: updated });
    assert.equal((await waitFor(0)).trackerList.trimEnd(), updated);

    await remove();
    removed = true;
    assert.deepEqual((await rpc('torrent-get', { ids, fields: ['id'] })).torrents, []);
    assert.ok((await recent()).removed.includes(torrent.id));
  });
}
