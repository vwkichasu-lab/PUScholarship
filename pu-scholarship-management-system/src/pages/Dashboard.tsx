import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users, Award, Clock, CheckCircle2, TrendingUp, ArrowRight, Mail,
  UserCog, Activity as ActivityIcon, ShieldCheck, Settings as SettingsIcon,
  Database, Plug, Server, FileText,
} from 'lucide-react';
import { store } from '../lib/store';
import { useAuth, isSuperAdmin } from '../lib/auth';
import { apiJSON } from '../lib/http';
import { ACTION_LABEL } from './admin/Activity';
import type { SystemInfo, ActivityEntry } from '../types';

type Tone = 'navy' | 'gold' | 'green' | 'amber' | 'red' | 'slate';

const TONES: Record<Tone, string> = {
  navy: 'bg-[#004080]/10 text-[#004080]',
  gold: 'bg-[#E0A000]/10 text-[#E0A000]',
  green: 'bg-emerald-50 text-emerald-600',
  amber: 'bg-amber-50 text-amber-600',
  red: 'bg-red-50 text-red-600',
  slate: 'bg-slate-100 text-slate-600',
};

const DOT: Record<string, string> = { info: 'bg-slate-400', warn: 'bg-amber-500', error: 'bg-red-500' };

/** One KPI tile. Clickable only when it has somewhere to go. */
function Kpi({ icon: Icon, label, value, hint, tone = 'navy', onClick }: {
  icon: any; label: string; value: string | number; hint?: string; tone?: Tone; onClick?: () => void;
}) {
  const base = 'text-left bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl p-4 shadow-sm';
  const cls = onClick ? `${base} transition-all hover:shadow-lg hover:-translate-y-0.5 hover:bg-white/90` : base;
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <div className={`${TONES[tone]} w-10 h-10 rounded-xl flex items-center justify-center shrink-0`}><Icon size={20} /></div>
        <span className="text-2xl font-bold text-slate-900 truncate">{value}</span>
      </div>
      <p className="text-sm text-slate-500 mt-3">{label}</p>
      {hint && <p className="text-[11px] text-slate-400 mt-1 truncate">{hint}</p>}
    </>
  );
  return onClick
    ? <button onClick={onClick} className={cls}>{body}</button>
    : <div className={cls}>{body}</div>;
}

/** A big "go somewhere" button used for quick actions. */
function ActionTile({ icon: Icon, title, desc, to, tone = 'navy' }: {
  icon: any; title: string; desc: string; to: string; tone?: Tone;
}) {
  const navigate = useNavigate();
  return (
    <button
      onClick={() => navigate(to)}
      className="w-full text-left bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl p-4 shadow-sm transition-all hover:shadow-lg hover:-translate-y-0.5 hover:bg-white/90 group"
    >
      <div className="flex items-start gap-3">
        <div className={`${TONES[tone]} w-10 h-10 rounded-xl flex items-center justify-center shrink-0`}><Icon size={19} /></div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900 flex items-center gap-1">
            {title} <ArrowRight size={13} className="text-slate-300 group-hover:text-[#004080] transition-colors" />
          </p>
          <p className="text-xs text-slate-500 mt-0.5 leading-snug">{desc}</p>
        </div>
      </div>
    </button>
  );
}

function Panel({ icon: Icon, title, action, children }: { icon: any; title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl shadow-sm overflow-hidden flex flex-col">
      <div className="px-5 py-4 border-b border-slate-200/70 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2"><Icon size={18} className="text-[#004080]" /><h2 className="font-semibold text-slate-900">{title}</h2></div>
        {action}
      </div>
      <div className="flex-1">{children}</div>
    </div>
  );
}

const timeAgo = (iso: string) => {
  const diff = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diff) || diff < 0) return '';
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
};

export default function Dashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  // The system administrator sees the whole system; administrators run the scheme.
  const isSA = isSuperAdmin(user);

  const students = store.getStudents();
  const schemes = store.getSchemes();
  const awards = store.getAwards();
  const messages = store.getMessages();

  const [sys, setSys] = useState<SystemInfo | null>(null);
  const [acts, setActs] = useState<ActivityEntry[]>([]);

  useEffect(() => {
    if (!isSA) return;
    let alive = true;
    (async () => {
      try {
        const [s, a] = await Promise.all([
          apiJSON('/api/admin/system'),
          apiJSON('/api/admin/activity?limit=5'),
        ]);
        if (!alive) return;
        setSys(s.system || null);
        setActs(a.activity || []);
      } catch {
        // Console data unavailable — cards stay on their placeholders.
      }
    })();
    return () => { alive = false; };
  }, [isSA]);

  const stats = useMemo(() => {
    const current = students.filter((s) => s.status === 'Current').length;
    const past = students.filter((s) => s.status === 'Past').length;
    const graduated = students.filter((s) => s.status === 'Graduated').length;
    const activeAwards = awards.filter((a) => a.status === 'Active/Current').length;
    const pending = awards.filter((a) => a.status === 'Renewal/Continued').length;
    const awarded = awards.reduce((sum, a) => sum + a.amount, 0);
    const disbursed = awards.reduce((sum, a) => sum + a.disbursed, 0);
    return { total: students.length, current, past, graduated, activeAwards, pending, awarded, disbursed };
  }, [students, awards]);

  const records = sys ? Object.values(sys.tableCounts).reduce((s, n) => s + (n > 0 ? n : 0), 0) : null;
  const integrations = sys ? Object.values(sys.integrations) : [];
  const intOk = integrations.filter(Boolean).length;

  const cards = [
    { label: 'Total Beneficiaries', value: stats.total, icon: Users, color: 'text-[#004080]', bg: 'bg-[#004080]/10', to: '/students' },
    { label: 'Current Beneficiaries', value: stats.current, icon: CheckCircle2, color: 'text-emerald-600', bg: 'bg-emerald-50', to: '/students' },
    { label: 'Active Awards', value: stats.activeAwards, icon: Award, color: 'text-[#E0A000]', bg: 'bg-[#E0A000]/10', to: '/awards' },
    { label: 'Renewal Pending', value: stats.pending, icon: Clock, color: 'text-amber-600', bg: 'bg-amber-50', to: '/awards' },
  ];

  const recentStudents = [...students].slice(-5).reverse();
  const recentAwards = [...awards].slice(-5).reverse().map((a) => ({
    ...a,
    student: students.find((s) => s.id === a.studentId)?.name || 'Unknown',
    scheme: schemes.find((s) => s.id === a.schemeId)?.name || 'Unknown',
  }));

  return (
    <div className="space-y-6">
      {/* ---------- header ---------- */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-[#004080]">{isSA ? 'Super Administrator' : 'Pentecost University • PUSMS'}</p>
          <h1 className="text-3xl font-bold text-slate-900 mt-1">{isSA ? 'System Overview' : 'Scholarship Management Dashboard'}</h1>
          <p className="text-slate-500 mt-1">
            {isSA
              ? 'Everything happening across PUSMS — accounts, activity, storage and integrations.'
              : 'Track beneficiaries, awards, renewals, and communications in one place.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isSA ? (
            <>
              <button onClick={() => navigate('/admin/users')} className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#004080] text-white rounded-xl text-sm font-medium hover:bg-[#003366] shadow-sm transition-all">
                <UserCog size={16} /> User Management
              </button>
              <button onClick={() => navigate('/admin/activity')} className="inline-flex items-center gap-2 px-4 py-2.5 bg-white/80 backdrop-blur border border-slate-200 text-slate-700 rounded-xl text-sm font-medium hover:bg-white transition-all">
                <ActivityIcon size={16} /> Activity Log
              </button>
              <button onClick={() => navigate('/admin/system')} className="inline-flex items-center gap-2 px-4 py-2.5 bg-white/80 backdrop-blur border border-slate-200 text-slate-700 rounded-xl text-sm font-medium hover:bg-white transition-all">
                <ShieldCheck size={16} /> System Control
              </button>
            </>
          ) : (
            <>
              <button onClick={() => navigate('/students')} className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#004080] text-white rounded-xl text-sm font-medium hover:bg-[#003366] shadow-sm transition-all">
                <Users size={16} /> Manage Students
              </button>
              <button onClick={() => navigate('/communication')} className="inline-flex items-center gap-2 px-4 py-2.5 bg-white/80 backdrop-blur border border-slate-200 text-slate-700 rounded-xl text-sm font-medium hover:bg-white transition-all">
                <Mail size={16} /> Communication
              </button>
            </>
          )}
        </div>
      </div>

      {/* ---------- system cards (super administrator) ---------- */}
      {isSA && (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          <Kpi icon={Users} label="Accounts" value={sys ? sys.users.total : '—'} hint={sys ? `${sys.users.active} active` : 'loading...'} tone="navy" onClick={() => navigate('/admin/users')} />
          <Kpi icon={ShieldCheck} label="Super Admins" value={sys ? sys.users.superAdmins : '—'} hint="full system control" tone="gold" onClick={() => navigate('/admin/users')} />
          <Kpi
            icon={ActivityIcon}
            label="Audit Events"
            value={sys ? sys.activity.total : '—'}
            hint={sys ? `${sys.activity.errors} error(s) · ${sys.activity.warnings} warning(s)` : 'loading...'}
            tone={sys && sys.activity.errors ? 'red' : 'slate'}
            onClick={() => navigate('/admin/activity')}
          />
          <Kpi icon={Database} label="Database" value={sys ? (sys.database.configured ? 'Connected' : 'Not set') : '—'} hint={sys ? `${sys.database.driver} · ${sys.database.table}` : 'loading...'} tone={sys ? (sys.database.configured ? 'green' : 'red') : 'slate'} onClick={() => navigate('/admin/system')} />
          <Kpi icon={Server} label="Records Stored" value={records ?? '—'} hint="across every table" tone="slate" onClick={() => navigate('/admin/system')} />
          <Kpi icon={Plug} label="Integrations" value={sys ? `${intOk}/${integrations.length}` : '—'} hint="email · sms · drive" tone={sys && intOk === integrations.length ? 'green' : 'amber'} onClick={() => navigate('/admin/system')} />
        </div>
      )}

      {/* ---------- scholarship cards ---------- */}
      {isSA ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Kpi icon={Users} label="Beneficiaries" value={stats.total} hint={`${stats.current} current · ${stats.graduated} graduated`} tone="navy" />
          <Kpi icon={Award} label="Active Awards" value={stats.activeAwards} hint={`${stats.pending} awaiting renewal`} tone="gold" />
          <Kpi icon={TrendingUp} label="Amount Awarded" value={`GHS ${stats.awarded.toLocaleString()}`} hint={`GHS ${stats.disbursed.toLocaleString()} disbursed`} tone="green" />
          <Kpi icon={FileText} label="Letters Generated" value={store.getLetters().length} hint={`${messages.length} message(s) logged`} tone="slate" />
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {cards.map((c) => (
            <Kpi key={c.label} icon={c.icon} label={c.label} value={c.value} tone="navy" onClick={() => navigate(c.to)} />
          ))}
        </div>
      )}

      {/* ---------- secondary stats ---------- */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl p-5 shadow-sm">
          <p className="text-sm text-slate-500">Past Beneficiaries</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.past}</p>
        </div>
        <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl p-5 shadow-sm">
          <p className="text-sm text-slate-500">Graduated Beneficiaries</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.graduated}</p>
        </div>
        <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl p-5 shadow-sm">
          <p className="text-sm text-slate-500">Amount Awarded / Disbursed</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">GHS {stats.awarded.toLocaleString()}</p>
          <p className="text-xs text-slate-500 mt-1">Disbursed: GHS {stats.disbursed.toLocaleString()}</p>
        </div>
      </div>

      {/* ---------- lower panels ---------- */}
      {isSA ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <Panel icon={ActivityIcon} title="Recent Activity" action={
            <button onClick={() => navigate('/admin/activity')} className="text-xs text-[#004080] hover:underline flex items-center gap-1">View all <ArrowRight size={12} /></button>
          }>
            {acts.length === 0 ? (
              <p className="p-5 text-sm text-slate-400">No activity recorded yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {acts.map((a) => (
                  <li key={a.id} className="px-5 py-3 flex items-start gap-3">
                    <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${DOT[a.level] || DOT.info}`} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-slate-800 truncate">
                        <span className="font-medium">{ACTION_LABEL[a.action] || a.action}</span>
                        {a.target && <span className="text-slate-400"> · {a.target}</span>}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">{a.actor} · {timeAgo(a.at)}</p>
                    </div>
                    {a.level !== 'info' && (
                      <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${a.level === 'error' ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-600'}`}>{a.level}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel icon={SettingsIcon} title="Quick Actions">
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <ActionTile icon={UserCog} title="User Management" desc="Add, edit, disable or remove accounts" to="/admin/users" tone="navy" />
              <ActionTile icon={ActivityIcon} title="Activity Log" desc="Sign-ins, changes, writes and errors" to="/admin/activity" tone="gold" />
              <ActionTile icon={ShieldCheck} title="System Control" desc="Diagnostics, integrations, maintenance" to="/admin/system" tone="green" />
              <ActionTile icon={SettingsIcon} title="Settings" desc="Academic year, integrations, system data" to="/settings" tone="slate" />
            </div>
          </Panel>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <Panel icon={Users} title="Recent Beneficiaries" action={
            <button onClick={() => navigate('/students')} className="text-xs text-[#004080] hover:underline flex items-center gap-1">View all <ArrowRight size={12} /></button>
          }>
            <div className="divide-y divide-slate-100">
              {recentStudents.map((s) => (
                <div key={s.id} className="px-5 py-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{s.name}</p>
                    <p className="text-xs text-slate-500">{s.studentId} • {s.programme}</p>
                  </div>
                  <span className={`text-[11px] px-2 py-0.5 rounded-full shrink-0 ${s.status === 'Current' ? 'bg-emerald-50 text-emerald-700' : s.status === 'Graduated' ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-600'}`}>{s.status}</span>
                </div>
              ))}
              {recentStudents.length === 0 && <p className="p-5 text-sm text-slate-400">No beneficiaries yet.</p>}
            </div>
          </Panel>

          <Panel icon={Award} title="Recent Awards" action={
            <button onClick={() => navigate('/awards')} className="text-xs text-[#004080] hover:underline flex items-center gap-1">View all <ArrowRight size={12} /></button>
          }>
            <div className="divide-y divide-slate-100">
              {recentAwards.map((a) => (
                <div key={a.id} className="px-5 py-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{a.student}</p>
                    <p className="text-xs text-slate-500">{a.scheme} • {a.academicYear}</p>
                  </div>
                  <span className={`text-[11px] px-2 py-0.5 rounded-full shrink-0 ${a.status === 'Active/Current' ? 'bg-emerald-50 text-emerald-700' : a.status === 'Renewal/Continued' ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>{a.status}</span>
                </div>
              ))}
              {recentAwards.length === 0 && <p className="p-5 text-sm text-slate-400">No awards yet.</p>}
            </div>
          </Panel>
        </div>
      )}

      {/* ---------- footer strip ---------- */}
      {isSA ? (
        <div className="bg-[#002855]/90 text-white rounded-2xl p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4 shadow-lg">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#E0A000]/20 text-[#E0A000] flex items-center justify-center"><Server size={22} /></div>
            <div>
              <p className="font-semibold">System status</p>
              <p className="text-sm text-blue-100/80">
                {sys
                  ? `${sys.platform === 'vercel' ? 'Vercel' : 'Node'} · ${sys.region || 'local'} · uptime ${Math.floor(sys.uptimeSec / 60)}m · ${sys.memoryMB} MB heap · node ${sys.nodeVersion}`
                  : 'Loading diagnostics...'}
              </p>
            </div>
          </div>
          <button onClick={() => navigate('/admin/system')} className="px-4 py-2.5 bg-[#E0A000] text-[#002855] rounded-xl text-sm font-semibold hover:bg-[#d39500]">Open System Control</button>
        </div>
      ) : (
        <div className="bg-[#002855]/90 text-white rounded-2xl p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4 shadow-lg">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#E0A000]/20 text-[#E0A000] flex items-center justify-center"><TrendingUp size={22} /></div>
            <div>
              <p className="font-semibold">Scholarship operations at a glance</p>
              <p className="text-sm text-blue-100/80">Monitor beneficiaries, track awards, record communication, and generate reports.</p>
            </div>
          </div>
          <button onClick={() => navigate('/reports')} className="px-4 py-2.5 bg-[#E0A000] text-[#002855] rounded-xl text-sm font-semibold hover:bg-[#d39500]">View Reports</button>
        </div>
      )}
    </div>
  );
}
