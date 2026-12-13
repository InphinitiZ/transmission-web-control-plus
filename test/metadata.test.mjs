import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';
import { metainfo } from './lab.mjs';

// Run the browser's pure parser in Node without requiring a TypeScript loader.
const { code } = transformSync(readFileSync('prototype/src/metainfo.ts', 'utf8'), { loader: 'ts', format: 'esm' });
const { listMetainfo, choices, filePatch } = await import(
  'data:text/javascript;base64,' + Buffer.from(code).toString('base64')
);
const parse = (encoded) => listMetainfo(Buffer.from(encoded));
test('local preselection keeps original file indexes, UTF-8 names and exact priorities', () => {
  const rows = listMetainfo(Buffer.from(metainfo('测试 + beta'), 'base64'));
  assert.deepEqual(
    rows.map((r) => [r.name, r.length]),
    [
      ['测试 + beta/one.txt', 512],
      ['测试 + beta/two.txt', 512],
    ],
  );
  const draft = choices(rows);
  assert.deepEqual(filePatch(rows, draft), {});
  draft[0].priority = -1;
  draft[1].wanted = false;
  assert.deepEqual(filePatch(rows, draft), { 'priority-low': [0], 'files-unwanted': [1] });
  assert.throws(() => filePatch(rows, draft.slice(1)), /changed/);
  draft[0].wanted = false;
  assert.throws(() => filePatch(rows, draft), /empty/);
  assert.equal(rows[0].wanted, true);
});
test('single-file metadata, binary slices and empty files', () => {
  assert.equal(parse('d4:infod6:lengthi0e4:name1:x6:pieces3:a\0bee')[0].length, 0);
  assert.equal(parse('d4:infod4:name3:foo6:lengthi123eee')[0].name, 'foo');
});
test('corrupt lengths, path traversal, duplicate keys and excessive nesting fail before selection', () => {
  for (const text of [
    '',
    'd4:infod4:name1:x6:lengthi1ee',
    'd4:infod4:name1:x6:lengthi1eeed',
    'd4:infod4:name3:x/y6:lengthi1eee',
    'd4:infod4:name2:..6:lengthi1eee',
    'd4:infod4:name1:x6:lengthi-1eee',
    'd4:infod4:name1:x4:name1:y6:lengthi1eee',
    'd4:infod4:name1:x6:lengthi999999999999999999eee',
    '999999:bad',
    'l'.repeat(1200) + 'e'.repeat(1200),
  ])
    assert.throws(() => parse(text), /file/);
});
