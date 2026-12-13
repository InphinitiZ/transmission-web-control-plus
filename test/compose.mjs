import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

// Tests that persist groups or change session defaults need disposable daemons.
const project = 'twc-isolated-' + randomUUID();
export const compose = (...args) => execFileSync('docker',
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
export const start = () => compose('up', '-d', '--no-build', '--pull', 'never', '--wait', '--wait-timeout', '60');
