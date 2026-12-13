import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { setup, engine } from './ui.mjs';
import { isolated } from './isolated.mjs';
import { fixtures, metainfo } from './lab.mjs';

const by = (root, name, role = 'button') => root.getByRole(role, { name, exact: true });
const click = (root, name, role) => by(root, name, role).click();
async function prepare(t, target, mobile = false) {
  const fixture = isolated(target);
  const ctx = await setup(t, fixture, mobile);
  const { page, rpc } = ctx;
  const inspector = page.locator('.inspector');
  const dialog = page.locator('dialog[open]');
  const open = async () => {
    await page.goto('http://127.0.0.1:' + fixture.port + '/transmission/web/modern.html');
    await page.locator('.environment i').waitFor({ state: 'attached' });
  };
  const row = (name) => page.locator('.task').filter({ hasText: name });
  const close = () => dialog.waitFor({ state: 'hidden' });
  const tab = (name) => click(inspector, name, 'tab');
  const get = async (hash, fields) => (await rpc('torrent-get', { ids: [hash], fields })).torrents[0];
  return { ...ctx, fixture, inspector, dialog, open, row, close, tab, get };
}

for (const fixture of fixtures) {
  const prefix = fixture.version + ' · ' + engine + ' · ';
  test(prefix + 'pinned file tree, concurrent edits, rename and location', async (t) => {
    const { page, inspector, dialog, open, row, close, tab, get, state, add, hashes, rpc } = await prepare(
      t,
      fixture,
    );
    const name = await add(),
      second = await add();
    const [hash] = hashes;
    let writes = 0;
    const moves = [];
    state.intercept = (method, args) => {
      if (method === 'torrent-set') writes++;
      if (
        ['torrent-rename-path', 'torrent-set-location'].includes(method) &&
        args.ids?.length === 1 &&
        args.ids[0] === hash
      ) {
        moves.push([method, args]);
        return false;
      }
    };
    await open();
    await row(name).locator('.name-cell button').click();
    await tab('文件');
    const file = (file) => inspector.getByLabel('选择 ' + name + '/' + file, { exact: true });
    await file('two.txt').uncheck();
    await inspector.getByLabel(name + '/one.txt 的优先级', { exact: true }).selectOption('1');
    await click(inspector, '保存文件设置');
    await inspector.getByText('已保存并核对文件设置').waitFor();
    const read = () => get(hash, ['files', 'wanted', 'priorities', 'downloadDir', 'name']);
    assert.deepEqual((await read()).wanted.map(Boolean), [true, false]);
    assert.deepEqual((await read()).priorities, [1, 0]);
    assert.equal(writes, 1);
    await file('two.txt').check();
    await rpc('torrent-set', { ids: [hash], 'priority-low': [0] });
    await click(inspector, '保存文件设置');
    await inspector.getByText(/数据已变更/).waitFor();
    assert.equal(writes, 1);
    await click(inspector, '撤销修改');
    await click(inspector, '重命名 ' + name + '/two.txt');
    await dialog.getByLabel('新名称').fill('../bad');
    assert.ok(await by(dialog, '确认重命名').isDisabled());
    await dialog.getByLabel('新名称').fill('part 2.txt');
    await click(dialog, '确认重命名');
    await close();
    assert.equal((await read()).files[1].name, name + '/part 2.txt');
    await click(inspector, '下一个任务');
    await inspector.getByText(second, { exact: true }).first().waitFor();
    await inspector.getByLabel('选择 ' + second + '/two.txt', { exact: true }).waitFor();
    await click(inspector, '上一个任务');
    await tab('概览');
    await click(inspector, '重命名');
    const renamed = 'Renamed-' + randomUUID();
    await dialog.getByLabel('新名称').fill(renamed);
    await click(dialog, '确认重命名');
    await close();
    assert.equal((await read()).name, renamed);
    await click(inspector, '修改位置');
    await dialog.getByLabel('新下载目录').fill('relative');
    assert.ok(await by(dialog, '确认应用').isDisabled());
    const dest = fixture.directory + '/test';
    await dialog.getByLabel('新下载目录').fill(dest);
    await click(dialog, '确认应用');
    await close();
    assert.equal((await read()).downloadDir, dest);
    assert.equal(moves[2][1].move, false);
    await click(inspector, '修改位置');
    await dialog.getByLabel('新下载目录').fill(fixture.directory);
    await dialog.getByLabel('移动现有文件').check();
    await click(dialog, '确认应用');
    await close();
    assert.equal((await read()).downloadDir, fixture.directory);
    assert.equal(moves[3][1].move, true);
    assert.equal(await row(renamed).count(), 1);
    await click(inspector, '关闭详情');
    assert.equal(await inspector.count(), 0);
  });

  test(prefix + 'private Tracker tier editing and scoped replacement', async (t) => {
    const { page, inspector, dialog, open, row, close, tab, get, add, hashes } = await prepare(t, fixture);
    const old = 'https://old.example.invalid/announce?passkey=never-render';
    const addUrl = 'https://new.example.invalid/announce?key=never-render';
    const replacement = 'https://replacement.example.invalid/path?key=never-render';
    const names = [await add({ announce: old }), await add({ announce: old }), await add({ announce: old })];
    const read = async (i) => (await get(hashes[i], ['trackerList'])).trackerList;
    await open();
    await row(names[0]).locator('.name-cell button').click();
    await tab('Tracker');
    await inspector.locator('.tracker-stat').first().waitFor();
    await click(inspector, '编辑分组');
    await click(inspector, '新增分组');
    await inspector.locator('input[type=password]').fill(addUrl);
    await click(inspector, '加入草稿');
    await click(inspector, '预览修改');
    assert.equal(await by(inspector, '确认应用').isDisabled(), true);
    assert.doesNotMatch(await page.content(), /never-render/);
    await inspector.locator('input[type=checkbox]').check();
    await click(inspector, '确认应用');
    await inspector.getByText('已保存并核对 Tracker').waitFor();
    assert.ok((await read(0)).includes(addUrl));
    await click(inspector, '编辑分组');
    await by(inspector, '替换地址').last().click();
    await inspector.locator('input[type=password]').fill('https://edit.example.invalid/announce');
    await click(inspector, '加入草稿');
    await click(inspector, '预览修改');
    await inspector.locator('input[type=checkbox]').check();
    await click(inspector, '确认应用');
    await inspector.getByText('已保存并核对 Tracker').waitFor();
    assert.ok((await read(0)).includes('edit.example.invalid'));
    await click(inspector, '编辑分组');
    await by(inspector, '移除地址').last().click();
    await click(inspector, '预览修改');
    await click(inspector, '确认应用');
    await inspector.getByText('已保存并核对 Tracker').waitFor();
    assert.equal((await read(0)).includes('edit.example.invalid'), false);
    await click(inspector, '关闭详情');
    for (const name of names.slice(0, 2)) await row(name).getByRole('checkbox').check();
    await row(names[0]).click({ button: 'right' });
    await click(page.locator('.row-menu'), '批量替换 Tracker');
    await dialog.getByLabel('原 Tracker 地址').fill(old);
    await dialog.getByLabel('新 Tracker 地址').fill(replacement);
    await click(dialog, '预览替换');
    await dialog.getByText('匹配 2 / 2 个任务').waitFor();
    assert.equal(await by(dialog, '确认应用').isDisabled(), true);
    assert.doesNotMatch(await page.content(), /never-render/);
    await dialog.locator('[type=checkbox]').check();
    await click(dialog, '确认应用');
    await dialog.getByText('替换成功 2 / 2').waitFor();
    await click(dialog, '完成');
    await close();
    assert.ok((await read(0)).includes(replacement));
    assert.ok((await read(1)).includes(replacement));
    assert.ok((await read(2)).includes(old));
    assert.doesNotMatch(await page.evaluate(() => JSON.stringify(localStorage)), /never-render/);
  });

  test(prefix + 'mobile batch add, preselection, labels, sequence and live detail tabs', async (t) => {
    const { page, inspector, dialog, open, row, close, tab, get, state, hashes, rpc } = await prepare(
      t,
      fixture,
      true,
    );
    const list = ['Preview-A-' + randomUUID(), 'Preview-B-' + randomUUID()];
    const payloads = list.map((name) => metainfo(name));
    const additions = [];
    state.intercept = (method, args) => {
      if (method === 'torrent-add' && args.paused && args.metainfo === payloads[additions.length]) {
        additions.push(args);
        return false;
      }
    };
    await open();
    await click(page, '添加任务');
    await dialog.locator('input[type=file]').setInputFiles(
      payloads.map((payload, i) => ({
        name: list[i] + '.torrent',
        mimeType: 'application/x-bittorrent',
        buffer: Buffer.from(payload, 'base64'),
      })),
    );
    await by(dialog, '选择文件').first().click();
    await dialog.getByLabel('选择 ' + list[0] + '/two.txt', { exact: true }).uncheck();
    await dialog.getByLabel(list[0] + '/one.txt 的优先级', { exact: true }).selectOption('1');
    await dialog.getByLabel('下载目录', { exact: true }).fill(fixture.directory + '/batch');
    await dialog.getByLabel('服务端标签').fill('A，B');
    const seq = dialog.getByLabel('顺序下载');
    assert.equal(await seq.count(), fixture.rpc >= 18 ? 1 : 0);
    if (fixture.rpc >= 18) await seq.selectOption('on');
    await dialog.getByLabel('添加后立即开始').uncheck();
    await click(dialog, '添加 2 个任务');
    await dialog.getByText(/已处理 2 \/ 2/).waitFor();
    await click(dialog, '完成');
    await close();
    const current = await rpc('torrent-get', { fields: ['name', 'hashString'] });
    for (const name of list) hashes.push(current.torrents.find((r) => r.name === name).hashString);
    const read = (i) =>
      get(hashes[i], [
        'name',
        'downloadDir',
        'labels',
        'priorities',
        'wanted',
        ...(fixture.rpc >= 18 ? ['sequential_download'] : []),
      ]);
    const first = await read(0);
    assert.equal(additions.length, 2);
    assert.deepEqual(first.wanted.map(Boolean), [true, false]);
    assert.deepEqual(first.priorities, [1, 0]);
    assert.deepEqual(first.labels.sort(), ['A', 'B']);
    assert.equal(first.downloadDir, fixture.directory + '/batch');
    assert.deepEqual((await read(1)).wanted.map(Boolean), [true, true]);
    assert.equal(await page.locator('.inspector').count(), 0);
    await row(list[0]).locator('.name-cell button').click();
    assert.equal(await by(inspector, '顺序下载').count(), fixture.rpc >= 18 ? 1 : 0);
    if (fixture.rpc >= 18) {
      assert.equal(first.sequential_download, true);
      await click(inspector, '顺序下载');
      await by(dialog, '顺序下载', 'combobox').selectOption('off');
      await click(dialog, '确认应用');
      await close();
      assert.equal((await read(0)).sequential_download, false);
      assert.equal((await read(1)).sequential_download, true);
      assert.deepEqual((await read(0)).wanted.map(Boolean), [true, false]);
    }
    await tab('分片');
    await inspector.locator('.piece-entry').first().waitFor();
    assert.equal(await inspector.locator('.piece-matrix button').count(), 1);
    if (fixture.rpc >= 18) assert.match(await inspector.innerText(), /one.txt/);
    await tab('节点');
    await inspector.getByText('当前没有连接的节点').waitFor();
    state.intercept = (method, args) =>
      method === 'torrent-get' && args.fields.includes('peers')
        ? {
            json: {
              result: 'success',
              arguments: {
                torrents: [
                  {
                    hashString: hashes[0],
                    name: list[0],
                    peers: [
                      {
                        address: '192.0.2.7',
                        rateToClient: 4096,
                        rateToPeer: 1024,
                        progress: 0.85,
                        clientName: 'Demo <b>Client</b>',
                      },
                    ],
                  },
                ],
              },
            },
          }
        : undefined;
    await click(inspector, '刷新节点');
    await inspector.getByText('192.0.2.7').waitFor();
    assert.match(await inspector.innerText(), /4 KB\/s/);
    assert.match(await inspector.innerText(), /Demo <b>Client<\/b>/);
    await click(inspector, '隐藏 IP');
    assert.doesNotMatch(await inspector.innerText(), /192\.0\.2\.7/);
    await click(inspector, '关闭详情');
  });
}
