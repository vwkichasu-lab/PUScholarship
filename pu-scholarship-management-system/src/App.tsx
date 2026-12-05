import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import Login from './pages/Login';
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
import { AuthProvider, useAuth } from './lib/auth';
import { store } from './lib/store';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function AppRoutes() {
  const { user } = useAuth();
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
      <Route path="/*" element={
        <ProtectedRoute>
          <Layout>
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/students" element={<Students />} />
              <Route path="/schemes" element={<Schemes />} />
              <Route path="/awards" element={<Awards />} />
              <Route path="/letters" element={<Letters />} />
              <Route path="/letter-history" element={<LetterHistory />} />
              <Route path="/monitoring" element={<Monitoring />} />
              <Route path="/communication" element={<Communication />} />
              <Route path="/reports" element={<Reports />} />
              <Route path="/recycle-bin" element={<RecycleBin />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/account" element={<Account />} />
            </Routes>
          </Layout>
        </ProtectedRoute>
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
