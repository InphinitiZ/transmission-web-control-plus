import assert from 'node:assert/strict';
import test from 'node:test';
import { setup, engine } from './ui.mjs';
import { isolated } from './isolated.mjs';
import { fixtures } from './lab.mjs';

const button = (root, name) => root.getByRole('button', { name, exact: true });
const click = (root, name) => button(root, name).click();
const field = (root, name) => root.getByLabel(name, { exact: true });
const open = async (page, fixture) => {
  await page.goto('http://127.0.0.1:' + fixture.port + '/transmission/web/modern.html');
  await page.locator('.environment i').waitFor({ state: 'attached' });
};
for (const target of fixtures) {
  test(
    target.version + ' · ' + engine + ' · server settings, schedules, guarded changes and transport capabilities',
    async (t) => {
      const fixture = isolated(target);
      const { page, state, rpc } = await setup(t, fixture, true);
      const writes = [],
        tests = [];
      const allowed = [
        'download-queue-size',
        'speed-limit-up-enabled',
        'speed-limit-up',
        'seedRatioLimit',
        'seedRatioLimited',
        'alt-speed-time-enabled',
        'alt-speed-time-day',
        'alt-speed-time-begin',
        'alt-speed-time-end',
        'preferred_transports',
      ];
      const session = () => rpc('session-get');
      const initial = await session();
      t.after(async () => {
        await rpc(
          'session-set',
          Object.fromEntries(allowed.filter((k) => Object.hasOwn(initial, k)).map((k) => [k, initial[k]])),
        );
      });
      state.intercept = (method, args) => {
        if (method === 'session-set' && Object.keys(args).every((key) => allowed.includes(key))) {
          writes.push(args);
          return false;
        }
        // Only the network result is simulated. No external port-test service.
        if (method === 'port-test') {
          tests.push(args);
          return {
            json: { result: 'success', arguments: { ...args, 'port-is-open': args.ip_protocol === 'ipv4' } },
          };
        }
      };
      await open(page, fixture);
      await click(page, '偏好设置');
      const dialog = page.locator('dialog[open]');
      const save = async () => {
        await click(dialog, '保存设置');
        await dialog.getByText('已保存并核对服务端设置').waitFor();
      };
      await click(dialog, '下载');
      const queue = field(dialog, '同时下载数');
      await queue.fill('9');
      assert.equal(await field(dialog, '默认顺序下载').count(), target.rpc >= 18 ? 1 : 0);
      await save();
      assert.deepEqual(writes, [{ 'download-queue-size': 9 }]);
      assert.equal((await session())['download-queue-size'], 9);
      await queue.fill('12');
      await rpc('session-set', { 'download-queue-size': 11 });
      await click(dialog, '保存设置');
      await dialog.getByText(/数据已变更/).waitFor();
      assert.equal(writes.length, 1);
      assert.equal((await session())['download-queue-size'], 11);
      page.once('dialog', (box) => box.accept());
      await click(dialog, '重新读取');
      await page.waitForFunction(() => document.querySelector('#pref-download-queue-size')?.value === '11');
      await click(dialog, '限速');
      await field(dialog, '限制全局上传速度').check();
      await field(dialog, '上传上限 (kB/s)').fill('-1');
      assert.ok(await button(dialog, '保存设置').isDisabled());
      await field(dialog, '上传上限 (kB/s)').fill('246');
      await save();
      assert.deepEqual(writes.at(-1), { 'speed-limit-up-enabled': true, 'speed-limit-up': 246 });
      await field(dialog, '按服务端时间切换备用限速').check();
      await field(dialog, '开始时间').fill('10:15');
      await field(dialog, '结束时间').fill('18:45');
      await click(dialog, '日');
      await save();
      const now = await session();
      assert.equal(now['alt-speed-time-day'], 126);
      assert.equal(now['alt-speed-time-begin'], 615);
      assert.equal(now['alt-speed-time-end'], 1125);
      await click(dialog, '做种');
      await field(dialog, '达到分享率后停止做种').check();
      await field(dialog, '目标分享率').fill('3.25');
      await save();
      assert.deepEqual(writes.at(-1), { seedRatioLimited: true, seedRatioLimit: 3.25 });
      await click(dialog, '网络');
      if (target.rpc >= 18) {
        await dialog.getByRole('combobox', { name: '传输协议' }).selectOption('tcp,utp');
        await save();
        assert.deepEqual((await session()).preferred_transports, ['tcp', 'utp']);
        assert.equal(await field(dialog, '启用 µTP').count(), 0);
      } else {
        assert.equal(await dialog.getByRole('combobox', { name: '传输协议' }).count(), 0);
        assert.equal(await field(dialog, '启用 µTP').count(), 1);
      }
      await click(dialog, '测试端口');
      await dialog.locator('.port-test [role=status]').first().waitFor();
      assert.deepEqual(tests, target.rpc >= 18 ? [{ ip_protocol: 'ipv4' }, { ip_protocol: 'ipv6' }] : [{}]);
      await click(dialog, '完成');
      await dialog.waitFor({ state: 'hidden' });
    },
  );

  test(
    target.version + ' · ' + engine + ' · create, edit and assign groups without overwriting per-task limits',
    async (t) => {
      const fixture = isolated(target);
      const { page, state, rpc, add, hashes } = await setup(t, fixture);
      const names = [await add(), await add(), await add()];
      const group = 'Uplink <demo>';
      const writes = [];
      state.intercept = (method, args) => {
        if (method === 'group-get') return false;
        if (method === 'group-set' && args.name === group) {
          writes.push(args);
          return false;
        }
      };
      await rpc('torrent-set', { ids: [hashes[0]], uploadLimited: true, uploadLimit: 122 });
      const read = async () => {
        const { torrents } = await rpc('torrent-get', {
          ids: hashes,
          fields: ['hashString', 'group', 'uploadLimit'],
        });
        return hashes.map((hash) => torrents.find((row) => row.hashString === hash));
      };
      await open(page, fixture);
      const row = (name) => page.locator('.task').filter({ hasText: name });
      const dialog = page.locator('dialog[open]');
      for (const name of names.slice(0, 2)) await row(name).getByRole('checkbox').check();
      await row(names[0]).click({ button: 'right' });
      await click(page.locator('.row-menu'), '带宽分组');
      await click(dialog, '管理带宽分组');
      await click(dialog, '新建分组');
      await field(dialog, '分组名称').fill(group);
      await field(dialog, '限制分组上传速度').check();
      await field(dialog, '分组上传上限 (kB/s)').fill('0');
      assert.ok(await button(dialog, '保存分组').isDisabled());
      await field(dialog, '分组上传上限 (kB/s)').fill('135');
      await click(dialog, '保存分组');
      await dialog.getByText('已保存并核对带宽分组').waitFor();
      assert.equal(writes.length, 1);
      await field(dialog, '分组上传上限 (kB/s)').fill('136');
      await click(dialog, '保存分组');
      await dialog.getByText('已保存并核对带宽分组').waitFor();
      assert.deepEqual(writes.at(-1), { name: group, 'speed-limit-up': 136 });
      await click(dialog, '完成');
      await dialog.getByRole('combobox', { name: '带宽分组' }).selectOption(group);
      await click(dialog, '确认应用');
      await dialog.waitFor({ state: 'hidden' });
      assert.deepEqual(
        (await read()).map((row) => row.group),
        [group, group, ''],
      );
      assert.equal((await read())[0].uploadLimit, 122);
      // A mixed selection must require an explicit choice before reassigning.
      for (const name of names) await row(name).getByRole('checkbox').check();
      await row(names[0]).click({ button: 'right' });
      await click(page.locator('.row-menu'), '带宽分组');
      await dialog.getByRole('combobox', { name: '带宽分组' }).waitFor();
      assert.ok(await button(dialog, '确认应用').isDisabled());
      await click(dialog, '取消');
      await click(page, '筛选');
      await field(page, '筛选带宽分组').selectOption(group);
      assert.equal(await page.locator('.task').count(), 2);
      await field(page, '筛选带宽分组').selectOption('');
      assert.equal(await page.locator('.task').count(), 1);
      await click(page, '重置全部条件');
      await row(names[1]).locator('.name-cell button').click();
      await click(page.locator('.inspector'), '带宽分组');
      await dialog.getByRole('combobox', { name: '带宽分组' }).selectOption('');
      await click(dialog, '确认应用');
      await dialog.waitFor({ state: 'hidden' });
      assert.deepEqual(
        (await read()).map((row) => row.group),
        [group, '', ''],
      );
    },
  );
}
