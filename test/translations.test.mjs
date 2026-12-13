import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';

const read = (file) => readFileSync(file, 'utf8');
const src = 'prototype/src/';
const translations = JSON.parse(read(src + 'messages.json'));
test('English and Traditional Chinese messages cover the modern controls and preserve placeholders', () => {
  const tokens = (text) => (text.match(/\{\d+\}/g) || []).sort();
  for (const [key, pair] of Object.entries(translations)) {
    assert.equal(pair.length, 2, key);
    for (const text of pair) {
      assert.ok(typeof text === 'string' && text.trim(), key);
      assert.deepEqual(tokens(text), tokens(key), key);
    }
  }
  // Include indirect keys (e.g. statuses and setting descriptors), but exclude
  // language names and the actual sample torrent names in the offline demo.
  for (const file of readdirSync(src).filter((f) => /\.(vue|ts)$/.test(f))) {
    const input = read(src + file).split('export const labels = [')[0];
    for (const [, key] of input.matchAll(/'([^'\n]*\p{Script=Han}[^'\n]*)'/gu)) {
      if (!['简体中文', '繁體中文'].includes(key)) assert.ok(Object.hasOwn(translations, key), file + ' ' + key);
    }
  }
});
test('every classic language has a caption for switching to the new interface', () => {
  const path = 'src/tr-web-control/i18n/';
  for (const file of readdirSync(path).filter((f) => f.endsWith('.json'))) {
    const locale = JSON.parse(read(path + file).replace(/^\uFEFF/, ''));
    assert.ok(locale.toolbar['ui-modern'].trim(), file);
  }
});
