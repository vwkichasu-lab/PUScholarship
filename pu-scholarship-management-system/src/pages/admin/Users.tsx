import { useEffect, useState } from 'react';
import {
  UserCog, Plus, Pencil, KeyRound, Trash2, ShieldCheck, X, Eye, EyeOff,
  RefreshCw, Search, UserPlus, AlertCircle, CheckCircle2,
} from 'lucide-react';
import { apiJSON } from '../../lib/http';
import ConfirmDialog from '../../components/ConfirmDialog';
import type { AdminUser } from '../../types';

const inputCls = 'w-full px-3 py-2.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-[#004080] text-sm';
const btnPrimary = 'inline-flex items-center gap-2 px-4 py-2.5 bg-[#004080] text-white rounded-lg text-sm font-medium hover:bg-[#003366] disabled:opacity-50';
const btnGhost = 'inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-100 border border-slate-200';

function EyeToggle({ show, onToggle }: { show: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
      aria-label={show ? 'Hide password' : 'Show password'}
    >
      {show ? <EyeOff size={18} /> : <Eye size={18} />}
    </button>
  );
}

function RoleBadge({ role }: { role: AdminUser['role'] }) {
  return role === 'super_admin' ? (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
      <ShieldCheck size={12} /> Super Admin
    </span>
  ) : (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
      Administrator
    </span>
  );
}

function StatusBadge({ status }: { status: AdminUser['status'] }) {
  return status === 'active' ? (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">Active</span>
  ) : (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-50 text-red-600 border border-red-200">Disabled</span>
  );
}

type ModalMode = 'add' | 'edit';

export default function AdminUsers() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [myId, setMyId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [q, setQ] = useState('');

  const [modal, setModal] = useState<ModalMode | null>(null);
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [form, setForm] = useState({ username: '', displayName: '', email: '', role: 'admin', status: 'active', password: '' });
  const [showPw, setShowPw] = useState(false);
  const [saving, setSaving] = useState(false);

  const [resetFor, setResetFor] = useState<AdminUser | null>(null);
  const [resetPw, setResetPw] = useState('');
  const [showResetPw, setShowResetPw] = useState(false);
  const [tempPw, setTempPw] = useState('');

  const [toDelete, setToDelete] = useState<AdminUser | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const d = await apiJSON('/api/admin/users');
      setUsers(d.users || []);
      setMyId(d.me || '');
    } catch (e: any) {
      setError(e.message || 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const flash = (type: 'ok' | 'err', text: string) => {
    setMsg({ type, text });
    window.setTimeout(() => setMsg(null), 6000);
  };

  const openAdd = () => {
    setEditing(null);
    setForm({ username: '', displayName: '', email: '', role: 'admin', status: 'active', password: '' });
    setShowPw(false);
    setModal('add');
  };

  const openEdit = (u: AdminUser) => {
    setEditing(u);
    setForm({ username: u.username, displayName: u.displayName, email: u.email, role: u.role, status: u.status, password: '' });
    setShowPw(false);
    setModal('edit');
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (modal === 'add') {
        const body: any = {
          username: form.username.trim(),
          displayName: form.displayName.trim(),
          email: form.email.trim(),
          role: form.role,
          status: form.status,
        };
        if (form.password) body.password = form.password;
        await apiJSON('/api/admin/users', { method: 'POST', body: JSON.stringify(body) });
        flash('ok', `User "${form.username.trim()}" created. They must change the password on first sign-in.`);
      } else if (editing) {
        await apiJSON('/api/admin/users', {
          method: 'PUT',
          body: JSON.stringify({
            id: editing.id,
            username: form.username.trim(),
            displayName: form.displayName.trim(),
            email: form.email.trim(),
            role: form.role,
            status: form.status,
          }),
        });
        flash('ok', 'User updated.');
      }
      setModal(null);
      await load();
    } catch (err: any) {
      flash('err', err.message || 'Failed to save user.');
    } finally {
      setSaving(false);
    }
  };

  const doResetPassword = async () => {
    if (!resetFor) return;
    setSaving(true);
    try {
      const body: any = { id: resetFor.id };
      if (resetPw) body.password = resetPw;
      const d = await apiJSON('/api/admin/reset-password', { method: 'POST', body: JSON.stringify(body) });
      setTempPw(d.tempPassword || '');
      setResetPw('');
      setShowResetPw(false);
      await load();
      if (!d.tempPassword) flash('ok', `Password reset for "${resetFor.username}". They must change it on next sign-in.`);
    } catch (err: any) {
      flash('err', err.message || 'Failed to reset password.');
    } finally {
      setSaving(false);
    }
  };

  const doDelete = async () => {
    if (!toDelete) return;
    setBusy(true);
    try {
      await apiJSON(`/api/admin/users?id=${encodeURIComponent(toDelete.id)}`, { method: 'DELETE' });
      flash('ok', `User "${toDelete.username}" deleted.`);
      setToDelete(null);
      await load();
    } catch (err: any) {
      flash('err', err.message || 'Failed to delete user.');
      setToDelete(null);
    } finally {
      setBusy(false);
    }
  };

  const filtered = users.filter((u) => {
    const s = `${u.username} ${u.displayName} ${u.email} ${u.role}`.toLowerCase();
    return s.includes(q.trim().toLowerCase());
  });

  const isSelf = (u: AdminUser) => u.id === myId;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-[#004080]">Super Administrator</p>
          <h1 className="text-3xl font-bold text-slate-900 mt-1">User Management</h1>
          <p className="text-slate-500 mt-1">Add, edit, disable, reset and remove accounts with access to PUSMS.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={load} className={btnGhost} title="Refresh"><RefreshCw size={16} /> Refresh</button>
          <button onClick={openAdd} className={btnPrimary}><Plus size={16} /> Add user</button>
        </div>
      </div>

      {msg && (
        <div className={`flex items-center gap-2 p-3 rounded-lg text-sm ${msg.type === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>
          {msg.type === 'ok' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />} {msg.text}
        </div>
      )}
      {error && (
        <div className="flex items-center gap-2 p-3 rounded-lg text-sm bg-red-50 text-red-600">
          <AlertCircle size={16} /> {error}
        </div>
      )}

      <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="font-semibold text-slate-900 flex items-center gap-2"><UserCog size={18} className="text-[#004080]" /> Accounts</h2>
            <span className="text-xs text-slate-500">{users.length} total · {users.filter((u) => u.role === 'super_admin').length} super admin</span>
          </div>
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search users..." className="pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-[#004080] w-56" />
          </div>
        </div>

        {loading ? (
          <p className="p-6 text-sm text-slate-500">Loading users...</p>
        ) : filtered.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">No users match your search.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                  <th className="px-5 py-3">User</th>
                  <th className="px-5 py-3">Email</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Last sign-in</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filtered.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${u.role === 'super_admin' ? 'bg-amber-100 text-amber-700' : 'bg-[#004080] text-white'}`}>
                          {(u.displayName || u.username).charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 truncate">
                            {u.displayName || u.username}
                            {isSelf(u) && <span className="ml-2 text-[11px] text-slate-400">(you)</span>}
                          </p>
                          <p className="text-xs text-slate-500 truncate">@{u.username}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-slate-600">{u.email || <span className="text-slate-300">—</span>}</td>
                    <td className="px-5 py-3"><RoleBadge role={u.role} /></td>
                    <td className="px-5 py-3">
                      <StatusBadge status={u.status} />
                      {u.mustChangePassword && <p className="text-[11px] text-amber-600 mt-1">password change pending</p>}
                    </td>
                    <td className="px-5 py-3 text-slate-500 text-xs">
                      {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : <span className="text-slate-300">never</span>}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => openEdit(u)} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-[#004080]" title="Edit user"><Pencil size={16} /></button>
                        <button onClick={() => { setResetFor(u); setResetPw(''); setTempPw(''); setShowResetPw(false); }} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-amber-600" title="Reset password"><KeyRound size={16} /></button>
                        <button
                          onClick={() => setToDelete(u)}
                          disabled={isSelf(u)}
                          title={isSelf(u) ? 'You cannot delete your own account' : 'Delete user'}
                          className="p-2 rounded-lg hover:bg-red-50 text-slate-500 hover:text-red-600 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-500"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / edit */}
      {modal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setModal(null)}>
          <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="w-full max-w-lg bg-white rounded-2xl shadow-2xl p-6 relative max-h-[90vh] overflow-y-auto">
            <button type="button" onClick={() => setModal(null)} className="absolute top-3 right-3 p-2 rounded-lg hover:bg-slate-100 text-slate-500" aria-label="Close"><X size={18} /></button>
            <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
              {modal === 'add' ? <UserPlus size={18} className="text-[#004080]" /> : <Pencil size={18} className="text-[#004080]" />}
              {modal === 'add' ? 'Add user' : 'Edit user'}
            </h3>

            <div className="mt-5 space-y-4">
              <label className="block text-sm">
                <span className="block text-slate-600 mb-1">Username *</span>
                <input required value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} className={inputCls} placeholder="e.g. john.doe" disabled={modal === 'edit' && isSelf(editing!)} />
                <span className="block text-xs text-slate-400 mt-1">3–32 characters: letters, numbers, dot, dash, underscore</span>
              </label>
              <label className="block text-sm">
                <span className="block text-slate-600 mb-1">Display name</span>
                <input value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} className={inputCls} placeholder="e.g. John Doe" />
              </label>
              <label className="block text-sm">
                <span className="block text-slate-600 mb-1">Email</span>
                <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} placeholder="name@example.com" />
              </label>

              <div className="grid grid-cols-2 gap-4">
                <label className="block text-sm">
                  <span className="block text-slate-600 mb-1">Role</span>
                  <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className={inputCls} disabled={modal === 'edit' && isSelf(editing!)}>
                    <option value="admin">Administrator</option>
                    <option value="super_admin">Super Admin</option>
                  </select>
                </label>
                <label className="block text-sm">
                  <span className="block text-slate-600 mb-1">Status</span>
                  <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className={inputCls} disabled={modal === 'edit' && isSelf(editing!)}>
                    <option value="active">Active</option>
                    <option value="disabled">Disabled</option>
                  </select>
                </label>
              </div>

              {modal === 'add' && (
                <label className="block text-sm">
                  <span className="block text-slate-600 mb-1">Initial password</span>
                  <div className="relative">
                    <input
                      type={showPw ? 'text' : 'password'}
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      className={`${inputCls} pr-11`}
                      placeholder="Leave blank to use the default"
                    />
                    <EyeToggle show={showPw} onToggle={() => setShowPw((v) => !v)} />
                  </div>
                  <span className="block text-xs text-slate-400 mt-1">
                    Blank = <code className="bg-slate-100 px-1 rounded">password</code>. Either way they must change it on first sign-in. Minimum 6 characters.
                  </span>
                </label>
              )}

              {modal === 'edit' && isSelf(editing!) && (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-lg p-3">
                  You cannot change your own role or disable your own account. Promote another user to Super Admin first if you need to step down.
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2 mt-6">
              <button type="button" onClick={() => setModal(null)} className="px-4 py-2.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">Cancel</button>
              <button type="submit" disabled={saving} className={btnPrimary}>{saving ? 'Saving...' : modal === 'add' ? 'Create user' : 'Save changes'}</button>
            </div>
          </form>
        </div>
      )}

      {/* Reset password */}
      {resetFor && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setResetFor(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md bg-white rounded-2xl shadow-2xl p-6 relative">
            <button onClick={() => setResetFor(null)} className="absolute top-3 right-3 p-2 rounded-lg hover:bg-slate-100 text-slate-500" aria-label="Close"><X size={18} /></button>
            <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2"><KeyRound size={18} className="text-amber-600" /> Reset password</h3>
            <p className="text-sm text-slate-500 mt-1">
              For <span className="font-medium text-slate-700">{resetFor.displayName || resetFor.username}</span>. This signs them out of every device and forces a change on next sign-in.
            </p>

            {tempPw ? (
              <div className="mt-4 space-y-3">
                <div className="bg-emerald-50 border border-emerald-100 rounded-lg p-3 text-sm text-emerald-800">
                  Temporary password created. Give it to the user — it is shown only once.
                </div>
                <div className="relative">
                  <input readOnly value={tempPw} className={`${inputCls} pr-11 font-mono bg-slate-50`} />
                  <EyeToggle show={showResetPw} onToggle={() => setShowResetPw((v) => !v)} />
                </div>
                <button onClick={() => { setResetFor(null); setTempPw(''); }} className={btnPrimary}>Done</button>
              </div>
            ) : (
              <>
                <label className="block text-sm mt-4">
                  <span className="block text-slate-600 mb-1">Set a new password (optional)</span>
                  <div className="relative">
                    <input
                      type={showResetPw ? 'text' : 'password'}
                      value={resetPw}
                      onChange={(e) => setResetPw(e.target.value)}
                      className={`${inputCls} pr-11`}
                      placeholder="Leave blank to generate one"
                      minLength={6}
                    />
                    <EyeToggle show={showResetPw} onToggle={() => setShowResetPw((v) => !v)} />
                  </div>
                  <span className="block text-xs text-slate-400 mt-1">Minimum 6 characters. Blank = a secure password is generated for you.</span>
                </label>
                <div className="flex justify-end gap-2 mt-6">
                  <button onClick={() => setResetFor(null)} className="px-4 py-2.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">Cancel</button>
                  <button onClick={doResetPassword} disabled={saving || (resetPw.length > 0 && resetPw.length < 6)} className={btnPrimary}>
                    {saving ? 'Resetting...' : 'Reset password'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!toDelete}
        title="Delete user"
        message={`Delete "${toDelete?.username}"? They will lose access immediately. This cannot be undone.`}
        confirmLabel="Delete user"
        danger
        onConfirm={doDelete}
        onCancel={() => setToDelete(null)}
      />
      {busy && <div className="fixed inset-0 z-[70] bg-slate-900/20" />}
    </div>
  );
}
