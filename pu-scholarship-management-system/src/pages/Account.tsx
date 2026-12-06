import { useState } from 'react';
import { Save, KeyRound, UserCircle } from 'lucide-react';
import { useAuth } from '../lib/auth';

export default function Account() {
  const { user, changePassword } = useAuth();
  const account = { username: user?.username || '', email: user?.email || '' };
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (next !== confirm) { setMsg({ type: 'err', text: 'New passwords do not match.' }); return; }
    setSaving(true);
    try {
      await changePassword(current, next);
      setMsg({ type: 'ok', text: 'Password changed successfully.' });
      setCurrent(''); setNext(''); setConfirm('');
    } catch (e: any) {
      setMsg({ type: 'err', text: e.message || 'Failed to change password.' });
    } finally { setSaving(false); }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-[#004080]">User Account</p>
        <h1 className="text-3xl font-bold text-slate-900 mt-1">My Account</h1>
        <p className="text-slate-500 mt-1">Manage your account details and password.</p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl p-5 shadow-sm">
          <h2 className="font-semibold text-slate-900 mb-4 flex items-center gap-2"><UserCircle size={18} className="text-[#004080]" /> Account Details</h2>
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between"><dt className="text-slate-500">Name</dt><dd className="font-medium text-slate-900">{user?.name || 'Betty'}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Username</dt><dd className="font-medium text-slate-900">{account.username || 'betty'}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Email</dt><dd className="font-medium text-slate-900">{account.email}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Role</dt><dd className="font-medium text-slate-900">{user?.role}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Office</dt><dd className="font-medium text-slate-900">{user?.title}</dd></div>
          </dl>
          <p className="text-xs text-slate-400 mt-4">This account receives system emails at {account.email}.</p>
        </div>

        <form onSubmit={submit} className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl p-5 shadow-sm space-y-4">
          <h2 className="font-semibold text-slate-900 flex items-center gap-2"><KeyRound size={18} className="text-[#004080]" /> Change Password</h2>
          {msg && <div className={`p-3 rounded-lg text-sm ${msg.type === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>{msg.text}</div>}
          <label className="block text-sm"><span className="block text-slate-600 mb-1">Current Password</span><input type="password" value={current} onChange={e=>setCurrent(e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" required /></label>
          <label className="block text-sm"><span className="block text-slate-600 mb-1">New Password</span><input type="password" value={next} onChange={e=>setNext(e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" placeholder="At least 6 characters" required /></label>
          <label className="block text-sm"><span className="block text-slate-600 mb-1">Confirm New Password</span><input type="password" value={confirm} onChange={e=>setConfirm(e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" required /></label>
          <button type="submit" disabled={saving} className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#004080] text-white rounded-lg text-sm font-medium hover:bg-[#003366] disabled:opacity-50"><Save size={16}/> {saving ? 'Saving...' : 'Change Password'}</button>
          <p className="text-xs text-slate-400">Forgot your password? Use the “Forgot password” link on the login page.</p>
        </form>
      </div>
    </div>
  );
}

