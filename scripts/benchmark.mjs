// Desktop UI benchmark against pre-encoded, local-only RPC replies.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import { extname } from 'node:path';
import { chromium } from 'playwright-core';
const modern = process.argv.includes('--modern');
const { instrument, interactions } = await import(modern ? '../test/benchmark-modern.mjs' : '../test/benchmark-browser.mjs');
import { phases, speed, workload } from '../test/benchmark-rpc.mjs';

const sizes = (process.env.BENCH_SIZES ?? '100,1000,5000,10000').split(',').map(Number);
const rounds = Number(process.env.BENCH_ROUNDS ?? 5);
assert.ok(Number.isInteger(rounds) && rounds > 0);
const version = JSON.parse(readFileSync('package.json')).version;
const viewport = { width: 1440, height: 900 };
const interval = modern ? 2000 : 3000;
const assets = new Map();
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.gif': 'image/gif', '.svg': 'image/svg+xml' };
for (const file of readdirSync('dist', { recursive: true, withFileTypes: true })) {
  if (!file.isFile()) continue;
  const path = file.parentPath.replaceAll('\\', '/') + '/' + file.name;
  assets.set('/transmission/web/' + path.slice('dist/'.length), readFileSync(path));
}

async function sample(browser, count, rpc, warmup) {
  const traffic = {};
  let cycle = -1;
  const errors = [];
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://localhost').pathname;
      res.setHeader('Cache-Control', 'no-store');
      if (req.method === 'GET' && assets.has(path)) {
        res.setHeader('Content-Type', mime[extname(path)] || 'application/octet-stream');
        res.setHeader('Content-Security-Policy', "default-src 'self' data: 'unsafe-inline' 'unsafe-eval'");
        return res.end(assets.get(path));
      }
      if (req.method !== 'POST' || path !== '/transmission/rpc') return res.writeHead(404).end();
      req.setEncoding('utf8');
      let raw = '';
      for await (const chunk of req) raw += chunk;
      if (!raw) return res.writeHead(409, { 'X-Transmission-Session-Id': 'bench', 'X-Transmission-Rpc-Version': '6.0.1' }).end();
      assert.equal(req.headers['x-transmission-session-id'], 'bench');
      const message = JSON.parse(raw);
      assert.equal(message.jsonrpc, '2.0');
      if (message.method === 'session_get') cycle++;
      const phase = phases[cycle];
      const { body, trackerBytes, rows } = rpc(phase, message, warmup);
      const data = traffic[phase] ??= { methods: [], requestBytes: 0, responseBytes: 0 };
      data.methods.push(message.method);
      data.requestBytes += Buffer.byteLength(raw);
      data.responseBytes += body.length;
      if (message.method === 'torrent_get') Object.assign(data, { rows, torrentBytes: body.length, trackerBytes });
      res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': body.length }).end(body);
    } catch (error) {
      errors.push(error.message);
      res.writeHead(500).end();
    }
  });
  const page = await browser.newPage({ locale: 'zh-CN', viewport });
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(instrument, { phases, count, speed, interval });
    await page.goto('http://127.0.0.1:' + server.address().port + '/transmission/web/' + (modern ? 'modern.html' : 'index.html?lang=zh-CN'));
    await page.waitForFunction(() => window.bench?.done || document.querySelector('#rpc-connection-error'),
      null, { timeout: 20000 });
    assert.deepEqual(errors, []);
    const timings = await page.evaluate(() => window.bench.results);
    const session = await page.context().newCDPSession(page);
    await session.send('HeapProfiler.collectGarbage');
    const heapBytes = (await session.send('Runtime.getHeapUsage')).usedSize;
    await session.detach();
    const actions = await page.evaluate(interactions, count);
    assert.deepEqual(errors, []);
    for (const phase of phases) {
      const expected = ['session_get', 'session_stats', 'torrent_get'];
      if (!modern || !['idle', 'changed'].includes(phase)) expected.push('free_space');
      assert.deepEqual(traffic[phase].methods, expected);
      assert.equal(traffic[phase].rows, { initial: count, idle: 0, changed: count / 20, full: count, renew: count }[phase]);
      assert.ok(timings[phase].elapsedMs > 0);
    }
    return { timings, actions, heapBytes, traffic };
  } catch (error) {
    console.error({ count, warmup, errors, traffic });
    throw error;
  } finally {
    await page.close();
    server.close();
    server.closeAllConnections();
  }
}

function median(values) {
  values.sort((a, b) => a - b);
  const middle = Math.floor(values.length / 2);
  return +((values[middle] + values[values.length - 1 - middle]) / 2).toFixed(2);
}

const browser = await chromium.launch({ channel: 'chrome' });
const report = { version, ui: modern ? 'modern' : 'classic', timestamp: new Date().toISOString(), platform: os.platform() + ' ' + os.release(),
  cpu: os.cpus()[0].model, ramBytes: os.totalmem(), node: process.version, chrome: browser.version(),
  viewport, interval, rounds, jsonrpc: '2.0', results: [] };
try {
  for (const count of sizes) {
    const rpc = workload(count);
    const { traffic } = await sample(browser, count, rpc, true);
    const samples = [];
    for (let i = 0; i < rounds; i++) {
      const { traffic: actual, ...result } = await sample(browser, count, rpc, false);
      assert.deepEqual(actual, traffic);
      samples.push(result);
    }
    const summarize = objects => Object.fromEntries(Object.keys(objects[0]).map(key =>
      [key, median(objects.map(o => o[key]))]));
    const medians = {
      timings: Object.fromEntries(phases.map(phase => [phase, summarize(samples.map(s => s.timings[phase]))])),
      actions: summarize(samples.map(s => s.actions)),
      heapMiB: median(samples.map(s => s.heapBytes / 1024 ** 2)),
    };
    report.results.push({ count, medians, traffic, samples });
    console.log(count, medians);
  }
} finally {
  await browser.close();
}
mkdirSync('artifacts', { recursive: true });
const stamp = report.timestamp.replace(/[:.]/g, '-');
const file = 'artifacts/twc-plus-' + version + (modern ? '-modern' : '') + '-benchmark-' + stamp + '.json';
writeFileSync(file, JSON.stringify(report, null, 2) + '\n');
console.log(file);
