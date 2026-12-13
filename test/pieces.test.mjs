import assert from 'node:assert/strict';
import test from 'node:test';
import { featureClient } from './feature-client.mjs';

const hash = 'e'.repeat(40);
const fixture = (values = {}) => ({
  hashString: hash, name: 'Example', status: 4, metadataPercentComplete: 1,
  pieceCount: 4, pieceSize: 16384, availability: [-1, 2, 0, -1],
  files: [
    { name: 'one', length: 20000, begin_piece: 0, end_piece: 2 },
    { name: 'empty', length: 0, begin_piece: 1, end_piece: 1 },
    { name: 'two', length: 17000, begin_piece: 1, end_piece: 3 },
    { name: 'three', length: 20000, begin_piece: 2, end_piece: 4 }
  ], wanted: [1, 0, true, false], ...values
});

test('4.1 maps a shared piece to every nonempty file and respects exclusive ends', async () => {
  const client = featureClient('pieces');
  client.rpc = async (method, args) => {
    assert.equal(method, 'torrent-get');
    assert.deepEqual(Array.from(args.ids), [hash]);
    assert.ok(args.fields.includes('files') && args.fields.includes('wanted'));
    return { torrents: [fixture()] };
  };
  const data = await client.pieces.read(hash);
  assert.equal(data.owned, 2);
  assert.equal(data.available, 1);
  assert.equal(data.absent, 1);
  assert.deepEqual(Array.from(data.filesAt(1), f => f.name), ['one', 'two']);
  assert.deepEqual(Array.from(data.filesAt(2), f => f.name), ['two', 'three']);
  assert.equal(data.filesAt(2)[1].skipped, true);
  assert.deepEqual(Array.from(data.filesAt(3), f => f.name), ['three']);
});

test('4.0 reads just the selected task and older versions never request availability', async () => {
  const client = featureClient('pieces', 17);
  let calls = 0;
  client.rpc = async (_, args) => {
    calls++;
    assert.ok(!args.fields.includes('files') && !args.fields.includes('wanted'));
    return { torrents: [fixture({ files: undefined })] };
  };
  assert.equal((await client.pieces.read(hash)).filesAt, null);
  await assert.rejects(client.pieces.read(''), /invalid/);
  client.capabilities = client.rpcCapabilities({ 'rpc-version': 16 });
  await assert.rejects(client.pieces.read(hash), /unsupported/);
  assert.equal(calls, 1);
});

test('missing, malformed or stale piece data cannot appear as zero sources', async () => {
  const client = featureClient('pieces');
  for (const availability of [null, [0], [-2,1,0,1], [1,1.1,1,1], [1,'0',0,0]]) {
    assert.throws(() => client.pieces.analyse(fixture({ availability })), /unavailable/);
  }
  assert.throws(() => client.pieces.analyse(fixture({ metadataPercentComplete: 0, pieceCount: 0 })), /metadata/);
  assert.equal(client.pieces.analyse(fixture({ files: [{name:'bad',length:1,begin_piece:2,end_piece:7}] })).filesAt, null);
  client.rpc = async () => ({ torrents: [fixture({ hashString: '0'.repeat(40) })] });
  await assert.rejects(client.pieces.read(hash), /changed/);
});

test('the overview preserves a single source-free piece and counts a short last block exactly', () => {
  const client = featureClient('pieces');
  const availability = Array(100001).fill(-1);
  availability[93] = 8;
  availability[94] = 0;
  const data = client.pieces.analyse(fixture({ pieceCount: availability.length, availability, files: [] }));
  assert.ok(data.blocks.length <= 320);
  assert.equal(data.blocks[0].absent, 1);
  assert.equal(data.blocks[0].available, 1);
  assert.equal(data.blocks.at(-1).end, availability.length);
  assert.equal(data.blocks.reduce((sum, b) => sum + b.owned + b.available + b.absent, 0), availability.length);
  assert.equal(data.owned, 99999);
});
