import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import { SEED_SCHEMES } from './seed-schemes.mjs';

dotenv.config();

const TABLES = ['students', 'schemes', 'awards', 'academics', 'messages', 'letters', 'trash', 'notifications'];
const SINGLE = ['settings', 'account'];
const ALLOWED = new Set([...TABLES, ...SINGLE, 'messages_inbound']);

let pool = null;
let ensured = false;

function config() {
  return {
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || 'pusms',
    password: process.env.MYSQL_PASSWORD || '',
    database: process.env.MYSQL_DATABASE || 'pusms',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    enableKeepAlive: true,
    charset: 'utf8mb4',
    // MySQL 8 default auth plugin (caching_sha2_password) needs the RSA key
    // over a non-TLS connection. Safe here: localhost only.
    allowPublicKeyRetrieval: true,
  };
}

async function db() {
  if (!pool) pool = mysql.createPool(config());
  if (!ensured) {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS pusms_store (
        \`key\` VARCHAR(191) PRIMARY KEY,
        \`value\` JSON NOT NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    ensured = true;
  }
  return pool;
}

export async function ping() {
  const p = await db();
  const [rows] = await p.query('SELECT 1 AS ok');
  return rows[0].ok === 1;
}

export async function listTable(table) {
  if (!ALLOWED.has(table)) throw new Error('Invalid table');
  const p = await db();
  const [rows] = await p.query('SELECT `value` FROM pusms_store WHERE `key` = ?', [table]);
  if (!rows.length) {
    // Fresh database with no saved scheme list yet: serve the built-in catalog.
    // Once a list is saved (even an empty one after deleting all schemes) the
    // stored value always wins.
    if (table === 'schemes') return SEED_SCHEMES;
    return SINGLE.includes(table) ? null : [];
  }
  const v = typeof rows[0].value === 'string' ? JSON.parse(rows[0].value) : rows[0].value;
  return v ?? (SINGLE.includes(table) ? null : []);
}

export async function replaceTable(table, items) {
  if (!ALLOWED.has(table)) throw new Error('Invalid table');
  const p = await db();
  await p.query('INSERT INTO pusms_store (`key`, `value`) VALUES (?, CAST(? AS JSON)) ON DUPLICATE KEY UPDATE `value` = CAST(? AS JSON)', [
    table,
    JSON.stringify(items ?? null),
    JSON.stringify(items ?? null),
  ]);
  return listTable(table);
}

export async function upsertItem(table, item) {
  if (!TABLES.includes(table)) throw new Error('Invalid table');
  const list = (await listTable(table)) || [];
  const next = [item, ...list.filter((x) => x.id !== item.id)];
  await replaceTable(table, next);
  return item;
}

export async function deleteItem(table, id) {
  if (!TABLES.includes(table)) throw new Error('Invalid table');
  const list = (await listTable(table)) || [];
  await replaceTable(table, list.filter((x) => String(x.id) !== String(id)));
  return { ok: true };
}

export async function getAllData() {
  const out = {};
  for (const t of TABLES) out[t] = await listTable(t);
  out.settings = await listTable('settings');
  // account (password hashes) is intentionally NOT exposed here
  return out;
}

export async function close() {
  if (pool) { await pool.end(); pool = null; ensured = false; }
}
