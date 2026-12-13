import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fixtures } from './lab.mjs';
import { isolated } from './isolated.mjs';
import { setup } from './ui.mjs';

const read = (name) => JSON.parse(readFileSync('dist/tr-web-control/' + name + '.json', 'utf8'));
const locales = Object.keys(read('i18n'));

for (const target of fixtures) {
  for (const mobile of [false, true]) {
    const file = mobile ? 'index.mobile.html' : 'index.html';
    test(
      target.version + ' | ' + file + ' | localized UI switch and list in all ' + locales.length + ' languages',
      async (t) => {
        const fixture = isolated(target);
        const { page, add } = await setup(t, fixture, mobile);
        const name = await add();
        for (const lang of locales) {
          const expected = read('i18n/' + lang.replace('-', '_')).toolbar['ui-modern'];
          await page.goto('http://127.0.0.1:' + fixture.port + '/transmission/web/' + file + '?lang=' + lang);
          await page.waitForFunction(
            (name) => Object.values(window.transmission?.torrents?.all || {}).some((row) => row.name === name),
            name,
          );
          const anchor = page.locator('#switch-modern');
          assert.equal((await anchor.textContent()).trim(), expected, lang);
          assert.equal(await anchor.getAttribute('href'), mobile ? 'modern.html?from=mobile' : 'modern.html');
          if (!mobile) assert.ok(await anchor.isVisible(), lang);
        }
      },
    );
  }
}
