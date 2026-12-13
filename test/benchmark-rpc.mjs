// Deterministic Transmission 4.1.5 RPC workload. Never uses a real daemon.
import assert from 'node:assert/strict';
import { replyFor, readRequest } from './wire.mjs';
import { createHash } from 'node:crypto';

export const phases = ['initial', 'idle', 'changed', 'full', 'renew'];
export const speed = 512 * 1024;
const epoch = 1700000000;
const directory = '/bench';

function tracker(site, tier) {
  const host = 'site-' + site + '.invalid';
  return {
    id: site, tier, host, sitename: host, isBackup: false,
    announce: 'https://' + host + '/announce', scrape: 'https://' + host + '/scrape',
    announceState: 1, scrapeState: 1, downloadCount: 725, downloader_count: 1,
    hasAnnounced: true, hasScraped: true, leecherCount: 1, seederCount: 32,
    lastAnnounceSucceeded: true, lastAnnounceResult: 'Success', lastAnnouncePeerCount: 8,
    lastAnnounceTimedOut: false, lastAnnounceStartTime: epoch - 120, lastAnnounceTime: epoch - 119,
    lastScrapeResult: 'Success', lastScrapeStartTime: epoch - 120, lastScrapeSucceeded: true,
    lastScrapeTime: epoch - 119, lastScrapeTimedOut: false,
    nextAnnounceTime: epoch + 1800, nextScrapeTime: epoch + 1800,
  };
}

function torrent(id) {
  const active = id % 20 === 1;
  const status = active ? 4 : id % 5 === 0 ? 0 : 6;
  const totalSize = (64 + id * 7919 % 65521) * 1024 ** 2;
  const downloadedEver = active ? totalSize / 2 : totalSize;
  const site = id % 12;
  return {
    id, hashString: createHash('sha1').update('bench-' + id).digest('hex'),
    name: (id % 10 === 0 ? 'Survey' : 'Archive') + ' · 样本 ' + String(id).padStart(5, '0') + ' - Dataset.tar',
    sizeWhenDone: totalSize, peersConnected: active ? 2 : 0, eta: active ? 1800 : -1,
    downloadLimit: 100, downloadLimited: false, uploadLimit: 100, uploadLimited: false,
    totalSize, downloadedEver, uploadedEver: downloadedEver * 2, uploadRatio: 2,
    percentDone: active ? 0.5 : 1, status, leftUntilDone: totalSize - downloadedEver,
    rateDownload: active ? speed : 0, rateUpload: 0, peersGettingFromUs: 0, peersSendingToUs: active ? 2 : 0,
    downloadDir: directory + '/volume-' + id % 3 + '/set-' + id % 24,
    group: 'group-' + id % 4, labels: ['label-' + id % 10], sequential_download: false,
    trackerStats: [tracker(site, 0), tracker((site + 5) % 12, 1)],
    error: 0, errorString: '', recheckProgress: 0, queuePosition: id - 1,
    editDate: 0, addedDate: epoch - id * 60, doneDate: active ? 0 : epoch - id * 60 + 10, activityDate: epoch - id,
  };
}

export function workload(count) {
  assert.ok(Number.isInteger(count) && count >= 100 && count % 100 === 0);
  const rows = Array.from({ length: count }, (_, i) => torrent(i + 1));
  const changed = rows.filter(row => row.rateDownload).map(row => ({ ...row, rateDownload: speed * 2 }));
  const latest = rows.map(row => row.rateDownload ? changed[(row.id - 1) / 20] : row);
  const stats = { uploadedBytes: 0, downloadedBytes: 0, filesAdded: count, sessionCount: 1, secondsActive: 600 };
  // Warm the encoded response cache before timing. Project exactly the fields
  // requested by this build so a smaller field list also produces fewer bytes.
  const cache = new Map();
  function read(phase, method, args) {
    assert.ok(phases.includes(phase));
    switch (method) {
      case 'session-get':
        return { 'rpc-version': 19, 'rpc-version-semver': '6.0.1', version: '4.1.5', 'download-dir': directory,
          'alt-speed-enabled': false, sequential_download: false, preferred_transports: ['utp', 'tcp'], 'default-trackers': '' };
      case 'session-stats':
        return { torrentCount: count, activeTorrentCount: count * 4 / 5, pausedTorrentCount: count / 5,
          downloadSpeed: changed.length * speed * (['initial', 'idle'].includes(phase) ? 1 : 2),
          uploadSpeed: 0, 'current-stats': stats, 'cumulative-stats': stats };
      case 'free-space':
        return { path: directory, 'size-bytes': 2 ** 40 };
      case 'torrent-get': {
        const incremental = phase === 'idle' || phase === 'changed';
        assert.equal(args.ids, incremental ? 'recently-active' : undefined);
        const source = { initial: rows, idle: [], changed, full: latest, renew: latest }[phase];
        for (const key of args.fields) assert.ok(Object.hasOwn(rows[0], key), 'Unsupported field ' + key);
        const torrents = args.format === 'table'
          ? [args.fields, ...source.map(row => args.fields.map(key => row[key]))]
          : source.map(row => Object.fromEntries(args.fields.map(key => [key, row[key]])));
        return { torrents, ...(incremental ? { removed: [] } : {}) };
      }
      default: throw new Error('Unexpected RPC ' + method);
    }
  }

  return (phase, message, warmup = false) => {
    const { method, arguments: args = {} } = readRequest(message);
    const key = JSON.stringify([phase, message]);
    if (!cache.has(key)) {
      assert.ok(warmup, 'Unwarmed request ' + key);
      const data = read(phase, method, args);
      const encode = payload => Buffer.from(JSON.stringify(replyFor(message, { result: 'success', arguments: payload })));
      const body = encode(data);
      let trackerBytes = 0;
      if (method === 'torrent-get' && args.fields.includes('trackerStats')) {
        const fields = args.fields.filter(key => key !== 'trackerStats');
        trackerBytes = body.length - encode(read(phase, method, { ...args, fields })).length;
      }
      const rows = data.torrents && data.torrents.length - Number(args.format === 'table');
      cache.set(key, { body, trackerBytes, rows });
    }
    return cache.get(key);
  };
}
