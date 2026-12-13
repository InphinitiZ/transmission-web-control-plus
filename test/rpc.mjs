import { readRequest, replyFor } from './wire.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';

const sessionHeader = 'X-Transmission-Session-Id';
const stats = { uploadedBytes: 0, downloadedBytes: 0, filesAdded: 2, sessionCount: 1, secondsActive: 60 };

function torrent(id, trackerId) {
  return {
    id, name: 'Demo ' + id, hashString: String(id).padStart(40, '0'), labels: [],
    status: 4, totalSize: 4096, leftUntilDone: 2048, percentDone: 0.5,
    downloadDir: '/demo', rateDownload: 128, rateUpload: 0, uploadRatio: 0,
    downloadedEver: 2048, uploadedEver: 0, error: 0, errorString: '',
    editDate: 0, addedDate: 1700000000, doneDate: 0, activityDate: 1700000001, queuePosition: id,
    peersGettingFromUs: 0, peersSendingToUs: 1, recheckProgress: 0,
    isPrivate: false, trackerList: 'https://tracker.example.invalid/announce\n',
    trackers: [{ id: trackerId, tier: 0, announce: 'https://tracker.example.invalid/announce' }],
    trackerStats: [{
      id: trackerId, host: 'https://tracker.example.invalid',
      announce: 'https://tracker.example.invalid/announce', announceState: 1,
      lastAnnounceSucceeded: true, lastAnnounceResult: 'Success', leecherCount: 0, seederCount: 1,
    }],
  };
}

// All requests finish in memory. The real jQuery code handles parsing, headers and retries.
export function mockTransport(window, directory) {
  const mock = {
    token: 'session-1', challenges: 0, calls: [], errors: [], rpcVersion: 17,
    rows: [torrent(11, 37), torrent(12, 92)], removed: [],
  };
  function rpc({ method, arguments: args }) {
    switch (method) {
      case 'session-get':
        return { 'default-trackers': mock.defaults || '', 'download-dir': '/demo', 'rpc-version': mock.rpcVersion, version: '4.0.5', 'alt-speed-enabled': false };
      case 'session-stats':
        return { activeTorrentCount: mock.rows.length, pausedTorrentCount: 0,
          torrentCount: mock.rows.length, downloadSpeed: mock.downloadSpeed ?? 256, uploadSpeed: 0,
          'current-stats': stats, 'cumulative-stats': stats };
      case 'free-space':
        return { path: args.path, 'size-bytes': mock.freeSpace ?? 1024 ** 3 };
      case 'torrent-get': {
        const ids = args.ids === 'recently-active' ? mock.recentIds : args.ids;
        const rows = mock.rows.filter(row => !Array.isArray(ids) || ids.includes(row.id) || ids.includes(row.hashString));
        const torrents = rows.map(row => Object.fromEntries(args.fields.map(key => [key, row[key]])));
        const result = args.ids === 'recently-active' ? { torrents, removed: mock.removed } : { torrents };
        if (args.format === 'table') {
          // The order of the returned columns is authoritative.
          const header = [...args.fields].reverse();
          result.torrents = [header, ...torrents.map(row => header.map(key => row[key]))];
        }
        return result;
      }
      case 'torrent-set': {
        assert.equal(args.ids.length, 1);
        const row = mock.rows.find(item => item.hashString === args.ids[0]);
        assert.ok(row);
        if (args.labels !== undefined) {
          row.labels = args.labels;
        } else if (args.trackerList !== undefined) {
          row.trackerList = args.trackerList;
        } else {
          for (let i = 0; i < args.trackerReplace.length; i += 2) {
            const tracker = row.trackers.find(t => t.id === args.trackerReplace[i]);
            assert.ok(tracker);
            tracker.announce = args.trackerReplace[i + 1];
          }
        }
        return {};
      }
      default:
        throw new Error('Unexpected RPC method ' + method);
    }
  }

  window.jQuery.ajaxTransport('+*', options => ({
    send(headers, complete) {
      queueMicrotask(() => {
        try {
          const url = new URL(options.url, window.location.href);
          const json = data => complete(200, 'OK', { text: JSON.stringify(data) }, 'Content-Type: application/json');
          assert.equal(url.origin, window.location.origin);
          if (url.pathname === '/transmission/rpc') {
            assert.equal(options.type, 'POST');
            if (headers[sessionHeader] !== mock.token) {
              mock.challenges++;
              assert.ok(mock.challenges <= 3, 'Repeated session challenge');
              return complete(409, 'Conflict', {}, sessionHeader + ': ' + mock.token);
            }
            const wire = JSON.parse(options.data);
            const request = readRequest(wire);
            mock.calls.push(request);
            const respond = args => json(replyFor(wire, { result: 'success', arguments: args }));
            if (mock.intercept?.(request, complete, respond)) return;
            return respond(rpc(request));
          }
          const prefix = '/transmission/web/';
          assert.ok(url.pathname.startsWith(prefix), url.pathname);
          const file = resolve(directory, url.pathname.slice(prefix.length));
          assert.ok(file.startsWith(resolve(directory) + sep));
          const type = file.endsWith('.json') ? 'application/json' : 'text/javascript';
          complete(200, 'OK', { text: readFileSync(file, 'utf8') }, 'Content-Type: ' + type);
        } catch (error) {
          mock.errors.push(error);
        }
      });
    },
    abort() {},
  }));
  return mock;
}
