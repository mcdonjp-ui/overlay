// Runs dist/worker.js under Node with an in-memory KV and upstreams pointed at the mock server.
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeD1 } from './d1shim.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.argv[2] || 8787);
const mode = process.argv[3] || 'full'; // full | nosecrets | noclaude
const MOCK = 'http://127.0.0.1:9911';
const worker = (await import(pathToFileURL(join(root, 'dist/.check-worker.mjs')).href + `?t=${Date.now()}`)).default;

const kv = new Map();
const CACHE = {
  async get(k, type) { const e = kv.get(k); if (!e) return null; return type === 'json' ? JSON.parse(e.v) : e.v; },
  async getWithMetadata(k) { const e = kv.get(k); return e ? { value: e.v, metadata: e.m } : { value: null, metadata: null }; },
  async put(k, v, o = {}) { kv.set(k, { v: String(v), m: o.metadata || null }); },
};
const env = {
  ESPN_SITE_BASE: MOCK, ESPN_WEB_BASE: MOCK, ODDS_BASE: MOCK, ANTHROPIC_BASE: MOCK, TORVIK_BASE: MOCK, MONEYPUCK_BASE: MOCK,
  DRATINGS_BASE: MOCK, TEAMRANKINGS_BASE: MOCK, NFLVERSE_BASE: MOCK, COVERS_BASE: MOCK, WIND_BASE: MOCK, CBBDATA_BASE: MOCK, SLEEPER_BASE: MOCK, SLEEPER_V1_BASE: MOCK + '/v1',
  ...(mode === 'nosecrets' ? {} : { SITE_PASSWORD: 'correct horse battery', ODDS_API_KEY: 'test-odds-key' }),
  ...(mode === 'full' ? { ANTHROPIC_API_KEY: 'test-claude-key', CACHE, DB: makeD1(process.env.D1_FILE || ':memory:') } : {}),
};

http.createServer(async (req, res) => {
  try {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (v != null) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
    const request = new Request(`http://127.0.0.1:${port}${req.url}`, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body });
    const waits = [];
    const response = await worker.fetch(request, env, { waitUntil: p => waits.push(p) });
    const out = {};
    response.headers.forEach((v, k) => { if (k !== 'set-cookie') out[k] = v; });
    const cookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
    if (cookies.length) out['set-cookie'] = cookies;
    res.writeHead(response.status, out);
    if (response.body && req.method !== 'HEAD') {
      const reader = response.body.getReader();
      for (;;) { const { done, value } = await reader.read(); if (done) break; res.write(Buffer.from(value)); }
    }
    res.end();
    await Promise.allSettled(waits);
  } catch (e) {
    console.error('harness error', e);
    res.writeHead(500); res.end(String(e));
  }
}).listen(port, '127.0.0.1', () => console.log(`worker (${mode}) on http://127.0.0.1:${port}`));
