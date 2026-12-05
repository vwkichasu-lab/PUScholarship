import express from 'express';
import cors from 'cors';
import nodemailer from 'nodemailer';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getAllData, listTable, replaceTable, upsertItem, deleteItem } from './db.mjs';

dotenv.config();
const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const inboundFile = path.join(__dirname, '.pusms-inbound.json');
const readInbound = () => { try { return JSON.parse(fs.readFileSync(inboundFile, 'utf8')); } catch { return []; } };
const writeInbound = (items) => fs.writeFileSync(inboundFile, JSON.stringify(items.slice(0, 500), null, 2));

const cfg = () => ({
  smtpHost: process.env.SMTP_HOST || '',
  smtpPort: Number(process.env.SMTP_PORT || 587),
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  smtpFrom: process.env.SMTP_FROM || process.env.SMTP_USER || '',
  smsUrl: process.env.SMS_GATEWAY_URL || '',
  smsKey: process.env.SMS_API_KEY || '',
});

app.post('/api/send-email', async (req, res) => {
  try {
    const { to, bcc, subject, text, html, attachments = [], config = {} } = req.body || {};
    const c = { ...cfg(), ...config };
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
    const { to, message, config = {} } = req.body || {};
    const c = { ...cfg(), ...config };
    const provider = (config.smsProvider || process.env.SMS_PROVIDER || (/arkesel/i.test(c.smsUrl || '') ? 'arkesel' : 'generic')).toLower();
    const sender = config.smsSenderId || process.env.SMS_SENDER_ID || 'PUSMS';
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
    const { name, dataBase64, folder, config = {} } = req.body || {};
    const url = process.env.GOOGLE_DRIVE_UPLOAD_URL || config.googleDriveUploadUrl || '';
    if (!url) return res.status(400).json({ ok: false, error: 'Google Drive upload not configured. Set GOOGLE_DRIVE_UPLOAD_URL in .env or provide a Drive integration endpoint.' });
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, dataBase64, folder: folder || process.env.GOOGLE_DRIVE_FOLDER || config.googleDriveFolder || '' }) });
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
    const user = process.env.SMTP_USER || req.query.user || '';
    const pass = process.env.SMTP_PASS || req.query.pass || '';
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

// --- Database API (SQLite) ---
app.get('/api/db/all', (_req, res) => {
  try { res.json({ ok: true, data: getAllData() }); } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

app.get('/api/db/:table', (req, res) => {
  try { res.json({ ok: true, data: listTable(req.params.table) }); } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});

app.put('/api/db/:table', (req, res) => {
  try { res.json({ ok: true, data: replaceTable(req.params.table, req.body?.items ?? req.body) }); } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});

app.post('/api/db/:table', (req, res) => {
  try { res.json({ ok: true, data: upsertItem(req.params.table, req.body?.item ?? req.body) }); } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});

app.delete('/api/db/:table/:id', (req, res) => {
  try { res.json({ ok: true, ...deleteItem(req.params.table, req.params.id) }); } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});

app.get('/api/health', (_req, res) => res.json({ ok: true }));

// Serve frontend build (production web app)
const distDir = path.join(__dirname, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
}

const port = Number(process.env.PORT || 3001);
app.listen(port, () => console.log(`PUSMS web app running on http://localhost:${port}`));
