import { readRequest, replyFor } from './wire.mjs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium, firefox, webkit } from 'playwright-core';
import { connect, metainfo } from './lab.mjs';

const engines = { chrome: chromium, firefox, webkit };
export const engine = process.env.TWC_ENGINE || 'chrome';
export const launch = () => engines[engine].launch({ channel: engine === 'chrome' ? 'chrome' : undefined, timeout: 30000 });

export async function setup(t, fixture, mobile = false) {
  const rpc = await connect(fixture);
  const origin = 'http://127.0.0.1:' + fixture.port;
  const browser = await launch();
  t.diagnostic(engine + ' ' + browser.version());
  const hashes = [];
  const ids = [];
  const errors = [];
  t.after(async () => {
    await browser.close();
    if (hashes.length) await rpc('torrent-remove', { ids: hashes, 'delete-local-data': false });
    assert.deepEqual(errors, []);
  });
  const page = await browser.newPage({
    locale: 'zh-CN', hasTouch: mobile, isMobile: mobile && engine !== 'firefox',
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => errors.push(error.message));
  const state = { calls: [], intercept: null };
  await page.route('**/*', route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.endsWith('/rpc')) {
      const wire = JSON.parse(req.postData() || '{}');
      const body = readRequest(wire);
      const method = body.method || 'challenge';
      const args = body.arguments || {};
      state.calls.push(method);
      if (fixture.rpc < 18 && ('sequential_download' in args || args.fields?.includes('sequential_download'))) {
        errors.push('Unsupported sequential download field in ' + method);
        return route.abort();
      }
      const override = state.intercept?.(method, args, wire);
      if (override === 'offline') return route.abort();
      if (override === false) return route.continue();
      if (override?.json) return route.fulfill({ ...override, json: replyFor(wire, override.json) });
      if (override) return route.fulfill(override);
      if (!['session-get', 'session-stats', 'free-space', 'torrent-get', 'challenge'].includes(method)) {
        const allowed = ['torrent-set', 'torrent-start', 'torrent-stop'].includes(method) &&
          Array.isArray(args.ids) && args.ids.length && args.ids.every(id => hashes.includes(id) || ids.includes(id));
        if (!allowed) {
          errors.push('Unexpected change: ' + method);
          return route.abort();
        }
      }
    }
    return route.continue();
  });
  await page.addInitScript(() => {
    if (localStorage['transmission-web-control.system']) return;
    localStorage['transmission-web-control.system'] = JSON.stringify({
      defaultSelectNode: 'torrent-all', autoReload: false,
    });
  });
  const open = () => page.goto(origin + '/transmission/web/index' + (mobile ? '.mobile' : '') + '.html?lang=zh-CN');
  const read = async () => (await rpc('torrent-get', { ids: hashes,
    fields: ['id', 'name', 'status', 'hashString', 'uploadLimited', 'uploadLimit', 'peer-limit', 'metadataPercentComplete'] })).torrents;
  async function add({ announce, isPrivate } = {}) {
    const name = 'RC-' + randomUUID();
    const row = (await rpc('torrent-add', { metainfo: metainfo(name, false, announce, isPrivate), paused: true }))['torrent-added'];
    hashes.push(row.hashString);
    ids.push(row.id);
    return name;
  }
  return { page, state, rpc, hashes, ids, read, add, open };
}
