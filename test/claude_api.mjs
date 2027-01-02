// How the worker asks Claude for a preview, run against the local harness and the mock (mock_upstream.py answers
// like Sonnet 5.6: it thinks first and refuses a forced tool call).
const B = process.env.BASE || 'http://127.0.0.1:8787', M = process.env.MOCK || 'http://127.0.0.1:9911';
let failed = 0, passed = 0;
const ok = (cond, msg, extra) => { if (cond) { passed++; console.log('  ✓', msg); } else { failed++; console.log('  ✗', msg, extra !== undefined ? JSON.stringify(extra).slice(0, 600) : ''); } };
const lr = await fetch(B + '/api/login', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=' + encodeURIComponent('correct horse battery'), redirect: 'manual' });
const cookie = (lr.headers.get('set-cookie') || '').split(';')[0];
const claude = async mode => (await fetch(`${M}/__claude?mode=${mode}`)).json();
let n = 0;
const ask = async () => {
  const r = await fetch(B + '/api/analyze', { method: 'POST', headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ key: `test|${++n}|${Date.now()}`, debug: true, packet: { home: { abbr: 'DUKE' }, away: { abbr: 'UNC' }, pick: { means: 'Duke wins' } } }) });
  return { status: r.status, d: await r.json() };
};

await claude('ok');
let r = await ask(), asks = await claude('noshape');
ok(r.status === 200 && r.d.headline === 'Duke wins' && r.d.factors.length >= 2 && r.d.risk, 'a preview comes back', r);
ok(r.d.model === 'claude-sonnet-5-6' && asks[0].model === 'claude-sonnet-5-6', 'written by Sonnet 5.6', [r.d.model, asks[0]]);
ok(asks.length === 1 && !asks[0].refused && r.d.debug.mode === 'shape', 'on the first try', [asks.map(x => x.refused), r.d.debug]);
ok(asks[0].oc.effort === 'low' && asks[0].oc.format.schema.properties.headline.description && asks[0].max_tokens >= 3000, 'with low effort, the shape and its notes, and room to think', asks[0]);

r = await ask(); asks = await claude('cut');
ok(r.status === 200 && r.d.headline === 'Duke wins' && asks.length === 2 && asks[0].refused && !asks[1].oc && /- headline: One plain line/.test(asks[1].text), 'a model that will not take the shape is asked in plain text, with the same notes', [r.status, asks.map(x => [x.refused, !!x.oc])]);

r = await ask(); asks = await claude('broke');
ok(r.status === 200 && r.d.headline === 'Duke wins' && asks.length === 2 && asks[1].max_tokens > asks[0].max_tokens && asks[1].oc, 'an answer that runs out of room is asked for once more, with more', [r.status, asks.map(x => x.max_tokens)]);

r = await ask(); asks = await claude('ok');
ok(r.status === 402 && r.d.error === 'claude_credits' && asks.length === 1, 'out of credits: says so, and asks once', [r, asks.length]);
r = await ask(); await claude('ok');
ok(r.status === 200 && r.d.headline, 'and works again once there are some');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
