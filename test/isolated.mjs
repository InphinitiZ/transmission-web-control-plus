import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { before, after } from 'node:test';
import { fixtures } from './lab.mjs';
import { compose, start } from './compose.mjs';

// The Linux browser runner already owns a fresh Compose project. Its
// browser sees the web container's internal ports, not the host's ports.
const inside = process.env.TWC_ISOLATED_CONTAINER === '1' && existsSync('/.dockerenv');
if (!inside) {
  before(() => { start(); });
  after(() => { compose('down'); });
}

export function isolated(fixture) {
  if (inside) return fixture;
  const address = compose('port', 'web', String(fixture.port));
  assert.match(address, /^127\.0\.0\.1:\d+$/);
  const port = Number(address.split(':')[1]);
  assert.ok(!fixtures.some(other => other.port === port));
  return { ...fixture, port };
}
