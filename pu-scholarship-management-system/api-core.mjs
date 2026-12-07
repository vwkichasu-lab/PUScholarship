import { neon } from '@neondatabase/serverless';
import nodemailer from 'nodemailer';
import { hashPassword, verifyPassword, signToken, verifyToken, newSecret, randomCode, isBlocked, recordFailure, clearFailures } from './auth.mjs';

// Shared API core. Lives OUTSIDE /api so Vercel does not turn it into a function;
// the thin wrappers in /api each call respond() with an explicit path.

const TABLES = ['students', 'schemes', 'awards', 'academics', 'messages', 'letters', 'trash', 'notifications'];
const SINGLE = ['settings', 'account'];
const ALLOWED = new Set([...TABLES, ...SINGLE, 'messages_inbound']);

const CORS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: CORS });

function getHeader(req, name) {
  const h = req.headers;
  if (!h) return '';
  if (typeof h.get === 'function') return h.get(name) || '';
  const v = h[name.toLowerCase()];
  return Array.isArray(v) ? v[0] : v || '';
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

async function getTable(sql, table) {
  if (!ALLOWED.has(table)) throw new Error('Invalid table');
  const rows = await sql`SELECT value FROM pusms_store WHERE key = ${table}`;
  if (rows.length) return rows[0].value;
  return SINGLE.includes(table) ? null : [];
}

async function setTable(sql, table, value) {
  if (!ALLOWED.has(table)) throw new Error('Invalid table');
  await sql`INSERT INTO pusms_store (key, value, updated_at) VALUES (${table}, ${JSON.stringify(value)}::jsonb, NOW())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`;
  return value;
}

// ---------------- Auth ----------------
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

async function loadAccount(sql) {
  let a = null;
  try { a = await getTable(sql, 'account'); } catch { a = null; }
  if (!a || !a.username) {
    a = {
      username: 'betty',
      email: 'pentvarsscholarship@gmail.com',
      passwordHash: hashPassword('password'),
      mustChangePassword: true,
      tokenVersion: 1,
      authSecret: newSecret(),
    };
    try { await setTable(sql, 'account', a); } catch {}
    return a;
  }
  let dirty = false;
  if (!a.passwordHash && a.password) { a.passwordHash = hashPassword(a.password); delete a.password; dirty = true; }
  if (!a.passwordHash) { a.passwordHash = hashPassword('password'); a.mustChangePassword = true; dirty = true; }
  if (!a.authSecret) { a.authSecret = newSecret(); dirty = true; }
  if (!a.tokenVersion) { a.tokenVersion = 1; dirty = true; }
  if (typeof a.mustChangePassword !== 'boolean') { a.mustChangePassword = true; dirty = true; }
  if (dirty) { try { await setTable(sql, 'account', a); } catch {} }
  return a;
}

const makeToken = (a) => signToken({ sub: a.username, tv: a.tokenVersion, exp: Date.now() + TOKEN_TTL_MS }, a.authSecret);
const publicUser = (a) => ({ name: 'Betty', username: a.username, email: a.email || '', role: 'Administrator', title: 'Scholarship Office' });

function bearer(req) {
  const h = getHeader(req, 'authorization');
  return h.startsWith('Bearer ') ? h.slice(7) : '';
}

function clientKey(req, identifier) {
  const ip = (getHeader(req, 'x-forwarded-for') || getHeader(req, 'x-real-ip') || 'local').split(',')[0].trim();
  return `${ip}|${String(identifier || '').toLowerCase()}`;
}

async function requireAuth(req, sql) {
  const token = bearer(req);
  const a = await loadAccount(sql);
  const payload = token ? verifyToken(token, a.authSecret) : null;
  if (!payload || payload.sub !== a.username || payload.tv !== a.tokenVersion) return null;
  return a;
}

function cfg() {
  return {
    smtpHost: process.env.SMTP_HOST || '',
    smtpPort: Number(process.env.SMTP_PORT || 587),
    smtpUser: process.env.SMTP_USER || '',
    smtpPass: process.env.SMTP_PASS || '',
    smtpFrom: process.env.SMTP_FROM || process.env.SMTP_USER || '',
    smsUrl: process.env.SMS_GATEWAY_URL || '',
    smsKey: process.env.SMS_API_KEY || '',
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

async function handle(req, forcedPath) {
  if (req.method === 'OPTIONS') return json(200, { ok: true });

  let path = forcedPath;
  if (!path) {
    const url = new URL(String(req.url || '/'), 'http://localhost');
    const orig = getHeader(req, 'x-pathname') || url.searchParams.get('__path') || url.pathname;
    path = (orig.startsWith('/api') ? orig.replace(/^\/api/, '') : orig) || '/';
  }

  try {
    if (path === '/health') return json(200, { ok: true, platform: 'vercel' });

    const sql = (path !== '/auth/login' && path !== '/auth/forgot' && path !== '/auth/reset' && path !== '/health') ? getSql() : null;
    if (sql) await ensure(sql);

    // ----- Auth routes -----
    if (path === '/auth/login' && req.method === 'POST') {
      const s = getSql(); await ensure(s);
      const { identifier = '', password = '' } = await readBody(req);
      const key = clientKey(req, identifier);
      if (isBlocked(key)) return json(429, { ok: false, error: 'Too many attempts. Try again in 15 minutes.' });
      const a = await loadAccount(s);
      const id = String(identifier).trim().toLowerCase();
      const match = id === String(a.username || '').toLowerCase() || id === String(a.email || '').toLowerCase();
      if (!match || !verifyPassword(password, a.passwordHash)) {
        recordFailure(key);
        return json(401, { ok: false, error: 'Invalid username or password.' });
      }
      clearFailures(key);
      return json(200, { ok: true, token: makeToken(a), user: publicUser(a), mustChangePassword: !!a.mustChangePassword });
    }

    if (path === '/auth/me' && req.method === 'GET') {
      const s = getSql(); await ensure(s);
      const a = await requireAuth(req, s);
      if (!a) return json(401, { ok: false, error: 'Not authenticated. Please sign in again.' });
      return json(200, { ok: true, user: publicUser(a), mustChangePassword: !!a.mustChangePassword });
    }

    if (path === '/auth/change-password' && req.method === 'POST') {
      const s = getSql(); await ensure(s);
      const a = await requireAuth(req, s);
      if (!a) return json(401, { ok: false, error: 'Not authenticated. Please sign in again.' });
      const { current = '', next = '' } = await readBody(req);
      if (!verifyPassword(current, a.passwordHash)) return json(400, { ok: false, error: 'Current password is incorrect.' });
      if (String(next).length < 6) return json(400, { ok: false, error: 'New password must be at least 6 characters.' });
      if (String(next) === String(current)) return json(400, { ok: false, error: 'New password must be different from the current password.' });
      a.passwordHash = hashPassword(next);
      a.mustChangePassword = false;
      a.tokenVersion = (a.tokenVersion || 1) + 1;
      await setTable(s, 'account', a);
      return json(200, { ok: true, token: makeToken(a) });
    }

    if (path === '/auth/logout' && req.method === 'POST') return json(200, { ok: true });

    if (path === '/auth/forgot' && req.method === 'POST') {
      const s = getSql(); await ensure(s);
      const { identifier = '' } = await readBody(req);
      const key = clientKey(req, identifier);
      if (isBlocked(key, 5, 60 * 60 * 1000)) return json(429, { ok: false, error: 'Too many attempts. Try again later.' });
      const a = await loadAccount(s);
      const id = String(identifier).trim().toLowerCase();
      const match = id === String(a.username || '').toLowerCase() || id === String(a.email || '').toLowerCase();
      if (!match || !a.email) { recordFailure(key); return json(200, { ok: true, message: 'If that account exists, a reset code has been sent to its email.' }); }
      const code = randomCode();
      a.resetCodeHash = hashPassword(code);
      a.resetCodeExp = Date.now() + 15 * 60 * 1000;
      await setTable(s, 'account', a);
      let settings = null;
      try { settings = await getTable(s, 'settings'); } catch { settings = null; }
      const c = {
        ...cfg(),
        smtpHost: process.env.SMTP_HOST || settings?.smtpHost || '',
        smtpPort: Number(process.env.SMTP_PORT || settings?.smtpPort || 587),
        smtpUser: process.env.SMTP_USER || settings?.smtpUser || '',
        smtpPass: process.env.SMTP_PASS || settings?.smtpPass || '',
        smtpFrom: process.env.SMTP_FROM || process.env.SMTP_USER || settings?.smtpUser || '',
      };
      if (!c.smtpHost || !c.smtpUser) {
        recordFailure(key);
        return json(500, { ok: false, error: 'Password reset email is not configured. Ask the administrator to reset your password.' });
      }
      await sendMail(c, {
        to: a.email,
        subject: 'PUSMS password reset code',
        text: `Your PUSMS password reset code is: ${code}\n\nIt expires in 15 minutes. If you did not request this, ignore this email.`,
      });
      return json(200, { ok: true, message: 'If that account exists, a reset code has been sent to its email.' });
    }

    if (path === '/auth/reset' && req.method === 'POST') {
      const s = getSql(); await ensure(s);
      const { identifier = '', code = '', newPassword = '' } = await readBody(req);
      const key = clientKey(req, identifier);
      if (isBlocked(key, 5, 60 * 60 * 1000)) return json(429, { ok: false, error: 'Too many attempts. Try again later.' });
      const a = await loadAccount(s);
      const id = String(identifier).trim().toLowerCase();
      const match = id === String(a.username || '').toLowerCase() || id === String(a.email || '').toLowerCase();
      if (!match || !a.resetCodeHash || !a.resetCodeExp || Date.now() > a.resetCodeExp || !verifyPassword(code, a.resetCodeHash)) {
        recordFailure(key);
        return json(400, { ok: false, error: 'Invalid or expired reset code.' });
      }
      if (String(newPassword).length < 6) return json(400, { ok: false, error: 'New password must be at least 6 characters.' });
      a.passwordHash = hashPassword(newPassword);
      a.mustChangePassword = false;
      a.tokenVersion = (a.tokenVersion || 1) + 1;
      delete a.resetCodeHash;
      delete a.resetCodeExp;
      await setTable(s, 'account', a);
      clearFailures(key);
      return json(200, { ok: true, message: 'Password reset successful. You can now sign in.' });
    }

    // ----- Everything else requires a valid session -----
    if (!sql) return json(404, { ok: false, error: 'Not found', path });
    const account = await requireAuth(req, sql);
    if (!account) return json(401, { ok: false, error: 'Not authenticated. Please sign in again.' });

    // Email
    if (path === '/send-email' && req.method === 'POST') {
      const { to, bcc, subject, text, html, attachments = [], config = {} } = await readBody(req);
      const c = { ...cfg(), ...config };
      if (!c.smtpHost || !c.smtpUser) return json(400, { ok: false, error: 'SMTP not configured. Set SMTP_HOST and SMTP_USER in env/Settings.' });
      const info = await sendMail(c, { to, bcc, subject, text, html, attachments });
      return json(200, { ok: true, id: info.messageId });
    }

    // SMS
    if (path === '/send-sms' && req.method === 'POST') {
      const { to, message, config = {} } = await readBody(req);
      const c = { ...cfg(), ...config };
      const provider = (config.smsProvider || process.env.SMS_PROVIDER || (/arkesel/i.test(c.smsUrl || '') ? 'arkesel' : 'generic')).toLowerCase();
      const sender = config.smsSenderId || process.env.SMS_SENDER_ID || 'PUSMS';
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
      const item = { id: `in-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, type: payload.type || 'SMS', from: payload.from || '', fromName: payload.fromName || payload.from || '', subject: payload.subject || '', body: payload.body || payload.message || '', at: payload.at || new Date().toISOString() };
      const items = (await getTable(sql, 'messages_inbound')) || [];
      const next = [item, ...(Array.isArray(items) ? items : [])].slice(0, 500);
      await setTable(sql, 'messages_inbound', next);
      return json(200, { ok: true, item });
    }

    if (path === '/upload-drive' && req.method === 'POST') {
      const { name, dataBase64, folder, config = {} } = await readBody(req);
      const uploadUrl = process.env.GOOGLE_DRIVE_UPLOAD_URL || config.googleDriveUploadUrl || '';
      if (!uploadUrl) return json(400, { ok: false, error: 'Google Drive upload not configured. Set GOOGLE_DRIVE_UPLOAD_URL.' });
      const r = await fetch(uploadUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, dataBase64, folder: folder || process.env.GOOGLE_DRIVE_FOLDER || config.googleDriveFolder || '' }) });
      const data = await r.text();
      let parsed; try { parsed = JSON.parse(data); } catch { parsed = { raw: data }; }
      if (!r.ok) return json(502, { ok: false, error: data || 'Drive upload failed' });
      return json(200, { ok: true, ...parsed });
    }

    if (path === '/email-inbox' && req.method === 'GET') {
      return json(400, { ok: false, error: 'Email inbox sync (IMAP) is not available on Vercel serverless. Use the local/server deployment for IMAP inbox sync.' });
    }

    if (path === '/db/all' && req.method === 'GET') {
      const data = {};
      for (const t of TABLES) data[t] = await getTable(sql, t);
      data.settings = await getTable(sql, 'settings');
      return json(200, { ok: true, data }); // account is never exposed
    }

    const dbMatch = path.match(/^\/db\/([^/]+)(?:\/([^/]+))?$/);
    if (dbMatch) {
      const table = dbMatch[1];
      const id = dbMatch[2];
      if (table === 'account') return json(403, { ok: false, error: 'Not allowed' });
      if (!ALLOWED.has(table)) return json(404, { ok: false, error: 'Not found' });
      if (req.method === 'GET') return json(200, { ok: true, data: await getTable(sql, table) });
      if (req.method === 'PUT') {
        const body = await readBody(req);
        const items = body?.items ?? body;
        const saved = await setTable(sql, table, items);
        return json(200, { ok: true, data: saved });
      }
      if (req.method === 'POST') {
        const body = await readBody(req);
        const item = body?.item ?? body;
        if (!TABLES.includes(table)) return json(400, { ok: false, error: 'Invalid table' });
        const list = await getTable(sql, table);
        const next = [item, ...(Array.isArray(list) ? list : []).filter((x) => x.id !== item.id)];
        await setTable(sql, table, next);
        return json(200, { ok: true, data: item });
      }
      if (req.method === 'DELETE' && id) {
        if (!TABLES.includes(table)) return json(400, { ok: false, error: 'Invalid table' });
        const list = await getTable(sql, table);
        await setTable(sql, table, (Array.isArray(list) ? list : []).filter((x) => String(x.id) !== String(id)));
        return json(200, { ok: true });
      }
    }

    return json(404, { ok: false, error: 'Not found', path });
  } catch (e) {
    return json(500, { ok: false, error: e.message || 'Server error' });
  }
}

// Thin route files call this with an explicit path so routing never depends on
// Vercel's catch-all matching.
export async function respond(req, res, forcedPath) {
  const response = await handle(req, forcedPath);
  if (res && typeof res.end === 'function' && !res.headersSent) {
    res.statusCode = response.status;
    response.headers.forEach((value, key) => { try { res.setHeader(key, value); } catch {} });
    res.end(await response.text());
    return;
  }
  return response;
}
