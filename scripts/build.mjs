import { build } from 'esbuild';
import { mkdir, cp, rm, readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist');

await rm(dist, { recursive: true, force: true });
await mkdir(resolve(dist, 'devtools'), { recursive: true });
await mkdir(resolve(dist, 'tests/fixtures'), { recursive: true });

await build({
  entryPoints: {
    content: resolve(root, 'src/content.js'),
    popup: resolve(root, 'popup.js'),
    'devtools-init': resolve(root, 'devtools/devtools.js'),
    panel: resolve(root, 'devtools/panel.js'),
  },
  bundle: true,
  format: 'iife',
  target: ['chrome116', 'firefox115', 'safari16'],
  outdir: dist,
  sourcemap: false,
});

const manifest = JSON.parse(await readFile(resolve(root, 'manifest.json'), 'utf8'));
await writeFile(resolve(dist, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

for (const html of ['popup.html']) {
  await cp(resolve(root, html), resolve(dist, html));
}
for (const html of ['devtools/devtools.html', 'devtools/panel.html']) {
  await cp(resolve(root, html), resolve(dist, html));
}
await cp(resolve(root, 'tests/fixtures/traps.html'), resolve(dist, 'tests/fixtures/traps.html'));

console.log(`Built extension in ${dist}`);
