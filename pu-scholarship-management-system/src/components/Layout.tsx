import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import NeuralBackground from './NeuralBackground';
import {
  LayoutDashboard, Users, GraduationCap, Award, BookOpenCheck,
  MessageSquare, BarChart3, Settings, LogOut, ChevronLeft, ChevronRight,
  ArrowLeft, ArrowRight, Bell, FileText, Trash2, History, UserCircle,
  UserCog, Activity, ShieldCheck,
} from 'lucide-react';
import { useAuth, isSuperAdmin } from '../lib/auth';
import { store } from '../lib/store';

// Scholarship workspace: used by administrators who run the scheme day to day.
const workspaceNavItems = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/students', label: 'Students & Beneficiaries', icon: Users },
  { path: '/schemes', label: 'Scholarship Schemes', icon: GraduationCap },
  { path: '/awards', label: 'Awards & History', icon: Award },
  { path: '/letters', label: 'Letter Generator', icon: FileText },
  { path: '/letter-history', label: 'Letter History', icon: History },
  { path: '/monitoring', label: 'Academic Monitoring', icon: BookOpenCheck },
  { path: '/communication', label: 'Communication Centre', icon: MessageSquare },
  { path: '/reports', label: 'Reports & Exports', icon: BarChart3 },
  { path: '/recycle-bin', label: 'Recycle Bin', icon: Trash2 },
  { path: '/settings', label: 'Settings', icon: Settings },
  { path: '/account', label: 'My Account', icon: UserCircle },
];

// Super-administrator only: accounts, audit trail and system control.
const adminNavItems = [
  { path: '/admin/users', label: 'User Management', icon: UserCog },
  { path: '/admin/activity', label: 'Activity Log', icon: Activity },
  { path: '/admin/system', label: 'System Control', icon: ShieldCheck },
];

// The system administrator runs the console, not the scholarship workspace —
// no students, schemes, awards, letters, monitoring, communication or reports.
const superAdminNavItems = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard },
  ...adminNavItems,
  { path: '/recycle-bin', label: 'Recycle Bin', icon: Trash2 },
  { path: '/settings', label: 'Settings', icon: Settings },
  { path: '/account', label: 'My Account', icon: UserCircle },
];

export default function Layout({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState(store.getNotifications());
  const notifRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout: doLogout } = useAuth();
  const navItems = isSuperAdmin(user) ? superAdminNavItems : workspaceNavItems;
  const logoUrl = '/pentecost-logo.jpg';
  const visibleNotifications = notifications.filter((n) => !n.read && !/^(Email sent|Email failed|SMS sent|SMS failed|Letter email sent)$/i.test(n.title || ''));
  const unread = visibleNotifications.length;

  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false); };
    document.addEventListener('mousedown', onDown);
    const t = setInterval(() => setNotifications(store.getNotifications()), 5000);
    return () => { document.removeEventListener('mousedown', onDown); clearInterval(t); };
  }, []);

  const logout = () => { doLogout(); navigate('/login'); };
  const markAllRead = () => { const next = notifications.map((n) => ({ ...n, read: true })); setNotifications(next); store.setNotifications(next); };
  const openNotif = (id: string) => {
    const next = notifications.map((n) => n.id === id ? { ...n, read: true } : n);
    setNotifications(next); store.setNotifications(next);
    const n = next.find(x => x.id === id);
    setNotifOpen(false);
    if (n?.link) navigate(n.link);
  };

  return (
    <div className="flex h-screen overflow-hidden">
      <aside className={`${collapsed ? 'w-16' : 'w-64'} bg-[#002855] text-white flex flex-col transition-all duration-300 ease-in-out shrink-0 relative overflow-hidden`}>
        <div className="absolute inset-0 opacity-[0.06] pointer-events-none" style={{ backgroundImage: `url(${logoUrl})`, backgroundRepeat: 'repeat', backgroundSize: '90px auto', backgroundPosition: 'center' }} />
        <div className="flex items-center gap-3 px-4 h-16 border-b border-white/10 relative z-10">
          <img src={logoUrl} alt="PU Logo" className="w-9 h-9 rounded-full object-contain bg-white p-0.5 shrink-0" />
          {!collapsed && (
            <div className="overflow-hidden">
              <h1 className="font-bold text-lg leading-tight">PUSMS</h1>
              <p className="text-[10px] text-blue-200/70 truncate">Pentecost University</p>
            </div>
          )}
        </div>

        <nav className="flex-1 py-4 overflow-y-auto relative z-10">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`flex items-center gap-3 mx-2 px-3 py-2.5 rounded-lg mb-1 transition-colors ${active ? 'bg-[#E0A000]/20 text-[#E0A000]' : 'text-blue-100/70 hover:text-white hover:bg-white/10'}`}
                title={collapsed ? item.label : undefined}
              >
                <Icon size={20} className="shrink-0" />
                {!collapsed && <span className="text-sm font-medium">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-3 relative z-10">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-[#004080] flex items-center justify-center text-sm font-bold shrink-0">
              {user?.name?.charAt(0) || 'U'}
            </div>
            {!collapsed && (
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{user?.name || 'Scholarship Officer'}</p>
                <p className="text-xs text-blue-200/70 truncate">{user?.role || 'Administrator'}</p>
              </div>
            )}
            {!collapsed && (
              <button onClick={logout} className="text-blue-200/70 hover:text-red-400 transition-colors" title="Logout">
                <LogOut size={18} />
              </button>
            )}
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="h-16 bg-white border-b border-[#004080]/15 flex items-center justify-between px-6 shrink-0">
          <div className="flex items-center gap-4">
            <button onClick={() => setCollapsed(!collapsed)} className="p-2 rounded-lg hover:bg-slate-100 transition-colors" title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
              {collapsed ? <ChevronRight size={20} /> : <ChevronLeft size={20} />}
            </button>
            <h2 className="text-lg font-semibold text-slate-800">
              {navItems.find((n) => n.path === location.pathname)?.label || 'PUSMS'}
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden md:block text-right">
              <p className="text-sm font-medium text-slate-800">{user?.name || 'Scholarship Officer'}</p>
              <p className="text-xs text-slate-500">{user?.title || 'Scholarship Secretary'}</p>
            </div>
            <div className="relative" ref={notifRef}>
              <button onClick={() => setNotifOpen((v) => !v)} className="p-2 rounded-lg hover:bg-slate-100 transition-colors text-slate-600 relative" title="Notifications">
                <Bell size={18} />
                {unread > 0 && <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center px-1">{unread > 99 ? '99+' : unread}</span>}
              </button>
              {notifOpen && (
                <div className="absolute right-0 top-full mt-2 w-96 bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between"><p className="font-semibold text-slate-900 text-sm">Notifications</p><button onClick={markAllRead} className="text-xs text-[#004080] hover:underline">Mark all read</button></div>
                  <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
                    {visibleNotifications.length === 0 ? <p className="p-4 text-sm text-slate-500 text-center">No unread notifications</p> : visibleNotifications.slice(0, 20).map((n) => (
                      <button key={n.id} onClick={() => openNotif(n.id)} className="w-full text-left px-4 py-3 hover:bg-slate-50 bg-[#004080]/5">
                        <p className="text-sm font-medium text-slate-900">{n.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{n.message}</p>
                        <p className="text-[11px] text-slate-400 mt-1">{new Date(n.createdAt).toLocaleString()}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <button onClick={logout} className="p-2 rounded-lg hover:bg-slate-100 transition-colors text-slate-600" title="Logout">
              <LogOut size={18} />
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-6 relative print:p-0 print:overflow-visible print:bg-white">
          <div className="absolute inset-0 pointer-events-none overflow-hidden print:hidden">
            <div className="absolute inset-0 bg-gradient-to-br from-slate-50 via-white to-[#004080]/5" />
            <NeuralBackground />
            <div className="absolute inset-0 opacity-[0.035]" style={{ backgroundImage: `url(${logoUrl})`, backgroundRepeat: 'repeat', backgroundSize: '140px auto', backgroundPosition: 'center' }} />
          </div>
          <div className="relative z-20 mb-4 flex items-center gap-2 print:hidden">
            <button onClick={() => navigate(-1)} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm text-slate-600 hover:text-[#004080] hover:bg-white/70 transition-colors">
              <ArrowLeft size={16} /> Back
            </button>
            <button onClick={() => navigate(1)} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm text-slate-600 hover:text-[#004080] hover:bg-white/70 transition-colors">
              Forward <ArrowRight size={16} />
            </button>
          </div>
          <div className="relative z-10 print:static">{children}</div>
        </main>
      </div>
    </div>
  );
}
