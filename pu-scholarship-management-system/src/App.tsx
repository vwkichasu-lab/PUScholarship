import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import Login from './pages/Login';
import Landing from './pages/Landing';
import Dashboard from './pages/Dashboard';
import Students from './pages/Students';
import Schemes from './pages/Schemes';
import Awards from './pages/Awards';
import Monitoring from './pages/Monitoring';
import Communication from './pages/Communication';
import Reports from './pages/Reports';
import SettingsPage from './pages/Settings';
import Letters from './pages/Letters';
import LetterHistory from './pages/LetterHistory';
import RecycleBin from './pages/RecycleBin';
import Account from './pages/Account';
import AdminUsers from './pages/admin/Users';
import AdminActivity from './pages/admin/Activity';
import AdminSystem from './pages/admin/System';
import { AuthProvider, useAuth, isSuperAdmin } from './lib/auth';
import { store } from './lib/store';
import { Lock, KeyRound, AlertCircle, Eye, EyeOff } from 'lucide-react';

function ForcePasswordChange() {
  const { changePassword } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [showCur, setShowCur] = useState(false);
  const [showNext, setShowNext] = useState(false);
  const [showConf, setShowConf] = useState(false);
  const eye = (vis: boolean, toggle: () => void) => (
    <button type="button" onClick={toggle} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1">{vis ? <EyeOff size={18}/> : <Eye size={18}/>}</button>
  );
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError('');
    if (next !== confirm) { setError('Passwords do not match.'); return; }
    setSaving(true);
    try { await changePassword(current, next); }
    catch (err: any) { setError(err.message || 'Failed to change password.'); }
    finally { setSaving(false); }
  };
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0F172A] px-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl p-8">
        <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-4"><KeyRound size={24} /></div>
        <h1 className="text-2xl font-bold text-slate-900">Change your password</h1>
        <p className="text-slate-500 mt-2 text-sm">For security, you must change the default password before continuing.</p>
        {error && <div className="mt-4 flex items-center gap-2 bg-red-50 text-red-600 p-3 rounded-lg text-sm"><AlertCircle size={16} />{error}</div>}
        <form onSubmit={submit} className="mt-5 space-y-4">
          <label className="block text-sm"><span className="block text-slate-600 mb-1">Current Password</span><div className="relative"><Lock size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input type={showCur ? 'text' : 'password'} value={current} onChange={e=>setCurrent(e.target.value)} className="w-full pl-10 pr-11 py-2.5 border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-[#004080]" required />{eye(showCur, () => setShowCur(v => !v))}</div></label>
          <label className="block text-sm"><span className="block text-slate-600 mb-1">New Password</span><div className="relative"><Lock size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input type={showNext ? 'text' : 'password'} value={next} onChange={e=>setNext(e.target.value)} className="w-full pl-10 pr-11 py-2.5 border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-[#004080]" placeholder="At least 6 characters" required />{eye(showNext, () => setShowNext(v => !v))}</div></label>
          <label className="block text-sm"><span className="block text-slate-600 mb-1">Confirm New Password</span><div className="relative"><Lock size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input type={showConf ? 'text' : 'password'} value={confirm} onChange={e=>setConfirm(e.target.value)} className="w-full pl-10 pr-11 py-2.5 border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-[#004080]" required />{eye(showConf, () => setShowConf(v => !v))}</div></label>
          <button type="submit" disabled={saving} className="w-full bg-[#004080] text-white py-2.5 rounded-lg font-medium hover:bg-[#003366] disabled:opacity-50">{saving ? 'Saving...' : 'Change Password'}</button>
        </form>
      </div>
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, mustChangePassword, ready } = useAuth();
  if (!ready) return <div className="min-h-screen flex items-center justify-center bg-[#002855] text-white">Checking session...</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (mustChangePassword) return <ForcePasswordChange />;
  return <>{children}</>;
}

/** Console pages are reachable only by the developer / super administrator. */
function SuperAdminRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!isSuperAdmin(user)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

/**
 * The scholarship workspace is not part of the system administrator's console.
 * Students, schemes, awards, letters, monitoring, communication and reports are
 * hidden from (and routed away from) the developer account.
 */
function WorkspaceRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (isSuperAdmin(user)) return <Navigate to="/admin/users" replace />;
  return <>{children}</>;
}

function AppRoutes() {
  const { user, ready } = useAuth();
  if (!ready) return <div className="min-h-screen flex items-center justify-center bg-[#002855] text-white">Loading PUSMS...</div>;
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
      <Route path="/welcome" element={user ? <Navigate to="/" replace /> : <Landing />} />
      <Route path="/*" element={
        user ? (
          <ProtectedRoute>
            <Layout>
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/students" element={<WorkspaceRoute><Students /></WorkspaceRoute>} />
                <Route path="/schemes" element={<WorkspaceRoute><Schemes /></WorkspaceRoute>} />
                <Route path="/awards" element={<WorkspaceRoute><Awards /></WorkspaceRoute>} />
                <Route path="/letters" element={<WorkspaceRoute><Letters /></WorkspaceRoute>} />
                <Route path="/letter-history" element={<WorkspaceRoute><LetterHistory /></WorkspaceRoute>} />
                <Route path="/monitoring" element={<WorkspaceRoute><Monitoring /></WorkspaceRoute>} />
                <Route path="/communication" element={<WorkspaceRoute><Communication /></WorkspaceRoute>} />
                <Route path="/reports" element={<WorkspaceRoute><Reports /></WorkspaceRoute>} />
                <Route path="/recycle-bin" element={<RecycleBin />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/account" element={<Account />} />
                <Route path="/admin/users" element={<SuperAdminRoute><AdminUsers /></SuperAdminRoute>} />
                <Route path="/admin/activity" element={<SuperAdminRoute><AdminActivity /></SuperAdminRoute>} />
                <Route path="/admin/system" element={<SuperAdminRoute><AdminSystem /></SuperAdminRoute>} />
              </Routes>
            </Layout>
          </ProtectedRoute>
        ) : <Landing />
      } />
    </Routes>
  );
}

export default function App() {
  const [ready, setReady] = useState(false);
  useEffect(() => { store.init().finally(() => setReady(true)); }, []);
  if (!ready) return <div className="min-h-screen flex items-center justify-center bg-[#002855] text-white">Loading PUSMS...</div>;
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
}



