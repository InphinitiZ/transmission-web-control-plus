import { createHash } from 'node:crypto';
import { chmodSync, cpSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { transformSync } from 'esbuild';

const root = join(import.meta.dirname, '..');
const source = join(root, 'src');
const { version } = JSON.parse(readFileSync(join(root, 'package.json')));
const scripts = 'tr-web-control/script';
const modules = ['public', 'rpc-wire', 'transmission', 'transmission.torrents', 'bandwidth', 'sequential', 'inspector', 'pieces', 'tracker-tiers', 'tracker-editor', 'network', 'refresh', 'system', 'system.mobile'];

export function build(output) {
  // Source entries load editable scripts. The distribution uses only their fresh builds.
  cpSync(source, output, { recursive: true });
  cpSync(join(root, 'LICENSE'), join(output, 'LICENSE'));
  const compiled = new Map();
  for (const name of modules) {
    const filename = `${scripts}/${name}.js`;
    const input = readFileSync(join(source, filename), 'utf8');
    // Classic scripts share globals and use eval. Preserve identifiers and script order.
    const { code, warnings } = transformSync(input, {
      sourcefile: filename,
      minifyWhitespace: true,
      legalComments: 'inline',
      footer: name.startsWith('system') ? `system.version = ${JSON.stringify(version)};` : '',
    });
    if (warnings.length) throw new Error(JSON.stringify(warnings));
    const target = `${scripts}/min/${name}.min.js`;
    writeFileSync(join(output, target), code);
    compiled.set(filename, target);
  }

  // Package both UIs together. The standalone Vite build stays an offline demo.
  const rpc = ['jquery/jquery-1.12.4.min', 'ui-switch', 'rpc-wire', 'transmission', 'transmission.torrents', 'inspector', 'tracker-tiers', 'pieces', 'network', 'bandwidth']
    .map(name => '<script src="' + scripts + '/' + name + '.js"></script>').join('\n');
  const modern = readFileSync(join(root, 'artifacts/prototype/index.html'), 'utf8')
    .replace('<div id="app"></div>', '<div id="app"><a href="index.html">返回经典界面 · Classic UI</a></div>')
    .replace('<html lang="zh-CN">', '<html lang="zh-CN" data-live="' + version + '">')
    .replace('<title>Transmission Plus · 2.0 交互原型</title>', '<title>Transmission Plus ' + version + '</title>\n' + rpc);
  if (!modern.includes('data-live=') || !modern.includes(rpc)) throw new Error('Unexpected modern entry');
  for (const entry of ['index.html', 'index.mobile.html', 'modern.html']) {
    const html = entry === 'modern.html' ? modern : readFileSync(join(source, entry), 'utf8');
    const stamped = html.replace(
      /((?:src|href)=")(tr-web-control\/[\w./-]+\.(?:js|css))(?:\?v=[^"]*)?"/g,
      (_, attr, original) => {
        const path = compiled.get(original) ?? original;
        const hash = createHash('sha256').update(readFileSync(join(output, path))).digest('hex');
        return `${attr}${path}?v=${hash.slice(0, 12)}"`;
      },
    );
    writeFileSync(join(output, entry), stamped);
  }
}

if (pathToFileURL(process.argv[1]).href === import.meta.url) {
  const staging = mkdtempSync(join(root, '.dist-'));
  try {
    build(staging);
    // mkdtemp defaults to 0700. The daemon may run as a different user.
    chmodSync(staging, 0o755);
    const dest = join(root, 'dist');
    rmSync(dest, { recursive: true, force: true });
    renameSync(staging, dest);
    console.log(`TWC+ ${version} → dist/`);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}
