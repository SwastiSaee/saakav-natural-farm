// One small async interface over two databases:
//   - SQLite (node:sqlite) on this computer, in data/saakav.db, when DATABASE_URL is not set;
//   - Postgres (Supabase) when DATABASE_URL is set, which is how the site runs online.
// SQL in db.js and orders.js is written once, with ? placeholders, in the subset both understand.
// Times are stored as 'YYYY-MM-DD HH:MM:SS' UTC text and made in JS (nowSql), not by the database.
import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { SQLITE_SCHEMA, POSTGRES_SCHEMA, ADDED_COLUMNS } from './schema.js';

// DATABASE_URL; or the names hosts' Supabase/Postgres add-ons use: SUPABASE_DATABASE_URL
// (Netlify's Supabase extension), NETLIFY_DB_URL (Netlify Database), POSTGRES_URL (Vercel).
const PG_URL = process.env.DATABASE_URL || process.env.SUPABASE_DATABASE_URL || process.env.NETLIFY_DB_URL || process.env.POSTGRES_URL || '';
export const usingPostgres = !!PG_URL;
const inTx = new AsyncLocalStorage();

export const sqlTs = (d) => d.toISOString().slice(0, 19).replace('T', ' ');
export const nowSql = (plusMinutes = 0) => sqlTs(new Date(Date.now() + plusMinutes * 60_000));

// undefined -> NULL, booleans -> 0/1. A number that is not a sane integer column value
// (NaN from a bad URL like /admin/orders/abc, or out of range) becomes NULL, so it simply
// matches nothing instead of making Postgres throw.
const INT_MAX = 2147483647;
const clean = (params) => params.map((v) => {
  if (v === undefined) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number' && (!Number.isFinite(v) || Math.abs(v) > INT_MAX)) return null;
  return v;
});

// ---------- SQLite ----------
async function sqliteBackend() {
  const { DatabaseSync } = await import('node:sqlite');
  const file = process.env.DB_PATH || path.resolve('data/saakav.db');
  mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SQLITE_SCHEMA);
  for (const [table, col, def] of ADDED_COLUMNS) {
    const has = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col);
    if (!has) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
  }

  // node:sqlite has one connection, so transactions take turns.
  let queue = Promise.resolve();
  return {
    all: async (sql, p) => db.prepare(sql).all(...clean(p)),
    one: async (sql, p) => db.prepare(sql).get(...clean(p)),
    run: async (sql, p) => ({ changes: Number(db.prepare(sql).run(...clean(p)).changes) }),
    tx(fn) {
      const turn = queue.then(async () => {
        db.exec('BEGIN IMMEDIATE');
        try {
          const out = await inTx.run(true, fn);
          db.exec('COMMIT');
          return out;
        } catch (err) {
          db.exec('ROLLBACK');
          throw err;
        }
      });
      queue = turn.catch(() => {});
      return turn;
    },
    setup: async () => {},
    close: async () => db.close(),
  };
}

// ---------- Postgres ----------
const toDollar = (sql) => {
  let n = 0;
  return sql.replace(/\?/g, () => `$${++n}`);
};

async function postgresBackend() {
  const { default: postgres } = await import('postgres');
  // Drop query options such as ?sslmode=require&supa=...: the driver would pass unknown ones on
  // to Postgres as settings, which it rejects. SSL is set below instead.
  const u = new URL(PG_URL);
  u.search = '';
  const url = u.toString();
  const local = ['localhost', '127.0.0.1'].includes(u.hostname);
  const sql = postgres(url, {
    prepare: false,          // required by Supabase's transaction pooler (port 6543)
    max: Number(process.env.DB_POOL_MAX || 3),
    idle_timeout: 20,
    connect_timeout: 15,
    ssl: local ? false : 'require',
    onnotice: () => {},
  });
  try {
    await addColumns(sql);
  } catch (err) {
    await sql.end({ timeout: 5 }).catch(() => {});
    throw err;
  }
  const conn = () => inTx.getStore() || sql;
  return {
    all: async (q, p) => [...(await conn().unsafe(toDollar(q), clean(p)))],
    one: async (q, p) => (await conn().unsafe(toDollar(q), clean(p)))[0],
    run: async (q, p) => ({ changes: (await conn().unsafe(toDollar(q), clean(p))).count }),
    tx: (fn) => (inTx.getStore() ? fn() : sql.begin((t) => inTx.run(t, fn))),
    setup: async () => { await conn().unsafe(POSTGRES_SCHEMA); },
    close: () => sql.end({ timeout: 5 }),
  };
}

/** Adds the columns an older database does not have yet. Looks first, so it normally changes nothing. */
async function addColumns(sql) {
  const have = await sql.unsafe("SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'");
  const names = new Set(have.map((c) => `${c.table_name}.${c.column_name}`));
  for (const [table, col, def] of ADDED_COLUMNS) {
    // The "if"s cover a new, empty database and two servers starting at once.
    if (!names.has(`${table}.${col}`)) await sql.unsafe(`ALTER TABLE IF EXISTS public.${table} ADD COLUMN IF NOT EXISTS ${col} ${def}`);
  }
}

let backendPromise;
// If connecting fails, the next request tries again.
const backend = () => (backendPromise ||= (usingPostgres ? postgresBackend() : sqliteBackend())
  .catch((err) => { backendPromise = null; throw err; }));

export const all = async (sql, ...p) => (await backend()).all(sql, p);
export const one = async (sql, ...p) => (await backend()).one(sql, p);
export const run = async (sql, ...p) => (await backend()).run(sql, p);

/** Run fn inside a transaction; rolls back if it throws. Queries inside fn join it automatically. */
export async function tx(fn) {
  const b = await backend();
  if (inTx.getStore()) return fn();
  return b.tx(fn);
}

/** Create the tables in Postgres (SQLite does this by itself). Safe to run again. */
export const setupSchema = async () => (await backend()).setup();
export const closeDb = async () => (await backend()).close();
