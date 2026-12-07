import { createContext, useContext, useState, useEffect } from 'react';
import type { ReactNode } from 'react';
import { store } from './store';
import { apiJSON, setToken, getToken } from './http';
import type { User } from '../types';

type AuthCtx = {
  user: User | null;
  mustChangePassword: boolean;
  ready: boolean;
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
    store.setUser(d.user);
    store._loaded = false;
    await store.init();
  };

  const logout = () => {
    const t = getToken();
    setToken('');
    setUser(null);
    setMustChangePassword(false);
    store.setUser(null);
    if (t) fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${t}` } }).catch(() => {});
  };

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

  return (
    <Ctx.Provider value={{ user, mustChangePassword, ready, login, logout, changePassword, resetPassword, forgotPassword }}>
      {children}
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
