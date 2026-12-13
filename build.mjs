// Builds dist/worker.js: one paste-able Cloudflare Worker with every asset inlined.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const rd = p => readFileSync(join(root, p), 'utf8');
const b64 = p => readFileSync(join(root, p)).toString('base64');

// Overlay's own ratings, the shared model core, then one model per sport (each registers itself),
// inlined into app.js.
const SPORTS = ['ncaab', 'nfl', 'nba', 'nhl', 'ncaaf'];
const strip = src => src.replace(/^import .*;\n/gm, '').replace(/^export /gm, '');
const model = [rd('src/client/ratings.js'), rd('src/client/injuries.js'), rd('src/client/model.js'), ...SPORTS.map(k => `// ---- ${k} model\n${rd(`src/client/models/${k}.js`)}`)].map(strip).join('\n');
const app = rd('src/client/app.js');
if (!app.includes('/*__MODEL__*/')) throw new Error('model placeholder missing');
const js = app.replace('/*__MODEL__*/', () => model);

const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="9" fill="#14161a"/><circle cx="16" cy="16" r="7.5" fill="none" stroke="#fff" stroke-width="3"/><path d="M16 8.5a7.5 7.5 0 0 1 7.5 7.5" fill="none" stroke="#c6f135" stroke-width="5.6" stroke-linecap="round"/></svg>`;
const manifest = JSON.stringify({
  name: 'Overlay', short_name: 'Overlay', description: 'Private sports picks with confidence ratings',
  start_url: '/', scope: '/', display: 'standalone', background_color: '#0d0e10', theme_color: '#0d0e10',
  icons: [
    { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
  ],
});

const assets = {
  html: rd('src/client/index.html'),
  css: rd('src/client/app.css'),
  js,
  boot: rd('src/client/boot.js'),
  favicon,
  manifest,
  icon192: b64('icons/icon-192.png'),
  icon512: b64('icons/icon-512.png'),
  icon180: b64('icons/icon-180.png'),
};
// A fingerprint of the page's code, so a new deploy is picked up on the next load instead of after the cache runs out.
const assetV = createHash('sha256').update(assets.js + assets.css + assets.boot).digest('hex').slice(0, 10);
const assetSrc = 'const ASSETS = {\n' + Object.entries(assets).map(([k, v]) => `  ${k}: ${JSON.stringify(v)},`).join('\n') + '\n};\n' + `const ASSET_V = '${assetV}';`;

const worker = rd('src/worker.js');
if (!worker.includes('/*__ASSETS__*/')) throw new Error('asset placeholder missing');
const out = worker.replace('/*__ASSETS__*/', () => assetSrc);

mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist/worker.js'), out);
writeFileSync(join(root, 'dist/.check-worker.mjs'), out);
writeFileSync(join(root, 'dist/.check-client.js'), js);
execFileSync(process.execPath, ['--check', join(root, 'dist/.check-worker.mjs')], { stdio: 'inherit' });
execFileSync(process.execPath, ['--check', join(root, 'dist/.check-client.js')], { stdio: 'inherit' });
console.log(`dist/worker.js  ${(out.length / 1024).toFixed(1)} KB  (client ${(js.length / 1024).toFixed(1)} KB) — syntax OK`);
