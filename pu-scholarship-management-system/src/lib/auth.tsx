import { createContext, useContext, useState } from 'react';
import type { ReactNode } from 'react';
import { store } from './store';
import type { User } from '../types';

type AuthCtx = {
  user: User | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  changePassword: (current: string, next: string) => Promise<void>;
  resetPassword: (email: string, next: string) => Promise<void>;
};
const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(store.getUser());
  const login = async (email: string, password: string) => {
    const account = store.getAccount();
    if (email.trim().toLowerCase() !== account.email.trim().toLowerCase() || password !== account.password) {
      throw new Error('Invalid email or password.');
    }
    const u: User = { name: 'Scholarship Secretary', email: account.email, role: 'Administrator', title: 'Scholarship Office' };
    store.setUser(u);
    setUser(u);
  };
  const logout = () => { store.setUser(null); setUser(null); };
  const changePassword = async (current: string, next: string) => {
    const account = store.getAccount();
    if (current !== account.password) throw new Error('Current password is incorrect.');
    if (next.length < 6) throw new Error('New password must be at least 6 characters.');
    store.setAccount({ ...account, password: next });
  };
  const resetPassword = async (email: string, next: string) => {
    const account = store.getAccount();
    if (email.trim().toLowerCase() !== account.email.trim().toLowerCase()) throw new Error('No account found for that email.');
    if (next.length < 6) throw new Error('New password must be at least 6 characters.');
    store.setAccount({ ...account, password: next });
  };
  return <Ctx.Provider value={{ user, login, logout, changePassword, resetPassword }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used within AuthProvider');
  return v;
}
