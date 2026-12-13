// Exercise Linux Firefox or WebKit against the same disposable daemons as Chrome.
// No host network, daemon socket, browser profile or writeable source mount.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compose, start } from './compose.mjs';

const version = JSON.parse(readFileSync('node_modules/playwright-core/package.json')).version;
const suites = [
  'modern',
  'alpha',
  'management',
  'settings',
  'diagnostics',
  'groups',
  'sequential',
  'refresh',
  'beta',
  'browser',
  'rc',
];
const [engine, ...selected] = process.argv.slice(2);
assert.ok(['firefox', 'webkit'].includes(engine), 'Unknown browser');
assert.ok(
  selected.every((name) => suites.includes(name)),
  'Unknown test suite',
);

for (const name of selected.length ? selected : suites) {
  try {
    start();
    const web = compose('ps', '-q', 'web');
    assert.match(web, /^[0-9a-f]{64}$/);
    execFileSync(
      'docker',
      [
        'run',
        '--rm',
        '--network',
        'container:' + web,
        '-u',
        'pwuser',
        ...['test', 'dist', 'node_modules/playwright-core'].flatMap((path) => [
          '-v',
          resolve(path) + ':/twc/' + path + ':ro',
        ]),
        '-w',
        '/twc',
        '-e',
        'TWC_ENGINE=' + engine,
        '-e',
        'TWC_ISOLATED_CONTAINER=1',
        'mcr.microsoft.com/playwright:v' + version + '-noble',
        'node',
        '--test',
        'test/' + name + '.test.mjs',
      ],
      { stdio: 'inherit' },
    );
  } finally {
    compose('down');
  }
}
