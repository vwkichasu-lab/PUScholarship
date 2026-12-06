import { DatabaseSync } from 'node:sqlite';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = path.join(__dirname, 'pusms.db');
export const db = new DatabaseSync(dbPath);

db.exec(`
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
`);

const tables = ['students','schemes','awards','academics','messages','letters','trash','notifications'];
const allowed = new Set([...tables, 'settings','account']);

export function listTable(table) {
  if (!allowed.has(table)) throw new Error('Invalid table');
  if (table === 'settings' || table === 'account') {
    const row = db.prepare(`SELECT data FROM ${table} WHERE key = ?`).get('main');
    return row ? JSON.parse(row.data) : null;
  }
  return db.prepare(`SELECT data FROM ${table} ORDER BY rowid DESC`).all().map(r => JSON.parse(r.data));
}

export function replaceTable(table, items) {
  if (!allowed.has(table)) throw new Error('Invalid table');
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
    db.exec('COMMIT');
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch {}
    throw e;
  }
  return listTable(table);
}

export function upsertItem(table, item) {
  if (!tables.includes(table)) throw new Error('Invalid table');
  const now = new Date().toISOString();
  db.prepare(`INSERT OR REPLACE INTO ${table} (id, data, updated_at) VALUES (?, ?, ?)`).run(String(item.id), JSON.stringify(item), now);
  return item;
}

export function deleteItem(table, id) {
  if (!tables.includes(table)) throw new Error('Invalid table');
  db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(String(id));
  return { ok: true };
}

export function getAllData() {
  const out = {};
  for (const t of tables) out[t] = listTable(t);
  out.settings = listTable('settings');
  // account (password hashes) is intentionally NOT exposed here
  return out;
}
