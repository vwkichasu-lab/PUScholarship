import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck, RefreshCw, Server, Database, Users, Activity as ActivityIcon,
  CheckCircle2, XCircle, AlertTriangle, AlertCircle, RotateCcw, Trash2,
  Cpu, HardDrive, Globe, Plug, KeyRound,
} from 'lucide-react';
import { apiJSON } from '../../lib/http';
import { useAuth } from '../../lib/auth';
import ConfirmDialog from '../../components/ConfirmDialog';
import type { SystemInfo, ActivityEntry } from '../../types';

const btnGhost = 'inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-100 border border-slate-200';
const btnPrimary = 'inline-flex items-center gap-2 px-4 py-2.5 bg-[#004080] text-white rounded-lg text-sm font-medium hover:bg-[#003366] disabled:opacity-50';
const btnDanger = 'inline-flex items-center gap-2 px-4 py-2.5 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700 disabled:opacity-50';

function Card({ icon: Icon, label, value, hint, tone = 'slate' }: { icon: any; label: string; value: string; hint?: string; tone?: 'slate' | 'green' | 'amber' | 'red' }) {
  const tones = {
    slate: 'bg-slate-50 text-slate-600',
    green: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
    red: 'bg-red-50 text-red-600',
  };
  return (
    <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl p-4 shadow-sm">
      <div className="flex items-center gap-2 text-slate-500 text-xs font-medium"><span className={`w-7 h-7 rounded-lg flex items-center justify-center ${tones[tone]}`}><Icon size={15} /></span>{label}</div>
      <p className="text-xl font-bold text-slate-900 mt-2 truncate" title={value}>{value}</p>
      {hint && <p className="text-[11px] text-slate-400 mt-0.5 truncate" title={hint}>{hint}</p>}
    </div>
  );
}

const fmtUptime = (s: number) => {
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
};

// What each missing integration means for the user.
const INTEGRATION_HINTS: Record<string, { label: string; fix: string }> = {
  smtp: { label: 'Email (SMTP)', fix: 'Set SMTP_HOST / SMTP_USER in Settings → needed for forgot-password emails.' },
  smtpUser: { label: 'SMTP account', fix: 'Set SMTP_USER so mail can be authenticated.' },
  sms: { label: 'SMS gateway', fix: 'Set the SMS gateway URL in Settings → needed to send SMS.' },
  smsKey: { label: 'SMS API key', fix: 'Add the SMS API key in Settings (Arkesel key pending approval).' },
  drive: { label: 'Google Drive', fix: 'Set GOOGLE_DRIVE_UPLOAD_URL to enable Drive uploads.' },
  imap: { label: 'Email inbox sync (IMAP)', fix: 'Not available on Vercel serverless — works only on a local/server deployment.' },
};

export default function AdminSystem() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [sys, setSys] = useState<SystemInfo | null>(null);
  const [errors, setErrors] = useState<ActivityEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmRemoveCode, setConfirmRemoveCode] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [s, a] = await Promise.all([
        apiJSON('/api/admin/system'),
        apiJSON('/api/admin/activity?level=error&limit=10'),
      ]);
      setSys(s.system);
      setErrors(a.activity || []);
    } catch (e: any) {
      setError(e.message || 'Failed to load system status.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const flash = (type: 'ok' | 'err', text: string) => {
    setMsg({ type, text });
    window.setTimeout(() => setMsg(null), 8000);
  };

  const resetUsers = async () => {
    setBusy(true);
    try {
      await apiJSON('/api/admin/system', { method: 'POST', body: JSON.stringify({ action: 'reset-users' }) });
      // Every session was invalidated by the reset — sign out and return to login.
      logout();
      navigate('/login', { replace: true });
    } catch (e: any) {
      flash('err', e.message || 'Failed to reset the user system.');
      setConfirmReset(false);
      setBusy(false);
    }
  };

  const clearActivity = async () => {
    setBusy(true);
    try {
      await apiJSON('/api/admin/system', { method: 'POST', body: JSON.stringify({ action: 'clear-activity' }) });
      setConfirmClear(false);
      flash('ok', 'Activity log cleared.');
      await load();
    } catch (e: any) {
      flash('err', e.message || 'Failed to clear the log.');
      setConfirmClear(false);
    } finally {
      setBusy(false);
    }
  };

  const saveUnlockCode = async () => {
    if (!/^\d{4}$/.test(codeInput)) { flash('err', 'The unlock code must be exactly 4 digits.'); return; }
    setBusy(true);
    try {
      await apiJSON('/api/admin/system', { method: 'POST', body: JSON.stringify({ action: 'unlock-code', code: codeInput }) });
      setCodeInput('');
      flash('ok', 'Unlock code saved. Locked-out users can now unlock with it and create a new password.');
      await load();
    } catch (e: any) {
      flash('err', e.message || 'Failed to save the unlock code.');
    } finally {
      setBusy(false);
    }
  };

  const removeUnlockCode = async () => {
    setBusy(true);
    try {
      await apiJSON('/api/admin/system', { method: 'POST', body: JSON.stringify({ action: 'unlock-code', code: '' }) });
      setConfirmRemoveCode(false);
      flash('ok', 'Unlock code removed.');
      await load();
    } catch (e: any) {
      flash('err', e.message || 'Failed to remove the unlock code.');
      setConfirmRemoveCode(false);
    } finally {
      setBusy(false);
    }
  };

  if (loading && !sys) {
    return <div className="text-sm text-slate-500 p-2">Loading system status...</div>;
  }

  const integrations = sys?.integrations || {};
  const missing = Object.entries(INTEGRATION_HINTS).filter(([k]) => integrations[k] === false);
  const configured = Object.entries(INTEGRATION_HINTS).filter(([k]) => integrations[k] === true);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-[#004080]">Super Administrator</p>
          <h1 className="text-3xl font-bold text-slate-900 mt-1">System Control</h1>
          <p className="text-slate-500 mt-1">Live diagnostics, integration status, troubleshooting and maintenance actions.</p>
        </div>
        <button onClick={load} className={btnGhost}><RefreshCw size={16} /> Refresh</button>
      </div>

      {error && <div className="flex items-center gap-2 p-3 rounded-lg text-sm bg-red-50 text-red-600"><AlertCircle size={16} /> {error}</div>}
      {msg && (
        <div className={`flex items-center gap-2 p-3 rounded-lg text-sm ${msg.type === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>
          {msg.type === 'ok' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />} {msg.text}
        </div>
      )}

      {sys && (
        <>
          {/* Runtime */}
          <div>
            <h2 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2"><Server size={15} className="text-[#004080]" /> Runtime</h2>
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
              <Card icon={Globe} label="Platform" value={sys.platform === 'vercel' ? 'Vercel' : 'Node'} hint={sys.region || 'local'} />
              <Card icon={Cpu} label="Node" value={sys.nodeVersion} />
              <Card icon={Server} label="Uptime" value={fmtUptime(sys.uptimeSec)} hint="resets on each deploy" />
              <Card icon={HardDrive} label="Memory" value={`${sys.memoryMB} MB`} hint="heap in use" />
              <Card icon={Database} label="Database" value={sys.database.configured ? 'Connected' : 'Not set'} hint={`${sys.database.driver} · ${sys.database.table}`} tone={sys.database.configured ? 'green' : 'red'} />
              <Card icon={ActivityIcon} label="Events" value={String(sys.activity.total)} hint={`${sys.activity.errors} error(s), ${sys.activity.warnings} warning(s)`} tone={sys.activity.errors ? 'red' : 'green'} />
            </div>
          </div>

          {/* Users */}
          <div>
            <h2 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2"><Users size={15} className="text-[#004080]" /> Accounts</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Card icon={Users} label="Total users" value={String(sys.users.total)} hint={`${sys.users.active} active`} />
              <Card icon={ShieldCheck} label="Super admins" value={String(sys.users.superAdmins)} tone="amber" />
              <Card icon={AlertTriangle} label="Password change pending" value={String(sys.users.pendingPasswordChange)} tone={sys.users.pendingPasswordChange ? 'amber' : 'green'} />
              <Card icon={ActivityIcon} label="Log capacity" value={`${sys.activity.total}/${sys.activity.cap}`} />
            </div>
          </div>

          {/* Table record counts */}
          <div>
            <h2 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2"><Database size={15} className="text-[#004080]" /> Stored records</h2>
            <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl p-4 shadow-sm flex flex-wrap gap-2">
              {Object.entries(sys.tableCounts).map(([k, v]) => (
                <span key={k} className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium border ${v > 0 ? 'bg-[#004080]/5 border-[#004080]/20 text-[#004080]' : 'bg-slate-50 border-slate-200 text-slate-500'}`}>
                  {k} <span className={`font-bold ${v > 0 ? 'text-[#004080]' : 'text-slate-400'}`}>{v < 0 ? '—' : v}</span>
                </span>
              ))}
            </div>
          </div>

          {/* Integrations / troubleshooting */}
          <div>
            <h2 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2"><Plug size={15} className="text-[#004080]" /> Integrations & troubleshooting</h2>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl p-5 shadow-sm">
                <h3 className="text-sm font-semibold text-slate-800 mb-3">Configured</h3>
                {configured.length === 0 ? (
                  <p className="text-sm text-slate-400">Nothing configured yet.</p>
                ) : (
                  <ul className="space-y-2">
                    {configured.map(([k]) => (
                      <li key={k} className="flex items-start gap-2 text-sm text-slate-600">
                        <CheckCircle2 size={15} className="text-emerald-500 mt-0.5 shrink-0" />
                        {INTEGRATION_HINTS[k]?.label || k}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl p-5 shadow-sm">
                <h3 className="text-sm font-semibold text-slate-800 mb-3">Needs attention</h3>
                {missing.length === 0 ? (
                  <p className="text-sm text-emerald-600 flex items-center gap-2"><CheckCircle2 size={15} /> Everything is configured.</p>
                ) : (
                  <ul className="space-y-2.5">
                    {missing.map(([k, v]) => (
                      <li key={k} className="flex items-start gap-2 text-sm">
                        <XCircle size={15} className="text-amber-500 mt-0.5 shrink-0" />
                        <span>
                          <span className="font-medium text-slate-700">{v.label}</span>
                          <span className="block text-xs text-slate-500 mt-0.5">{v.fix}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>

          {/* Recent errors */}
          <div>
            <h2 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2"><AlertTriangle size={15} className="text-red-500" /> Recent errors</h2>
            <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl p-5 shadow-sm">
              {errors.length === 0 ? (
                <p className="text-sm text-emerald-600 flex items-center gap-2"><CheckCircle2 size={15} /> No errors recorded.</p>
              ) : (
                <ul className="space-y-2">
                  {errors.map((e) => (
                    <li key={e.id} className="text-sm border-l-2 border-red-300 pl-3">
                      <p className="text-slate-800">{e.detail}</p>
                      <p className="text-xs text-slate-400 mt-0.5">{new Date(e.at).toLocaleString()} · {e.actor} · {e.action}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Login unlock code */}
          <div>
            <h2 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2"><KeyRound size={15} className="text-[#004080]" /> Login unlock code</h2>
            <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl p-5 shadow-sm flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-xl">
                <h3 className="text-sm font-semibold text-slate-800">4-digit unlock code</h3>
                <p className="text-xs text-slate-500 mt-1">
                  When someone is locked out after 3 wrong passwords, they can enter this code on the sign-in page to unlock
                  and create a new password — the fallback for when you are not available to reset it for them.
                  The code is stored securely and never displayed again.
                </p>
                <p className="text-xs mt-2 flex items-center gap-1.5">
                  {sys.unlockCodeSet ? (
                    <span className="text-emerald-600 flex items-center gap-1"><CheckCircle2 size={13} /> Code is set</span>
                  ) : (
                    <span className="text-amber-600 flex items-center gap-1"><AlertTriangle size={13} /> No code set yet</span>
                  )}
                </p>
              </div>
              <div className="flex items-end gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">4-digit code</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="••••"
                    className="w-28 px-3 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#004080] focus:border-[#004080] outline-none transition text-center tracking-widest font-semibold"
                  />
                </div>
                <button onClick={saveUnlockCode} disabled={busy || codeInput.length !== 4} className={btnPrimary}><KeyRound size={16} /> Save</button>
                {sys.unlockCodeSet && (
                  <button onClick={() => setConfirmRemoveCode(true)} disabled={busy} className={btnGhost}>Remove</button>
                )}
              </div>
            </div>
          </div>

          {/* Maintenance */}
          <div>
            <h2 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2"><RotateCcw size={15} className="text-[#004080]" /> Maintenance</h2>
            <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-xl">
                  <h3 className="text-sm font-semibold text-slate-800">Reset the user system</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Restores the default accounts, removes every other user and signs everyone out. Student, scheme and award
                    records are <span className="font-medium text-slate-700">not</span> affected.
                  </p>
                </div>
                <button onClick={() => setConfirmReset(true)} className={btnDanger}><RotateCcw size={16} /> Reset user system</button>
              </div>
              <div className="border-t border-slate-100 pt-4 flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-xl">
                  <h3 className="text-sm font-semibold text-slate-800">Clear the activity log</h3>
                  <p className="text-xs text-slate-500 mt-1">Removes all {sys.activity.total} recorded events including errors.</p>
                </div>
                <button onClick={() => setConfirmClear(true)} className={btnGhost}><Trash2 size={16} /> Clear log</button>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-slate-400">
            Snapshot taken {new Date(sys.now).toLocaleString()} · {sys.rateLimit}
          </p>
        </>
      )}

      <ConfirmDialog
        open={confirmReset}
        title="Reset the user system"
        message="This restores the default accounts, deletes every other user and invalidates all active sessions — including yours. Scholarships, students and awards are untouched. Continue?"
        confirmLabel="Reset users"
        danger
        onConfirm={resetUsers}
        onCancel={() => setConfirmReset(false)}
      />
      <ConfirmDialog
        open={confirmClear}
        title="Clear activity log"
        message="Remove every recorded event, including errors? This cannot be undone."
        confirmLabel="Clear log"
        danger
        onConfirm={clearActivity}
        onCancel={() => setConfirmClear(false)}
      />
      <ConfirmDialog
        open={confirmRemoveCode}
        title="Remove unlock code"
        message="Locked-out users will no longer be able to unlock and create a new password on their own. You can set a new code at any time. Remove it?"
        confirmLabel="Remove code"
        danger
        onConfirm={removeUnlockCode}
        onCancel={() => setConfirmRemoveCode(false)}
      />
      {busy && <div className="fixed inset-0 z-[70] bg-slate-900/20" />}
    </div>
  );
}
