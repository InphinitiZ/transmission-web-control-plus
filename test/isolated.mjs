import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { before, after } from 'node:test';
import { fixtures } from './lab.mjs';

// Tests that persist groups or change session defaults need disposable daemons.
const project = 'twc-isolated-' + randomUUID();
const compose = (...args) => execFileSync('docker',
  ['compose', '-p', project, '-f', 'compose.test.yaml', '-f', '-', ...args], {
    encoding: 'utf8', input: `services:
  web:
    ports: !override ["127.0.0.1::9405", "127.0.0.1::9415"]
  tr405:
    volumes: ["./dist:/twc:ro"]
  tr415:
    volumes: ["./dist:/twc:ro"]
`,
  }).trim();
before(() => { compose('up', '-d', '--no-build', '--pull', 'never', '--wait', '--wait-timeout', '60'); });
after(() => { compose('down'); });

export function isolated(fixture) {
  const address = compose('port', 'web', String(fixture.port));
  assert.match(address, /^127\.0\.0\.1:\d+$/);
  const port = Number(address.split(':')[1]);
  assert.ok(!fixtures.some(other => other.port === port));
  return { ...fixture, port };
}
