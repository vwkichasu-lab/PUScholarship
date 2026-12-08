import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity, RefreshCw, Search, Trash2, AlertCircle, Info, AlertTriangle,
  XCircle, CheckCircle2, Filter,
} from 'lucide-react';
import { apiJSON } from '../../lib/http';
import ConfirmDialog from '../../components/ConfirmDialog';
import type { ActivityEntry } from '../../types';

const btnGhost = 'inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-100 border border-slate-200';

const LEVEL_STYLE: Record<string, { chip: string; dot: string }> = {
  info: { chip: 'bg-slate-100 text-slate-600 border-slate-200', dot: 'bg-slate-400' },
  warn: { chip: 'bg-amber-50 text-amber-700 border-amber-200', dot: 'bg-amber-500' },
  error: { chip: 'bg-red-50 text-red-600 border-red-200', dot: 'bg-red-500' },
};

// Human labels for the raw action codes recorded by the server.
// Exported so the dashboard can reuse them.
export const ACTION_LABEL: Record<string, string> = {
  'login.success': 'Signed in',
  'login.failed': 'Failed sign-in',
  'login.blocked': 'Sign-in blocked (rate limit)',
  'login.locked': 'Sign-in locked (3 failed attempts)',
  'login.unlocked': 'Sign-in unlocked (developer code)',
  'login.unlock_failed': 'Unlock code failed',
  'unlock.code_set': 'Unlock code set',
  'unlock.code_removed': 'Unlock code removed',
  'password.reset_via_unlock': 'Password reset via unlock code',
  logout: 'Signed out',
  'password.changed': 'Password changed',
  'password.change_failed': 'Password change failed',
  'password.reset_by_admin': 'Password reset by administrator',
  'password.reset_code_sent': 'Reset code emailed',
  'password.reset_completed': 'Password reset completed',
  'password.reset_rejected': 'Reset code rejected',
  'password.forgot': 'Forgot-password request',
  'user.created': 'User created',
  'user.updated': 'User updated',
  'user.deleted': 'User deleted',
  'admin.denied': 'Access denied',
  'system.reset_users': 'User system reset',
  'activity.cleared': 'Activity log cleared',
  'data.write': 'Data saved',
  'data.create': 'Record added',
  'data.delete': 'Record deleted',
  'message.received': 'Message received',
  'email.sent': 'Email sent',
  'sms.sent': 'SMS sent',
  'sms.failed': 'SMS failed',
  'drive.uploaded': 'File uploaded to Drive',
  'drive.failed': 'Drive upload failed',
  error: 'Server error',
};

function LevelIcon({ level }: { level: ActivityEntry['level'] }) {
  if (level === 'error') return <XCircle size={14} className="text-red-500" />;
  if (level === 'warn') return <AlertTriangle size={14} className="text-amber-500" />;
  return <Info size={14} className="text-slate-400" />;
}

export default function AdminActivity() {
  const [items, setItems] = useState<ActivityEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [level, setLevel] = useState('');
  const [q, setQ] = useState('');
  const [auto, setAuto] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false);
  const qRef = useRef(q);
  qRef.current = q;

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (level) params.set('level', level);
      if (qRef.current.trim()) params.set('q', qRef.current.trim());
      params.set('limit', '300');
      const d = await apiJSON(`/api/admin/activity?${params.toString()}`);
      setItems(d.activity || []);
      setTotal(d.total || 0);
    } catch (e: any) {
      setError(e.message || 'Failed to load activity.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [level]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!auto) return;
    const t = window.setInterval(() => { load(true); }, 10000);
    return () => window.clearInterval(t);
  }, [auto, load]);

  const doClear = async () => {
    setBusy(true);
    try {
      await apiJSON('/api/admin/activity', { method: 'DELETE' });
      await load();
      setConfirmClear(false);
    } catch (e: any) {
      setError(e.message || 'Failed to clear the log.');
      setConfirmClear(false);
    } finally {
      setBusy(false);
    }
  };

  const counts = {
    error: items.filter((i) => i.level === 'error').length,
    warn: items.filter((i) => i.level === 'warn').length,
  };

  const chips = [
    { key: '', label: 'All', n: items.length },
    { key: 'error', label: 'Errors', n: counts.error },
    { key: 'warn', label: 'Warnings', n: counts.warn },
    { key: 'info', label: 'Info', n: items.length - counts.error - counts.warn },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-[#004080]">Super Administrator</p>
          <h1 className="text-3xl font-bold text-slate-900 mt-1">Activity Log</h1>
          <p className="text-slate-500 mt-1">Everything that happens in the background — sign-ins, changes, data writes and errors.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setAuto((v) => !v)} className={`${btnGhost} ${auto ? 'border-emerald-300 text-emerald-700 bg-emerald-50' : ''}`} title="Refresh every 10 seconds">
            <RefreshCw size={16} className={auto ? 'animate-spin' : ''} /> Auto {auto ? 'on' : 'off'}
          </button>
          <button onClick={() => load()} className={btnGhost}><RefreshCw size={16} /> Refresh</button>
          <button onClick={() => setConfirmClear(true)} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-red-600 hover:bg-red-50 border border-red-200">
            <Trash2 size={16} /> Clear log
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3 rounded-lg text-sm bg-red-50 text-red-600"><AlertCircle size={16} /> {error}</div>
      )}

      <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 mr-1"><Filter size={13} /> Level</span>
            {chips.map((c) => (
              <button
                key={c.key}
                onClick={() => setLevel(c.key)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${level === c.key ? 'bg-[#004080] text-white border-[#004080]' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
              >
                {c.label} <span className="opacity-70">{c.n}</span>
              </button>
            ))}
          </div>
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') load(); }}
              placeholder="Search actor, action, detail..."
              className="pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-[#004080] w-64"
            />
          </div>
        </div>

        {loading ? (
          <p className="p-6 text-sm text-slate-500">Loading activity...</p>
        ) : items.length === 0 ? (
          <div className="p-10 text-center">
            <Activity size={28} className="mx-auto text-slate-300" />
            <p className="text-sm text-slate-500 mt-3">No activity matches these filters.</p>
            <p className="text-xs text-slate-400 mt-1">The log keeps the most recent 500 events.</p>
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[62vh] overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-white">
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                  <th className="px-5 py-3 w-44">When</th>
                  <th className="px-5 py-3 w-24">Level</th>
                  <th className="px-5 py-3 w-32">Who</th>
                  <th className="px-5 py-3 w-56">Event</th>
                  <th className="px-5 py-3">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {items.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70 align-top">
                    <td className="px-5 py-3 text-xs text-slate-500 whitespace-nowrap">
                      {new Date(a.at).toLocaleString()}
                      {a.ip && <span className="block text-[10px] text-slate-300 mt-0.5">{a.ip}</span>}
                    </td>
                    <td className="px-5 py-3">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${LEVEL_STYLE[a.level]?.chip || LEVEL_STYLE.info.chip}`}>
                        <LevelIcon level={a.level} /> {a.level}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-slate-700 text-xs font-medium">{a.actor}</td>
                    <td className="px-5 py-3">
                      <span className="text-slate-800 text-xs font-medium">{ACTION_LABEL[a.action] || a.action}</span>
                      {a.target && <span className="block text-[11px] text-slate-400 mt-0.5 truncate">{a.target}</span>}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">{a.detail || <span className="text-slate-300">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-400">
          <span>Showing {items.length} of {total} event{total === 1 ? '' : 's'}</span>
          <span className="inline-flex items-center gap-1.5"><CheckCircle2 size={13} /> Newest first · capped at 500</span>
        </div>
      </div>

      <ConfirmDialog
        open={confirmClear}
        title="Clear activity log"
        message="Remove every recorded event? This cannot be undone and you will lose the audit trail."
        confirmLabel="Clear log"
        danger
        onConfirm={doClear}
        onCancel={() => setConfirmClear(false)}
      />
      {busy && <div className="fixed inset-0 z-[70] bg-slate-900/20" />}
    </div>
  );
}
