import { useState } from 'react';
import { Trash2, RotateCcw, AlertTriangle } from 'lucide-react';
import { store } from '../lib/store';
import type { TrashItem } from '../types';
import ConfirmDialog from '../components/ConfirmDialog';

export default function RecycleBin() {
  const [trash, setTrash] = useState<TrashItem[]>(store.purgeExpiredTrash());
  const [confirmPurge, setConfirmPurge] = useState<TrashItem | null>(null);
  const settings = store.getSettings();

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

  const purge = () => {
    if (!confirmPurge) return;
    store.setTrash(store.getTrash().filter((t) => t.id !== confirmPurge.id));
    setTrash(store.getTrash());
    setConfirmPurge(null);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-[#004080]">System</p>
        <h1 className="text-3xl font-bold text-slate-900 mt-1">Recycle Bin</h1>
        <p className="text-slate-500 mt-1">Deleted items stay here until restored or permanently removed. Retention: <span className="font-medium text-slate-700">{settings.trashRetention}</span> (change in Settings).</p>
      </div>

      <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/70 flex items-center justify-between">
          <div className="flex items-center gap-2 text-slate-800 font-semibold"><Trash2 size={18} className="text-[#004080]" /> Deleted Items</div>
          <span className="text-sm text-slate-500">{trash.length} item(s)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[760px]">
            <thead><tr className="bg-slate-50/80 text-slate-500 border-b border-slate-200">
              <th className="text-left px-4 py-3 text-xs uppercase tracking-wider">Item</th>
              <th className="text-left px-4 py-3 text-xs uppercase tracking-wider">Type</th>
              <th className="text-left px-4 py-3 text-xs uppercase tracking-wider">Deleted At</th>
              <th className="text-left px-4 py-3 text-xs uppercase tracking-wider">Expires At</th>
              <th className="text-right px-4 py-3 text-xs uppercase tracking-wider">Actions</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {trash.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3 font-medium text-slate-800">{t.label}</td>
                  <td className="px-4 py-3 text-slate-500 capitalize">{t.entity}</td>
                  <td className="px-4 py-3 text-slate-500">{new Date(t.deletedAt).toLocaleString()}</td>
                  <td className="px-4 py-3 text-slate-500">{new Date(t.expiresAt).toLocaleString()}</td>
                  <td className="px-4 py-3"><div className="flex justify-end gap-2">
                    <button onClick={() => restore(t.id)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs"><RotateCcw size={14}/> Restore</button>
                    <button onClick={() => setConfirmPurge(t)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-xs"><Trash2 size={14}/> Delete Permanently</button>
                  </div></td>
                </tr>
              ))}
              {trash.length === 0 && <tr><td colSpan={5} className="px-4 py-14 text-center text-slate-400"><div className="flex flex-col items-center gap-2"><AlertTriangle size={22} className="text-slate-300"/><span>Recycle bin is empty.</span></div></td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmDialog open={!!confirmPurge} title="Delete permanently?" message={`"${confirmPurge?.label || ''}" will be permanently removed and cannot be restored.`} confirmLabel="Delete Permanently" danger onConfirm={purge} onCancel={() => setConfirmPurge(null)} />
    </div>
  );
}
