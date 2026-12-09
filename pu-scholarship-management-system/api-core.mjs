import { neon } from '@neondatabase/serverless';
import nodemailer from 'nodemailer';
import { hashPassword, verifyPassword, signToken, verifyToken, newSecret, randomCode, isBlocked, recordFailure, clearFailures, retryAfterSeconds, LOCK_LIMIT, LOCK_WINDOW_MS } from './auth.mjs';
import { SEED_SCHEMES } from './seed-schemes.mjs';

const TABLES = ['students', 'schemes', 'awards', 'academics', 'messages', 'letters', 'trash', 'notifications'];
const SINGLE = ['settings', 'account'];
const ALLOWED = new Set([...TABLES, ...SINGLE, 'messages_inbound']);
// NOTE: 'users' and 'activity' are deliberately NOT in ALLOWED. They hold credentials
// and the audit trail and are only reachable through the super-admin routes below.

// Settings values that are secrets — never handed to a non-super-admin session.
const SECRET_SETTINGS = ['smtpPass', 'smsApiKey'];
// Settings that decide where mail/SMS/files actually go. A lower-privileged
// writer could otherwise repoint SMTP at a host they control and capture the
// super administrator's password-reset code, then take over that account.
const PROTECTED_SETTINGS = ['smtpHost', 'smtpPort', 'smtpUser', 'smtpPass', 'smtpFrom', 'smsProvider', 'smsGatewayUrl', 'smsApiKey', 'smsSenderId', 'googleDriveFolder'];
// Ordinary preferences any signed-in staff member may edit.
const OPEN_SETTINGS = ['currentAcademicYear', 'trashRetention', 'fontFamily', 'fontSize', 'timezone', 'dateFormat', 'emailNotifications', 'smsNotifications'];

function redactSettings(value, role) {
  if (role === 'super_admin' || !value || typeof value !== 'object' || Array.isArray(value)) return value;
  const out = { ...value };
  for (const k of SECRET_SETTINGS) if (k in out) out[k] = '';
  return out;
}

/** Non-super-admins may only write OPEN_SETTINGS; everything else is preserved. */
async function sanitizeSettingsWrite(sql, value, role) {
  if (role === 'super_admin') return value;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  let existing = null;
  try { existing = await getTable(sql, 'settings'); } catch { existing = null; }
  const out = {};
  for (const k of OPEN_SETTINGS) if (k in value) out[k] = value[k];
  if (existing && typeof existing === 'object' && !Array.isArray(existing)) {
    for (const k of PROTECTED_SETTINGS) if (k in existing) out[k] = existing[k];
  }
  return out;
}

const CORS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: CORS });

// ---- Vercel Node runtime compat -------------------------------------------------
// Vercel's nodejs runtime hands us a plain-object `req.headers` (no .get()) and a
// Node-style `res`. Support both that and the Web-standard Request/Response shape.

function getHeader(req, name) {
  const h = req.headers;
  if (!h) return '';
  if (typeof h.get === 'function') return h.get(name) || '';
  const v = h[name.toLowerCase()];
  return Array.isArray(v) ? v[0] : v || '';
}

function clientIp(req) {
  return (getHeader(req, 'x-forwarded-for') || getHeader(req, 'x-real-ip') || 'local').split(',')[0].trim();
}

async function readBody(req) {
  try {
    if (typeof req.json === 'function') return await req.json();
    if (req.body !== undefined && req.body !== null) {
      if (typeof req.body === 'string') return req.body ? JSON.parse(req.body) : {};
      return req.body;
    }
    if (typeof req.text === 'function') {
      const t = await req.text();
      return t ? JSON.parse(t) : {};
    }
    const chunks = [];
    for await (const c of req) chunks.push(Buffer.from(c));
    const t = Buffer.concat(chunks).toString('utf8');
    return t ? JSON.parse(t) : {};
  } catch {
    return {};
  }
}

function getSql() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.POSTGRES_PRISMA_URL;
  if (!url) throw new Error('Database not configured. Add a Neon/Vercel Postgres database and set DATABASE_URL.');
  return neon(url);
}

async function ensure(sql) {
  await sql`CREATE TABLE IF NOT EXISTS pusms_store (key TEXT PRIMARY KEY, value JSONB NOT NULL, updated_at TIMESTAMPTZ DEFAULT NOW())`;
}

// ---- raw key access (bypasses ALLOWED; internal use only) ----
async function readRaw(sql, key) {
  const rows = await sql`SELECT value FROM pusms_store WHERE key = ${key}`;
  return rows.length ? rows[0].value : null;
}
async function writeRaw(sql, key, value) {
  await sql`INSERT INTO pusms_store (key, value, updated_at) VALUES (${key}, ${JSON.stringify(value)}::jsonb, NOW())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`;
}
async function deleteRaw(sql, key) {
  await sql`DELETE FROM pusms_store WHERE key = ${key}`;
}

// ---- durable login lockout (shared across serverless instances) ----
// The in-memory counters in auth.mjs only cover one instance; Vercel may serve
// consecutive attempts from different instances, so the authoritative 3-strike
// state lives in the database under a key that is NOT in ALLOWED (never
// exposed through /db/all or /db/:table).
const LOCKS_KEY = 'loginLocks';

async function readLocks(sql) {
  try {
    const v = await readRaw(sql, LOCKS_KEY);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return null; // null = unreadable; caller falls back to memory
  }
}
async function writeLocks(sql, locks) {
  try { await writeRaw(sql, LOCKS_KEY, locks); } catch { /* never break login on a lock write */ }
}
function pruneLocks(locks, key, entry) {
  const now = Date.now();
  const merged = { ...(locks || {}) };
  if (key) merged[key] = entry;
  const out = {};
  for (const [k, v] of Object.entries(merged)) {
    if (!v || typeof v !== 'object') continue;
    const alive =
      (v.lockedUntil || 0) > now ||
      now - (v.lastFailAt || 0) < LOCK_WINDOW_MS ||
      // keep a previously-locked entry for 15 min after the lock expires so
      // the next attempts still say "Please contact the system developer"
      (v.wasLocked && Number(v.lockedUntil || 0) > 0 && now - Number(v.lockedUntil) < LOCK_WINDOW_MS);
    if (alive) out[k] = v;
  }
  const keys = Object.keys(out);
  if (keys.length > 200) {
    keys.sort((a, b) => (out[b].lastFailAt || 0) - (out[a].lastFailAt || 0));
    for (const k of keys.slice(200)) delete out[k];
  }
  return out;
}

// ---- durable attempt counters (unlock code, etc.) ----
// Same reasoning as loginLocks: the in-memory Map in auth.mjs only ever covers
// one serverless instance, so throttling that must actually hold lives in the
// database under a key that is NOT in ALLOWED.
const UNLOCK_ATTEMPTS_KEY = 'unlockAttempts';

async function readAttempts(sql, key) {
  try {
    const v = await readRaw(sql, key);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}
async function writeAttempts(sql, key, map) {
  try { await writeRaw(sql, key, map); } catch { /* never break the route on a counter write */ }
}
/** Keeps only entries whose window is still open, so the row cannot grow forever. */
function liveAttempts(map, windowMs) {
  const now = Date.now();
  const out = {};
  for (const [k, v] of Object.entries(map || {})) {
    if (v && typeof v === 'object' && now - Number(v.windowStart || 0) < windowMs) out[k] = v;
  }
  return out;
}

async function getTable(sql, table) {
  if (!ALLOWED.has(table)) throw new Error('Invalid table');
  const v = await readRaw(sql, table);
  if (v !== null && v !== undefined) return v;
  // No row yet: serve the built-in scheme catalog so a fresh database (and the
  // original production one, which never had a `schemes` row) shows the real PU
  // schemes. Once any scheme list is saved the stored value always wins, so
  // deleting schemes stays possible.
  if (table === 'schemes') return SEED_SCHEMES;
  return SINGLE.includes(table) ? null : [];
}
async function setTable(sql, table, value) {
  if (!ALLOWED.has(table)) throw new Error('Invalid table');
  await writeRaw(sql, table, value);
  return value;
}

// ---------------- Activity / audit log ----------------
const ACTIVITY_MAX = 500;

async function readActivity(sql) {
  try {
    const v = await readRaw(sql, 'activity');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

async function logActivity(sql, e) {
  if (!sql) return;
  try {
    const list = await readActivity(sql);
    const entry = {
      id: `a-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      at: new Date().toISOString(),
      actor: String(e.actor || 'system'),
      action: String(e.action || 'event'),
      target: String(e.target || ''),
      detail: String(e.detail || '').slice(0, 400),
      level: e.level === 'warn' || e.level === 'error' ? e.level : 'info',
      ip: String(e.ip || ''),
    };
    await writeRaw(sql, 'activity', [entry, ...list].slice(0, ACTIVITY_MAX));
  } catch {
    // auditing must never break the request
  }
}

// Never let a connection string or a secret reach a log line or an error body.
const safeErr = (m) =>
  String(m || 'Server error')
    .replace(/postgres(?:ql)?:\/\/[^\s@]+@/gi, 'postgres://***@')
    .replace(/\b(password|passwd|pwd|secret|token|apikey|api_key)(\s*[=:]\s*)[^\s,"'}]+/gi, '$1$2***')
    .slice(0, 500);

// ---------------- Users ----------------
const uid = (p) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const nowISO = () => new Date().toISOString();
const ROLE_KEYS = ['super_admin', 'admin'];

function normalizeUser(u) {
  return {
    id: u.id || uid('u'),
    username: String(u.username || ''),
    email: String(u.email || ''),
    displayName: String(u.displayName || u.username || ''),
    role: u.role === 'super_admin' ? 'super_admin' : 'admin',
    status: u.status === 'disabled' ? 'disabled' : 'active',
    passwordHash: u.passwordHash || '',
    mustChangePassword: u.mustChangePassword !== false,
    tokenVersion: Number(u.tokenVersion) || 1,
    authSecret: u.authSecret || newSecret(),
    resetCodeHash: u.resetCodeHash || null,
    resetCodeExp: u.resetCodeExp || null,
    createdAt: u.createdAt || nowISO(),
    updatedAt: u.updatedAt || nowISO(),
    lastLoginAt: u.lastLoginAt || null,
  };
}

function defaultUsers() {
  const mk = (username, displayName, email, role) =>
    normalizeUser({
      id: uid('u'),
      username,
      displayName,
      email,
      role,
      status: 'active',
      // Bootstrap credential only — never a stored plaintext password.
      passwordHash: hashPassword('password'),
      mustChangePassword: true,
      tokenVersion: 1,
      authSecret: newSecret(),
    });
  return [
    mk('betty', 'Betty', 'pentvarsscholarship@gmail.com', 'admin'),
    mk('developer', 'Developer', '', 'super_admin'),
  ];
}

async function loadUsers(sql) {
  let users = await readRaw(sql, 'users');
  if (!Array.isArray(users)) {
    // First run on this database: migrate the legacy single-account store, or seed defaults.
    users = [];
    const legacy = await readRaw(sql, 'account');
    if (legacy && legacy.username) {
      users = [normalizeUser({ ...legacy, id: 'u-betty', displayName: legacy.displayName || 'Betty', role: 'admin', status: 'active' })];
      try { await deleteRaw(sql, 'account'); } catch {}
    }
    if (!users.length) users = defaultUsers();
    // A super administrator must always exist after first-time migration, otherwise
    // nobody could ever reach the admin console.
    if (!users.some((u) => u.role === 'super_admin')) {
      users = [...users, defaultUsers().find((u) => u.role === 'super_admin')];
    }
    try { await writeRaw(sql, 'users', users); } catch {}
  }
  return users.map(normalizeUser);
}

async function saveUsers(sql, users) {
  await writeRaw(sql, 'users', users.map(normalizeUser));
}

function findUser(users, ident) {
  const id = String(ident || '').trim().toLowerCase();
  if (!id) return null;
  return users.find((u) => String(u.username).toLowerCase() === id || String(u.email).toLowerCase() === id) || null;
}

// Never expose credential material.
const safeUser = (u) => ({
  id: u.id,
  username: u.username,
  email: u.email,
  displayName: u.displayName,
  role: u.role,
  status: u.status,
  mustChangePassword: !!u.mustChangePassword,
  createdAt: u.createdAt,
  updatedAt: u.updatedAt,
  lastLoginAt: u.lastLoginAt,
  hasPassword: !!u.passwordHash,
});

const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const makeToken = (u) => signToken({ sub: u.id, tv: u.tokenVersion, exp: Date.now() + TOKEN_TTL_MS }, u.authSecret);

// Constant-cost work for sign-ins that do not match an active account, so the
// scrypt timing difference cannot be used to enumerate usernames.
let dummyPasswordHash = null;
function dummyHash() {
  if (!dummyPasswordHash) dummyPasswordHash = hashPassword(newSecret());
  return dummyPasswordHash;
}

const publicUser = (u) => ({
  id: u.id,
  name: u.displayName || u.username,
  username: u.username,
  email: u.email || '',
  role: u.role === 'super_admin' ? 'Super Admin' : 'Administrator',
  roleKey: u.role,
  title: u.role === 'super_admin' ? 'System Developer' : 'Scholarship Office',
});

function bearer(req) {
  const h = getHeader(req, 'authorization');
  return h.startsWith('Bearer ') ? h.slice(7) : '';
}

function clientKey(req, identifier) {
  return `${clientIp(req)}|${String(identifier || '').toLowerCase()}`;
}

// Routes a session may still use before completing a forced password change.
// Everything else (data, mail, SMS, uploads, admin console) is refused until
// the default password has been replaced — the UI alone is not a control.
const SESSION_OK_WHILE_FORCED = new Set(['/auth/me', '/auth/change-password', '/auth/logout']);

// Rate-limit window for forgot/reset traffic. recordFailure must use the SAME
// window as the isBlocked check above it, otherwise each new failure truncates
// the history to the shorter default (15 min) and the effective ceiling rises.
const RESET_WINDOW_MS = 60 * 60 * 1000; // 5 attempts per hour

async function requireAuth(req, sql) {
  const token = bearer(req);
  if (!token) return null;
  const users = await loadUsers(sql);
  for (const u of users) {
    const payload = verifyToken(token, u.authSecret);
    if (payload && payload.sub === u.id && payload.tv === u.tokenVersion) {
      // A disabled account must lose access now, not when its token expires.
      if (u.status !== 'active') return null;
      return u;
    }
  }
  return null;
}

// ---------------- Config / mail ----------------
/**
 * Integration credentials come from the environment or the server-side
 * settings row — never from the request body. The old code merged a
 * client-supplied `config` over these values, which let any signed-in user
 * point SMTP/SMS at a host they control and capture the real password or API
 * key, and turned the endpoints into an SSRF proxy.
 */
async function integrations(sql) {
  let row = null;
  try { row = await getTable(sql, 'settings'); } catch { row = null; }
  const s = row && typeof row === 'object' && !Array.isArray(row) ? row : {};
  return {
    smtpHost: process.env.SMTP_HOST || s.smtpHost || '',
    smtpPort: Number(process.env.SMTP_PORT || s.smtpPort || 587),
    smtpUser: process.env.SMTP_USER || s.smtpUser || '',
    smtpPass: process.env.SMTP_PASS || s.smtpPass || '',
    smtpFrom: process.env.SMTP_FROM || process.env.SMTP_USER || s.smtpFrom || s.smtpUser || '',
    smsUrl: process.env.SMS_GATEWAY_URL || s.smsGatewayUrl || '',
    smsKey: process.env.SMS_API_KEY || s.smsApiKey || '',
    smsProvider: process.env.SMS_PROVIDER || s.smsProvider || '',
    smsSenderId: process.env.SMS_SENDER_ID || s.smsSenderId || '',
    driveUploadUrl: process.env.GOOGLE_DRIVE_UPLOAD_URL || '',
    driveFolder: process.env.GOOGLE_DRIVE_FOLDER || s.googleDriveFolder || '',
  };
}

const normalizeSmsPhone = (v = '') => {
  const digits = String(v).replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `233${digits.slice(1)}`;
  if (digits.startsWith('233')) return digits;
  if (digits.length === 9) return `233${digits}`;
  return digits;
};

async function sendMail(c, { to, bcc, subject, text, html, attachments = [] }) {
  const transporter = nodemailer.createTransport({
    host: c.smtpHost,
    port: Number(c.smtpPort || 587),
    secure: Number(c.smtpPort) === 465,
    auth: c.smtpPass ? { user: c.smtpUser, pass: c.smtpPass } : undefined,
  });
  const atts = (Array.isArray(attachments) ? attachments : []).map((a) => ({
    filename: a.filename || 'attachment',
    content: a.contentBase64 || a.content || '',
    encoding: a.contentBase64 ? 'base64' : undefined,
    contentType: a.contentType,
  }));
  return transporter.sendMail({
    from: c.smtpFrom || c.smtpUser,
    to: Array.isArray(to) ? to.join(',') : to,
    bcc: Array.isArray(bcc) ? bcc.join(',') : bcc,
    subject: subject || '(no subject)',
    text: text || '',
    html: html || undefined,
    attachments: atts,
  });
}

// ---------------- Super-admin helpers ----------------
const USERNAME_RE = /^[a-z0-9._-]{3,32}$/i;

const fmtMMSS = (sec) => `${Math.floor(Math.max(0, sec) / 60)}:${String(Math.max(0, sec) % 60).padStart(2, '0')}`;

// Best-effort security alert to every active super administrator when a
// sign-in locks after 3 wrong passwords. Failure to send must never block
// the lockout itself — the Activity Log entry is the guaranteed record.
async function notifyLockout(sql, users, identifier, ip) {
  const devs = (Array.isArray(users) ? users : []).filter((u) => u && u.role === 'super_admin' && u.status === 'active' && u.email);
  if (!devs.length) return;
  const c = await integrations(sql);
  if (!c.smtpHost || !c.smtpUser) return;
  try {
    await sendMail(c, {
      to: devs.map((d) => d.email),
      subject: 'PUSMS security alert — sign-in locked after 3 failed attempts',
      text: [
        'A PUSMS sign-in has been locked after 3 failed password attempts.',
        '',
        `Account attempted: ${identifier || '(blank)'}`,
        `Time (UTC): ${nowISO()}`,
        `IP address: ${ip || 'unknown'}`,
        '',
        `Sign-in for this address is locked for ${LOCK_WINDOW_MS / 60000} minutes.`,
        'If this was not the account owner, reset their password from User Management (My Account console).',
      ].join('\n'),
    });
  } catch { /* email is best effort — the Activity Log already records the lock */ }
}

function validateNewUser(b) {
  const username = String(b.username || '').trim();
  const email = String(b.email || '').trim();
  const displayName = String(b.displayName || '').trim();
  const role = String(b.role || 'admin');
  const status = b.status === 'disabled' ? 'disabled' : 'active';
  if (!USERNAME_RE.test(username)) return { error: 'Username must be 3-32 characters (letters, numbers, dot, dash, underscore).' };
  if (!ROLE_KEYS.includes(role)) return { error: 'Invalid role.' };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Enter a valid email address.' };
  const password = String(b.password || '');
  if (password && password.length < 6) return { error: 'Password must be at least 6 characters.' };
  return { value: { username, email, displayName: displayName || username, role, status, password } };
}

async function systemInfo(sql) {
  const users = await loadUsers(sql);
  const activity = await readActivity(sql);
  const tableCounts = {};
  for (const t of TABLES) {
    try {
      const v = await getTable(sql, t);
      tableCounts[t] = Array.isArray(v) ? v.length : v ? 1 : 0;
    } catch {
      tableCounts[t] = -1;
    }
  }
  let settings = null;
  try { settings = await getTable(sql, 'settings'); } catch { settings = null; }
  let unlockCodeSet = false;
  try { const c = await readRaw(sql, 'unlockCode'); unlockCodeSet = !!(c && c.hash); } catch {}
  return {
    now: nowISO(),
    platform: process.env.VERCEL ? 'vercel' : 'node',
    region: process.env.VERCEL_REGION || process.env.AWS_REGION || '',
    nodeVersion: process.version,
    uptimeSec: Math.round(process.uptime()),
    memoryMB: Math.round(process.memoryUsage().heapUsed / 1048576),
    database: {
      configured: !!(process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.POSTGRES_PRISMA_URL),
      driver: 'neon-postgres',
      table: 'pusms_store',
    },
    integrations: {
      smtp: !!(process.env.SMTP_HOST || settings?.smtpHost),
      smtpUser: !!(process.env.SMTP_USER || settings?.smtpUser),
      sms: !!(process.env.SMS_GATEWAY_URL || settings?.smsGatewayUrl),
      smsKey: !!(process.env.SMS_API_KEY || settings?.smsApiKey),
      drive: !!process.env.GOOGLE_DRIVE_UPLOAD_URL,
      imap: false,
    },
    users: {
      total: users.length,
      active: users.filter((u) => u.status === 'active').length,
      superAdmins: users.filter((u) => u.role === 'super_admin').length,
      pendingPasswordChange: users.filter((u) => u.mustChangePassword).length,
    },
    activity: {
      total: activity.length,
      errors: activity.filter((a) => a.level === 'error').length,
      warnings: activity.filter((a) => a.level === 'warn').length,
      cap: ACTIVITY_MAX,
    },
    tableCounts,
    settingsPresent: !!settings,
    unlockCodeSet,
    rateLimit: '3 wrong passwords lock sign-in for 15 minutes (per IP + username, enforced database-wide across all instances).',
  };
}

// ---------------- Handler ----------------
async function handle(req, forcedPath, sqlRef) {
  if (req.method === 'OPTIONS') return json(200, { ok: true });

  let path = forcedPath;
  if (!path) {
    const url = new URL(String(req.url || '/'), 'http://localhost');
    const orig = getHeader(req, 'x-pathname') || url.searchParams.get('__path') || url.pathname;
    path = (orig.startsWith('/api') ? orig.replace(/^\/api/, '') : orig) || '/';
  }

  let sql = null;
  try {
    if (path === '/health') return json(200, { ok: true, platform: 'vercel' });

    const skipDb = ['/auth/login', '/auth/forgot', '/auth/reset', '/auth/unlock', '/auth/unlock-set', '/health'].includes(path);
    if (!skipDb) { sql = getSql(); await ensure(sql); }
    if (sqlRef) sqlRef.value = sql;

    // ----- Auth routes -----
    if (path === '/auth/login' && req.method === 'POST') {
      const s = getSql(); await ensure(s); if (sqlRef) sqlRef.value = s;
      const { identifier = '', password = '' } = await readBody(req);
      const key = clientKey(req, identifier);
      const ip = clientIp(req);
      // Lock check: the database entry is authoritative (shared by every
      // serverless instance); the in-memory counter is a local fallback.
      let dbLocks = await readLocks(s);
      let lockedUntil = 0;
      const dbEntry = dbLocks ? dbLocks[key] : null;
      if (dbEntry && Number(dbEntry.lockedUntil) > Date.now()) lockedUntil = Number(dbEntry.lockedUntil);
      if (!lockedUntil && isBlocked(key)) lockedUntil = Date.now() + retryAfterSeconds(key) * 1000;
      if (lockedUntil) {
        const retryAfter = Math.max(1, Math.ceil((lockedUntil - Date.now()) / 1000));
        await logActivity(s, { actor: 'anonymous', action: 'login.blocked', target: String(identifier), detail: `locked for ${Math.ceil(retryAfter / 60)} more min`, level: 'warn', ip });
        return json(429, { ok: false, error: `Try again in ${fmtMMSS(retryAfter)}.`, retryAfter });
      }
      const users = await loadUsers(s);
      const u = findUser(users, identifier);
      // Spend identical scrypt work whether or not an active account exists,
      // so response time cannot be used to enumerate usernames.
      let ok = false;
      if (u && u.status === 'active') ok = verifyPassword(password, u.passwordHash);
      else verifyPassword(password, dummyHash());
      if (!ok) {
        let fails = 0;
        let wasLockedBefore = false;
        if (dbLocks) {
          const prev = dbLocks[key];
          wasLockedBefore = !!(prev && prev.wasLocked);
          const within = prev && prev.lastFailAt && (Date.now() - Number(prev.lastFailAt)) < LOCK_WINDOW_MS;
          fails = within ? Number(prev.fails || 0) + 1 : 1;
          const entry = {
            fails,
            lastFailAt: Date.now(),
            lockedUntil: fails >= LOCK_LIMIT ? Date.now() + LOCK_WINDOW_MS : 0,
            wasLocked: wasLockedBefore || fails >= LOCK_LIMIT,
          };
          await writeLocks(s, pruneLocks(dbLocks, key, entry));
        }
        fails = Math.max(fails, recordFailure(key)); // keep the local counter in step too
        await logActivity(s, {
          actor: u ? u.username : 'unknown',
          action: 'login.failed',
          target: String(identifier),
          detail: u && u.status !== 'active' ? 'account disabled' : `invalid credentials (${fails}/${LOCK_LIMIT})`,
          level: 'warn',
          ip,
        });
        if (fails >= LOCK_LIMIT) {
          await logActivity(s, {
            actor: u ? u.username : 'unknown',
            action: 'login.locked',
            target: String(identifier),
            detail: `${LOCK_LIMIT} failed passwords in 15 minutes — sign-in locked for 15 minutes`,
            level: 'error',
            ip,
          });
          notifyLockout(s, users, String(identifier), ip).catch(() => {});
          return json(429, { ok: false, error: `Try again in ${fmtMMSS(LOCK_WINDOW_MS / 1000)}.`, retryAfter: LOCK_WINDOW_MS / 1000 });
        }
        // Someone who was already locked out before gets directed to the developer.
        return json(401, { ok: false, error: wasLockedBefore ? 'Please contact the system developer.' : 'Invalid username or password.' });
      }
      clearFailures(key);
      if (dbLocks) await writeLocks(s, pruneLocks(dbLocks, key, null)); // success clears the strikes
      u.lastLoginAt = nowISO();
      await saveUsers(s, users);
      await logActivity(s, { actor: u.username, action: 'login.success', target: u.username, ip });
      return json(200, { ok: true, token: makeToken(u), user: publicUser(u), mustChangePassword: !!u.mustChangePassword });
    }

    if (path === '/auth/me' && req.method === 'GET') {
      const s = getSql(); await ensure(s); if (sqlRef) sqlRef.value = s;
      const u = await requireAuth(req, s);
      if (!u) return json(401, { ok: false, error: 'Not authenticated. Please sign in again.' });
      return json(200, { ok: true, user: publicUser(u), mustChangePassword: !!u.mustChangePassword });
    }

    if (path === '/auth/change-password' && req.method === 'POST') {
      const s = getSql(); await ensure(s); if (sqlRef) sqlRef.value = s;
      const u = await requireAuth(req, s);
      if (!u) return json(401, { ok: false, error: 'Not authenticated. Please sign in again.' });
      const { current = '', next = '' } = await readBody(req);
      if (!verifyPassword(current, u.passwordHash)) {
        await logActivity(s, { actor: u.username, action: 'password.change_failed', detail: 'current password incorrect', level: 'warn', ip: clientIp(req) });
        return json(400, { ok: false, error: 'Current password is incorrect.' });
      }
      if (String(next).length < 6) return json(400, { ok: false, error: 'New password must be at least 6 characters.' });
      if (String(next) === String(current)) return json(400, { ok: false, error: 'New password must be different from the current password.' });
      const users = await loadUsers(s);
      const target = users.find((x) => x.id === u.id);
      if (!target) return json(401, { ok: false, error: 'Not authenticated. Please sign in again.' });
      target.passwordHash = hashPassword(next);
      target.mustChangePassword = false;
      target.tokenVersion = (target.tokenVersion || 1) + 1;
      target.updatedAt = nowISO();
      target.resetCodeHash = null;
      target.resetCodeExp = null;
      await saveUsers(s, users);
      await logActivity(s, { actor: u.username, action: 'password.changed', target: u.username, ip: clientIp(req) });
      return json(200, { ok: true, token: makeToken(target) });
    }

    if (path === '/auth/logout' && req.method === 'POST') {
      const s = getSql(); await ensure(s); if (sqlRef) sqlRef.value = s;
      const u = await requireAuth(req, s);
      if (u) await logActivity(s, { actor: u.username, action: 'logout', ip: clientIp(req) });
      return json(200, { ok: true });
    }

    if (path === '/auth/forgot' && req.method === 'POST') {
      const s = getSql(); await ensure(s); if (sqlRef) sqlRef.value = s;
      const { identifier = '' } = await readBody(req);
      // Namespaced so reset-code traffic can never count towards (or be
      // blocked by) the 3-strike sign-in lockout for the same address.
      const key = `forgot|${clientKey(req, identifier)}`;
      if (isBlocked(key, 5, RESET_WINDOW_MS)) return json(429, { ok: false, error: 'Too many attempts. Try again later.' });
      const users = await loadUsers(s);
      const u = findUser(users, identifier);
      if (!u || !u.email) {
        recordFailure(key, RESET_WINDOW_MS);
        await logActivity(s, { actor: u ? u.username : 'unknown', action: 'password.forgot', target: String(identifier), detail: 'no deliverable email', level: 'warn', ip: clientIp(req) });
        return json(200, { ok: true, message: 'If that account exists, a reset code has been sent to its email.' });
      }
      const code = randomCode();
      u.resetCodeHash = hashPassword(code);
      u.resetCodeExp = Date.now() + 15 * 60 * 1000;
      await saveUsers(s, users);
      const c = await integrations(s);
      if (!c.smtpHost || !c.smtpUser) {
        recordFailure(key, RESET_WINDOW_MS);
        await logActivity(s, { actor: u.username, action: 'password.forgot', detail: 'SMTP not configured', level: 'warn', ip: clientIp(req) });
        return json(500, { ok: false, error: 'Password reset email is not configured. Ask the administrator to reset your password.' });
      }
      await sendMail(c, {
        to: u.email,
        subject: 'PUSMS password reset code',
        text: `Your PUSMS password reset code is: ${code}\n\nIt expires in 15 minutes. If you did not request this, ignore this email.`,
      });
      await logActivity(s, { actor: u.username, action: 'password.reset_code_sent', target: u.username, ip: clientIp(req) });
      // Count successful issuances too: otherwise the 5/hour ceiling never
      // trips and codes can be re-sent without bound, flooding the victim's
      // mailbox and invalidating the code the legitimate user just received.
      recordFailure(key, RESET_WINDOW_MS);
      return json(200, { ok: true, message: 'If that account exists, a reset code has been sent to its email.' });
    }

    if (path === '/auth/reset' && req.method === 'POST') {
      const s = getSql(); await ensure(s); if (sqlRef) sqlRef.value = s;
      const { identifier = '', code = '', newPassword = '' } = await readBody(req);
      const key = `reset|${clientKey(req, identifier)}`;
      if (isBlocked(key, 5, RESET_WINDOW_MS)) return json(429, { ok: false, error: 'Too many attempts. Try again later.' });
      const users = await loadUsers(s);
      const u = findUser(users, identifier);
      const ok = u && u.resetCodeHash && u.resetCodeExp && Date.now() <= u.resetCodeExp && verifyPassword(code, u.resetCodeHash);
      if (!ok) {
        recordFailure(key, RESET_WINDOW_MS);
        await logActivity(s, { actor: u ? u.username : 'unknown', action: 'password.reset_rejected', target: String(identifier), detail: 'invalid or expired code', level: 'warn', ip: clientIp(req) });
        return json(400, { ok: false, error: 'Invalid or expired reset code.' });
      }
      if (String(newPassword).length < 6) return json(400, { ok: false, error: 'New password must be at least 6 characters.' });
      u.passwordHash = hashPassword(newPassword);
      u.mustChangePassword = false;
      u.tokenVersion = (u.tokenVersion || 1) + 1;
      u.resetCodeHash = null;
      u.resetCodeExp = null;
      u.updatedAt = nowISO();
      await saveUsers(s, users);
      clearFailures(key);
      await logActivity(s, { actor: u.username, action: 'password.reset_completed', target: u.username, ip: clientIp(req) });
      return json(200, { ok: true, message: 'Password reset successful. You can now sign in.' });
    }

    // ----- Unlock a locked sign-in with the developer's 4-digit code -----
    // The code is set from the developer console (System Control) and stored
    // only as a scrypt hash. A successful unlock issues a short-lived ticket
    // that lets the user create a new password — the fallback for when the
    // developer is not available to reset it for them.
    if (path === '/auth/unlock' && req.method === 'POST') {
      const s = getSql(); await ensure(s); if (sqlRef) sqlRef.value = s;
      const { identifier = '', code = '' } = await readBody(req);
      const ip = clientIp(req);
      const idKey = String(identifier || '').trim().toLowerCase();
      // Keyed by address AND account: rotating the address must not buy extra
      // guesses at a code that is shared across every account.
      const attemptKey = `${ip}|${idKey}`;
      const memKey = `unlock|${attemptKey}`;
      const attemptLimit = 5;
      const attemptWindow = 15 * 60 * 1000;
      const attempts = liveAttempts(await readAttempts(s, UNLOCK_ATTEMPTS_KEY), attemptWindow);
      const cur = attempts[attemptKey];
      const fails = Math.max(cur ? Number(cur.fails || 0) : 0, isBlocked(memKey, attemptLimit, attemptWindow) ? attemptLimit : 0);
      if (fails >= attemptLimit) {
        const started = (cur && Number(cur.windowStart)) || Date.now();
        const retryAfter = Math.max(1, Math.ceil((started + attemptWindow - Date.now()) / 1000));
        await logActivity(s, { actor: 'anonymous', action: 'login.unlock_failed', target: String(identifier), detail: 'too many code attempts', level: 'warn', ip });
        return json(429, { ok: false, error: 'Please contact the system developer.', retryAfter });
      }
      const saved = await readRaw(s, 'unlockCode');
      if (!saved || !saved.hash) return json(400, { ok: false, error: 'Please contact the system developer.' });
      if (!/^\d{4}$/.test(String(code))) return json(400, { ok: false, error: 'Enter the 4-digit code.' });
      if (!verifyPassword(String(code), saved.hash)) {
        attempts[attemptKey] = { fails: fails + 1, windowStart: cur ? Number(cur.windowStart) : Date.now(), lastFailAt: Date.now() };
        await writeAttempts(s, UNLOCK_ATTEMPTS_KEY, attempts);
        recordFailure(memKey, attemptWindow);
        await logActivity(s, { actor: 'anonymous', action: 'login.unlock_failed', target: String(identifier), detail: 'incorrect unlock code', level: 'warn', ip });
        return json(401, { ok: false, error: 'Incorrect code.' });
      }
      // Correct code: forget the guesses for this pair (and prune old ones).
      delete attempts[attemptKey];
      await writeAttempts(s, UNLOCK_ATTEMPTS_KEY, attempts);
      clearFailures(memKey);
      // Clear the sign-in lock for this address + identifier.
      const lockKey = clientKey(req, identifier);
      const locks = await readLocks(s);
      if (locks && locks[lockKey]) {
        const rest = { ...locks };
        delete rest[lockKey];
        await writeLocks(s, rest);
      }
      clearFailures(lockKey);
      // One-time, 10-minute ticket for setting the new password.
      let tickets = await readRaw(s, 'unlockTickets');
      if (!tickets || typeof tickets !== 'object' || Array.isArray(tickets)) tickets = {};
      const token = newSecret();
      tickets[idKey] = { token, exp: Date.now() + 10 * 60 * 1000 };
      await writeRaw(s, 'unlockTickets', tickets);
      await logActivity(s, { actor: 'anonymous', action: 'login.unlocked', target: String(identifier), level: 'info', ip });
      return json(200, { ok: true, ticket: token });
    }

    if (path === '/auth/unlock-set' && req.method === 'POST') {
      const s = getSql(); await ensure(s); if (sqlRef) sqlRef.value = s;
      const { identifier = '', ticket = '', newPassword = '' } = await readBody(req);
      const ip = clientIp(req);
      const idKey = String(identifier || '').trim().toLowerCase();
      let tickets = await readRaw(s, 'unlockTickets');
      if (!tickets || typeof tickets !== 'object' || Array.isArray(tickets)) tickets = {};
      const t = tickets[idKey];
      if (!t || t.token !== String(ticket) || Number(t.exp) < Date.now()) {
        return json(400, { ok: false, error: 'This unlock has expired. Please contact the system developer.' });
      }
      if (String(newPassword).length < 6) return json(400, { ok: false, error: 'New password must be at least 6 characters.' });
      const users = await loadUsers(s);
      const u = findUser(users, idKey);
      if (!u) return json(400, { ok: false, error: 'Please contact the system developer.' });
      u.passwordHash = hashPassword(String(newPassword));
      u.mustChangePassword = false;
      u.tokenVersion = (u.tokenVersion || 1) + 1; // end every existing session
      u.resetCodeHash = null;
      u.resetCodeExp = null;
      u.updatedAt = nowISO();
      await saveUsers(s, users);
      delete tickets[idKey];
      await writeRaw(s, 'unlockTickets', tickets);
      clearFailures(clientKey(req, identifier));
      await logActivity(s, { actor: u.username, action: 'password.reset_via_unlock', target: u.username, level: 'warn', ip });
      return json(200, { ok: true, message: 'Password created. You can now sign in.' });
    }

    // ----- Everything else requires a valid session -----
    if (!sql) return json(404, { ok: false, error: 'Not found', path });
    const actor = await requireAuth(req, sql);
    if (!actor) return json(401, { ok: false, error: 'Not authenticated. Please sign in again.' });
    if (actor.mustChangePassword && !SESSION_OK_WHILE_FORCED.has(path)) {
      return json(403, { ok: false, error: 'You must change your password before continuing.', mustChangePassword: true });
    }
    const ip = clientIp(req);

    // ----- Super-admin console -----
    if (path.startsWith('/admin/')) {
      if (actor.role !== 'super_admin') {
        await logActivity(sql, { actor: actor.username, action: 'admin.denied', target: path, level: 'warn', ip });
        return json(403, { ok: false, error: 'Super administrator access required.' });
      }

      // --- Users ---
      if (path === '/admin/users' && req.method === 'GET') {
        const users = await loadUsers(sql);
        return json(200, { ok: true, users: users.map(safeUser), me: actor.id });
      }

      if (path === '/admin/users' && req.method === 'POST') {
        const body = await readBody(req);
        const v = validateNewUser(body);
        if (v.error) return json(400, { ok: false, error: v.error });
        const users = await loadUsers(sql);
        if (users.some((u) => u.username.toLowerCase() === v.value.username.toLowerCase())) {
          return json(409, { ok: false, error: 'That username is already taken.' });
        }
        if (v.value.email && users.some((u) => u.email && u.email.toLowerCase() === v.value.email.toLowerCase())) {
          return json(409, { ok: false, error: 'That email is already in use.' });
        }
        const fresh = normalizeUser({
          id: uid('u'),
          username: v.value.username,
          email: v.value.email,
          displayName: v.value.displayName,
          role: v.value.role,
          status: v.value.status,
          passwordHash: hashPassword(v.value.password || 'password'),
          mustChangePassword: true,
          tokenVersion: 1,
          authSecret: newSecret(),
        });
        await saveUsers(sql, [...users, fresh]);
        await logActivity(sql, { actor: actor.username, action: 'user.created', target: fresh.username, detail: `role=${fresh.role}`, ip });
        return json(200, { ok: true, user: safeUser(fresh), mustChangePassword: true });
      }

      if (path === '/admin/users' && req.method === 'PUT') {
        const body = await readBody(req);
        const id = String(body.id || '');
        const users = await loadUsers(sql);
        const u = users.find((x) => x.id === id);
        if (!u) return json(404, { ok: false, error: 'User not found.' });

        const isSelf = u.id === actor.id;
        if (body.username !== undefined && String(body.username).trim()) {
          const username = String(body.username).trim();
          if (!USERNAME_RE.test(username)) return json(400, { ok: false, error: 'Username must be 3-32 characters (letters, numbers, dot, dash, underscore).' });
          if (users.some((x) => x.id !== u.id && x.username.toLowerCase() === username.toLowerCase())) {
            return json(409, { ok: false, error: 'That username is already taken.' });
          }
          u.username = username;
        }
        if (body.email !== undefined) {
          const email = String(body.email).trim();
          if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(400, { ok: false, error: 'Enter a valid email address.' });
          if (email && users.some((x) => x.id !== u.id && x.email && x.email.toLowerCase() === email.toLowerCase())) {
            return json(409, { ok: false, error: 'That email is already in use.' });
          }
          u.email = email;
        }
        if (body.displayName !== undefined) u.displayName = String(body.displayName).trim() || u.username;
        if (body.role !== undefined) {
          if (!ROLE_KEYS.includes(String(body.role))) return json(400, { ok: false, error: 'Invalid role.' });
          if (isSelf && body.role !== 'super_admin') {
            const others = users.filter((x) => x.id !== u.id && x.role === 'super_admin');
            if (!others.length) return json(400, { ok: false, error: 'You are the only super administrator — promote another user first.' });
          }
          u.role = String(body.role);
        }
        if (body.status !== undefined) {
          if (!['active', 'disabled'].includes(String(body.status))) return json(400, { ok: false, error: 'Invalid status.' });
          if (isSelf && body.status === 'disabled') return json(400, { ok: false, error: 'You cannot disable your own account.' });
          if (u.status !== String(body.status)) {
            u.status = String(body.status);
            // End every outstanding session the moment status changes.
            u.tokenVersion = (u.tokenVersion || 1) + 1;
          }
        }
        u.updatedAt = nowISO();
        await saveUsers(sql, users);
        await logActivity(sql, { actor: actor.username, action: 'user.updated', target: u.username, detail: `role=${u.role} status=${u.status}`, ip });
        return json(200, { ok: true, user: safeUser(u) });
      }

      if (path === '/admin/users' && req.method === 'DELETE') {
        const fromQuery = new URL(String(req.url || '/'), 'http://localhost').searchParams.get('id');
        const fromBody = (await readBody(req)).id;
        const id = String(fromQuery || fromBody || '');
        if (!id) return json(400, { ok: false, error: 'Missing user id.' });
        const users = await loadUsers(sql);
        const u = users.find((x) => x.id === id);
        if (!u) return json(404, { ok: false, error: 'User not found.' });
        if (u.id === actor.id) return json(400, { ok: false, error: 'You cannot delete your own account.' });
        if (users.length <= 1) return json(400, { ok: false, error: 'At least one user must remain.' });
        if (u.role === 'super_admin' && users.filter((x) => x.role === 'super_admin' && x.status === 'active').length <= 1) {
          return json(400, { ok: false, error: 'At least one active super administrator must remain.' });
        }
        await saveUsers(sql, users.filter((x) => x.id !== u.id));
        await logActivity(sql, { actor: actor.username, action: 'user.deleted', target: u.username, detail: `role=${u.role}`, level: 'warn', ip });
        return json(200, { ok: true });
      }

      // --- Password reset (admin-initiated) ---
      if (path === '/admin/reset-password' && req.method === 'POST') {
        const body = await readBody(req);
        const id = String(body.id || '');
        const users = await loadUsers(sql);
        const u = users.find((x) => x.id === id);
        if (!u) return json(404, { ok: false, error: 'User not found.' });
        let temp = String(body.password || '');
        const generated = !temp;
        if (temp && temp.length < 6) return json(400, { ok: false, error: 'Password must be at least 6 characters.' });
        if (generated) temp = `Pusms-${Math.random().toString(36).slice(2, 8)}-${Math.floor(1000 + Math.random() * 9000)}`;
        u.passwordHash = hashPassword(temp);
        u.mustChangePassword = true;
        u.tokenVersion = (u.tokenVersion || 1) + 1;
        u.resetCodeHash = null;
        u.resetCodeExp = null;
        u.updatedAt = nowISO();
        await saveUsers(sql, users);
        await logActivity(sql, { actor: actor.username, action: 'password.reset_by_admin', target: u.username, detail: generated ? 'temporary password issued' : 'password set', level: 'warn', ip });
        return json(200, { ok: true, user: safeUser(u), tempPassword: generated ? temp : null, mustChangePassword: true });
      }

      // --- Activity / audit trail ---
      if (path === '/admin/activity' && req.method === 'GET') {
        const url = new URL(String(req.url || '/'), 'http://localhost');
        const level = url.searchParams.get('level') || '';
        const q = (url.searchParams.get('q') || '').toLowerCase();
        const limit = Math.min(500, Math.max(10, Number(url.searchParams.get('limit')) || 200));
        let list = await readActivity(sql);
        if (level) list = list.filter((a) => a.level === level);
        if (q) list = list.filter((a) => `${a.actor} ${a.action} ${a.target} ${a.detail}`.toLowerCase().includes(q));
        return json(200, { ok: true, activity: list.slice(0, limit), total: list.length });
      }

      if (path === '/admin/activity' && req.method === 'DELETE') {
        await writeRaw(sql, 'activity', []);
        await logActivity(sql, { actor: actor.username, action: 'activity.cleared', level: 'warn', ip });
        return json(200, { ok: true });
      }

      // --- System control / diagnostics ---
      if (path === '/admin/system' && req.method === 'GET') {
        return json(200, { ok: true, system: await systemInfo(sql) });
      }

      if (path === '/admin/system' && req.method === 'POST') {
        const body = await readBody(req);
        const action = String(body.action || '');

        if (action === 'reset-users') {
          const fresh = defaultUsers();
          await saveUsers(sql, fresh);
          try { await deleteRaw(sql, 'account'); } catch {}
          await logActivity(sql, { actor: actor.username, action: 'system.reset_users', detail: `restored ${fresh.length} default accounts; all sessions invalidated`, level: 'warn', ip });
          return json(200, { ok: true, users: fresh.map(safeUser), forcedLogout: true });
        }

        if (action === 'clear-activity') {
          await writeRaw(sql, 'activity', []);
          await logActivity(sql, { actor: actor.username, action: 'activity.cleared', level: 'warn', ip });
          return json(200, { ok: true });
        }

        if (action === 'unlock-code') {
          // The 4-digit code that lets a locked-out user unlock and create a
          // new password. Stored only as a scrypt hash; never returned.
          const code = String(body.code || '');
          if (code === '') {
            try { await deleteRaw(sql, 'unlockCode'); } catch {}
            await logActivity(sql, { actor: actor.username, action: 'unlock.code_removed', level: 'warn', ip });
            return json(200, { ok: true, unlockCodeSet: false });
          }
          if (!/^\d{4}$/.test(code)) return json(400, { ok: false, error: 'The unlock code must be exactly 4 digits.' });
          await writeRaw(sql, 'unlockCode', { hash: hashPassword(code), updatedAt: nowISO() });
          await logActivity(sql, { actor: actor.username, action: 'unlock.code_set', detail: '4-digit login unlock code updated', level: 'warn', ip });
          return json(200, { ok: true, unlockCodeSet: true });
        }

        return json(400, { ok: false, error: 'Unknown action.' });
      }

      return json(404, { ok: false, error: 'Not found', path });
    }

    // Email
    if (path === '/send-email' && req.method === 'POST') {
      const { to, bcc, subject, text, html, attachments = [] } = await readBody(req);
      const c = await integrations(sql);
      if (!c.smtpHost || !c.smtpUser) return json(400, { ok: false, error: 'SMTP not configured. Set SMTP_HOST and SMTP_USER in env/Settings.' });
      const info = await sendMail(c, { to, bcc, subject, text, html, attachments });
      await logActivity(sql, { actor: actor.username, action: 'email.sent', target: Array.isArray(to) ? to.join(',') : String(to || ''), ip });
      return json(200, { ok: true, id: info.messageId });
    }

    // SMS
    if (path === '/send-sms' && req.method === 'POST') {
      const { to, message } = await readBody(req);
      const c = await integrations(sql);
      const provider = (c.smsProvider || (/arkesel/i.test(c.smsUrl || '') ? 'arkesel' : 'generic')).toLowerCase();
      const sender = c.smsSenderId || 'PUSMS';
      if (!c.smsUrl) return json(400, { ok: false, error: 'SMS gateway not configured. Set SMS Gateway URL/API key in Settings.' });
      if (!c.smsKey) return json(400, { ok: false, error: 'SMS API key not configured. Add it in Settings.' });
      let sendUrl = c.smsUrl;
      const headers = { 'Content-Type': 'application/json' };
      let body;
      const phone = normalizeSmsPhone(to);
      if (provider === 'arkesel') {
        sendUrl = /arkesel/i.test(c.smsUrl) ? c.smsUrl : 'https://sms.arkesel.com/api/v2/sms/send';
        headers['api-key'] = c.smsKey;
        body = { sender, message, recipients: [phone] };
      } else {
        headers.Authorization = `Bearer ${c.smsKey}`;
        body = { to: phone, message, sender, apiKey: c.smsKey };
      }
      const r = await fetch(sendUrl, { method: 'POST', headers, body: JSON.stringify(body) });
      const data = await r.text();
      let parsed; try { parsed = JSON.parse(data); } catch { parsed = { raw: data }; }
      await logActivity(sql, {
        actor: actor.username,
        action: r.ok ? 'sms.sent' : 'sms.failed',
        target: phone,
        detail: r.ok ? '' : safeErr(parsed?.message || data),
        level: r.ok ? 'info' : 'error',
        ip,
      });
      if (!r.ok) return json(502, { ok: false, error: parsed?.message || parsed?.error || data || 'SMS gateway error', details: parsed });
      if (provider === 'arkesel' && parsed?.status && String(parsed.status).toLowerCase() !== 'success') return json(502, { ok: false, error: parsed?.message || 'Arkesel SMS failed', details: parsed });
      return json(200, { ok: true, data: parsed });
    }

    if (path === '/inbound-messages' && req.method === 'GET') {
      const msgs = await getTable(sql, 'messages_inbound');
      return json(200, { ok: true, messages: Array.isArray(msgs) ? msgs : [] });
    }

    if (path === '/inbound-messages' && req.method === 'POST') {
      const payload = await readBody(req);
      const item = { id: `in-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, type: payload.type || 'SMS', from: payload.from || '', fromName: payload.fromName || payload.from || '', subject: payload.subject || '', body: payload.body || payload.message || '', at: payload.at || nowISO() };
      const items = (await getTable(sql, 'messages_inbound')) || [];
      const next = [item, ...(Array.isArray(items) ? items : [])].slice(0, 500);
      await setTable(sql, 'messages_inbound', next);
      await logActivity(sql, { actor: actor.username, action: 'message.received', target: item.type, ip });
      return json(200, { ok: true, item });
    }

    if (path === '/upload-drive' && req.method === 'POST') {
      const { name, dataBase64 } = await readBody(req);
      const c = await integrations(sql);
      const uploadUrl = c.driveUploadUrl;
      if (!uploadUrl) return json(400, { ok: false, error: 'Google Drive upload not configured. Set GOOGLE_DRIVE_UPLOAD_URL.' });
      const r = await fetch(uploadUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, dataBase64, folder: c.driveFolder }) });
      const data = await r.text();
      let parsed; try { parsed = JSON.parse(data); } catch { parsed = { raw: data }; }
      await logActivity(sql, { actor: actor.username, action: r.ok ? 'drive.uploaded' : 'drive.failed', target: String(name || ''), level: r.ok ? 'info' : 'error', ip });
      if (!r.ok) return json(502, { ok: false, error: data || 'Drive upload failed' });
      return json(200, { ok: true, ...parsed });
    }

    if (path === '/email-inbox' && req.method === 'GET') {
      return json(400, { ok: false, error: 'Email inbox sync (IMAP) is not available on Vercel serverless. Use the local/server deployment for IMAP inbox sync.' });
    }

    if (path === '/db/all' && req.method === 'GET') {
      const data = {};
      for (const t of TABLES) data[t] = await getTable(sql, t);
      data.settings = redactSettings(await getTable(sql, 'settings'), actor.role);
      return json(200, { ok: true, data }); // account, users and activity are never exposed here
    }

    const dbMatch = path.match(/^\/db\/([^/]+)(?:\/([^/]+))?$/);
    if (dbMatch) {
      const table = dbMatch[1];
      const id = dbMatch[2];
      if (table === 'account') return json(403, { ok: false, error: 'Not allowed' });
      if (!ALLOWED.has(table)) return json(404, { ok: false, error: 'Not found' });
      if (req.method === 'GET') {
        const data = await getTable(sql, table);
        return json(200, { ok: true, data: table === 'settings' ? redactSettings(data, actor.role) : data });
      }
      if (req.method === 'PUT') {
        const body = await readBody(req);
        let items = body?.items ?? body;
        // An aborted or partially-read request body parses to `{}` — reject it
        // instead of overwriting the table with a bogus value.
        if (table === 'settings') {
          if (!items || typeof items !== 'object' || Array.isArray(items) || Object.keys(items).length === 0) {
            return json(400, { ok: false, error: 'Invalid payload' });
          }
          items = await sanitizeSettingsWrite(sql, items, actor.role);
        } else if (!Array.isArray(items)) {
          return json(400, { ok: false, error: 'Invalid payload' });
        }
        const saved = await setTable(sql, table, items);
        if (table !== 'notifications') {
          await logActivity(sql, { actor: actor.username, action: 'data.write', target: table, detail: `${Array.isArray(items) ? items.length : 1} row(s)`, ip });
        }
        // The write merges stored secrets back in for non-super-admins — never
        // echo them in the response (mirrors the GET handler).
        return json(200, { ok: true, data: table === 'settings' ? redactSettings(saved, actor.role) : saved });
      }
      if (req.method === 'POST') {
        const body = await readBody(req);
        const item = body?.item ?? body;
        if (!TABLES.includes(table)) return json(400, { ok: false, error: 'Invalid table' });
        const list = await getTable(sql, table);
        const next = [item, ...(Array.isArray(list) ? list : []).filter((x) => x.id !== item.id)];
        await setTable(sql, table, next);
        if (table !== 'notifications') {
          await logActivity(sql, { actor: actor.username, action: 'data.create', target: table, detail: String(item.id || ''), ip });
        }
        return json(200, { ok: true, data: item });
      }
      if (req.method === 'DELETE' && id) {
        if (!TABLES.includes(table)) return json(400, { ok: false, error: 'Invalid table' });
        const list = await getTable(sql, table);
        await setTable(sql, table, (Array.isArray(list) ? list : []).filter((x) => String(x.id) !== String(id)));
        if (table !== 'notifications') {
          await logActivity(sql, { actor: actor.username, action: 'data.delete', target: table, detail: id, ip });
        }
        return json(200, { ok: true });
      }
    }

    return json(404, { ok: false, error: 'Not found', path });
  } catch (e) {
    await logActivity(sql, { actor: 'system', action: 'error', detail: safeErr(e?.message || e), level: 'error' });
    return json(500, { ok: false, error: safeErr(e?.message || e) });
  }
}

// Thin route files call this with an explicit path so routing never depends on
// Vercel's catch-all matching.
export async function respond(req, res, forcedPath) {
  const sqlRef = { value: null };
  const response = await handle(req, forcedPath, sqlRef);
  if (res && typeof res.end === 'function' && !res.headersSent) {
    res.statusCode = response.status;
    response.headers.forEach((value, key) => { try { res.setHeader(key, value); } catch {} });
    res.end(await response.text());
    return;
  }
  return response;
}
