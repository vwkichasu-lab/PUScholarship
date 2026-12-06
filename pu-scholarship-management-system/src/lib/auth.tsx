import { createContext, useContext, useState } from 'react';
import type { ReactNode } from 'react';
import { store } from './store';
import type { User } from '../types';

type AuthCtx = {
  user: User | null;
  mustChangePassword: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  changePassword: (current: string, next: string) => Promise<void>;
  resetPassword: (username: string, next: string) => Promise<void>;
};
const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(store.getUser());
  const [mustChangePassword, setMustChangePassword] = useState(false);

  const login = async (username: string, password: string) => {
    const account = store.getAccount();
    const id = username.trim().toLowerCase();
    const okUser = id === (account.username || '').trim().toLowerCase() || id === (account.email || '').trim().toLowerCase();
    if (!okUser || password !== account.password) {
      throw new Error('Invalid username or password. (First login: username "betty", password "password")');
    }
    const u: User = { name: 'Betty', email: account.email || 'pentvarsscholarship@gmail.com', role: 'Administrator', title: 'Scholarship Office' };
    store.setUser(u);
    setUser(u);
    setMustChangePassword(!!account.mustChangePassword);
  };

  const logout = () => { store.setUser(null); setUser(null); setMustChangePassword(false); };

  const changePassword = async (current: string, next: string) => {
    const account = store.getAccount();
    if (current !== account.password) throw new Error('Current password is incorrect.');
    if (next.length < 6) throw new Error('New password must be at least 6 characters.');
    if (next === account.password) throw new Error('New password must be different from the current password.');
    store.setAccount({ ...account, password: next, mustChangePassword: false });
    setMustChangePassword(false);
  };

  const resetPassword = async (username: string, next: string) => {
    const account = store.getAccount();
    const match = username.trim().toLowerCase() === (account.username || '').trim().toLowerCase() || username.trim().toLowerCase() === (account.email || '').trim().toLowerCase();
    if (!match) throw new Error('No account found for that username.');
    if (next.length < 6) throw new Error('New password must be at least 6 characters.');
    store.setAccount({ ...account, password: next, mustChangePassword: false });
  };

  return <Ctx.Provider value={{ user, mustChangePassword, login, logout, changePassword, resetPassword }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used within AuthProvider');
  return v;
}
