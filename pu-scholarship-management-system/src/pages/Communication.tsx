import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { Mail, MessageSquare, Phone, Send, Search, CheckCheck, Clock, Paperclip, Smile, MoreVertical, Star, Inbox, FileText, SendHorizontal, Trash2, RefreshCw, X, Minus, CornerUpLeft, CornerUpRight, ReplyAll, Pencil, Square, Archive, CheckSquare, MailOpen, ChevronDown, Printer, ExternalLink, Tag, ShieldAlert, ArrowLeft } from 'lucide-react';
import { store } from '../lib/store';
import { apiFetch } from '../lib/http';
import type { MessageLog, Student } from '../types';

type Tab = 'Email' | 'SMS';
type MailFolder = 'Inbox' | 'Starred' | 'Snoozed' | 'Important' | 'Sent' | 'Drafts' | 'Archive' | 'Spam' | 'Trash' | 'All Mail';

const MAIL_UI_KEY = 'pusms_mail_ui_v1';
const loadMailUI = () => { try { return JSON.parse(localStorage.getItem(MAIL_UI_KEY) || '{}'); } catch { return {}; } };
const saveMailUI = (v: any) => localStorage.setItem(MAIL_UI_KEY, JSON.stringify(v));

export default function Communication() {
  const [tab, setTab] = useState<Tab>('Email');
  const [students, setStudents] = useState(store.getStudents());
  const [logs, setLogs] = useState<MessageLog[]>(store.getMessages());
  const [q, setQ] = useState('');
  const [mailSearch, setMailSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [cc, setCc] = useState('');
  const [bcc, setBcc] = useState('');
  const [showCcBcc, setShowCcBcc] = useState(false);
  const [composeAttachments, setComposeAttachments] = useState<{filename:string; contentBase64:string; contentType:string}[]>([]);
  const [manualTo, setManualTo] = useState<string[]>([]);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showRecipientPicker, setShowRecipientPicker] = useState(false);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [composePos, setComposePos] = useState<{x:number;y:number}|null>(null);
  const [draggingCompose, setDraggingCompose] = useState(false);
  const dragOffset = useRef({x:0,y:0});
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [emailFolder, setEmailFolder] = useState<MailFolder>('Inbox');
  const [emailInbox, setEmailInbox] = useState<any[]>([]);
  const [inbound, setInbound] = useState<any[]>([]);
  const [loadingInbox, setLoadingInbox] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeMin, setComposeMin] = useState(false);
  const [viewMail, setViewMail] = useState<any | null>(null);
  const [mailUI, setMailUI] = useState<any>(() => ({ starred: {}, read: {}, archived: {}, deleted: {}, snoozed: {}, important: {}, spam: {}, drafts: [], ...loadMailUI() }));
  const [expandedMsgs, setExpandedMsgs] = useState<Record<string, boolean>>({});
  const [detailsMsgId, setDetailsMsgId] = useState<string | null>(null);
  const [showTrimmed, setShowTrimmed] = useState<Record<string, boolean>>({});
  const [replyOpen, setReplyOpen] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [selectedMailIds, setSelectedMailIds] = useState<string[]>([]);
  const [showLog, setShowLog] = useState(false);
  const [selectMenuOpen, setSelectMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [msgMenuId, setMsgMenuId] = useState<string | null>(null);
  const [sysDialog, setSysDialog] = useState<{open:boolean; title:string; message?:string; input?:boolean; value?:string; confirmLabel?:string; onConfirm?:(v?:string)=>void} | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const [showChatEmoji, setShowChatEmoji] = useState(false);
  const settings = store.getSettings();
  const location = useLocation();
  const navigate = useNavigate();
  const seenInboundIds = useRef<Set<string>>(new Set());
  const seenInboxIds = useRef<Set<string>>(new Set());

  useEffect(() => { saveMailUI(mailUI); }, [mailUI]);
  useEffect(() => {
    const sync = () => { setStudents(store.getStudents()); setLogs(store.getMessages()); };
    window.addEventListener('pusms-update', sync); window.addEventListener('focus', sync);
    return () => { window.removeEventListener('pusms-update', sync); window.removeEventListener('focus', sync); };
  }, []);
  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [activeChatId, logs, tab, inbound]);

  useEffect(() => {
    if (!draggingCompose) return;
    const onMove = (e: MouseEvent) => setComposePos(p => ({ x: Math.max(0, e.clientX - dragOffset.current.x), y: Math.max(0, e.clientY - dragOffset.current.y) }));
    const onUp = () => setDraggingCompose(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
  }, [draggingCompose]);

  const fetchInbound = async () => {
    try {
      const r = await apiFetch('/api/inbound-messages');
      const d = await r.json();
      if (d.ok) {
        const msgs = d.messages || [];
        const first = seenInboundIds.current.size === 0;
        msgs.forEach((m: any) => {
          if (!seenInboundIds.current.has(m.id)) {
            seenInboundIds.current.add(m.id);
            if (!first) store.addNotification({ title: `New ${m.type || 'SMS'} message`, message: `${m.fromName || m.from || 'Unknown'}: ${(m.body || '').slice(0, 80)}`, type: 'message', link: `/communication?tab=sms` });
          }
        });
        setInbound(msgs);
      }
    } catch {}
  };
  const fetchEmailInbox = async () => {
    setLoadingInbox(true);
    try {
      const r = await apiFetch(`/api/email-inbox?user=${encodeURIComponent(settings.smtpUser)}&pass=${encodeURIComponent(settings.smtpPass)}`);
      const d = await r.json();
      if (d.ok) {
        const msgs = d.messages || [];
        const first = seenInboxIds.current.size === 0;
        msgs.forEach((m: any) => {
          if (!seenInboxIds.current.has(m.id)) {
            seenInboxIds.current.add(m.id);
            if (!first) store.addNotification({ title: 'New email', message: `${m.fromName || m.from || 'Unknown'}: ${(m.subject || '(no subject)').slice(0, 80)}`, type: 'message', link: `/communication?mailId=${encodeURIComponent(m.id)}`, mailId: m.id });
          }
        });
        setEmailInbox(msgs);
      } else setFeedback(`Inbox: ${d.error}`);
    } catch (e: any) { setFeedback(`Inbox: ${e.message || 'Failed to load'}`); }
    setLoadingInbox(false);
  };
  useEffect(() => { fetchInbound(); }, []);
  useEffect(() => { if (tab === 'Email' && emailFolder === 'Inbox') fetchEmailInbox(); if (tab !== 'Email') fetchInbound(); }, [tab, emailFolder]);

  const recipients = useMemo(() => students.filter((s) => `${s.name} ${s.studentId} ${s.email} ${s.phone} ${s.programme}`.toLowerCase().includes(q.toLowerCase())), [students, q]);
  const selectedStudents = students.filter((s) => selectedIds.includes(s.id));
  const activeStudent = students.find((s) => s.id === activeChatId) || null;

  const sentMail = useMemo(() => logs.filter(m => m.type === 'Email' && m.direction !== 'inbound').map(m => ({ ...m, _folder: 'Sent', from: m.from || settings.smtpUser, fromName: 'Me', snippet: m.body })), [logs, settings.smtpUser]);
  const isScholarshipMail = (m: any) => {
    const text = `${m.from} ${m.fromName} ${m.subject} ${m.body || m.snippet || ''}`.toLowerCase();
    const keywords = ['scholarship', 'bursary', 'pentecost', 'pentvars', 'award', 'tuition', 'pusms', 'financial aid', 'recipient', 'beneficiary'];
    if (keywords.some(k => text.includes(k))) return true;
    const sys = (settings.smtpUser || '').toLowerCase();
    if (sys && (m.from || '').toLowerCase().includes(sys)) return true;
    return students.some(s => s.email && (m.from || '').toLowerCase().includes(s.email.toLowerCase()));
  };

  const inboxMail = useMemo(() => emailInbox.filter(isScholarshipMail).map((m: any) => ({ ...m, _folder: 'Inbox', snippet: m.body, recipients: [], recipientNames: [] })), [emailInbox, students, settings.smtpUser]);
  const allMail = useMemo(() => {
    const map = new Map<string, any>();
    [...inboxMail, ...sentMail].forEach(m => map.set(m.id, m));
    return Array.from(map.values()).sort((a,b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  }, [inboxMail, sentMail]);

  const mailRows = useMemo(() => {
    const ql = mailSearch.toLowerCase().trim();
    let rows = allMail.filter(m => {
      const deleted = !!mailUI.deleted?.[m.id];
      const archived = !!mailUI.archived?.[m.id];
      const snoozed = !!mailUI.snoozed?.[m.id];
      const spam = !!mailUI.spam?.[m.id];
      if (emailFolder === 'Trash') return deleted;
      if (emailFolder === 'Spam') return spam;
      if (deleted || spam) return false;
      if (emailFolder === 'Inbox') return m._folder === 'Inbox' && !archived && !snoozed;
      if (emailFolder === 'Sent') return m._folder === 'Sent' && !archived;
      if (emailFolder === 'Starred') return !!mailUI.starred?.[m.id];
      if (emailFolder === 'Important') return !!mailUI.important?.[m.id];
      if (emailFolder === 'Archive') return archived;
      if (emailFolder === 'Snoozed') return snoozed;
      if (emailFolder === 'Drafts') return false;
      return !snoozed; // All Mail
    });
    if (ql) rows = rows.filter(m => `${m.fromName} ${m.from} ${m.subject} ${m.snippet || m.body} ${(m.recipientNames||[]).join(' ')}`.toLowerCase().includes(ql));
    return rows;
  }, [allMail, emailFolder, mailSearch, mailUI]);

  const drafts = mailUI.drafts || [];

  const threadMails = useMemo(() => {
    if (!viewMail) return [];
    const norm = (s: string) => (s || '').replace(/^(re|fwd|fw):\s*/ig, '').trim().toLowerCase();
    const key = norm(viewMail.subject);
    const items = allMail.filter(m => norm(m.subject) === key).sort((a,b) => new Date(a.at).getTime() - new Date(b.at).getTime());
    return items.length ? items : [viewMail];
  }, [viewMail, allMail]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const mailId = params.get('mailId');
    const tabParam = params.get('tab');
    if (tabParam === 'sms') { setTab('SMS'); navigate('/communication', { replace: true }); return; }
    if (!mailId) return;
    const found = [...inboxMail, ...sentMail, ...allMail].find((m: any) => m.id === mailId);
    if (found) {
      setTab('Email');
      setEmailFolder(found._folder === 'Sent' ? 'Sent' : 'Inbox');
      markRead(found.id, true);
      setViewMail(found);
      navigate('/communication', { replace: true });
    }
  }, [location.search, inboxMail, sentMail, allMail]);

  useEffect(() => {
    if (viewMail) {
      const last = threadMails[threadMails.length - 1];
      setExpandedMsgs(last ? { [last.id]: true } : { [viewMail.id]: true });
      setDetailsMsgId(null); setReplyOpen(null); setReplyText('');
    }
  }, [viewMail?.id]);

  const toggle = (id: string) => setSelectedIds((c) => c.includes(id) ? c.filter(x => x !== id) : [...c, id]);
  const toggleStar = (id: string) => setMailUI((u: any) => ({ ...u, starred: { ...u.starred, [id]: !u.starred?.[id] } }));
  const markRead = (id: string, read = true) => setMailUI((u: any) => ({ ...u, read: { ...u.read, [id]: read } }));
  const toggleMailSelect = (id: string) => setSelectedMailIds(ids => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]);
  const selectBy = (mode: 'all'|'none'|'read'|'unread'|'starred'|'unstarred') => {
    if (mode === 'none') setSelectedMailIds([]);
    else if (mode === 'all') setSelectedMailIds(mailRows.map(m=>m.id));
    else if (mode === 'read') setSelectedMailIds(mailRows.filter(m => !!mailUI.read?.[m.id] || m._folder==='Sent').map(m=>m.id));
    else if (mode === 'unread') setSelectedMailIds(mailRows.filter(m => !(!!mailUI.read?.[m.id] || m._folder==='Sent')).map(m=>m.id));
    else if (mode === 'starred') setSelectedMailIds(mailRows.filter(m => !!mailUI.starred?.[m.id]).map(m=>m.id));
    else if (mode === 'unstarred') setSelectedMailIds(mailRows.filter(m => !mailUI.starred?.[m.id]).map(m=>m.id));
    setSelectMenuOpen(false);
  };
  const markAllReadInView = () => { setMailUI((u: any) => { const next = { ...u, read: { ...u.read } }; mailRows.forEach(m => { next.read[m.id] = true; }); return next; }); setMoreMenuOpen(false); };
  const bulkUpdate = (key: 'archived'|'deleted'|'snoozed'|'read', value: boolean) => { setMailUI((u: any) => { const next = { ...u, [key]: { ...u[key] } }; selectedMailIds.forEach(id => { next[key][id] = value; }); return next; }); setSelectedMailIds([]); };
  const singleUpdate = (id: string, key: 'archived'|'deleted'|'snoozed'|'read'|'spam'|'important', value: boolean) => setMailUI((u: any) => ({ ...u, [key]: { ...u[key], [id]: value } }));
  const snooze = (ids: string[]) => {
    setSysDialog({
      open: true, title: 'Snooze until', message: 'Enter date and time (YYYY-MM-DD HH:MM)', input: true,
      value: new Date(Date.now()+86400000).toISOString().slice(0,16).replace('T',' '),
      confirmLabel: 'Snooze',
      onConfirm: (v) => { if (!v) return; const d = new Date(v); if (isNaN(d.getTime())) { setFeedback('Invalid snooze date.'); return; } const until = d.toISOString(); setMailUI((u:any)=>{const next={...u,snoozed:{...u.snoozed}}; ids.forEach(id=>next.snoozed[id]=until); return next;}); setSelectedMailIds([]); if (viewMail && ids.includes(viewMail.id)) setViewMail(null); }
    });
  };

  const openCompose = (opts?: any) => {
    setComposeOpen(true); setComposeMin(false); setShowEmojiPicker(false); setQ('');
    if (opts?.draftId !== undefined) setEditingDraftId(opts.draftId); else setEditingDraftId(null);
    if (opts?.to) setSelectedIds(opts.to); else if (!opts?.keepTo) setSelectedIds([]);
    if (opts?.manualTo) setManualTo(opts.manualTo); else if (!opts?.keepTo) setManualTo([]);
    if (opts?.subject !== undefined) setSubject(opts.subject);
    if (opts?.body !== undefined) setBody(opts.body);
    if (opts?.cc !== undefined) setCc(opts.cc); else setCc('');
    if (opts?.bcc !== undefined) setBcc(opts.bcc); else setBcc('');
    if (opts?.attachments) setComposeAttachments(opts.attachments); else setComposeAttachments([]);
  };
  const saveDraft = (close = true) => {
    if (!subject.trim() && !body.trim() && !selectedIds.length && !manualTo.length && !composeAttachments.length) { if (close) setComposeOpen(false); return; }
    const draft = { id: editingDraftId || store.uid(), subject, body, to: selectedIds, manualTo, cc, bcc, attachments: composeAttachments, at: new Date().toISOString() };
    setMailUI((u: any) => {
      const drafts = (u.drafts || []).filter((d: any) => d.id !== draft.id);
      return { ...u, drafts: [draft, ...drafts].slice(0, 50) };
    });
    setEditingDraftId(draft.id);
    if (close) { setComposeOpen(false); setSubject(''); setBody(''); setCc(''); setBcc(''); setSelectedIds([]); setManualTo([]); setComposeAttachments([]); setEditingDraftId(null); }
  };
  const discardDraft = () => {
    if (editingDraftId) setMailUI((u: any) => ({ ...u, drafts: (u.drafts || []).filter((d: any) => d.id !== editingDraftId) }));
    setComposeOpen(false); setSubject(''); setBody(''); setCc(''); setBcc(''); setSelectedIds([]); setManualTo([]); setComposeAttachments([]); setEditingDraftId(null); setShowEmojiPicker(false);
  };

  const sendEmail = async (override?: any) => {
    const ids: string[] = override?.to ?? selectedIds;
    const msgSubject: string = override?.subject ?? subject;
    const msgBody: string = override?.body ?? body;
    const msgCc: string = override?.cc ?? cc;
    const msgBcc: string = override?.bcc ?? bcc;
    const msgAtts = override?.attachments ?? composeAttachments;
    const targets = students.filter((s) => ids.includes(s.id));
    const pendingFromInput = !override ? q.split(',').map(s => s.trim()).filter(s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) : [];
    const manual = Array.from(new Set([...(override?.manualTo ?? manualTo), ...pendingFromInput].map((s: string) => s.trim()).filter(Boolean)));
    const toEmails = Array.from(new Set([...targets.map(s => s.email).filter(Boolean), ...manual]));
    if (!toEmails.length) { setFeedback('Select at least one recipient or enter an email address.'); return; }
    if (!msgBody.trim()) { setFeedback('Type a message first.'); return; }
    setSending(true); setFeedback(null);
    let ok = true; let err = '';
    try {
      const extra = msgCc.split(',').map((s:string)=>s.trim()).filter(Boolean);
      const bccs = msgBcc.split(',').map((s:string)=>s.trim()).filter(Boolean);
      const r = await apiFetch('/api/send-email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to: Array.from(new Set([...toEmails, ...extra])), bcc: bccs, subject: msgSubject || '(no subject)', text: msgBody, attachments: msgAtts, config: { smtpHost: settings.smtpHost, smtpPort: settings.smtpPort, smtpUser: settings.smtpUser, smtpPass: settings.smtpPass, smtpFrom: settings.smtpUser } }) });
      const d = await r.json(); if (!r.ok || !d.ok) throw new Error(d.error || 'Email failed');
    } catch (e: any) { ok = false; err = e.message || 'Send failed'; }
    const recipientNames = [...targets.map(s => s.name), ...manual];
    const entry: MessageLog = { id: store.uid(), type: 'Email', subject: msgSubject || '(no subject)', body: msgBody, recipients: targets.map(s => s.id), recipientNames, status: ok ? 'Sent' : 'Failed', direction: 'outbound', from: settings.smtpUser || 'pentvarsscholarship@gmail.com', at: new Date().toISOString() };
    const next = [entry, ...store.getMessages()]; setLogs(next); store.setMessages(next);
    store.addNotification({ title: ok ? 'Email sent' : 'Email failed', message: ok ? `Sent to ${recipientNames.length} recipient(s).` : err, type: ok ? 'success' : 'warning', link: '/communication' });
    setFeedback(ok ? `Sent to ${recipientNames.length} recipient(s).` : `Failed: ${err}`);
    if (ok) {
      if (editingDraftId) setMailUI((u: any) => ({ ...u, drafts: (u.drafts || []).filter((d: any) => d.id !== editingDraftId) }));
      setComposeOpen(false); setBody(''); setSubject(''); setCc(''); setBcc(''); setComposeAttachments([]); setShowEmojiPicker(false); setManualTo([]); setQ(''); setEditingDraftId(null);
    }
    setSending(false);
  };

  const sendChat = async () => {
    const ids = activeChatId ? [activeChatId] : selectedIds;
    const targets = students.filter((s) => ids.includes(s.id));
    if (!targets.length) { setFeedback('Select a recipient.'); return; }
    if (!body.trim()) { setFeedback('Type a message first.'); return; }
    setSending(true); setFeedback(null);
    let ok = true; let err = '';
    try {
      for (const s of targets) {
        const r = await apiFetch('/api/send-sms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to: s.phone, message: body, config: { smsProvider: settings.smsProvider, smsUrl: settings.smsGatewayUrl, smsKey: settings.smsApiKey, smsSenderId: settings.smsSenderId } }) });
        const d = await r.json();
        if (!r.ok || !d.ok) throw new Error(d.error || 'SMS failed');
      }
    } catch (e: any) { ok = false; err = e.message || 'Send failed'; }
    const entry: MessageLog = { id: store.uid(), type: 'SMS', subject: 'SMS', body, recipients: targets.map(s=>s.id), recipientNames: targets.map(s=>s.name), status: ok ? 'Sent' : 'Failed', direction: 'outbound', from: settings.smtpUser || 'pentvarsscholarship@gmail.com', at: new Date().toISOString() };
    const next = [entry, ...store.getMessages()]; setLogs(next); store.setMessages(next);
    store.addNotification({ title: ok ? 'SMS sent' : 'SMS failed', message: ok ? `Sent to ${targets.length} recipient(s).` : err, type: ok ? 'success' : 'warning', link: '/communication' });
    setFeedback(ok ? `Sent to ${targets.length} recipient(s).` : `Failed: ${err}`);
    if (ok) setBody('');
    setSending(false);
  };

  const thread = useMemo(() => {
    if (!activeChatId) return [] as any[];
    const st = students.find(s => s.id === activeChatId);
    const phone = (st?.phone || '').replace(/\D/g, '');
    const out = logs.filter((m) => m.type === 'SMS' && m.recipients.includes(activeChatId)).map(m => ({ ...m, _dir: 'outbound' as const }));
    const ins = inbound.filter((m: any) => m.type === 'SMS' && phone && (m.from || '').replace(/\D/g, '').endsWith(phone.slice(-9))).map((m: any) => ({ ...m, _dir: 'inbound' as const }));
    const merged = [...out, ...ins].sort((a: any, b: any) => new Date(a.at).getTime() - new Date(b.at).getTime());
    const seen = new Set<string>();
    return merged.filter((m: any) => { const k = m.id || `${m.at}-${m.body}-${m._dir}`; if (seen.has(k)) return false; seen.add(k); return true; });
  }, [logs, activeChatId, inbound, students]);

  const tabBtn = (t: Tab, icon: any, label: string) => { const Icon = icon; const active = tab === t; return <button onClick={() => { setTab(t); setFeedback(null); setViewMail(null); }} className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all ${active ? 'bg-[#004080] text-white shadow-sm' : 'bg-white/70 text-slate-600 hover:bg-white border border-slate-200'}`}><Icon size={16}/> {label}</button>; };
  const mailFolderBtn = (f: MailFolder, icon: any, count?: number) => { const Icon = icon; const active = emailFolder === f; return <button onClick={() => { setEmailFolder(f); setViewMail(null); }} className={`w-full flex items-center gap-3 px-4 py-2 rounded-r-full text-sm ${active ? 'bg-[#d3e3fd] text-[#001d35] font-semibold' : 'text-slate-700 hover:bg-slate-100'}`}><Icon size={18}/> <span className="flex-1 text-left">{f}</span>{count ? <span className="text-xs">{count}</span> : null}</button>; };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div><p className="text-sm font-medium text-[#004080]">Communication</p><h1 className="text-3xl font-bold text-slate-900 mt-1">Communication Centre</h1><p className="text-slate-500 mt-1">PUSMS messaging hub. System email: <span className="font-medium text-slate-700">{settings.smtpUser || 'pentvarsscholarship@gmail.com'}</span></p></div>
        <div className="flex flex-wrap gap-2">{tabBtn('Email', Mail, 'Email')}{tabBtn('SMS', Phone, 'SMS')}</div>
      </div>
      {feedback && <div className={`px-4 py-3 rounded-xl text-sm border ${feedback.startsWith('Sent') ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>{feedback}</div>}

      {tab === 'Email' ? (
        <div className="bg-white/80 backdrop-blur-md border border-white/70 rounded-2xl shadow-sm overflow-hidden min-h-[680px]">
          <div className="flex border-b border-slate-200">
            <div className="w-64 p-3 border-r border-slate-200 hidden lg:block">
              <button onClick={() => openCompose()} className="flex items-center gap-3 px-5 py-4 bg-[#c2e7ff] hover:shadow-md rounded-2xl text-[#001d35] font-medium mb-4 transition-shadow"><Pencil size={20}/> Compose</button>
              <div className="space-y-0.5 pr-2">
                {mailFolderBtn('Inbox', Inbox, inboxMail.filter(m=>!mailUI.archived?.[m.id]&&!mailUI.snoozed?.[m.id]&&!mailUI.deleted?.[m.id] && !(mailUI.read?.[m.id])).length || undefined)}
                {mailFolderBtn('Starred', Star)}
                {mailFolderBtn('Snoozed', Clock)}
                {mailFolderBtn('Important', Tag)}
                {mailFolderBtn('Sent', SendHorizontal)}
                {mailFolderBtn('Drafts', FileText, drafts.length || undefined)}
                {mailFolderBtn('Archive', Archive)}
                {mailFolderBtn('Spam', ShieldAlert)}
                {mailFolderBtn('Trash', Trash2)}
                {mailFolderBtn('All Mail', Mail)}
              </div>
            </div>
            <div className="flex-1 min-w-0">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-3">
                <button onClick={() => openCompose()} className="lg:hidden inline-flex items-center gap-2 px-3 py-2 bg-[#c2e7ff] rounded-xl text-sm font-medium"><Pencil size={16}/> Compose</button>
                <div className="relative flex-1 max-w-2xl"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><input value={mailSearch} onChange={e=>setMailSearch(e.target.value)} placeholder="Search mail" className="w-full pl-10 pr-4 py-2.5 bg-slate-100 rounded-full text-sm outline-none focus:bg-white focus:shadow border border-transparent focus:border-slate-200" /></div>
                <button onClick={() => { fetchEmailInbox(); fetchInbound(); }} className="p-2 rounded-full hover:bg-slate-100 text-slate-600" title="Refresh"><RefreshCw size={18} className={loadingInbox?'animate-spin':''}/></button>
              </div>

              {!viewMail ? (
                <div className="overflow-auto max-h-[600px]">
                  {emailFolder === 'Drafts' ? (
                    <div className="divide-y divide-slate-100">{drafts.map((d:any) => (
                      <div key={d.id} className="px-4 py-3 hover:shadow-sm cursor-pointer flex gap-3 items-center group" onClick={() => openCompose({ draftId: d.id, to: d.to||[], manualTo: d.manualTo||[], subject: d.subject||'', body: d.body||'', cc: d.cc||'', bcc: d.bcc||'', attachments: d.attachments||[] })}>
                        <span className="text-red-600 text-sm font-medium w-24 shrink-0">Draft</span>
                        <div className="min-w-0 flex-1"><span className="text-sm text-slate-800">{d.subject || '(no subject)'}</span><span className="text-sm text-slate-500"> - {(d.body||'').slice(0,80)}</span></div>
                        <span className="text-xs text-slate-400">{new Date(d.at).toLocaleDateString()}</span>
                        <button onClick={(e)=>{e.stopPropagation(); setMailUI((u:any)=>({ ...u, drafts: (u.drafts||[]).filter((x:any)=>x.id!==d.id) }));}} className="p-2 opacity-0 group-hover:opacity-100 text-slate-400 hover:text-red-600 rounded" title="Delete draft"><Trash2 size={16}/></button>
                      </div>
                    ))}{drafts.length===0 && <p className="p-10 text-center text-slate-400 text-sm">No drafts.</p>}</div>
                  ) : (
                    <div>
                      <div className="px-4 py-2 border-b border-slate-200 flex items-center gap-1 text-slate-600 relative">
                        <div className="relative flex items-center">
                          <button onClick={() => selectBy(selectedMailIds.length === mailRows.length && mailRows.length ? 'none' : 'all')} className="p-2 hover:bg-slate-100 rounded" title="Select all">
                            {selectedMailIds.length > 0 && selectedMailIds.length === mailRows.length ? <CheckSquare size={18}/> : <Square size={18}/>}
                          </button>
                          <button onClick={() => { setSelectMenuOpen(v=>!v); setMoreMenuOpen(false); }} className="p-1 hover:bg-slate-100 rounded" title="Select options"><ChevronDown size={14} /></button>
                          {selectMenuOpen && <div className="absolute left-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-30 py-1 w-36 text-sm">
                            {(['all','none','read','unread','starred','unstarred'] as const).map(m => <button key={m} onClick={() => selectBy(m)} className="w-full text-left px-4 py-2 hover:bg-slate-100 capitalize">{m}</button>)}
                          </div>}
                        </div>
                        <button onClick={() => { fetchEmailInbox(); fetchInbound(); }} className="p-2 hover:bg-slate-100 rounded" title="Refresh"><RefreshCw size={18} className={loadingInbox?'animate-spin':''}/></button>
                        <div className="relative">
                          <button onClick={() => { setMoreMenuOpen(v=>!v); setSelectMenuOpen(false); }} className="p-2 hover:bg-slate-100 rounded" title="More"><MoreVertical size={18}/></button>
                          {moreMenuOpen && <div className="absolute left-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-30 py-1 w-44 text-sm"><button onClick={markAllReadInView} className="w-full text-left px-4 py-2 hover:bg-slate-100">Mark all as read</button></div>}
                        </div>
                        {selectedMailIds.length > 0 && <div className="flex items-center gap-1 ml-2 border-l border-slate-200 pl-2">
                          <button onClick={() => bulkUpdate('archived', true)} className="p-2 hover:bg-slate-100 rounded" title="Archive"><Archive size={18}/></button>
                          <button onClick={() => bulkUpdate('deleted', true)} className="p-2 hover:bg-slate-100 rounded" title="Delete"><Trash2 size={18}/></button>
                          <button onClick={() => bulkUpdate('read', true)} className="p-2 hover:bg-slate-100 rounded" title="Mark as read"><MailOpen size={18}/></button>
                          <button onClick={() => bulkUpdate('read', false)} className="p-2 hover:bg-slate-100 rounded" title="Mark as unread"><Mail size={18}/></button>
                          <button onClick={() => snooze(selectedMailIds)} className="p-2 hover:bg-slate-100 rounded" title="Snooze"><Clock size={18}/></button>
                          <span className="text-xs text-slate-500 ml-2">{selectedMailIds.length} selected</span>
                        </div>}
                        {(selectMenuOpen || moreMenuOpen) && <div className="fixed inset-0 z-20" onClick={() => { setSelectMenuOpen(false); setMoreMenuOpen(false); }} />}
                      </div>
                      <div className="divide-y divide-slate-100">
                        {mailRows.map((m: any) => {
                          const starred = !!mailUI.starred?.[m.id];
                          const read = !!mailUI.read?.[m.id] || m._folder === 'Sent';
                          const selected = selectedMailIds.includes(m.id);
                          return (
                            <div key={m.id} className={`group px-4 py-2 flex items-center gap-2 cursor-pointer hover:shadow-[inset_1px_0_0_#dadce0,inset_-1px_0_0_#dadce0,0_1px_2px_0_rgba(60,64,67,.3),0_1px_3px_1px_rgba(60,64,67,.15)] relative ${selected ? 'bg-[#c2dbff]/50' : !read ? 'bg-white' : 'bg-[#f2f6fc]'}`} onClick={() => { markRead(m.id, true); setViewMail(m); }}>
                              <button onClick={(e)=>{e.stopPropagation(); toggleMailSelect(m.id);}} className="p-2 -ml-2 rounded-full hover:bg-slate-200/70 text-slate-400 hover:text-slate-700" title="Select">{selected ? <CheckSquare size={20} className="text-[#0b57d0]"/> : <Square size={20}/>}</button>
                              <button onClick={(e)=>{e.stopPropagation(); toggleStar(m.id);}} className={`p-2 rounded-full hover:bg-slate-200/70 ${starred?'text-amber-400':'text-slate-300 hover:text-slate-600'}`} title={starred?'Starred':'Not starred'}><Star size={20} fill={starred?'currentColor':'none'}/></button>
                              <span className={`w-52 shrink-0 truncate text-sm pr-2 ${!read?'text-slate-900 font-semibold':'text-slate-700'}`}>{m._folder==='Sent' ? `To: ${(m.recipientNames||[]).join(', ') || 'Recipients'}` : (m.fromName || m.from || 'Unknown')}</span>
                              <div className="min-w-0 flex-1 flex items-baseline gap-1 pr-28">
                                <span className={`text-sm truncate ${!read?'text-slate-900 font-semibold':'text-slate-800'}`}>{m.subject || '(no subject)'}</span>
                                <span className="text-sm text-slate-500 truncate"> - {(m.snippet || m.body || '').replace(/\s+/g,' ').slice(0,100)}</span>
                              </div>
                              <div className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center">
                                <span className={`text-xs whitespace-nowrap group-hover:hidden ${!read?'text-slate-900 font-semibold':'text-slate-500'}`}>{new Date(m.at).toLocaleString([], { month:'short', day:'numeric', hour:'2-digit', minute:'2-digit' })}</span>
                                <div className="hidden group-hover:flex items-center gap-0.5 bg-inherit">
                                  <button onClick={(e)=>{e.stopPropagation(); singleUpdate(m.id,'archived',true);}} className="p-2 rounded-full hover:bg-slate-200/80 text-slate-600" title="Archive"><Archive size={18}/></button>
                                  <button onClick={(e)=>{e.stopPropagation(); singleUpdate(m.id,'deleted',true);}} className="p-2 rounded-full hover:bg-slate-200/80 text-slate-600" title="Delete"><Trash2 size={18}/></button>
                                  <button onClick={(e)=>{e.stopPropagation(); markRead(m.id, !read);}} className="p-2 rounded-full hover:bg-slate-200/80 text-slate-600" title={read ? 'Mark as unread' : 'Mark as read'}>{read ? <Mail size={18}/> : <MailOpen size={18}/>}</button>
                                  <button onClick={(e)=>{e.stopPropagation(); snooze([m.id]);}} className="p-2 rounded-full hover:bg-slate-200/80 text-slate-600" title="Snooze"><Clock size={18}/></button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                        {mailRows.length === 0 && <p className="p-10 text-center text-slate-400 text-sm">{emailFolder==='Inbox' ? 'No scholarship-related inbox messages. Click Refresh to fetch from Gmail (IMAP).' : 'No messages here.'}</p>}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="max-h-[600px] overflow-auto bg-white">
                  <div className="px-4 py-2 flex items-center gap-1 text-slate-600 border-b border-slate-100 sticky top-0 bg-white z-10">
                    <button onClick={() => setViewMail(null)} className="p-2 rounded-full hover:bg-slate-100" title="Back to inbox"><ArrowLeft size={18} /></button>
                    <button onClick={() => { singleUpdate(viewMail.id, 'archived', true); setViewMail(null); }} className="p-2 rounded-full hover:bg-slate-100" title="Archive"><Archive size={18}/></button>
                    <button onClick={() => { singleUpdate(viewMail.id, 'deleted', true); setViewMail(null); }} className="p-2 rounded-full hover:bg-slate-100" title="Delete"><Trash2 size={18}/></button>
                    <button onClick={() => { markRead(viewMail.id, false); setViewMail(null); }} className="p-2 rounded-full hover:bg-slate-100" title="Mark as unread"><MailOpen size={18}/></button>
                    <button onClick={() => snooze([viewMail.id])} className="p-2 rounded-full hover:bg-slate-100" title="Snooze"><Clock size={18}/></button>
                  </div>
                  {msgMenuId && <div className="fixed inset-0 z-20" onClick={() => setMsgMenuId(null)} />}
                  <div className="px-6 pt-4 pb-2">
                    <div className="flex items-start justify-between gap-4">
                      <h2 className="text-[22px] text-slate-900 font-normal leading-tight">{viewMail.subject || '(no subject)'}</h2>
                      <div className="flex items-center gap-1 text-slate-500">
                        <button onClick={() => { const all = threadMails.every(m => expandedMsgs[m.id]); const next: any = {}; threadMails.forEach(m => next[m.id] = !all); setExpandedMsgs(next); }} className="p-2 hover:bg-slate-100 rounded-full text-xs font-medium" title="Expand all / Collapse all">{threadMails.every(m=>expandedMsgs[m.id]) ? 'Collapse all' : 'Expand all'}</button>
                        <button onClick={() => window.print()} className="p-2 hover:bg-slate-100 rounded-full" title="Print"><Printer size={18}/></button><button onClick={() => { navigator.clipboard?.writeText(window.location.href); setFeedback('Link copied.'); }} className="p-2 hover:bg-slate-100 rounded-full" title="Copy link"><ExternalLink size={18}/></button></div>
                    </div>
                  </div>

                  <div className="px-2 pb-6">
                    {threadMails.map((m: any, idx: number) => {
                      const expanded = !!expandedMsgs[m.id];
                      const isLast = idx === threadMails.length - 1;
                      const starred = !!mailUI.starred?.[m.id];
                      const fromName = m.fromName || m.from || (m._folder === 'Sent' ? 'Me' : 'Unknown');
                      const fromEmail = m.from || settings.smtpUser || '';
                      const toText = m._folder === 'Sent' ? (m.recipientNames||[]).join(', ') : 'me';
                      const dateStr = new Date(m.at).toLocaleString([], { weekday:'short', month:'short', day:'numeric', year:'numeric', hour:'2-digit', minute:'2-digit' });
                      const shortDate = new Date(m.at).toLocaleString([], { month:'short', day:'numeric', hour:'2-digit', minute:'2-digit' });
                      const bodyText = m.body || m.snippet || '';
                      const quoteIdx = bodyText.search(/\n\s*(On .*wrote:|---+\s*Original message\s*---+|From: .*Sent: )/i);
                      const trimmedMatch = quoteIdx > 0 ? { index: quoteIdx } : null;
                      const mainBody = trimmedMatch ? bodyText.slice(0, trimmedMatch.index) : bodyText;
                      const trimmedBody = trimmedMatch ? bodyText.slice(trimmedMatch.index) : '';
                      return (
                        <div key={m.id} className={`border-b border-slate-100 cursor-pointer hover:shadow-sm`} onClick={() => setExpandedMsgs(p => ({ ...p, [m.id]: !p[m.id] }))}>
                          <div className="px-4 py-3 flex items-start gap-3">
                            <div className="w-10 h-10 rounded-full bg-[#0b57d0] text-white flex items-center justify-center font-semibold shrink-0">{(fromName[0] || '?').toUpperCase()}</div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-semibold text-sm text-slate-900">{fromName}</span>
                                    <span className="text-xs text-slate-500">&lt;{fromEmail}&gt;</span>
                                    {!expanded && <span className="text-sm text-slate-500 truncate"> - {(bodyText||'').replace(/\s+/g,' ').slice(0,60)}</span>}
                                  </div>
                                  {expanded && (
                                    <div className="relative flex items-center gap-1 text-xs text-slate-500 mt-0.5">
                                      <span>to {toText}</span>
                                      <button onClick={(e)=>{e.stopPropagation(); setDetailsMsgId(detailsMsgId===m.id?null:m.id);}} className="p-0.5 hover:bg-slate-100 rounded"><ChevronDown size={14}/></button>
                                      {detailsMsgId===m.id && (
                                        <div className="absolute top-full left-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-xl z-30 p-4 text-sm text-slate-700 w-[420px] max-w-[90vw]" onClick={e=>e.stopPropagation()}>
                                          <div className="grid grid-cols-[90px_1fr] gap-y-1.5 gap-x-2"><span className="text-slate-500">from:</span><span>{fromName} &lt;{fromEmail}&gt;</span><span className="text-slate-500">to:</span><span>{toText}</span><span className="text-slate-500">date:</span><span>{dateStr}</span><span className="text-slate-500">subject:</span><span>{m.subject}</span><span className="text-slate-500">mailed-by:</span><span>pentvars.edu.gh</span></div>
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                                <div className="flex items-center gap-1 text-slate-500 shrink-0">
                                  <span className="text-xs mr-1">{expanded ? shortDate : shortDate}</span>
                                  <button onClick={(e)=>{e.stopPropagation(); toggleStar(m.id);}} className={`p-1.5 rounded-full hover:bg-slate-100 ${starred?'text-amber-400':'text-slate-400'}`}><Star size={16} fill={starred?'currentColor':'none'}/></button>
                                  <button onClick={(e)=>{e.stopPropagation(); setExpandedMsgs(p=>({...p,[m.id]:true})); setReplyOpen(replyOpen===m.id?null:m.id); setReplyText('');}} className="p-1.5 rounded-full hover:bg-slate-100" title="Reply"><CornerUpLeft size={16}/></button>
                                  <div className="relative">
                                    <button onClick={(e)=>{e.stopPropagation(); setMsgMenuId(msgMenuId===m.id?null:m.id);}} className="p-1.5 rounded-full hover:bg-slate-100" title="More"><MoreVertical size={16}/></button>
                                    {msgMenuId===m.id && <div className="absolute right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-30 py-1 w-44 text-sm" onClick={e=>e.stopPropagation()}>
                                      <button onClick={()=>{setExpandedMsgs(p=>({...p,[m.id]:true})); setReplyOpen(m.id); setReplyText(''); setMsgMenuId(null);}} className="w-full text-left px-4 py-2 hover:bg-slate-100">Reply</button>
                                      <button onClick={()=>{openCompose({ subject: `Re: ${m.subject||''}`, body: '' }); setMsgMenuId(null);}} className="w-full text-left px-4 py-2 hover:bg-slate-100">Reply all</button>
                                      <button onClick={()=>{openCompose({ subject: `Fwd: ${m.subject||''}`, body: `\n\n---------- Forwarded message ---------\nFrom: ${fromName}\nDate: ${dateStr}\nSubject: ${m.subject}\n\n${bodyText}` }); setMsgMenuId(null);}} className="w-full text-left px-4 py-2 hover:bg-slate-100">Forward</button>
                                      <button onClick={()=>{window.print(); setMsgMenuId(null);}} className="w-full text-left px-4 py-2 hover:bg-slate-100">Print</button>
                                      <button onClick={()=>{singleUpdate(m.id,'deleted',true); setMsgMenuId(null);}} className="w-full text-left px-4 py-2 hover:bg-slate-100 text-red-600">Delete this message</button>
                                    </div>}
                                  </div>
                                </div>
                              </div>

                              {expanded && (
                                <div className="mt-4" onClick={e=>e.stopPropagation()}>
                                  <div className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">{mainBody}</div>
                                  <div className="mt-2">
                                    <button onClick={() => setShowTrimmed(p => ({ ...p, [m.id]: !p[m.id] }))} className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 rounded text-slate-500 text-xs" title="Show trimmed content">•••</button>
                                    {showTrimmed[m.id] && <div className="mt-2 text-sm text-slate-600 whitespace-pre-wrap border-l-2 border-slate-200 pl-3">{trimmedBody ? trimmedBody.replace(/^\n+/, '') : 'No hidden trimmed content.'}</div>}
                                  </div>

                                  {replyOpen === m.id ? (
                                    <div className="mt-6 border border-slate-200 rounded-2xl overflow-hidden">
                                      <div className="px-4 py-2 text-xs text-slate-500 flex items-center gap-2 border-b border-slate-100"><CornerUpLeft size={14}/> Reply to {fromName}</div>
                                      <textarea value={replyText} onChange={e=>setReplyText(e.target.value)} className="w-full min-h-[120px] p-4 text-sm outline-none resize-none" placeholder="Reply..." />
                                      <div className="px-4 py-3 flex items-center gap-2 border-t border-slate-100">
                                        <button onClick={async () => { if (!replyText.trim()) return; const toIds = students.filter(s=>s.email && fromEmail.toLowerCase().includes(s.email.toLowerCase())).map(s=>s.id); await sendEmail({ to: toIds, subject: `Re: ${m.subject || ''}`, body: replyText, cc: '', bcc: '' }); setReplyOpen(null); setReplyText(''); }} className="px-5 py-2 bg-[#0b57d0] text-white rounded-full text-sm font-medium">Send</button>
                                        <button onClick={()=>setReplyOpen(null)} className="p-2 hover:bg-slate-100 rounded text-slate-500"><Trash2 size={16}/></button>
                                      </div>
                                    </div>
                                  ) : isLast && (
                                    <div className="mt-6 flex gap-2 flex-wrap">
                                      <button onClick={() => { setReplyOpen(m.id); setReplyText(''); }} className="inline-flex items-center gap-2 px-5 py-2 rounded-full border border-slate-400 text-sm text-slate-700 hover:bg-slate-50"><CornerUpLeft size={16}/> Reply</button>
                                      <button onClick={() => { const ids = m._folder === 'Sent' ? (m.recipients||[]) : students.filter(s=>s.email && fromEmail.toLowerCase().includes(s.email.toLowerCase())).map(s=>s.id); openCompose({ to: ids, subject: `Re: ${m.subject || ''}`, body: '' }); }} className="inline-flex items-center gap-2 px-5 py-2 rounded-full border border-slate-400 text-sm text-slate-700 hover:bg-slate-50"><ReplyAll size={16}/> Reply all</button>
                                      <button onClick={() => openCompose({ subject: `Fwd: ${m.subject || ''}`, body: `\n\n---------- Forwarded message ---------\nFrom: ${fromName}\nDate: ${dateStr}\nSubject: ${m.subject}\n\n${bodyText}` })} className="inline-flex items-center gap-2 px-5 py-2 rounded-full border border-slate-400 text-sm text-slate-700 hover:bg-slate-50"><CornerUpRight size={16}/> Forward</button>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {composeOpen && createPortal(
            <div className={`fixed z-50 w-[560px] max-w-[calc(100vw-2rem)] bg-white rounded-t-xl shadow-2xl border border-slate-300 ${composeMin ? 'h-12' : ''}`} style={composePos ? { left: composePos.x, top: composePos.y } : { right: 24, bottom: 0 }}>
              <div className="flex items-center justify-between px-4 py-2.5 bg-[#f2f6fc] rounded-t-xl cursor-move select-none" onMouseDown={(e) => { if ((e.target as HTMLElement).closest('button')) return; e.preventDefault(); const rect = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect(); dragOffset.current = { x: e.clientX - rect.left, y: e.clientY - rect.top }; setComposePos({ x: rect.left, y: rect.top }); setDraggingCompose(true); }}>
                <span className="text-sm font-medium text-slate-800 truncate pr-2">{subject || 'New Message'}</span>
                <div className="flex items-center gap-1 text-slate-600"><button onClick={(e)=>{e.stopPropagation(); setComposeMin(!composeMin);}} className="p-1 hover:bg-slate-200 rounded"><Minus size={16}/></button><button onClick={(e)=>{e.stopPropagation(); saveDraft();}} className="p-1 hover:bg-slate-200 rounded" title="Save & close"><X size={16}/></button></div>
              </div>
              {!composeMin && <div>
                <div className="px-4 py-2 border-b border-slate-200 text-sm flex items-center gap-2"><span className="text-slate-500">To</span><div className="flex-1 flex flex-wrap gap-1">
                  {selectedStudents.map(s => <span key={s.id} className="inline-flex items-center gap-1 bg-slate-100 px-2 py-0.5 rounded-full text-xs">{s.email}<button onClick={()=>toggle(s.id)}><X size={12}/></button></span>)}
                  {manualTo.map(email => <span key={email} className="inline-flex items-center gap-1 bg-[#e8f1ff] text-[#004080] px-2 py-0.5 rounded-full text-xs">{email}<button onClick={()=>setManualTo(p => p.filter(x => x !== email))}><X size={12}/></button></span>)}
                  <input value={q} onChange={e=>{const v=e.target.value; if (v.includes(',') || v.includes(';')) { const parts=v.split(/[,;]+/).map(s=>s.trim()).filter(Boolean); const emails=parts.filter(p=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p)); const rest=parts.filter(p=>!emails.includes(p)); if(emails.length) setManualTo(p=>Array.from(new Set([...p,...emails]))); setQ(rest.join(' ')); setShowRecipientPicker(true); } else { setQ(v); setShowRecipientPicker(true); } }} onKeyDown={e=>{ if(e.key==='Enter' || e.key==='Tab'){ const v=q.trim().replace(/[,;]+$/,''); if(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)){ e.preventDefault(); setManualTo(p=>Array.from(new Set([...p,v]))); setQ(''); } } if(e.key==='Backspace' && !q && manualTo.length && !selectedStudents.length){ setManualTo(p=>p.slice(0,-1)); } }} onFocus={()=>setShowRecipientPicker(true)} placeholder={(selectedStudents.length||manualTo.length)?'Add recipient or email...':'Type email or search/select students'} className="flex-1 min-w-[160px] outline-none text-sm"/>
                </div><button onClick={()=>setShowRecipientPicker(v=>!v)} className="text-xs text-[#004080] hover:underline whitespace-nowrap">Select students</button><button onClick={()=>setShowCcBcc(!showCcBcc)} className="text-xs text-slate-500 hover:underline">Cc/Bcc</button></div>
                {showRecipientPicker && <div className="border-b border-slate-200 bg-white">
                  <div className="px-4 py-2 flex items-center justify-between bg-slate-50 text-xs"><span className="text-slate-500">{recipients.length} students</span><div className="flex gap-2"><button onClick={() => setSelectedIds(recipients.map(s=>s.id))} className="text-[#004080] hover:underline">Select all shown</button><button onClick={() => setSelectedIds([])} className="text-slate-500 hover:underline">Clear</button><button onClick={() => setShowRecipientPicker(false)} className="text-slate-500 hover:underline">Close</button></div></div>
                  <div className="max-h-44 overflow-y-auto">{recipients.map(s => { const sel = selectedIds.includes(s.id); return <button key={s.id} onClick={()=>toggle(s.id)} className={`w-full text-left px-4 py-2 hover:bg-slate-50 text-sm flex items-center gap-2 ${sel?'bg-[#004080]/5':''}`}><span className={`w-4 h-4 rounded border flex items-center justify-center ${sel?'bg-[#004080] border-[#004080] text-white':'border-slate-300'}`}>{sel && <CheckSquare size={12}/>}</span><span className="font-medium">{s.name}</span> <span className="text-slate-500 truncate">&lt;{s.email}&gt;</span></button>; })}{recipients.length===0 && <div className="px-4 py-3 text-sm text-slate-400">No students found.</div>}</div>
                </div>}
                {showCcBcc && <><div className="px-4 py-2 border-b border-slate-200"><input value={cc} onChange={e=>setCc(e.target.value)} placeholder="Cc" className="w-full text-sm outline-none"/></div><div className="px-4 py-2 border-b border-slate-200"><input value={bcc} onChange={e=>setBcc(e.target.value)} placeholder="Bcc" className="w-full text-sm outline-none"/></div></>}
                <div className="px-4 py-2 border-b border-slate-200"><input value={subject} onChange={e=>setSubject(e.target.value)} placeholder="Subject" className="w-full text-sm outline-none"/></div>
                <textarea value={body} onChange={e=>setBody(e.target.value)} className="w-full min-h-[220px] p-4 text-sm outline-none resize-none" placeholder="Message body" />
                {composeAttachments.length > 0 && <div className="px-4 py-2 flex flex-wrap gap-2 border-t border-slate-100">{composeAttachments.map((a, i) => <span key={i} className="inline-flex items-center gap-2 px-3 py-1.5 bg-slate-100 rounded-full text-xs text-slate-700"><Paperclip size={12}/>{a.filename}<button onClick={() => setComposeAttachments(p => p.filter((_,j)=>j!==i))} className="text-slate-400 hover:text-red-500"><X size={12}/></button></span>)}</div>}
                {showEmojiPicker && <div className="px-4 py-2 border-t border-slate-100 bg-slate-50 max-h-44 overflow-y-auto"><div className="flex flex-wrap gap-1">{['😀','😃','😄','😁','😆','😂','🤣','😊','🙂','😉','😍','🥰','😘','😎','🤔','😅','🙌','🙏','👍','👎','👏','🤝','💪','🎉','🎊','✅','❌','⭐','🔥','💡','❤️','💙','💚','💛','🖤','✨','📌','📎','📧','📞','💬','📁','📄','📝','🎓','🏫','💼','📊','📈','⚠️','ℹ️','🔔','🔒','🌍','⏰','📅','☕','🚀','💯','✔️','➕','➡️','⬅️','🔍'].map(e => <button key={e} onClick={() => { setBody(b => b + e); }} className="text-xl p-1 hover:bg-slate-200 rounded">{e}</button>)}</div><div className="text-[11px] text-slate-400 mt-1">Click to insert emoji</div></div>}
                <div className="px-4 py-3 flex items-center justify-between border-t border-slate-200 flex-wrap gap-2">
                  <div className="flex items-center gap-1 flex-wrap">
                    <button onClick={() => sendEmail()} disabled={sending} className="px-6 py-2 bg-[#0b57d0] text-white rounded-full text-sm font-medium hover:bg-[#0842a0] disabled:opacity-50">{sending?'Sending...':'Send'}</button>
                    <button onClick={() => setSysDialog({ open:true, title:'Schedule send', message:'Enter date and time (YYYY-MM-DD HH:MM). Note: backend queue not configured; this saves a draft note.', input:true, value:new Date(Date.now()+3600000).toISOString().slice(0,16).replace('T',' '), confirmLabel:'Save schedule', onConfirm:(t)=>{ if(!t) return; const d=new Date(t); if(isNaN(d.getTime())){ setFeedback('Invalid date.'); return; } saveDraft(false); setFeedback(`Draft saved with schedule note: ${t}`); } })} className="p-2 text-slate-500 hover:bg-slate-100 rounded" title="Schedule send"><Clock size={18}/></button>
                    <label className="p-2 text-slate-500 hover:bg-slate-100 rounded cursor-pointer" title="Attach files"><Paperclip size={18}/><input type="file" multiple className="hidden" onChange={async (e) => { const files = Array.from(e.target.files || []); for (const f of files) { const r = new FileReader(); r.onload = () => { const base64 = String(r.result).split(',')[1] || ''; setComposeAttachments(p => [...p, { filename: f.name, contentBase64: base64, contentType: f.type || 'application/octet-stream' }]); }; r.readAsDataURL(f); } e.target.value=''; }} /></label>
                    <button onClick={() => setShowEmojiPicker(v => !v)} className="p-2 text-slate-500 hover:bg-slate-100 rounded" title="Insert emoji"><Smile size={18}/></button>
                    <button onClick={() => setBody(b => b + '\n• ')} className="p-2 text-slate-500 hover:bg-slate-100 rounded text-sm font-medium" title="Bullet list">•</button>
                    <button onClick={() => setBody(b => b + '\n1. ')} className="p-2 text-slate-500 hover:bg-slate-100 rounded text-sm font-medium" title="Numbered list">1.</button>
                    <button onClick={() => setBody(b => b + '**bold**')} className="p-2 text-slate-500 hover:bg-slate-100 rounded text-sm font-bold" title="Bold">B</button>
                    <button onClick={() => setBody(b => b + '_italic_')} className="p-2 text-slate-500 hover:bg-slate-100 rounded text-sm italic" title="Italic">I</button>
                    <button onClick={() => setSysDialog({ open:true, title:'Insert link', message:'Enter URL', input:true, value:'https://', confirmLabel:'Insert', onConfirm:(url)=>{ if(url) setBody(b => b + ` [link](${url}) `); } })} className="p-2 text-slate-500 hover:bg-slate-100 rounded text-sm underline" title="Insert link">Link</button>
                  </div>
                  <button onClick={discardDraft} className="p-2 text-slate-500 hover:bg-slate-100 rounded" title="Discard draft"><Trash2 size={18}/></button>
                </div>
              </div>}
            </div>
          , document.body)}
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[340px_1fr] gap-6">
          {(() => {
            const smsConfigured = !!(settings.smsGatewayUrl && settings.smsApiKey);
            const chatDateLabel = (d: string) => { const dt = new Date(d); const now = new Date(); const same = dt.toDateString() === now.toDateString(); const y = new Date(now); y.setDate(now.getDate()-1); if (same) return 'Today'; if (dt.toDateString() === y.toDateString()) return 'Yesterday'; return dt.toLocaleDateString([], { day:'numeric', month:'short', year:'numeric' }); };
            const openWhatsAppFor = (s: Student) => {
              const phone = (s.phone || '').replace(/\D/g, '');
              if (!phone) { setFeedback('This student has no phone number.'); return; }
              const intl = phone.startsWith('0') ? `233${phone.slice(1)}` : phone.startsWith('233') ? phone : phone;
              const text = `Subject: Pentecost University Scholarship\n\nDear ${s.firstName || s.name},\n\nThis message is regarding your scholarship at Pentecost University. Please contact the Scholarship Office for further details.\n\nRegards,\nScholarship Office`;
              window.open(`https://wa.me/${intl}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
            };
            return (<>
          <div className="bg-white/80 backdrop-blur-md border border-white/70 rounded-2xl shadow-sm overflow-hidden flex flex-col">
            <div className="px-4 py-3 bg-[#004080] text-white">
              <div className="flex items-center justify-between"><div><p className="font-semibold text-sm">SMS Messaging</p><p className="text-[11px] opacity-80">{smsConfigured ? 'SMS gateway configured' : 'Not configured — set up in Settings'}</p></div><div className={`w-2.5 h-2.5 rounded-full ${smsConfigured ? 'bg-emerald-400' : 'bg-amber-300'}`} title={smsConfigured ? 'Configured' : 'Not configured'} /></div>
            </div>
            <div className="p-3 border-b border-slate-200/70"><div className="relative"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search recipients..." className="w-full pl-9 pr-3 py-2.5 bg-slate-100 rounded-xl text-sm outline-none" /></div></div>
            <div className="flex-1 max-h-[520px] overflow-y-auto">{recipients.map((s) => {
              const active = activeChatId === s.id;
              const phone = (s.phone || '').replace(/\D/g, '');
              const last = [...logs, ...inbound].filter((m:any) => m.type==='SMS' && (m.recipients?.includes(s.id) || (phone && (m.from||'').replace(/\D/g,'').endsWith(phone.slice(-9))))).sort((a:any,b:any)=>new Date(b.at).getTime()-new Date(a.at).getTime())[0];
              const sel = selectedIds.includes(s.id);
              return (
              <div key={s.id} className={`px-4 py-3 flex items-center gap-3 cursor-pointer border-b border-slate-100 ${active ? 'bg-[#004080]/8' : 'hover:bg-slate-50'}`} onClick={() => setActiveChatId(s.id)}>
                <button onClick={(e)=>{e.stopPropagation(); toggle(s.id);}} className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 ${sel ? 'bg-[#004080] border-[#004080] text-white' : 'border-slate-300 text-transparent hover:border-slate-400'}`} title="Select for bulk send"><CheckSquare size={12}/></button>
                <div className="w-11 h-11 rounded-full flex items-center justify-center text-white text-sm font-semibold shrink-0 bg-[#004080]">{s.firstName?.[0]}{s.lastName?.[0]}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2"><p className="text-sm font-medium text-slate-900 truncate">{s.name}</p>{last && <span className="text-[11px] text-slate-400 shrink-0">{new Date(last.at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</span>}</div>
                  <p className="text-xs text-slate-500 truncate">{last ? (last.body || '').slice(0,40) : s.phone}</p>
                </div>
                <button onClick={(e)=>{e.stopPropagation(); openWhatsAppFor(s);}} className="p-2 rounded-full text-[#25D366] hover:bg-[#25D366]/10 shrink-0" title="Open in WhatsApp"><MessageSquare size={16}/></button>
              </div>
            ); })}
            {recipients.length===0 && <div className="p-6 text-center text-sm text-slate-400">No recipients found.</div>}
            </div>
            {selectedIds.length > 0 && <div className="px-4 py-2 text-xs border-t bg-blue-50 text-[#004080]">{selectedIds.length} selected for bulk SMS. Type a message and press send to message all selected.</div>}
          </div>

          <div className="bg-white/80 backdrop-blur-md border border-white/70 rounded-2xl shadow-sm overflow-hidden min-h-[560px] flex flex-col">
            <div className="px-5 py-3 border-b border-slate-200/70 flex items-center justify-between bg-gradient-to-r from-white to-slate-50">
              <div className="flex items-center gap-3">
                {activeStudent ? <>
                  <div className="w-10 h-10 rounded-full flex items-center justify-center text-white bg-[#004080]">{activeStudent.firstName?.[0]}{activeStudent.lastName?.[0]}</div>
                  <div><p className="font-semibold text-slate-900">{activeStudent.name}</p><p className="text-xs text-slate-500">{activeStudent.phone} • {activeStudent.programme}</p></div>
                </> : <p className="text-sm text-slate-500">Select a contact to start messaging</p>}
              </div>
              {activeStudent && <div className="flex items-center gap-2">
                <button onClick={() => openWhatsAppFor(activeStudent)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#25D366]/10 text-[#128C7E] text-xs font-medium hover:bg-[#25D366]/20"><MessageSquare size={14}/> Open WhatsApp</button>
              </div>}
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-2 bg-slate-50">
              {!activeStudent && <div className="h-full min-h-[320px] flex flex-col items-center justify-center text-slate-400 text-sm gap-2"><div className="w-16 h-16 rounded-full flex items-center justify-center bg-[#004080]/10 text-[#004080]"><Phone size={28}/></div><p>Select a student to view SMS conversation</p><p className="text-xs">Use the WhatsApp button to open WhatsApp with a scholarship message.</p></div>}
              {activeStudent && thread.length === 0 && <div className="h-full min-h-[220px] flex items-center justify-center"><div className="bg-white/80 text-slate-500 text-xs px-4 py-2 rounded-full shadow-sm">No SMS messages yet. Send the first SMS.</div></div>}
              {activeStudent && thread.map((m: any, idx: number) => {
                const inboundMsg = m._dir === 'inbound';
                const prev = thread[idx - 1];
                const showDate = !prev || new Date(prev.at).toDateString() !== new Date(m.at).toDateString();
                return (
                <div key={m.id}>
                  {showDate && <div className="flex justify-center my-3"><span className="px-3 py-1 bg-white/90 text-slate-500 text-[11px] rounded-full shadow-sm">{chatDateLabel(m.at)}</span></div>}
                  <div className={`flex ${inboundMsg ? 'justify-start' : 'justify-end'}`}>
                    <div className={`max-w-[78%] px-4 py-2 rounded-2xl shadow-sm text-sm ${inboundMsg ? 'bg-white text-slate-800 rounded-bl-md' : 'bg-[#004080] text-white rounded-br-md'}`}>
                      {inboundMsg && <p className="text-[11px] font-medium mb-0.5 text-[#004080]">{m.fromName || m.from}</p>}
                      <p className="whitespace-pre-wrap break-words">{m.body}</p>
                      <div className={`flex items-center justify-end gap-1 mt-1 text-[10px] ${inboundMsg ? 'text-slate-400' : 'text-blue-100'}`}>
                        <span>{new Date(m.at).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}</span>
                        {!inboundMsg && (m.status === 'Failed' ? <span className="text-red-300 font-medium">!</span> : <CheckCheck size={13} />)}
                      </div>
                    </div>
                  </div>
                </div>
              ); })}
              <div ref={chatEndRef} />
            </div>

            <div className="p-3 sm:p-4 border-t border-slate-200 bg-white">
              {showChatEmoji && <div className="mb-2 p-2 bg-slate-50 border border-slate-200 rounded-xl max-h-36 overflow-y-auto"><div className="flex flex-wrap gap-1">{['😀','😃','😄','😁','😂','🤣','😊','🙂','😉','😍','🥰','😎','🤔','😅','🙌','🙏','👍','👏','🤝','🎉','✅','⭐','🔥','💡','❤️','💙','✨','📌','📎','📧','📞','💬','🎓','🏫','📊','⚠️','ℹ️','🔔','📅','🚀','💯','✔️','➡️','☕'].map(e => <button key={e} onClick={() => setBody(b => b + e)} className="text-xl p-1 hover:bg-slate-200 rounded">{e}</button>)}</div></div>}
              <div className="flex items-end gap-2">
                <button onClick={() => setShowChatEmoji(v=>!v)} className="p-2.5 text-slate-500 hover:bg-slate-100 rounded-full shrink-0" title="Emoji"><Smile size={20}/></button>
                <textarea value={body} onChange={e=>setBody(e.target.value)} onKeyDown={e=>{ if(e.key==='Enter' && !e.shiftKey){ e.preventDefault(); if(!sending && (activeChatId || selectedIds.length)) sendChat(); } }} placeholder={activeStudent ? 'Type an SMS message...' : selectedIds.length ? `Message ${selectedIds.length} selected recipient(s)...` : 'Select a recipient...'} className="flex-1 px-4 py-3 bg-slate-100 rounded-2xl text-sm outline-none resize-none min-h-[46px] max-h-32" rows={1} />
                <button onClick={sendChat} disabled={sending || (!activeChatId && selectedIds.length===0) || !body.trim()} className="p-3 rounded-full text-white disabled:opacity-40 shrink-0 bg-[#004080] hover:bg-[#003366]" title="Send SMS"><Send size={18}/></button>
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400 px-1">
                <span>{smsConfigured ? 'SMS gateway configured' : 'Configure SMS gateway in Settings for real delivery'}</span>
                <span>Enter to send • Shift+Enter for new line</span>
              </div>
            </div>
          </div>
            </>);
          })()}
        </div>
      )}

      <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl shadow-sm overflow-hidden">
        <button onClick={() => setShowLog(v => !v)} className="w-full px-5 py-4 flex items-center justify-between hover:bg-slate-50/50">
          <div className="flex items-center gap-2"><Clock size={18} className="text-[#004080]"/><h2 className="font-semibold text-slate-900">Message Log</h2><span className="text-sm text-slate-500">({logs.length})</span></div>
          <span className="text-sm text-[#004080] font-medium">{showLog ? 'Hide' : 'View'}</span>
        </button>
        {showLog && <div className="overflow-x-auto border-t border-slate-200/70"><table className="w-full min-w-[760px] text-sm"><thead><tr className="bg-slate-50 text-slate-500 border-b border-slate-200"><th className="text-left px-5 py-3 text-xs uppercase">Type</th><th className="text-left px-5 py-3 text-xs uppercase">Direction</th><th className="text-left px-5 py-3 text-xs uppercase">Subject/Message</th><th className="text-left px-5 py-3 text-xs uppercase">Recipients</th><th className="text-left px-5 py-3 text-xs uppercase">Status</th><th className="text-left px-5 py-3 text-xs uppercase">Time</th></tr></thead><tbody className="divide-y divide-slate-100">
          {logs.map(m => <tr key={m.id} className="hover:bg-slate-50/60"><td className="px-5 py-3"><span className={`inline-flex px-2 py-1 rounded-full text-[11px] font-medium ${m.type==='Email'?'bg-blue-50 text-blue-700':m.type==='SMS'?'bg-violet-50 text-violet-700':'bg-green-50 text-green-700'}`}>{m.type}</span></td><td className="px-5 py-3 text-xs text-slate-500">{m.direction || 'outbound'}</td><td className="px-5 py-3"><div className="font-medium text-slate-800">{m.subject}</div><div className="text-xs text-slate-500 line-clamp-1">{m.body}</div></td><td className="px-5 py-3 text-slate-600">{(m.recipientNames||[]).join(', ')}</td><td className="px-5 py-3"><span className={`inline-flex px-2 py-1 rounded-full text-[11px] ${m.status==='Sent'||m.status==='Received'?'bg-emerald-50 text-emerald-700':'bg-amber-50 text-amber-700'}`}>{m.status}</span></td><td className="px-5 py-3 text-slate-500 whitespace-nowrap">{new Date(m.at).toLocaleString()}</td></tr>)}
          {logs.length===0 && <tr><td colSpan={6} className="px-5 py-10 text-center text-slate-400">No messages logged yet.</td></tr>}
        </tbody></table></div>}
      </div>

      {sysDialog?.open && (
        <div className="fixed inset-0 z-[100] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setSysDialog(null)}>
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6" onClick={e=>e.stopPropagation()}>
            <h3 className="text-lg font-semibold text-slate-900">{sysDialog.title}</h3>
            {sysDialog.message && <p className="text-sm text-slate-600 mt-2">{sysDialog.message}</p>}
            {sysDialog.input && <input autoFocus value={sysDialog.value || ''} onChange={e => setSysDialog(d => d ? { ...d, value: e.target.value } : d)} className="mt-4 w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-[#004080]/20" />}
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setSysDialog(null)} className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm">Cancel</button>
              <button onClick={() => { sysDialog.onConfirm?.(sysDialog.value); setSysDialog(null); }} className="px-4 py-2 rounded-lg bg-[#004080] text-white hover:bg-[#003366] text-sm">{sysDialog.confirmLabel || 'OK'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

