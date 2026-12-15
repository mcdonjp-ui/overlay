// College basketball, the older seasons (7.1, Dec 2026): 2023-24 and 2024-25, which 7.0 was never
// tuned on, with Bart Torvik's day-by-day T-Rank from cbbdata and the betting lines ESPN still keeps.
// Run in the Overlay tab after pasting research/bt_box.js (BX); nothing is written to the site.
//   1. cbbdata: Settings → College basketball data, connect once. The archive is Parquet:
//        CB.y2025 = new Uint8Array(await (await fetch('/api/src/cbbdata?path=torvik/ratings/archive&year=2025')).arrayBuffer())
//        CB.t25 = await PQ.read(CB.y2025)   (same for 2024). year=2026 and 2027 come back empty:
//      cbbdata stopped after 2024-25. A snapshot dated D already includes D's games (Duke 28-3 on
//      2025-03-08, the day it beat UNC), so a game uses the last snapshot before its day.
//   2. await BX.loadOld()  Torvik's game files for 2022-23 to 2024-25 and ESPN's games for 2023-24 and
//      2024-25. ESPN's scoreboard, header and summary APIs carry no odds for those seasons.
//   3. Lines: ESPN's core API keeps them (DraftKings for most of 2023-24, ESPN BET for 2024-25), but
//      the Overlay page's CSP blocks that host. Open a tab at
//      https://sports.core.api.espn.com/v2/sports/basketball/leagues/mens-college-basketball/events
//      and paste COLLECT_ODDS's body there (about 2 minutes for 12,300 games). Then move the rows to
//      the Overlay origin through the URL fragment, which never reaches the server:
//        location.href = 'https://overlay.mcdonjp.workers.dev/api/cbbdata/status#odds=' + ODD.rows.join(';')
//      and on that page: localStorage.setItem('bx-odds', decodeURIComponent(location.hash.slice(6))).
//      Back in the Overlay tab: BX.mergeOdds() (then remove 'bx-odds').
//   4. BX.attach(2024, v), BX.attach(2025, v) with v = { a3: .5, aft: .5, k3: 250, kft: 100 };
//      await BX.loadTR(2024), await BX.loadTR(2025); BX.attachTV(2024, CB.t24), BX.attachTV(2025, CB.t25).
//   5. BX.rule(games, f, 'spO' | 'spC'): 7.0's records (underdogs 3-6 / 6+, favorites 3+) for blend f.
// Torvik's margin is the live model's formula (ncaab.js, home edge 3.2); it matches cbbdata's own
// game prediction within about a point (Duke at UNC 2025-03-08: ours Duke by 11.5, Torvik's 10.5).
// What it found (games with Overlay, TeamRankings and Torvik):
//   - Final-score misses (points): 2023-24 to Dec 19 open 11.35 close 11.27, Overlay 11.73, TeamRankings
//     11.32, Torvik 11.46; later 11.20/11.18 vs 11.32, 11.25, 11.39. 2024-25: open 11.55 close 11.28,
//     12.00, 11.51, 11.64; later 11.05/10.95 vs 11.14, 11.12, 11.17. Torvik trails TeamRankings in
//     every stretch, and 80/10/10 misses the same as 80/20 TeamRankings (11.56 vs 11.57 and so on).
//   - Picks at the opening line, both seasons: 80/20 TeamRankings 600-518 (dogs 3-6 392-387, 6+ 128-67,
//     favorites 80-64); 80/10/10 598-513; 80/20 Torvik 594-529; Torvik alone 51.0%; Overlay alone
//     51.7%; TeamRankings alone 55.8%. At the close: 52.1%, 51.5%, 50.7%, 49.8%, 50.5%, 53.5%.
//     Every underdog at the opening line won about 50% in both seasons.
//   - Four seasons (with 2025-26 and 2026-27 to Dec 14, games with both ratings), 80/20 at the open:
//     dogs 3-6 703-631 (52.7%, about even after the cut), 6+ 299-176, favorites 125-102. 60/40 and 50/50
//     made about the same money. Nearly all of it is at the opening line; at the close it mostly goes.
//   - Overlay's totals 3+ off: 52.3% / 55.2% at the opening totals (old / new seasons), 50.0% / 49.9%
//     at the closing ones. No totals rule.
window.CB = window.CB || {};
// ---- PQ: a minimal Parquet reader (Thrift compact footer, snappy/gzip, PLAIN and dictionary pages)
var PQ = (() => {
  const TD = new TextDecoder();
  const vint = (b, s) => { let r = 0, k = 0, x; do { x = b[s.p++]; r += (x & 0x7f) * 2 ** k; k += 7; } while (x & 0x80); return r; };
  const zz = v => (v % 2 ? -(v + 1) / 2 : v / 2);
  function tval(b, s, t) {
    switch (t) {
      case 1: return true;
      case 2: return false;
      case 3: { const x = b[s.p++]; return x > 127 ? x - 256 : x; }
      case 4: case 5: case 6: return zz(vint(b, s));
      case 7: { const v = new DataView(b.buffer, b.byteOffset + s.p, 8).getFloat64(0, true); s.p += 8; return v; }
      case 8: { const n = vint(b, s); const v = b.subarray(s.p, s.p + n); s.p += n; return v; }
      case 9: case 10: {
        const h = b[s.p++], et = h & 15; let n = h >> 4; if (n === 15) n = vint(b, s);
        const a = []; for (let i = 0; i < n; i++) a.push(et === 1 || et === 2 ? b[s.p++] === 1 : tval(b, s, et)); return a;
      }
      case 11: { const n = vint(b, s), m = []; if (n) { const kv = b[s.p++]; for (let i = 0; i < n; i++) m.push([tval(b, s, kv >> 4), tval(b, s, kv & 15)]); } return m; }
      case 12: return tstruct(b, s);
    }
    throw new Error('thrift type ' + t);
  }
  function tstruct(b, s) {
    const o = {}; let last = 0;
    for (;;) {
      const h = b[s.p++]; if (h === 0) return o;
      const t = h & 15, d = h >> 4, id = d ? last + d : zz(vint(b, s));
      last = id; o[id] = tval(b, s, t);
    }
  }
  function snappy(src) {
    const s = { p: 0 }, len = vint(src, s), out = new Uint8Array(len); let p = s.p, o = 0;
    while (p < src.length) {
      const tag = src[p++], t = tag & 3;
      if (t === 0) {
        let n = tag >> 2;
        if (n >= 60) { const nb = n - 59; n = 0; for (let k = 0; k < nb; k++) n += src[p++] * 2 ** (8 * k); }
        n += 1; out.set(src.subarray(p, p + n), o); p += n; o += n;
      } else {
        let n, off;
        if (t === 1) { n = 4 + ((tag >> 2) & 7); off = ((tag >> 5) << 8) | src[p++]; }
        else if (t === 2) { n = 1 + (tag >> 2); off = src[p] | (src[p + 1] << 8); p += 2; }
        else { n = 1 + (tag >> 2); off = src[p] + src[p + 1] * 256 + src[p + 2] * 65536 + src[p + 3] * 16777216; p += 4; }
        if (!off || off > o) throw new Error('snappy offset');
        for (let k = 0; k < n; k++, o++) out[o] = out[o - off];
      }
    }
    if (o !== len) throw new Error('snappy length ' + o + ' vs ' + len);
    return out;
  }
  const gunzip = async b => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  async function inflate(codec, b) {
    if (codec === 0) return b;
    if (codec === 1) return snappy(b);
    if (codec === 2) return gunzip(b);
    throw new Error('codec ' + codec);
  }
  // RLE / bit-packed hybrid: n values of bit width bw from b[p..end) into out; returns the end position
  function hybrid(b, p, end, bw, n, out) {
    let i = 0; const nb = (bw + 7) >> 3;
    while (i < n && p < end) {
      let h = 0, k = 0, x; do { x = b[p++]; h += (x & 0x7f) * 2 ** k; k += 7; } while (x & 0x80);
      if (h % 2 === 0) {
        let v = 0; for (let j = 0; j < nb; j++) v += b[p++] * 2 ** (8 * j);
        for (let c = h / 2; c > 0 && i < n; c--) out[i++] = v;
      } else {
        const groups = (h - 1) / 2, total = groups * 8;
        for (let c = 0, bit = p * 8; c < total; c++, bit += bw) {
          let v = 0; for (let j = 0; j < bw; j++) { const q = bit + j; v |= ((b[q >> 3] >> (q & 7)) & 1) << j; }
          if (i < n) out[i++] = v;
        }
        p += groups * bw;
      }
    }
    if (i < n) throw new Error('hybrid short ' + i + '/' + n);
    return p;
  }
  function plain(b, p, n, col) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), out = new Array(n);
    switch (col.type) {
      case 0: for (let i = 0; i < n; i++) out[i] = !!((b[p + (i >> 3)] >> (i & 7)) & 1); return out;
      case 1: for (let i = 0; i < n; i++, p += 4) out[i] = dv.getInt32(p, true); return out;
      case 2: for (let i = 0; i < n; i++, p += 8) out[i] = Number(dv.getBigInt64(p, true)); return out;
      case 3: for (let i = 0; i < n; i++, p += 12) out[i] = (dv.getInt32(p + 8, true) - 2440588) * 864e5 + Number(dv.getBigInt64(p, true)) / 1e6; return out;
      case 4: for (let i = 0; i < n; i++, p += 4) out[i] = dv.getFloat32(p, true); return out;
      case 5: for (let i = 0; i < n; i++, p += 8) out[i] = dv.getFloat64(p, true); return out;
      case 6: for (let i = 0; i < n; i++) { const L = dv.getUint32(p, true); out[i] = TD.decode(b.subarray(p + 4, p + 4 + L)); p += 4 + L; } return out;
      case 7: for (let i = 0; i < n; i++, p += col.len) out[i] = TD.decode(b.subarray(p, p + col.len)); return out;
    }
    throw new Error('type ' + col.type);
  }
  function values(b, p, end, enc, n, col, dict) {
    if (enc === 0) return plain(b, p, n, col);
    if (enc === 2 || enc === 8) {
      if (!dict) throw new Error('no dictionary');
      const bw = b[p], idx = new Array(n); hybrid(b, p + 1, end, bw, n, idx);
      return idx.map(k => dict[k]);
    }
    throw new Error('encoding ' + enc + ' in ' + col.name);
  }
  async function chunk(buf, cm, col, nRows) {
    const start = cm[11] != null && cm[11] > 0 && cm[11] < cm[9] ? cm[11] : cm[9], end = start + cm[7];
    const out = []; let dict = null, p = start;
    while (p < end && out.length < cm[5]) {
      const s = { p }, ph = tstruct(buf, s), body = buf.subarray(s.p, s.p + ph[3]); p = s.p + ph[3];
      if (ph[1] === 2) { const raw = await inflate(cm[4], body); dict = plain(raw, 0, ph[7][1], col); continue; }
      if (ph[1] === 0) {
        const h = ph[5], n = h[1], raw = await inflate(cm[4], body); let q = 0;
        let defs = null;
        if (col.opt) { const L = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true); defs = new Array(n); hybrid(raw, 4, 4 + L, 1, n, defs); q = 4 + L; }
        const nv = defs ? defs.reduce((s, d) => s + d, 0) : n, vals = values(raw, q, raw.length, h[2], nv, col, dict);
        for (let i = 0, j = 0; i < n; i++) out.push(!defs || defs[i] ? vals[j++] : null);
      } else if (ph[1] === 3) {
        const h = ph[8], n = h[1], dl = h[5] || 0, rl = h[6] || 0, comp = h[7] !== false;
        let defs = null;
        if (col.opt) { defs = new Array(n); hybrid(body, rl, rl + dl, 1, n, defs); }
        const vb = body.subarray(rl + dl), raw = comp ? await inflate(cm[4], vb) : vb;
        const nv = defs ? defs.reduce((s, d) => s + d, 0) : n, vals = values(raw, 0, raw.length, h[4], nv, col, dict);
        for (let i = 0, j = 0; i < n; i++) out.push(!defs || defs[i] ? vals[j++] : null);
      }
    }
    if (out.length !== nRows) throw new Error(col.name + ': ' + out.length + ' values for ' + nRows + ' rows');
    return out;
  }
  function convert(col, v) {
    if (v == null) return v;
    const lt = col.lt || {};
    if (col.ct === 6 || lt[6]) return new Date(v * 864e5).toISOString().slice(0, 10);
    if (col.ct === 9 || col.ct === 10 || lt[8]) {
      const unit = lt[8] && lt[8][2] ? (lt[8][2][1] ? 1 : lt[8][2][2] ? 1e3 : 1e6) : col.ct === 9 ? 1 : 1e3;
      return new Date(v / unit).toISOString();
    }
    return v;
  }
  async function read(buf) {
    const n = buf.length, flen = new DataView(buf.buffer, buf.byteOffset).getUint32(n - 8, true);
    if (TD.decode(buf.subarray(0, 4)) !== 'PAR1' || TD.decode(buf.subarray(n - 4)) !== 'PAR1') throw new Error('not parquet');
    const fm = tstruct(buf, { p: n - 8 - flen });
    const schema = fm[2].slice(1).map(e => ({ type: e[1], len: e[2], opt: e[3] === 1, rep: e[3] === 2, name: TD.decode(e[4]), kids: e[5], ct: e[6], lt: e[10] }));
    if (schema.some(c => c.kids || c.rep)) throw new Error('nested schema');
    const cols = {}; for (const c of schema) cols[c.name] = [];
    const codecs = new Set(), encs = new Set();
    for (const rg of fm[4] || []) {
      for (const cc of rg[1]) {
        const cm = cc[3], name = cm[3].map(x => TD.decode(x)).join('.'), col = schema.find(c => c.name === name);
        codecs.add(cm[4]); for (const e of cm[2] || []) encs.add(e);
        const vals = await chunk(buf, cm, col, rg[3]);
        for (const v of vals) cols[name].push(convert(col, v));
      }
    }
    return { rows: fm[3], cols, schema: schema.map(c => `${c.name}:${c.type}${c.ct != null ? '/c' + c.ct : ''}${c.lt ? '/l' + Object.keys(c.lt).join('') : ''}${c.opt ? '?' : ''}`), codecs: [...codecs], encs: [...encs], groups: (fm[4] || []).length };
  }
  return { read, snappy, hybrid, tstruct };
})();
window.PQ = PQ;

(function (BX) {
  BX.L = BX.L || {}; BX.G = BX.G || {}; BX.status = BX.status || {};
  BX.loadOld = async () => {
    const S = BX.status; S.old = 'loading';
    for (const s of [2023, 2024, 2025]) BX.L[s] = await BX.logs(s);
    BX.G[2025] = await BX.games('2024-11-04', '2025-03-16');
    BX.G[2024] = await BX.games('2023-11-06', '2024-03-17');
    S.old = 'ready';
  };
  // Torvik's margin and total from the last snapshot before each game (ET day)
  BX.attachTV = (season, table) => {
    const c = table.cols, byDate = new Map();
    for (let i = 0; i < c.team.length; i++) { let m = byDate.get(c.date[i]); if (!m) byDate.set(c.date[i], m = new Map()); m.set(c.team[i], { o: c.adj_o[i], d: c.adj_d[i], t: c.adj_tempo[i] }); }
    const dates = [...byDate.keys()].sort(), lg = new Map();
    for (const [d, m] of byDate) { let so = 0, st = 0; for (const v of m.values()) { so += v.o; st += v.t; } lg.set(d, { oe: so / m.size, t: st / m.size }); }
    const nameOf = BX.names(BX.G[season], BX.L[season]);
    let n = 0;
    for (const g of BX.G[season]) {
      g.tvm = null; g.tvt = null;
      let lo = 0, hi = dates.length - 1, k = -1; while (lo <= hi) { const mid = (lo + hi) >> 1; if (dates[mid] < g.et) { k = mid; lo = mid + 1; } else hi = mid - 1; }
      if (k < 0) continue;
      const m = byDate.get(dates[k]), L = lg.get(dates[k]);
      const H = m.get(nameOf.get(g.h.id)), A = m.get(nameOf.get(g.a.id));
      if (!H || !A) continue;
      const hfa = g.neutral ? 0 : 3.2, poss = H.t * A.t / L.t;
      const hp = H.o * A.d / L.oe * poss / 100 + hfa / 2, ap = A.o * H.d / L.oe * poss / 100 - hfa / 2;
      g.tvm = hp - ap; g.tvt = hp + ap; n++;
    }
    return n;
  };
  // the rows COLLECT_ODDS made: id,spreadOpen,spreadClose,totalOpen,totalClose,book (D, E or O)
  BX.mergeOdds = (raw = localStorage.getItem('bx-odds') || '') => {
    const m = new Map(), n = v => (v === '' || v == null ? null : +v);
    for (const r of raw.split(';')) { const [id, a, b, c, d, p] = r.split(','); m.set(id, { spO: n(a), spC: n(b), tO: n(c), tC: n(d), book: p }); }
    let k = 0; for (const s of [2024, 2025]) for (const g of BX.G[s] || []) { const o = m.get(g.id); if (o) { Object.assign(g, o); k++; } }
    return k;
  };
  BX.ok = g => g.ov != null && g.trm != null && g.tvm != null && g.spO != null && g.spC != null && Number.isFinite(g.hs);
  // 7.0's rule against line L for the blend f: underdogs 3-6 and 6+ points off, favorites 3+
  BX.rule = (G, f, L) => {
    const c = { dog: [0, 0], dog6: [0, 0], fav: [0, 0] };
    for (const g of G) {
      const ln = g[L], x = f(g) + ln, dog = ln > 0 ? 1 : ln < 0 ? -1 : 0;
      if (!dog || Math.abs(x) < 3) continue;
      const r = Math.sign(x) * (g.hs - g.as + ln); if (!r) continue;
      c[Math.sign(x) !== dog ? 'fav' : Math.abs(x) >= 6 ? 'dog6' : 'dog'][r > 0 ? 0 : 1]++;
    }
    return c;
  };
})(window.BX);
// Paste this function's body into a tab at sports.core.api.espn.com (see step 3).
function COLLECT_ODDS() {
  window.ODD = { st: {}, rows: [] };
  (async () => {
    const S = ODD.st; S.t0 = Date.now();
    const pool = async (items, n, fn) => { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; for (let t = 0; t < 3; t++) { try { await fn(items[k]); break; } catch (e) { await new Promise(r => setTimeout(r, 500 * (t + 1))); } } } })); };
    const days = (from, to) => { const out = []; for (let d = new Date(from + 'T12:00:00Z'); d <= new Date(to + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10).replace(/-/g, '')); return out; };
    const H = d => `https://site.web.api.espn.com/apis/v2/scoreboard/header?sport=basketball&league=mens-college-basketball&dates=${d}&groups=50&limit=400`;
    const ids = new Set();
    await pool([...days('2023-11-06', '2024-03-17'), ...days('2024-11-04', '2025-03-16')], 6, async d => { const j = await (await fetch(H(d), { credentials: 'omit' })).json(); for (const e of ((((j.sports || [])[0] || {}).leagues || [{}])[0] || {}).events || []) if (e.status === 'post') ids.add(e.id); });
    S.ids = ids.size; S.done = 0;
    const base = 'https://sports.core.api.espn.com/v2/sports/basketball/leagues/mens-college-basketball/events/';
    const n = v => { const x = parseFloat(String(v ?? '').replace(/^[ou]/i, '')); return Number.isFinite(x) ? x : ''; };
    await pool([...ids], 8, async id => {
      const r = await fetch(`${base}${id}/competitions/${id}/odds`);
      if (r.status === 404) { S.done++; return; }
      if (!r.ok) throw new Error('http ' + r.status);
      const j = await r.json(), it = (j.items || []).filter(x => x.provider && !/live/i.test(x.provider.name || ''));
      const o = it.find(x => x.provider.name === 'DraftKings') || it.find(x => String(x.provider.id) === '58') || it[0];
      S.done++;
      if (!o) return;
      const p = o.provider.name === 'DraftKings' ? 'D' : String(o.provider.id) === '58' ? 'E' : 'O';
      const sc = n(o.homeTeamOdds?.close?.pointSpread?.american), tc = n(o.close?.total?.alternateDisplayValue);
      ODD.rows.push([id, n(o.homeTeamOdds?.open?.pointSpread?.american), sc === '' ? n(o.spread) : sc, n(o.open?.total?.alternateDisplayValue), tc === '' ? n(o.overUnder) : tc, p].join(','));
    });
    S.state = 'done';
  })();
}
'BX old seasons ready';
