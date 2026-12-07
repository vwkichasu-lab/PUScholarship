import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, GraduationCap, Award, Clock, CheckCircle2, TrendingUp, ArrowRight, Mail } from 'lucide-react';
import { store } from '../lib/store';
import { useAuth, isSuperAdmin } from '../lib/auth';

export default function Dashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  // The system administrator has no workspace to open: show the figures, not the doors.
  const canOpenWorkspace = !isSuperAdmin(user);
  const students = store.getStudents();
  const schemes = store.getSchemes();
  const awards = store.getAwards();
  const messages = store.getMessages();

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
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-[#004080]">Pentecost University • PUSMS</p>
          <h1 className="text-3xl font-bold text-slate-900 mt-1">Scholarship Management Dashboard</h1>
          <p className="text-slate-500 mt-1">Track beneficiaries, awards, renewals, and communications in one place.</p>
        </div>
        {canOpenWorkspace && (
          <div className="flex gap-2">
            <button onClick={() => navigate('/students')} className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#004080] text-white rounded-xl text-sm font-medium hover:bg-[#003366] shadow-sm transition-all">
              <Users size={16} /> Manage Students
            </button>
            <button onClick={() => navigate('/communication')} className="inline-flex items-center gap-2 px-4 py-2.5 bg-white/80 backdrop-blur border border-slate-200 text-slate-700 rounded-xl text-sm font-medium hover:bg-white transition-all">
              <Mail size={16} /> Communication
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          const cardCls = canOpenWorkspace
            ? 'text-left bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl p-4 shadow-sm transition-all hover:shadow-lg hover:-translate-y-0.5 hover:bg-white/90'
            : 'text-left bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl p-4 shadow-sm';
          const body = (
            <>
              <div className="flex items-center justify-between">
                <div className={`${c.bg} ${c.color} w-10 h-10 rounded-xl flex items-center justify-center`}><Icon size={20} /></div>
                <span className="text-2xl font-bold text-slate-900">{c.value}</span>
              </div>
              <p className="text-sm text-slate-500 mt-3">{c.label}</p>
            </>
          );
          return canOpenWorkspace ? (
            <button key={c.label} onClick={() => navigate(c.to)} className={cardCls}>{body}</button>
          ) : (
            <div key={c.label} className={cardCls}>{body}</div>
          );
        })}
      </div>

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

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200/70 flex items-center justify-between">
            <div className="flex items-center gap-2"><Users size={18} className="text-[#004080]" /><h2 className="font-semibold text-slate-900">Recent Beneficiaries</h2></div>
            {canOpenWorkspace && <button onClick={() => navigate('/students')} className="text-xs text-[#004080] hover:underline flex items-center gap-1">View all <ArrowRight size={12} /></button>}
          </div>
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
          </div>
        </div>

        <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200/70 flex items-center justify-between">
            <div className="flex items-center gap-2"><Award size={18} className="text-[#004080]" /><h2 className="font-semibold text-slate-900">Recent Awards</h2></div>
            {canOpenWorkspace && <button onClick={() => navigate('/awards')} className="text-xs text-[#004080] hover:underline flex items-center gap-1">View all <ArrowRight size={12} /></button>}
          </div>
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
          </div>
        </div>
      </div>

      {canOpenWorkspace && (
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
