// Runs inside the benchmark page. Drive the real polling callback and wait
// until it has published its data, then allow the same two frames as classic.
export function instrument({ phases, count, interval }) {
  const results = {};
  window.bench = { results };
  let offset = 0;
  const now = Date.now;
  Date.now = () => now() + offset;
  const set = window.setInterval;
  window.setInterval = (callback, ms, ...args) => {
    if (ms !== interval) return set(callback, ms, ...args);
    // Measure the whole library, including tasks that are not downloading.
    document.querySelector('nav>button').click();
    let i = 0;
    let start = 0;
    const timer = set(() => {
      if (!results[phases[i]]) throw new Error('Modern refresh overlap');
      i++;
      if (phases[i] === 'full' || phases[i] === 'renew') offset += 61000;
      if (i === phases.length - 1) clearInterval(timer);
      start = performance.now();
      callback(...args);
    }, ms);
    const button = document.querySelector('[aria-label="刷新任务"]');
    new MutationObserver(() => {
      if (button.disabled) return;
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const elapsedMs = performance.now() - start;
          const rows = document.querySelectorAll('.task');
          const expected = i < 2 ? '512 KB/s' : '1 MB/s';
          if (
            document.querySelector('.connection') ||
            Number(document.querySelector('.count').textContent) !== count ||
            !rows.length ||
            rows.length > 50 ||
            !rows[0].textContent.includes('00001') ||
            rows[0].querySelector('.down-cell').textContent.trim() !== expected
          ) {
            throw new Error('Incorrect modern results for ' + phases[i]);
          }
          results[phases[i]] = { elapsedMs, renderedRows: rows.length };
          if (i === phases.length - 1) window.bench.done = true;
        }),
      );
    }).observe(button, { attributes: true, attributeFilter: ['disabled'] });
    return timer;
  };
}

export async function interactions(count) {
  const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
  const find = (selector) => document.querySelector(selector);
  async function measure(action, expected, validate) {
    await frame();
    const start = performance.now();
    action();
    await frame();
    await frame();
    const elapsed = performance.now() - start;
    const rows = Array.from(document.querySelectorAll('.task'));
    if (Number(find('.count').textContent) !== expected || !rows.length || !rows.every(validate)) {
      throw new Error('Incorrect modern UI interaction');
    }
    return elapsed;
  }
  const all = () =>
    measure(
      () => find('nav>button').click(),
      count,
      () => true,
    );
  const searchMs = await measure(
    () => {
      const input = find('.search input');
      input.value = 'Survey';
      input.dispatchEvent(new Event('input'));
    },
    count / 10,
    (row) => row.textContent.includes('Survey'),
  );
  await all();
  const categoryMs = await measure(
    () => document.querySelectorAll('nav>button')[3].click(),
    count / 5,
    (row) => row.classList.contains('paused'),
  );
  await all();
  const list = find('.list');
  find('.task input').click();
  list.scrollTop = list.scrollHeight;
  await frame();
  await frame();
  if (!list.textContent.includes(String(count).padStart(5, '0'))) throw new Error('Missing last task');
  list.scrollTop = 0;
  await frame();
  await frame();
  if (!find('.task input').checked) throw new Error('Lost selection on scroll');
  const sortMs = await measure(
    () => find('.table-head .size-cell button').click(),
    count,
    (row, i, rows) => {
      const size = (el) => {
        const value = el.querySelector('.size-cell').textContent;
        return parseFloat(value) * (value.includes('GB') ? 1024 : 1);
      };
      return !i || size(rows[i - 1]) <= size(row);
    },
  );
  return { searchMs, categoryMs, sortMs };
}
