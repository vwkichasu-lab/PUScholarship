import { getStore } from '@netlify/blobs';
import nodemailer from 'nodemailer';

const TABLES = ['students','schemes','awards','academics','messages','letters','trash','notifications'];
const SINGLE = ['settings','account'];
const ALLOWED = new Set([...TABLES, ...SINGLE]);

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' } });

async function getTable(store, table) {
  if (!ALLOWED.has(table)) throw new Error('Invalid table');
  if (SINGLE.includes(table)) return (await store.get(table, { type: 'json' })) ?? null;
  return (await store.get(table, { type: 'json' })) ?? [];
}
async function setTable(store, table, value) {
  if (!ALLOWED.has(table)) throw new Error('Invalid table');
  await store.setJSON(table, value);
  return value;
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

export default async (req) => {
  if (req.method === 'OPTIONS') return json(200, { ok: true });
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/\.netlify\/functions\/api/, '').replace(/^\/api/, '') || '/';
  const store = getStore('pusms');
  try {
    // DB
    if (path === '/db/all' && req.method === 'GET') {
      const data = {};
      for (const t of [...TABLES, ...SINGLE]) data[t] = await getTable(store, t);
      return json(200, { ok: true, data });
    }
    const dbMatch = path.match(/^\/db\/([^/]+)(?:\/([^/]+))?$/);
    if (dbMatch) {
      const table = dbMatch[1]; const id = dbMatch[2];
      if (req.method === 'GET') return json(200, { ok: true, data: await getTable(store, table) });
      if (req.method === 'PUT') {
        const body = await req.json().catch(() => ({}));
        const items = body?.items ?? body;
        const saved = await setTable(store, table, items);
        return json(200, { ok: true, data: saved });
      }
      if (req.method === 'POST') {
        const body = await req.json().catch(() => ({}));
        const item = body?.item ?? body;
        if (!TABLES.includes(table)) return json(400, { ok: false, error: 'Invalid table' });
        const list = await getTable(store, table);
        const next = [item, ...list.filter((x) => x.id !== item.id)];
        await setTable(store, table, next);
        return json(200, { ok: true, data: item });
      }
      if (req.method === 'DELETE' && id) {
        if (!TABLES.includes(table)) return json(400, { ok: false, error: 'Invalid table' });
        const list = await getTable(store, table);
        await setTable(store, table, list.filter((x) => String(x.id) !== String(id)));
        return json(200, { ok: true });
      }
    }

    // Email
    if (path === '/send-email' && req.method === 'POST') {
      const { to, bcc, subject, text, html, attachments = [], config = {} } = await req.json();
      const c = { ...cfg(), ...config };
      if (!c.smtpHost || !c.smtpUser) return json(400, { ok: false, error: 'SMTP not configured. Set SMTP_HOST and SMTP_USER in env/Settings.' });
      const transporter = nodemailer.createTransport({ host: c.smtpHost, port: Number(c.smtpPort || 587), secure: Number(c.smtpPort) === 465, auth: c.smtpPass ? { user: c.smtpUser, pass: c.smtpPass } : undefined });
      const atts = (Array.isArray(attachments) ? attachments : []).map((a) => ({ filename: a.filename || 'attachment', content: a.contentBase64 || a.content || '', encoding: a.contentBase64 ? 'base64' : undefined, contentType: a.contentType }));
      const info = await transporter.sendMail({ from: c.smtpFrom || c.smtpUser, to: Array.isArray(to) ? to.join(',') : to, bcc: Array.isArray(bcc) ? bcc.join(',') : bcc, subject: subject || '(no subject)', text: text || '', html: html || undefined, attachments: atts });
      return json(200, { ok: true, id: info.messageId });
    }

    // SMS
    if (path === '/send-sms' && req.method === 'POST') {
      const { to, message, config = {} } = await req.json();
      const c = { ...cfg(), ...config };
      const provider = (config.smsProvider || process.env.SMS_PROVIDER || (/arkesel/i.test(c.smsUrl || '') ? 'arkesel' : 'generic')).toLowerCase();
      const sender = config.smsSenderId || process.env.SMS_SENDER_ID || 'PUSMS';
      if (!c.smsUrl) return json(400, { ok: false, error: 'SMS gateway not configured. Set SMS Gateway URL/API key in Settings.' });
      if (!c.smsKey) return json(400, { ok: false, error: 'SMS API key not configured. Add it in Settings.' });
      let sendUrl = c.smsUrl; let headers = { 'Content-Type': 'application/json' }; let body;
      const phone = normalizeSmsPhone(to);
      if (provider === 'arkesel') { sendUrl = /arkesel/i.test(c.smsUrl) ? c.smsUrl : 'https://sms.arkesel.com/api/v2/sms/send'; headers['api-key'] = c.smsKey; body = { sender, message, recipients: [phone] }; }
      else { headers.Authorization = `Bearer ${c.smsKey}`; body = { to: phone, message, sender, apiKey: c.smsKey }; }
      const r = await fetch(sendUrl, { method: 'POST', headers, body: JSON.stringify(body) });
      const data = await r.text(); let parsed; try { parsed = JSON.parse(data); } catch { parsed = { raw: data }; }
      if (!r.ok) return json(502, { ok: false, error: parsed?.message || parsed?.error || data || 'SMS gateway error', details: parsed });
      if (provider === 'arkesel' && parsed?.status && String(parsed.status).toLowerCase() !== 'success') return json(502, { ok: false, error: parsed?.message || 'Arkesel SMS failed', details: parsed });
      return json(200, { ok: true, data: parsed });
    }

    // Inbound messages (store in blob)
    if (path === '/inbound-messages' && req.method === 'GET') {
      const msgs = (await store.get('inbound', { type: 'json' })) ?? [];
      return json(200, { ok: true, messages: msgs });
    }
    if (path === '/inbound-messages' && req.method === 'POST') {
      const payload = await req.json().catch(() => ({}));
      const item = { id: `in-${Date.now()}-${Math.random().toString(36).slice(2,8)}`, type: payload.type || 'SMS', from: payload.from || '', fromName: payload.fromName || payload.from || '', subject: payload.subject || '', body: payload.body || payload.message || '', at: payload.at || new Date().toISOString() };
      const items = (await store.get('inbound', { type: 'json' })) ?? [];
      items.unshift(item); await store.setJSON('inbound', items.slice(0, 500));
      return json(200, { ok: true, item });
    }

    // Drive upload passthrough
    if (path === '/upload-drive' && req.method === 'POST') {
      const { name, dataBase64, folder, config = {} } = await req.json();
      const uploadUrl = process.env.GOOGLE_DRIVE_UPLOAD_URL || config.googleDriveUploadUrl || '';
      if (!uploadUrl) return json(400, { ok: false, error: 'Google Drive upload not configured. Set GOOGLE_DRIVE_UPLOAD_URL.' });
      const r = await fetch(uploadUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, dataBase64, folder: folder || process.env.GOOGLE_DRIVE_FOLDER || config.googleDriveFolder || '' }) });
      const data = await r.text(); let parsed; try { parsed = JSON.parse(data); } catch { parsed = { raw: data }; }
      if (!r.ok) return json(502, { ok: false, error: data || 'Drive upload failed' });
      return json(200, { ok: true, ...parsed });
    }

    // Email inbox is not reliable on serverless (IMAP) - return clear message
    if (path === '/email-inbox' && req.method === 'GET') {
      return json(400, { ok: false, error: 'Email inbox sync (IMAP) is not available on Netlify serverless. Use the local/server deployment for IMAP inbox sync.' });
    }

    if (path === '/health') return json(200, { ok: true, platform: 'netlify' });

    return json(404, { ok: false, error: 'Not found', path });
  } catch (e) {
    return json(500, { ok: false, error: e.message || 'Server error' });
  }
};
