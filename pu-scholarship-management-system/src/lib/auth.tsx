import { createContext, useContext, useState, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Clock } from 'lucide-react';
import { store } from './store';
import { apiJSON, setToken, getToken } from './http';
import type { User } from '../types';

// Auto sign-out policy: after 30 minutes with no activity the session ends —
// whether the page stayed open or the tab/window was closed and reopened.
// A warning modal appears 1 minute before the automatic sign-out.
const IDLE_LIMIT_MS = 30 * 60 * 1000;
const IDLE_WARN_MS = 29 * 60 * 1000;
const IDLE_CHECK_MS = 5000;
const IDLE_EVENTS = ['mousedown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;
const LAST_ACTIVE_KEY = 'pusms_last_active';

/** Persist "last seen" so an idle session is detected even after the tab was closed. */
function touchLastActive() {
  try {
    const now = Date.now();
    const last = Number(localStorage.getItem(LAST_ACTIVE_KEY) || 0);
    if (now - last > 15000) localStorage.setItem(LAST_ACTIVE_KEY, String(now));
  } catch {}
}
function clearLastActive() {
  try { localStorage.removeItem(LAST_ACTIVE_KEY); } catch {}
}

type AuthCtx = {
  user: User | null;
  mustChangePassword: boolean;
  ready: boolean;
  sessionNotice: string;
  dismissSessionNotice: () => void;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  changePassword: (current: string, next: string) => Promise<void>;
  resetPassword: (username: string, code: string, next: string) => Promise<void>;
  forgotPassword: (username: string) => Promise<string>;
};
const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => (getToken() ? store.getUser() : null));
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [ready, setReady] = useState(!getToken());
  const [sessionNotice, setSessionNotice] = useState('');
  const [idleWarning, setIdleWarning] = useState(false);
  const lastActiveRef = useRef(Date.now());
  const logoutRef = useRef<() => void>(() => {});

  // A session idle longer than the limit — including one where the tab or
  // window was closed — must not resume: require a fresh sign-in.
  useEffect(() => {
    if (!getToken()) return;
    let last = 0;
    try { last = Number(localStorage.getItem(LAST_ACTIVE_KEY) || 0); } catch {}
    if (last && Date.now() - last > IDLE_LIMIT_MS) {
      setToken('');
      setUser(null);
      setMustChangePassword(false);
      store.setUser(null);
      setSessionNotice('idle');
    }
  }, []);

  // Validate the stored session with the server on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!getToken()) { setReady(true); return; }
      try {
        const d = await apiJSON('/api/auth/me');
        if (!cancelled && d?.ok) {
          setUser(d.user);
          setMustChangePassword(!!d.mustChangePassword);
          store.setUser(d.user);
        } else if (!cancelled) {
          setToken(''); setUser(null); store.setUser(null);
        }
      } catch {
        if (!cancelled && getToken()) {
          // Network error: keep the cached session rather than locking the user out
          setReady(true);
          return;
        }
        if (!cancelled) { setToken(''); setUser(null); store.setUser(null); }
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const login = async (username: string, password: string) => {
    const d = await apiJSON('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: username, password }),
    });
    setToken(d.token);
    setUser(d.user);
    setMustChangePassword(!!d.mustChangePassword);
    setSessionNotice('');
    touchLastActive();
    store.setUser(d.user);
    store._loaded = false;
    await store.init();
  };

  const logout = () => {
    const t = getToken();
    setToken('');
    setUser(null);
    setMustChangePassword(false);
    setIdleWarning(false);
    clearLastActive();
    store.setUser(null);
    if (t) fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${t}` } }).catch(() => {});
  };

  // Keep the watchdog's logout handle fresh across renders
  useEffect(() => { logoutRef.current = logout; });

  // Idle-session watchdog: runs only while someone is signed in. Any mouse,
  // keyboard, touch or scroll activity resets the 15-minute countdown; a
  // warning modal appears 1 minute before the automatic sign-out.
  useEffect(() => {
    if (!user) { setIdleWarning(false); return; }
    lastActiveRef.current = Date.now();
    setIdleWarning(false);
    touchLastActive();
    const onActivity = () => { lastActiveRef.current = Date.now(); setIdleWarning(false); touchLastActive(); };
    IDLE_EVENTS.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }));
    const timer = window.setInterval(() => {
      const idle = Date.now() - lastActiveRef.current;
      if (idle >= IDLE_LIMIT_MS) {
        window.clearInterval(timer);
        setIdleWarning(false);
        setSessionNotice('idle');
        logoutRef.current();
      } else if (idle >= IDLE_WARN_MS) {
        setIdleWarning(true);
      } else {
        touchLastActive();
      }
    }, IDLE_CHECK_MS);
    return () => {
      window.clearInterval(timer);
      IDLE_EVENTS.forEach((ev) => window.removeEventListener(ev, onActivity));
    };
  }, [user]);

  const changePassword = async (current: string, next: string) => {
    const d = await apiJSON('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ current, next }),
    });
    setToken(d.token);
    setMustChangePassword(false);
  };

  const forgotPassword = async (username: string) => {
    const d = await apiJSON('/api/auth/forgot', {
      method: 'POST',
      body: JSON.stringify({ identifier: username }),
    });
    return d.message || 'If that account exists, a reset code has been sent to its email.';
  };

  const resetPassword = async (username: string, code: string, next: string) => {
    const d = await apiJSON('/api/auth/reset', {
      method: 'POST',
      body: JSON.stringify({ identifier: username, code, newPassword: next }),
    });
    return d.message || 'Password reset successful.';
  };

  const staySignedIn = () => {
    lastActiveRef.current = Date.now();
    setIdleWarning(false);
  };

  const signOutNow = () => {
    setIdleWarning(false);
    setSessionNotice('');
    logoutRef.current();
  };

  return (
    <Ctx.Provider value={{
      user, mustChangePassword, ready, sessionNotice,
      dismissSessionNotice: () => setSessionNotice(''),
      login, logout, changePassword, resetPassword, forgotPassword,
    }}>
      {children}

      {/* In-app idle warning — no browser dialogs anywhere in PUSMS */}
      {idleWarning && user && (
        <div className="fixed inset-0 z-[80] bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4" onClick={staySignedIn}>
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 p-6 relative" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start gap-3 pr-8">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-amber-50 text-amber-600"><Clock size={20} /></div>
              <div>
                <h3 className="font-semibold text-slate-800">Session expiring</h3>
                <p className="text-sm text-slate-600 mt-1">
                  You have been inactive for 29 minutes. You will be signed out automatically in 1 minute — your unsaved work would be lost.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-3 mt-5">
              <button onClick={signOutNow} className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 border border-slate-200">Sign out now</button>
              <button onClick={staySignedIn} className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-[#004080] hover:bg-[#003366]">Stay signed in</button>
            </div>
          </div>
        </div>
      )}
    </Ctx.Provider>
  );
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth must be used inside AuthProvider');
  return c;
}

/** True only for the developer / super-administrator role. */
export function isSuperAdmin(u: User | null | undefined): boolean {
  return u?.roleKey === 'super_admin';
}
