import { useState } from 'react';
import { store, retentionMs } from '../lib/store';
import { useAuth, isSuperAdmin } from '../lib/auth';
import type { AppSettings, TrashItem } from '../types';
import ConfirmDialog from '../components/ConfirmDialog';
import { Trash2, RotateCcw, Save } from 'lucide-react';

export default function SettingsPage() {
  const { user } = useAuth();
  const isSA = isSuperAdmin(user);
  const [settings, setSettings] = useState<AppSettings>(store.getSettings());
  const [trash, setTrash] = useState<TrashItem[]>(store.purgeExpiredTrash());
  const [confirmPurge, setConfirmPurge] = useState<TrashItem | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [saved, setSaved] = useState(false);

  const saveSettings = () => { store.setSettings(settings); setSaved(true); setTimeout(() => setSaved(false), 1500); };
  const restore = (id: string) => {
    const item = store.restoreFromTrash(id);
    if (!item) return;
    if (item.entity === 'student') store.setStudents([item.data, ...store.getStudents()]);
    if (item.entity === 'scheme') store.setSchemes([item.data, ...store.getSchemes()]);
    if (item.entity === 'award') store.setAwards([item.data, ...store.getAwards()]);
    if (item.entity === 'academic') store.setAcademics([item.data, ...store.getAcademics()]);
    if (item.entity === 'message') store.setMessages([item.data, ...store.getMessages()]);
    if (item.entity === 'letter') store.setLetters([item.data, ...store.getLetters()]);
    setTrash(store.getTrash());
  };
  const purge = () => { if (!confirmPurge) return; store.setTrash(store.getTrash().filter((t) => t.id !== confirmPurge.id)); setTrash(store.getTrash()); setConfirmPurge(null); };
  const resetDemo = () => { ['pusms_students_v2','pusms_schemes_v2','pusms_awards_v2','pusms_academics_v2','pusms_messages_v2','pusms_letters_v2','pusms_trash_v1','pusms_notifications_v1','pusms_settings_v1'].forEach(k => localStorage.removeItem(k)); window.location.reload(); };
  const set = (k: keyof AppSettings, v: any) => setSettings((s) => ({ ...s, [k]: v }));

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-[#004080]">Administration</p>
        <h1 className="text-3xl font-bold text-slate-900 mt-1">Settings</h1>
        <p className="text-slate-500 mt-1">System configuration, recycle bin, and account preferences.</p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl p-5 shadow-sm space-y-4">
          <h2 className="font-semibold text-slate-900">System Settings</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <label><span className="block text-slate-600 mb-1">Current Academic Year</span><input value={settings.currentAcademicYear} onChange={(e) => set('currentAcademicYear', e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" placeholder="2025/2026" /></label>
            <label><span className="block text-slate-600 mb-1">Trash Retention</span><select value={settings.trashRetention} onChange={(e) => set('trashRetention', e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg"><option value="24h">24 hours (minimum)</option><option value="7d">7 days</option><option value="30d">30 days</option><option value="365d">1 year</option><option value="5y">5 years (maximum)</option></select></label>
            <label><span className="block text-slate-600 mb-1">Font Family</span><select value={settings.fontFamily} onChange={(e) => set('fontFamily', e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg"><option>Inter</option><option>Arial</option><option>Georgia</option><option>Times New Roman</option></select></label>
            <label><span className="block text-slate-600 mb-1">Font Size</span><select value={settings.fontSize} onChange={(e) => set('fontSize', e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg"><option value="sm">Small</option><option value="md">Medium</option><option value="lg">Large</option></select></label>
            <label><span className="block text-slate-600 mb-1">Timezone</span><input value={settings.timezone} onChange={(e) => set('timezone', e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
            <label><span className="block text-slate-600 mb-1">Date Format</span><input value={settings.dateFormat} onChange={(e) => set('dateFormat', e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
          </div>
          <div className="flex flex-wrap gap-4 text-sm text-slate-600 pt-1">
            {[['emailNotifications','Email notifications'],['smsNotifications','SMS notifications']].map(([k,l]) => (
              <label key={k} className="inline-flex items-center gap-2"><input type="checkbox" checked={(settings as any)[k]} onChange={(e) => set(k as any, e.target.checked)} /> {l}</label>
            ))}
          </div>
          <div className="border-t border-slate-200 pt-4">
            <h3 className="font-medium text-slate-900 mb-3">{isSA ? 'Integrations (configure for real delivery)' : 'Integrations'}</h3>
            {isSA ? (<>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <label><span className="block text-slate-600 mb-1">SMTP Host / Gmail API</span><input value={settings.smtpHost} onChange={e=>set('smtpHost',e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" placeholder="smtp.gmail.com" /></label>
              <label><span className="block text-slate-600 mb-1">SMTP Port</span><input value={settings.smtpPort} onChange={e=>set('smtpPort',e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
              <label><span className="block text-slate-600 mb-1">SMTP User</span><input value={settings.smtpUser} onChange={e=>set('smtpUser',e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
              <label><span className="block text-slate-600 mb-1">SMTP Password</span><input type="password" value={settings.smtpPass} onChange={e=>set('smtpPass',e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
              <label><span className="block text-slate-600 mb-1">SMS Provider</span><select value={settings.smsProvider || 'arkesel'} onChange={e=>set('smsProvider',e.target.value as any)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg bg-white"><option value="arkesel">Arkesel</option><option value="generic">Generic HTTP Gateway</option></select></label>
              <label><span className="block text-slate-600 mb-1">SMS Sender ID</span><input value={settings.smsSenderId || ''} onChange={e=>set('smsSenderId',e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" placeholder="PUSMS (must be approved in Arkesel)" /></label>
              <label><span className="block text-slate-600 mb-1">SMS Gateway URL</span><input value={settings.smsGatewayUrl} onChange={e=>set('smsGatewayUrl',e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" placeholder="https://sms.arkesel.com/api/v2/sms/send" /></label>
              <label><span className="block text-slate-600 mb-1">SMS API Key</span><input type="password" value={settings.smsApiKey} onChange={e=>set('smsApiKey',e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" placeholder="Arkesel API key" /></label>
              <label><span className="block text-slate-600 mb-1">Google Drive Folder/ID</span><input value={settings.googleDriveFolder} onChange={e=>set('googleDriveFolder',e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
            </div>
            <p className="text-xs text-slate-400 mt-2">Settings are stored locally for UI configuration. For real delivery: Gmail needs SMTP/App Password, SMS needs a gateway, Drive needs an upload integration. WhatsApp opens your installed WhatsApp app with a prefilled scholarship message (no API needed).</p>
            </>
          ) : (
            <p className="text-sm text-slate-500">Email and SMS delivery settings are managed by the system developer.</p>
          )}
          </div>
          <div className="flex items-center gap-3"><button onClick={saveSettings} className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#004080] text-white rounded-lg text-sm font-medium hover:bg-[#003366]"><Save size={16}/> Save Settings</button>{saved && <span className="text-sm text-emerald-600">Saved</span>}</div>
          <p className="text-xs text-slate-400">Current academic year is used for automatic level progression. Trash retention applies to newly deleted items (min 24 hours, max 5 years).</p>
        </div>

        <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl p-5 shadow-sm">
          <h2 className="font-semibold text-slate-900 mb-4">Current User</h2>
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between"><dt className="text-slate-500">Name</dt><dd className="font-medium text-slate-900">{user?.name}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Email</dt><dd className="font-medium text-slate-900">{user?.email}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Role</dt><dd className="font-medium text-slate-900">{user?.role}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Office</dt><dd className="font-medium text-slate-900">{user?.title}</dd></div>
          </dl>
          <div className="mt-6 pt-4 border-t border-slate-200">
            <h3 className="font-medium text-slate-900 mb-2">System Data</h3>
            <p className="text-sm text-slate-600 mb-3">Clear local system data and start fresh.</p>
            <button onClick={() => setConfirmReset(true)} className="px-4 py-2.5 rounded-lg bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 text-sm font-medium">Reset System Data</button>
          </div>
        </div>

        <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl p-5 shadow-sm xl:col-span-2">
          <div className="flex items-center justify-between mb-4"><h2 className="font-semibold text-slate-900 flex items-center gap-2"><Trash2 size={18} className="text-[#004080]" /> Recycle Bin</h2><span className="text-sm text-slate-500">{trash.length} item(s)</span></div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[700px]">
              <thead><tr className="bg-slate-50/80 text-slate-500 border-b border-slate-200"><th className="text-left px-4 py-3 text-xs uppercase tracking-wider">Item</th><th className="text-left px-4 py-3 text-xs uppercase tracking-wider">Type</th><th className="text-left px-4 py-3 text-xs uppercase tracking-wider">Deleted</th><th className="text-left px-4 py-3 text-xs uppercase tracking-wider">Expires</th><th className="text-right px-4 py-3 text-xs uppercase tracking-wider">Actions</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {trash.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-medium text-slate-800">{t.label}</td>
                    <td className="px-4 py-3 text-slate-500 capitalize">{t.entity}</td>
                    <td className="px-4 py-3 text-slate-500">{new Date(t.deletedAt).toLocaleString()}</td>
                    <td className="px-4 py-3 text-slate-500">{new Date(t.expiresAt).toLocaleString()}</td>
                    <td className="px-4 py-3"><div className="flex justify-end gap-2"><button onClick={() => restore(t.id)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs"><RotateCcw size={14}/> Restore</button><button onClick={() => setConfirmPurge(t)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-xs"><Trash2 size={14}/> Delete Permanently</button></div></td>
                  </tr>
                ))}
                {trash.length === 0 && <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-400">Recycle bin is empty.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <ConfirmDialog open={!!confirmPurge} title="Delete permanently?" message={`"${confirmPurge?.label || ''}" will be permanently removed and cannot be restored.`} confirmLabel="Delete Permanently" danger onConfirm={purge} onCancel={() => setConfirmPurge(null)} />
      <ConfirmDialog open={confirmReset} title="Reset system data?" message="This will clear local data and restore the system to a fresh empty state. This action cannot be undone." confirmLabel="Reset System Data" danger onConfirm={resetDemo} onCancel={() => setConfirmReset(false)} />
    </div>
  );
}
