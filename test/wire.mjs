// Test-side bridge for fixtures and browser route guards written in the app's
// original vocabulary. Protocol tests assert raw bodies without this bridge.
import assert from 'node:assert/strict';

const aliases = {
  peer_limit: 'peer-limit', download_dir: 'download-dir', cache_size_mib: 'cache-size-mb',
  sequential_download: 'sequential_download', ip_protocol: 'ip_protocol',
  preferred_transports: 'preferred_transports', delete_local_data: 'delete-local-data',
  files_unwanted: 'files-unwanted', files_wanted: 'files-wanted',
  priority_high: 'priority-high', priority_normal: 'priority-normal', priority_low: 'priority-low',
};

function legacy(key, method) {
  if (method === 'torrent-get' && key === 'download_dir') return 'downloadDir';
  if (Object.hasOwn(aliases, key)) return aliases[key];
  if (key.startsWith('speed_limit_') || (method === 'session-set' && !key.startsWith('seed_ratio_'))) {
    return key.replaceAll('_', '-');
  }
  return key.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
}

export function readRequest(body) {
  if (!body.jsonrpc) return body;
  assert.equal(body.jsonrpc, '2.0');
  assert.ok(Number.isSafeInteger(body.id));
  const method = body.method.replaceAll('_', '-');
  const args = {};
  for (const [key, value] of Object.entries(body.params)) {
    if (key === 'fields') args.fields = value.map(field => legacy(field, method));
    else if (key === 'ids' && value === 'recently_active') args.ids = 'recently-active';
    else args[legacy(key, method)] = value;
  }
  return { method, arguments: args };
}

function snake(key) {
  if (key === 'isUTP') return 'is_utp';
  if (key === 'cache-size-mb') return 'cache_size_mib';
  return key.replaceAll('-', '_').replace(/[A-Z]/g, c => '_' + c.toLowerCase());
}

function convert(value) {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(convert);
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [snake(key), convert(item)]));
}

export function replyFor(body, legacyReply) {
  if (!body.jsonrpc || legacyReply.jsonrpc) return legacyReply;
  const envelope = { jsonrpc: '2.0', id: body.id };
  if (legacyReply.result !== 'success') return { ...envelope, error: { code: 1, message: legacyReply.result } };
  const result = convert(legacyReply.arguments || {});
  if (Array.isArray(result.torrents?.[0])) result.torrents[0] = result.torrents[0].map(snake);
  return { ...envelope, result };
}

export function isAdd(request) {
  return request.url().endsWith('/rpc') && readRequest(JSON.parse(request.postData() || '{}')).method === 'torrent-add';
}

export async function addResult(response) {
  const body = await response.json();
  if (!body.jsonrpc) return body.arguments;
  const reply = {};
  for (const kind of ['added', 'duplicate']) {
    const row = body.result['torrent_' + kind];
    if (row) reply['torrent-' + kind] = { ...row, hashString: row.hash_string };
  }
  return reply;
}
