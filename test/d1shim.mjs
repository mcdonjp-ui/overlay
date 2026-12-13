// A small stand-in for Cloudflare D1 on Node's built-in SQLite, strict like D1 about bindings.
import { DatabaseSync } from 'node:sqlite';

const paramCount = sql => {
  const s = sql.replace(/'(?:[^']|'')*'/g, "''");
  const nums = [...s.matchAll(/\?(\d+)/g)].map(m => Number(m[1]));
  const bare = (s.match(/\?(?!\d)/g) || []).length;
  return Math.max(nums.length ? Math.max(...nums) : 0, bare);
};
const conv = v => {
  if (v === undefined) throw new Error('D1_TYPE_ERROR: Type \'undefined\' not supported for value \'undefined\'');
  return typeof v === 'boolean' ? (v ? 1 : 0) : v;
};

export function makeD1(file = ':memory:') {
  const db = new DatabaseSync(file);
  const stats = { reads: 0, writes: 0, queries: 0 };
  class Stmt {
    constructor(sql, params = []) { this.sql = sql; this.params = params; }
    bind(...ps) { return new Stmt(this.sql, ps.map(conv)); }
    check() {
      const n = paramCount(this.sql);
      if (n !== this.params.length) throw new Error(`D1_ERROR: Wrong number of parameter bindings for SQL query (${this.params.length} given, ${n} expected)`);
      stats.queries++;
    }
    async all() { this.check(); const rows = db.prepare(this.sql).all(...this.params).map(r => ({ ...r })); stats.reads += rows.length; return { success: true, results: rows, meta: {} }; }
    async run() { this.check(); const info = db.prepare(this.sql).run(...this.params); stats.writes += Number(info.changes); return { success: true, results: [], meta: { changes: Number(info.changes) } }; }
    async first(col) { this.check(); const r = db.prepare(this.sql).get(...this.params); if (!r) return null; return col ? r[col] : { ...r }; }
  }
  return {
    prepare: sql => new Stmt(sql),
    async batch(stmts) {
      db.exec('BEGIN');
      try {
        const out = [];
        for (const s of stmts) out.push(/^\s*(SELECT|WITH)\b/i.test(s.sql) ? await s.all() : await s.run());
        db.exec('COMMIT');
        return out;
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    async exec(sql) { db.exec(sql); return { count: 1 }; },
    _raw: db, _stats: stats,
  };
}
