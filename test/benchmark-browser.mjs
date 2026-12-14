// Functions serialized by Playwright. Do not retain earlier grids between samples.
export function instrument({ phases, count, speed, interval }) {
  localStorage['transmission-web-control.system'] = JSON.stringify({
    autoReload: true, reloadStep: interval, pageSize: 200,
  });
  const results = {};
  window.bench = { results };
  document.addEventListener('DOMContentLoaded', () => {
    let index = 0;
    let start = 0; // performance.timeOrigin = start of navigation
    let metrics, folders, space, folderWork, previousCells;
    function begin() {
      metrics = { indexMs: 0, listMs: 0, gridMs: 0, rowUpdates: 0 };
      folders = space = folderWork = false;
    }
    begin();
    function after(object, key, callback) {
      const original = object[key];
      object[key] = function (...args) {
        const before = performance.now();
        const result = original.apply(this, args);
        callback(performance.now() - before);
        return result;
      };
    }
    // Keep the workload comparable by selecting All before the first reply.
    after(system, 'initEvent', () => {
      const tree = system.panel.left;
      tree.tree('select', tree.tree('find', 'torrent-all').target);
    });
    after($.fn.datagrid.methods, 'updateRow', () => metrics.rowUpdates++);
    after(transmission.torrents, 'splitid', ms => metrics.indexMs += ms);
    after(system, 'loadTorrentToList', ms => metrics.listMs += ms);
    after(system, 'updateTorrentCurrentPageDatas', ms => metrics.gridMs += ms);

    // Both callbacks can finish after refresh() resolves. Allow a paint between frames.
    function finish() {
      if (!folders || !space) return;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        metrics.elapsedMs = performance.now() - start;
        metrics.listMs -= metrics.gridMs;
        const grid = system.control.torrentlist;
        const rows = grid.datagrid('getRows');
        const visible = document.querySelectorAll('#m_list .datagrid-view2 tr.datagrid-row');
        if (grid.datagrid('getData').total !== count || rows.length !== Math.min(count, 200) ||
            visible.length !== rows.length || !visible[0].textContent.includes(rows[0].name) ||
            rows[0].id !== 1 || rows[0].rateDownload !== (index < 2 ? speed : speed * 2)) {
          throw new Error('Incorrect grid at ' + phases[index] + ': ' +
            [grid.datagrid('getData').total, rows.length, visible.length, rows[0]?.id, rows[0]?.rateDownload]);
        }
        // Measure actual cell replacement outside the timed path, even if a future
        // implementation bypasses EasyUI's updateRow. Keep no detached DOM alive.
        const cells = Array.from(visible, row => row.firstElementChild);
        if (previousCells) metrics.replacedCells = cells.filter(cell => !previousCells.has(cell)).length;
        previousCells = new WeakSet(cells);
        results[phases[index]] = metrics;
        if (index === phases.length - 1) window.bench.done = true;
      }));
    }
    after(system, 'loadFolderList', () => { folderWork = true; });
    after(system, 'initUIStatus', () => { folders = true; finish(); });
    // Empty deltas can finish synchronously without scheduling a folder callback.
    after(system, 'resetTorrentInfos', () => {
      if (!folderWork && !folders) { folders = true; finish(); }
    });
    after(system, 'showFreeSpace', () => { space = true; finish(); });
    const reload = system.reloadData;
    system.reloadData = function (...args) {
      if (!results[phases[index]]) throw new Error('Refresh overlap at ' + phases[index]);
      if (system.config.reloadStep !== interval) throw new Error('Unexpected refresh interval');
      start = performance.now();
      index++;
      begin();
      if (phases[index] === 'full') {
        // Simulate the regular one-minute membership snapshot. A manual
        // invalidation (lastSnapshot = 0) deliberately bypasses the cache.
        system.lastSnapshot = system.lastTrackerSnapshot = Date.now() - 61000;
      } else if (phases[index] === 'renew') {
        system.lastSnapshot = Date.now() - 61000;
        system.lastTrackerSnapshot = Date.now() - 122000;
        system.config.autoReload = false;
      }
      return reload.apply(this, args);
    };
  }, { capture: true, once: true });
}

export async function interactions(count) {
  const grid = system.control.torrentlist;
  const select = id => system.panel.left.tree('select', system.panel.left.tree('find', id).target);
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  async function measure(action, node, total, validate) {
    await frame();
    const start = performance.now();
    action();
    await frame();
    await frame();
    const elapsed = performance.now() - start;
    const data = grid.datagrid('getData');
    if (system.panel.left.data('currentNodeId') !== node || data.total !== total ||
        data.originalRows.length !== total || !data.originalRows.every(validate)) {
      throw new Error('Incorrect results in ' + node + ': ' + [data.total, system.userConfig.torrentList.sortName]);
    }
    return elapsed;
  }
  const all = () => measure(() => select('torrent-all'), 'torrent-all', count, () => true);
  const searchMs = await measure(() => system.searchTorrents('Survey'), 'search-result',
    count / 10, row => row.name.includes('Survey'));
  await all();
  const categoryMs = await measure(() => select('paused'), 'paused', count / 5, row => row.statusCode === 0);
  await all();
  const sortMs = await measure(() => {
    // EasyUI ignores clicks within five pixels of a resize handle.
    const cell = document.querySelector('#m_list .datagrid-header td[field="totalSize"] .datagrid-cell');
    const rect = cell.getBoundingClientRect();
    cell.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: rect.left + rect.width / 2 }));
  }, 'torrent-all', count, (row, i, rows) => {
    const { sortName, sortOrder } = system.userConfig.torrentList;
    return sortName === 'totalSize' && (!i || (sortOrder === 'asc'
      ? rows[i - 1].totalSize <= row.totalSize : rows[i - 1].totalSize >= row.totalSize));
  });
  return { searchMs, categoryMs, sortMs };
}
