import express from 'express';
import cors from 'cors';
import nodemailer from 'nodemailer';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getAllData, listTable, replaceTable, upsertItem, deleteItem, driver, ping } from './db.mjs';
import { hashPassword, verifyPassword, isHashed, signToken, verifyToken, newSecret, randomCode, isBlocked, recordFailure, clearFailures, retryAfterSeconds, LOCK_LIMIT, LOCK_WINDOW_MS } from './auth.mjs';

dotenv.config();
const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

// ---------------- Auth (server-side, hashed passwords + signed tokens) ----------------
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

async function loadAccount() {
  let a = null;
  try { a = await listTable('account'); } catch { a = null; }
  if (!a || !a.username) {
    a = {
      username: 'betty',
      email: 'pentvarsscholarship@gmail.com',
      passwordHash: hashPassword('password'),
      mustChangePassword: true,
      tokenVersion: 1,
      authSecret: newSecret(),
    };
    try { await replaceTable('account', a); } catch {}
    return a;
  }
  let dirty = false;
  // migrate legacy plaintext password
  if (!a.passwordHash && a.password) { a.passwordHash = hashPassword(a.password); delete a.password; dirty = true; }
  if (!a.passwordHash) { a.passwordHash = hashPassword('password'); a.mustChangePassword = true; dirty = true; }
  if (!a.authSecret) { a.authSecret = newSecret(); dirty = true; }
  if (!a.tokenVersion) { a.tokenVersion = 1; dirty = true; }
  if (typeof a.mustChangePassword !== 'boolean') { a.mustChangePassword = true; dirty = true; }
  if (dirty) { try { await replaceTable('account', a); } catch {} }
  return a;
}

async function saveAccount(a) { await replaceTable('account', a); }

function makeToken(a) {
  return signToken({ sub: a.username, tv: a.tokenVersion, exp: Date.now() + TOKEN_TTL_MS }, a.authSecret);
}

function publicUser(a) {
  return { name: 'Betty', username: a.username, email: a.email || '', role: 'Administrator', title: 'Scholarship Office' };
}

async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const a = await loadAccount();
    const payload = token ? verifyToken(token, a.authSecret) : null;
    if (!payload || payload.sub !== a.username || payload.tv !== a.tokenVersion) {
      return res.status(401).json({ ok: false, error: 'Not authenticated. Please sign in again.' });
    }
    req.auth = payload;
    next();
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message || 'Auth check failed' });
  }
}

function clientKey(req, identifier) {
  const ip = (req.headers['x-forwarded-for'] || req.ip || 'local').toString().split(',')[0].trim();
  return `${ip}|${(identifier || '').toLowerCase()}`;
}

const fmtMMSS = (sec) => `${Math.floor(Math.max(0, sec) / 60)}:${String(Math.max(0, sec) % 60).padStart(2, '0')}`;
// Keys that have been locked at least once: their next failures direct the
// user to the system developer instead of retrying silently.
const lockedBefore = new Set();

app.post('/api/auth/login', async (req, res) => {
  try {
    const { identifier = '', password = '' } = req.body || {};
    const key = clientKey(req, identifier);
    if (isBlocked(key)) {
      return res.status(429).json({
        ok: false,
        error: `Try again in ${fmtMMSS(retryAfterSeconds(key))}.`,
        retryAfter: retryAfterSeconds(key),
      });
    }
    const a = await loadAccount();
    const id = String(identifier).trim().toLowerCase();
    const match = id === String(a.username || '').toLowerCase() || id === String(a.email || '').toLowerCase();
    if (!match || !verifyPassword(password, a.passwordHash)) {
      const fails = recordFailure(key);
      if (fails >= LOCK_LIMIT) {
        lockedBefore.add(key);
        return res.status(429).json({
          ok: false,
          error: `Try again in ${fmtMMSS(LOCK_WINDOW_MS / 1000)}.`,
          retryAfter: LOCK_WINDOW_MS / 1000,
        });
      }
      return res.status(401).json({ ok: false, error: lockedBefore.has(key) ? 'Please contact the system developer.' : 'Invalid username or password.' });
    }
    clearFailures(key);
    lockedBefore.delete(key);
    res.json({ ok: true, token: makeToken(a), user: publicUser(a), mustChangePassword: !!a.mustChangePassword });
  } catch (e) { res.status(500).json({ ok: false, error: e.message || 'Login failed' }); }
});

app.get('/api/auth/me', requireAuth, async (req, res) => {
  try {
    const a = await loadAccount();
    res.json({ ok: true, user: publicUser(a), mustChangePassword: !!a.mustChangePassword });
  } catch (e) { res.status(500).json({ ok: false, error: e.message || 'Failed' }); }
});

app.post('/api/auth/change-password', requireAuth, async (req, res) => {
  try {
    const { current = '', next = '' } = req.body || {};
    const a = await loadAccount();
    if (!verifyPassword(current, a.passwordHash)) return res.status(400).json({ ok: false, error: 'Current password is incorrect.' });
    if (String(next).length < 6) return res.status(400).json({ ok: false, error: 'New password must be at least 6 characters.' });
    if (String(next) === String(current)) return res.status(400).json({ ok: false, error: 'New password must be different from the current password.' });
    a.passwordHash = hashPassword(next);
    a.mustChangePassword = false;
    a.tokenVersion = (a.tokenVersion || 1) + 1; // invalidate all existing sessions
    await saveAccount(a);
    res.json({ ok: true, token: makeToken(a) });
  } catch (e) { res.status(500).json({ ok: false, error: e.message || 'Password change failed' }); }
});

app.post('/api/auth/logout', requireAuth, (req, res) => {
  res.json({ ok: true });
});

// Forgot password: email a one-time code to the account email
app.post('/api/auth/forgot', async (req, res) => {
  try {
    const { identifier = '' } = req.body || {};
    const key = clientKey(req, identifier);
    if (isBlocked(key, 5, 60 * 60 * 1000)) return res.status(429).json({ ok: false, error: 'Too many attempts. Try again later.' });
    const a = await loadAccount();
    const id = String(identifier).trim().toLowerCase();
    const match = id === String(a.username || '').toLowerCase() || id === String(a.email || '').toLowerCase();
    if (!match || !a.email) { recordFailure(key); return res.json({ ok: true, message: 'If that account exists, a reset code has been sent to its email.' }); }
    const code = randomCode();
    a.resetCodeHash = hashPassword(code);
    a.resetCodeExp = Date.now() + 15 * 60 * 1000;
    await saveAccount(a);
    const s = await (async () => { try { return (await listTable('settings')) || {}; } catch { return {}; } })();
    const smtp = {
      host: process.env.SMTP_HOST || s.smtpHost || '',
      port: Number(process.env.SMTP_PORT || s.smtpPort || 587),
      user: process.env.SMTP_USER || s.smtpUser || '',
      pass: process.env.SMTP_PASS || s.smtpPass || '',
      from: process.env.SMTP_FROM || process.env.SMTP_USER || s.smtpUser || '',
    };
    if (!smtp.host || !smtp.user) {
      recordFailure(key);
      return res.status(500).json({ ok: false, error: 'Password reset email is not configured. Ask the administrator to reset your password.' });
    }
    const transporter = nodemailer.createTransport({ host: smtp.host, port: smtp.port, secure: smtp.port === 465, auth: smtp.pass ? { user: smtp.user, pass: smtp.pass } : undefined });
    await transporter.sendMail({
      from: smtp.from || smtp.user,
      to: a.email,
      subject: 'PUSMS password reset code',
      text: `Your PUSMS password reset code is: ${code}\n\nIt expires in 15 minutes. If you did not request this, ignore this email.`,
    });
    res.json({ ok: true, message: 'If that account exists, a reset code has been sent to its email.' });
  } catch (e) { res.status(500).json({ ok: false, error: e.message || 'Could not send reset code' }); }
});

app.post('/api/auth/reset', async (req, res) => {
  try {
    const { identifier = '', code = '', newPassword = '' } = req.body || {};
    const key = clientKey(req, identifier);
    if (isBlocked(key, 5, 60 * 60 * 1000)) return res.status(429).json({ ok: false, error: 'Too many attempts. Try again later.' });
    const a = await loadAccount();
    const id = String(identifier).trim().toLowerCase();
    const match = id === String(a.username || '').toLowerCase() || id === String(a.email || '').toLowerCase();
    if (!match || !a.resetCodeHash || !a.resetCodeExp || Date.now() > a.resetCodeExp || !verifyPassword(code, a.resetCodeHash)) {
      recordFailure(key);
      return res.status(400).json({ ok: false, error: 'Invalid or expired reset code.' });
    }
    if (String(newPassword).length < 6) return res.status(400).json({ ok: false, error: 'New password must be at least 6 characters.' });
    a.passwordHash = hashPassword(newPassword);
    a.mustChangePassword = false;
    a.tokenVersion = (a.tokenVersion || 1) + 1;
    delete a.resetCodeHash;
    delete a.resetCodeExp;
    await saveAccount(a);
    clearFailures(key);
    res.json({ ok: true, message: 'Password reset successful. You can now sign in.' });
  } catch (e) { res.status(500).json({ ok: false, error: e.message || 'Reset failed' }); }
});

// Everything below requires a valid session
app.use(['/api/db', '/api/send-email', '/api/send-sms', '/api/upload-drive', '/api/email-inbox', '/api/inbound-messages'], requireAuth);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const inboundFile = path.join(__dirname, '.pusms-inbound.json');
const readInbound = () => { try { return JSON.parse(fs.readFileSync(inboundFile, 'utf8')); } catch { return []; } };
const writeInbound = (items) => fs.writeFileSync(inboundFile, JSON.stringify(items.slice(0, 500), null, 2));

// Credentials come from .env or the server-side settings row — never from the
// request body. A client-supplied `config` used to be merged over these, which
// let any caller point SMTP/SMS at a host they control and capture the secrets.
const integrations = async () => {
  let s = {};
  try { s = (await listTable('settings')) || {}; } catch { s = {}; }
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
};

app.post('/api/send-email', async (req, res) => {
  try {
    const { to, bcc, subject, text, html, attachments = [] } = req.body || {};
    const c = await integrations();
    if (!c.smtpHost || !c.smtpUser) return res.status(400).json({ ok: false, error: 'SMTP not configured. Set SMTP_HOST and SMTP_USER in .env or Settings.' });
    const transporter = nodemailer.createTransport({ host: c.smtpHost, port: Number(c.smtpPort || 587), secure: Number(c.smtpPort) === 465, auth: c.smtpPass ? { user: c.smtpUser, pass: c.smtpPass } : undefined });
    const atts = (Array.isArray(attachments) ? attachments : []).map((a) => ({ filename: a.filename || 'attachment', content: a.contentBase64 || a.content || '', encoding: a.contentBase64 ? 'base64' : undefined, contentType: a.contentType }));
    const info = await transporter.sendMail({ from: c.smtpFrom || c.smtpUser, to: Array.isArray(to) ? to.join(',') : to, bcc: Array.isArray(bcc) ? bcc.join(',') : bcc, subject: subject || '(no subject)', text: text || '', html: html || undefined, attachments: atts });
    res.json({ ok: true, id: info.messageId });
  } catch (e) { res.status(500).json({ ok: false, error: e.message || 'Email send failed' }); }
});

const normalizeSmsPhone = (v = '') => {
  const digits = String(v).replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `233${digits.slice(1)}`;
  if (digits.startsWith('233')) return digits;
  if (digits.length === 9) return `233${digits}`;
  return digits;
};

app.post('/api/send-sms', async (req, res) => {
  try {
    const { to, message } = req.body || {};
    const c = await integrations();
    const provider = (c.smsProvider || (/arkesel/i.test(c.smsUrl || '') ? 'arkesel' : 'generic')).toLowerCase();
    const sender = c.smsSenderId || 'PUSMS';
    if (!c.smsUrl) return res.status(400).json({ ok: false, error: 'SMS gateway not configured. Set SMS Gateway URL/API key in Settings.' });
    if (!c.smsKey) return res.status(400).json({ ok: false, error: 'SMS API key not configured. Add it in Settings.' });

    let url = c.smsUrl;
    let headers = { 'Content-Type': 'application/json' };
    let body;
    const phone = normalizeSmsPhone(to);

    if (provider === 'arkesel') {
      url = /arkesel/i.test(c.smsUrl) ? c.smsUrl : 'https://sms.arkesel.com/api/v2/sms/send';
      headers['api-key'] = c.smsKey;
      body = { sender, message, recipients: [phone] };
    } else {
      if (c.smsKey) headers.Authorization = `Bearer ${c.smsKey}`;
      body = { to: phone, message, sender, apiKey: c.smsKey };
    }

    const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
    const data = await r.text();
    let parsed; try { parsed = JSON.parse(data); } catch { parsed = { raw: data }; }
    if (!r.ok) return res.status(502).json({ ok: false, error: parsed?.message || parsed?.error || data || 'SMS gateway error', details: parsed });
    if (provider === 'arkesel' && parsed?.status && String(parsed.status).toLowerCase() !== 'success') {
      return res.status(502).json({ ok: false, error: parsed?.message || 'Arkesel SMS failed', details: parsed });
    }
    res.json({ ok: true, data: parsed });
  } catch (e) { res.status(500).json({ ok: false, error: e.message || 'SMS send failed' }); }
});



app.post('/api/upload-drive', async (req, res) => {
  try {
    const { name, dataBase64 } = req.body || {};
    const c = await integrations();
    const url = c.driveUploadUrl;
    if (!url) return res.status(400).json({ ok: false, error: 'Google Drive upload not configured. Set GOOGLE_DRIVE_UPLOAD_URL in .env or provide a Drive integration endpoint.' });
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, dataBase64, folder: c.driveFolder }) });
    const data = await r.text();
    if (!r.ok) return res.status(502).json({ ok: false, error: data || 'Drive upload failed' });
    let parsed; try { parsed = JSON.parse(data); } catch { parsed = { raw: data }; }
    res.json({ ok: true, ...parsed });
  } catch (e) { res.status(500).json({ ok: false, error: e.message || 'Drive upload failed' }); }
});

app.get('/api/email-inbox', async (req, res) => {
  try {
    const host = process.env.IMAP_HOST || 'imap.gmail.com';
    const port = Number(process.env.IMAP_PORT || 993);
    // Credentials come from env or the server-side settings row — never from
    // the query string (URLs end up in logs and browser history).
    const c = await integrations();
    const user = process.env.IMAP_USER || c.smtpUser || '';
    const pass = process.env.IMAP_PASS || c.smtpPass || '';
    if (!user || !pass) return res.status(400).json({ ok: false, error: 'IMAP not configured. Set SMTP_USER/SMTP_PASS (Gmail App Password) in .env or Settings.' });
    const { ImapFlow } = await import('imapflow');
    const { simpleParser } = await import('mailparser');
    const client = new ImapFlow({ host, port, secure: true, auth: { user, pass }, logger: false });
    await client.connect();
    const lock = await client.getMailboxLock('INBOX');
    const messages = [];
    try {
      const total = client.mailbox.exists || 0;
      const start = Math.max(1, total - 19);
      if (total > 0) {
        for await (const msg of client.fetch(`${start}:${total}`, { envelope: true, source: true, internalDate: true })) {
          let parsed = { text: '', subject: msg.envelope?.subject || '' };
          try { parsed = await simpleParser(msg.source); } catch {}
          messages.push({
            id: `inbox-${msg.uid}`,
            from: msg.envelope?.from?.[0]?.address || '',
            fromName: msg.envelope?.from?.[0]?.name || msg.envelope?.from?.[0]?.address || '',
            subject: parsed.subject || msg.envelope?.subject || '(no subject)',
            body: (parsed.text || '').slice(0, 2000),
            at: msg.internalDate ? new Date(msg.internalDate).toISOString() : new Date().toISOString(),
          });
        }
      }
    } finally { lock.release(); }
    await client.logout();
    res.json({ ok: true, messages: messages.reverse() });
  } catch (e) { res.status(500).json({ ok: false, error: e.message || 'Failed to fetch inbox' }); }
});

app.get('/api/inbound-messages', (_req, res) => {
  res.json({ ok: true, messages: readInbound() });
});

app.post('/api/inbound-messages', (req, res) => {
  const payload = req.body || {};
  const item = { id: `in-${Date.now()}-${Math.random().toString(36).slice(2,8)}`, type: payload.type || 'SMS', from: payload.from || '', fromName: payload.fromName || payload.from || '', subject: payload.subject || '', body: payload.body || payload.message || '', at: payload.at || new Date().toISOString() };
  const items = readInbound();
  items.unshift(item); writeInbound(items.slice(0, 500));
  res.json({ ok: true, item });
});

// --- Database API (SQLite or MySQL) ---
app.get('/api/db/all', async (_req, res) => {
  try { res.json({ ok: true, data: await getAllData() }); } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

app.get('/api/db/:table', async (req, res) => {
  try {
    if (req.params.table === 'account') return res.status(403).json({ ok: false, error: 'Not allowed' });
    res.json({ ok: true, data: await listTable(req.params.table) });
  } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});

app.put('/api/db/:table', async (req, res) => {
  try {
    if (req.params.table === 'account') return res.status(403).json({ ok: false, error: 'Not allowed' });
    res.json({ ok: true, data: await replaceTable(req.params.table, req.body?.items ?? req.body) });
  } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});

app.post('/api/db/:table', async (req, res) => {
  try {
    if (req.params.table === 'account') return res.status(403).json({ ok: false, error: 'Not allowed' });
    res.json({ ok: true, data: await upsertItem(req.params.table, req.body?.item ?? req.body) });
  } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});

app.delete('/api/db/:table/:id', async (req, res) => {
  try { res.json({ ok: true, ...(await deleteItem(req.params.table, req.params.id)) }); } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});

app.get('/api/health', async (_req, res) => {
  try { res.json({ ok: true, driver, db: await ping() }); } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// Serve frontend build (production web app)
const distDir = path.join(__dirname, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
}

const port = Number(process.env.PORT || 3001);
app.listen(port, async () => {
  console.log(`PUSMS web app running on http://localhost:${port}`);
  console.log(`Database driver: ${driver}`);
  try { await ping(); console.log('Database connection: OK'); }
  catch (e) { console.log(`Database connection FAILED: ${e.message}`); }
});
