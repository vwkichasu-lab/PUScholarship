import dotenv from 'dotenv';
import { DatabaseSync } from 'node:sqlite';
import path from 'path';
import { fileURLToPath } from 'url';
import { SEED_SCHEMES } from './seed-schemes.mjs';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Backend selection:
//   DB_DRIVER=mysql  -> MySQL/MariaDB (phpMyAdmin) via mysql-db.mjs
//   otherwise        -> local SQLite file (pusms.db)
const DRIVER = (process.env.DB_DRIVER || (process.env.MYSQL_HOST ? 'mysql' : 'sqlite')).toLowerCase();
const useMysql = DRIVER === 'mysql' || DRIVER === 'mariadb';

let sqlite = null;
let mysqlMod = null;

function getSqlite() {
  if (sqlite) return sqlite;
  const dbPath = path.join(__dirname, 'pusms.db');
  sqlite = new DatabaseSync(dbPath);
  sqlite.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS students (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS schemes (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS awards (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS academics (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS letters (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS trash (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS account (key TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
  `);
  return sqlite;
}

async function getMysql() {
  if (!mysqlMod) mysqlMod = await import('./mysql-db.mjs');
  return mysqlMod;
}

export const driver = useMysql ? 'mysql' : 'sqlite';

const tables = ['students', 'schemes', 'awards', 'academics', 'messages', 'letters', 'trash', 'notifications'];
const allowed = new Set([...tables, 'settings', 'account']);

// ---------------- SQLite implementations ----------------
// The sqlite driver stores list tables as one row per item, so an empty table
// cannot distinguish "never saved" from "user deleted everything". meta.schemes
// records that a scheme list was explicitly written at least once.
function schemesTouched(db) {
  return !!db.prepare(`SELECT data FROM meta WHERE key = 'schemes'`).get();
}
function markSchemesTouched(db) {
  db.prepare(`INSERT OR REPLACE INTO meta (key, data, updated_at) VALUES ('schemes', '1', ?)`).run(new Date().toISOString());
}

function sqList(table) {
  if (!allowed.has(table)) throw new Error('Invalid table');
  const db = getSqlite();
  if (table === 'settings' || table === 'account') {
    const row = db.prepare(`SELECT data FROM ${table} WHERE key = ?`).get('main');
    return row ? JSON.parse(row.data) : null;
  }
  const rows = db.prepare(`SELECT data FROM ${table} ORDER BY rowid DESC`).all();
  if (table === 'schemes' && rows.length === 0 && !schemesTouched(db)) return SEED_SCHEMES;
  return rows.map((r) => JSON.parse(r.data));
}

function sqReplace(table, items) {
  if (!allowed.has(table)) throw new Error('Invalid table');
  const db = getSqlite();
  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    db.prepare(`DELETE FROM ${table}`).run();
    if (table === 'settings' || table === 'account') {
      if (items) db.prepare(`INSERT OR REPLACE INTO ${table} (key, data, updated_at) VALUES (?, ?, ?)`).run('main', JSON.stringify(items), now);
    } else {
      const stmt = db.prepare(`INSERT OR REPLACE INTO ${table} (id, data, updated_at) VALUES (?, ?, ?)`);
      for (const item of (items || [])) stmt.run(String(item.id || Math.random().toString(36).slice(2)), JSON.stringify(item), now);
    }
    if (table === 'schemes') markSchemesTouched(db);
    db.exec('COMMIT');
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch {}
    throw e;
  }
  return sqList(table);
}

function sqUpsert(table, item) {
  if (!tables.includes(table)) throw new Error('Invalid table');
  const db = getSqlite();
  const now = new Date().toISOString();
  db.prepare(`INSERT OR REPLACE INTO ${table} (id, data, updated_at) VALUES (?, ?, ?)`).run(String(item.id), JSON.stringify(item), now);
  if (table === 'schemes') markSchemesTouched(db);
  return item;
}

function sqDelete(table, id) {
  if (!tables.includes(table)) throw new Error('Invalid table');
  const db = getSqlite();
  db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(String(id));
  if (table === 'schemes') markSchemesTouched(db);
  return { ok: true };
}

// ---------------- Public API (always async) ----------------
export async function listTable(table) {
  if (useMysql) return (await getMysql()).listTable(table);
  return sqList(table);
}

export async function replaceTable(table, items) {
  if (useMysql) return (await getMysql()).replaceTable(table, items);
  return sqReplace(table, items);
}

export async function upsertItem(table, item) {
  if (useMysql) return (await getMysql()).upsertItem(table, item);
  return sqUpsert(table, item);
}

export async function deleteItem(table, id) {
  if (useMysql) return (await getMysql()).deleteItem(table, id);
  return sqDelete(table, id);
}

export async function getAllData() {
  const out = {};
  for (const t of tables) out[t] = await listTable(t);
  out.settings = await listTable('settings');
  // account (password hashes) is intentionally NOT exposed here
  return out;
}

export async function ping() {
  if (useMysql) return (await getMysql()).ping();
  getSqlite();
  return true;
}
