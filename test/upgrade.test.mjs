import { isolated } from './isolated.mjs';
import { readRequest } from './wire.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { connect, fixtures, metainfo } from './lab.mjs';

const { version } = JSON.parse(readFileSync('package.json'));
const pkg = 'artifacts/twc-plus-' + version;
const install = (...args) => execFileSync('sh', ['release/install-tr-control.sh', ...args]);
function manifest(root) {
  return readdirSync(root, { recursive: true })
    .sort()
    .filter((name) => statSync(join(root, name)).isFile())
    .map((name) => [
      name,
      createHash('sha256')
        .update(readFileSync(join(root, name)))
        .digest('hex'),
    ]);
}

for (const target of fixtures) {
  test(target.version + ' • open before install, after repeated upgrade and after rollback', async (t) => {
    const fixture = isolated(target);
    const rpc = await connect(fixture);
    const snapshot = async () =>
      (
        await rpc('torrent-get', {
          fields: [
            'hashString',
            'name',
            'status',
            'downloadDir',
            'totalSize',
            'files',
            'wanted',
            'trackerList',
            'labels',
            'group',
            'uploadLimit',
            'uploadLimited',
            'downloadLimit',
            'downloadLimited',
            'honorsSessionLimits',
            ...(fixture.rpc >= 18 ? ['sequential_download', 'sequential_download_from_piece'] : []),
          ],
        })
      ).torrents.sort((a, b) => a.hashString.localeCompare(b.hashString));
    // A fresh lab is empty. Make the state comparison meaningful, including
    // a label, a group, a per-task limit, and a partially selected file tree.
    const hashes = [];
    for (const n of ['Upgrade-A', 'Upgrade-B']) {
      const result = await rpc('torrent-add', { metainfo: metainfo(n), paused: true });
      hashes.push(result['torrent-added'].hashString);
    }
    await rpc('torrent-set', {
      ids: [hashes[0]],
      'files-unwanted': [1],
      labels: ['Kept'],
      group: 'Shared',
      uploadLimited: true,
      uploadLimit: 113,
    });
    for (let i = 0; i < 50; i++) {
      if ((await snapshot()).every((row) => row.status === 0)) break;
      await delay(100);
    }
    const original = await snapshot();
    assert.equal(original.length, 2);
    assert.ok(original.every((row) => row.status === 0));
    assert.equal(original.find((row) => row.hashString === hashes[0]).uploadLimit, 113);
    const work = mkdtempSync(join(tmpdir(), 'twc-upgrade-'));
    t.after(() => rmSync(work, { recursive: true, force: true }));
    const live = join(work, fixture.rpc === 17 ? 'public_html' : 'web');
    const config = join(live, 'tr-web-control/config.js');
    const baseline = process.env.TWC_BASELINE_WEB || 'dist';
    cpSync(baseline, live, { recursive: true });
    appendFileSync(config, '\nwindow.localConfigRetained = true;\n');
    const before = manifest(live);
    const browser = await chromium.launch({ channel: 'chrome' });
    t.after(() => browser.close());
    const origin = 'http://127.0.0.1:' + fixture.port;
    const context = await browser.newContext({ locale: 'zh-CN' });
    const preferences = {
      labels: [{ name: 'Local', color: '#112233' }],
      labelMaps: { [original[0]?.hashString || 'a'.repeat(40)]: [0] },
      serverLabelColors: { 'sl-key-41': '#345678' },
    };

    // Serve only the staged Web assets to this browser. The daemon and its
    // read-only bind mount stay in place throughout the directory swap.
    async function open(seed = false, checkModern = false) {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.route('**/*', (route) => {
        const req = route.request();
        const url = new URL(req.url());
        if (url.origin !== origin) return route.abort();
        const prefix = '/transmission/web/';
        if (url.pathname.startsWith(prefix)) {
          const path = resolve(live, decodeURIComponent(url.pathname.slice(prefix.length)));
          assert.ok(path.startsWith(live + sep));
          return route.fulfill({ path });
        }
        if (url.pathname.endsWith('/rpc')) {
          const { method } = readRequest(JSON.parse(req.postData() || '{}'));
          if (!method || ['session-get', 'session-stats', 'free-space', 'torrent-get'].includes(method)) {
            return route.continue();
          }
        }
        errors.push('Unexpected request during deployment');
        return route.abort();
      });
      await page.goto(origin + '/transmission/web/index.html?lang=zh-CN');
      await page.waitForFunction(() => window.system?.uiIsInitialized, null, { timeout: 8000 });
      assert.ok(await page.evaluate(() => window.localConfigRetained));
      assert.equal(await page.evaluate(() => transmission.torrents.count), original.length);
      if (seed)
        await page.evaluate((values) => {
          Object.assign(system.config, values);
          system.saveConfig();
        }, preferences);
      assert.deepEqual(
        await page.evaluate(() => {
          const { labels, labelMaps, serverLabelColors } = system.config;
          return { labels, labelMaps, serverLabelColors };
        }),
        preferences,
      );
      const result = await page.title();
      if (checkModern) {
        await page.locator('#switch-modern').click();
        await page.locator('.task').first().waitFor({ timeout: 8000 });
        assert.equal(await page.locator('.task').count(), original.length);
        assert.equal(await page.title(), 'Transmission Plus ' + version);
        await page.locator('.classic').click();
        await page.waitForFunction(() => window.system?.uiIsInitialized, null, { timeout: 8000 });
        assert.ok(await page.evaluate(() => window.localConfigRetained));
        assert.equal(await page.title(), result);
      }
      assert.deepEqual(errors, []);
      await page.close();
      return result;
    }

    const priorTitle = await open(true);
    const args = [
      'install',
      '--root',
      work,
      '--package',
      pkg + '-web.tar.gz',
      '--sha256-file',
      pkg + '-SHA256SUMS',
    ];
    install(...args);
    assert.ok((await open(false, true)).endsWith(version));
    install(...args);
    assert.ok((await open(false, true)).endsWith(version));
    install('rollback', '--root', work);
    assert.deepEqual(manifest(live), before);
    assert.equal(await open(), priorTitle);
    assert.deepEqual(await snapshot(), original);
    t.diagnostic(priorTitle + ' → ' + version + ' → ' + priorTitle);
  });
}
