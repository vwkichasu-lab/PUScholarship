import { useEffect, useMemo, useState } from 'react';
import { Plus, Edit2, Trash2, X, Users, GraduationCap, Search } from 'lucide-react';
import { store, computeLevel } from '../lib/store';
import type { ScholarshipScheme, Award } from '../types';
import ConfirmDialog from '../components/ConfirmDialog';

const empty = (): Omit<ScholarshipScheme, 'id'> => ({ name: '', code: '', category: 'Bursary', sponsor: '', coverage: '', defaultCoveragePercentage: 100, coversTuition: true, coversAccommodation: false, coversStipend: false, renewable: true, description: '', status: 'Active' });

export default function Schemes() {
  const [items, setItems] = useState(store.getSchemes());
  const [students, setStudents] = useState(store.getStudents());
  const [awards, setAwards] = useState(store.getAwards());

  useEffect(() => { const sync = () => { setItems(store.getSchemes()); setStudents(store.getStudents()); setAwards(store.getAwards()); }; window.addEventListener('pusms-update', sync); window.addEventListener('focus', sync); return () => { window.removeEventListener('pusms-update', sync); window.removeEventListener('focus', sync); }; }, []);
  const [selectedId, setSelectedId] = useState<string | null>(items[0]?.id || null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ScholarshipScheme | null>(null);
  const [form, setForm] = useState(empty());
  const [confirmDelete, setConfirmDelete] = useState<ScholarshipScheme | null>(null);
  const [studentQuery, setStudentQuery] = useState('');
  const settings = store.getSettings();
  const persist = (next: ScholarshipScheme[]) => { setItems(next); store.setSchemes(next); };
  const set = (k: string, v: any) => setForm((f) => ({ ...f, [k]: v }));

  const selected = items.find((i) => i.id === selectedId) || null;
  // Keep a scheme selected whenever schemes exist (covers async load and deletion).
  useEffect(() => {
    if (items.length && (!selectedId || !items.some((i) => i.id === selectedId))) setSelectedId(items[0].id);
  }, [items, selectedId]);
  // Award held by each student under the currently selected scheme.
  const awardByStudent = useMemo(() => {
    const map = new Map<string, Award>();
    if (selectedId) awards.filter((a) => a.schemeId === selectedId).forEach((a) => { if (!map.has(a.studentId)) map.set(a.studentId, a); });
    return map;
  }, [selectedId, awards]);
  // Every student is listed (searchable), awarded beneficiaries first — a newly
  // added student must be visible here even before any award exists.
  const schemeStudents = useMemo(() => {
    const q = studentQuery.toLowerCase().trim();
    const base = q
      ? students.filter((s) => `${s.name} ${s.studentId} ${s.programme} ${s.level} ${s.status} ${s.phone} ${s.email}`.toLowerCase().includes(q))
      : students;
    return [...base].sort((a, b) => Number(awardByStudent.has(b.id)) - Number(awardByStudent.has(a.id)));
  }, [students, studentQuery, awardByStudent]);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = { ...form, defaultCoveragePercentage: Number(form.defaultCoveragePercentage) };
    if (editing) persist(items.map((i) => i.id === editing.id ? { ...editing, ...payload } : i));
    else { const n = { id: store.uid(), ...payload }; persist([n, ...items]); setSelectedId(n.id); }
    setOpen(false);
  };

  const doDelete = () => {
    if (!confirmDelete) return;
    store.moveToTrash('scheme', confirmDelete.name, confirmDelete);
    persist(items.filter((i) => i.id !== confirmDelete.id));
    if (selectedId === confirmDelete.id) setSelectedId(null);
    setConfirmDelete(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-[#004080]">Configuration</p>
          <h1 className="text-3xl font-bold text-slate-900 mt-1">Scholarship Schemes</h1>
          <p className="text-slate-500 mt-1">Select a scheme card to view students under that scheme and their award status.</p>
        </div>
        <button onClick={() => { setEditing(null); setForm(empty()); setOpen(true); }} className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#004080] text-white rounded-xl text-sm font-medium hover:bg-[#003366]"><Plus size={16} /> Add Scheme</button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {items.map((s) => {
          const count = awards.filter((a) => a.schemeId === s.id).length;
          const active = selectedId === s.id;
          return (
            <button key={s.id} onClick={() => setSelectedId(s.id)} className={`text-left bg-white/75 backdrop-blur-md border rounded-2xl p-5 shadow-sm transition-all hover:shadow-md ${active ? 'border-[#004080] ring-2 ring-[#004080]/20 bg-white' : 'border-white/70 hover:border-[#004080]/30'}`}>
              <div className="flex items-start justify-between gap-3">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${active ? 'bg-[#004080] text-white' : 'bg-[#004080]/10 text-[#004080]'}`}><GraduationCap size={20} /></div>
                <span className={`text-[11px] px-2 py-0.5 rounded-full ${s.status === 'Active' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{s.status}</span>
              </div>
              <h3 className="font-semibold text-slate-900 mt-3">{s.name}</h3>
              <p className="text-xs text-slate-500 mt-0.5">{s.code || 'No code'} • {s.sponsor || 'No sponsor'}</p>
              <div className="flex items-center justify-between mt-4 text-sm">
                <span className="text-[#004080] font-medium">{s.defaultCoveragePercentage}% coverage</span>
                <span className="text-slate-500 flex items-center gap-1"><Users size={14} /> {count}</span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/70 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="font-semibold text-slate-900">{selected ? `Students under ${selected.name}` : 'Select a scheme'}</h2>
            <p className="text-sm text-slate-500">{selected ? `${schemeStudents.length} student(s) listed — awarded beneficiaries shown first.` : 'Click a scheme card above to view its students.'}</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            {selected && (
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={studentQuery} onChange={(e) => setStudentQuery(e.target.value)} placeholder="Filter by name, ID, programme, level, status, phone..." className="w-full sm:w-80 pl-9 pr-3 py-2.5 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-[#004080]/20 focus:border-[#004080]" />
              </div>
            )}
            {selected && (
              <>
                <button onClick={() => { setEditing(selected); setForm({ ...selected }); setOpen(true); }} className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm"><Edit2 size={15} /> Edit</button>
                <button onClick={() => setConfirmDelete(selected)} className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 text-sm"><Trash2 size={15} /> Delete</button>
              </>
            )}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[940px] text-sm border-collapse">
            <thead><tr className="bg-slate-50/90 text-slate-500 border-b border-slate-200">
              <th className="text-left px-5 py-3 text-xs uppercase tracking-wider font-semibold">Student</th>
              <th className="text-left px-5 py-3 text-xs uppercase tracking-wider font-semibold">Programme</th>
              <th className="text-left px-5 py-3 text-xs uppercase tracking-wider font-semibold">Level</th>
              <th className="text-left px-5 py-3 text-xs uppercase tracking-wider font-semibold">Status</th>
              <th className="text-left px-5 py-3 text-xs uppercase tracking-wider font-semibold">Award</th>
              <th className="text-left px-5 py-3 text-xs uppercase tracking-wider font-semibold">Phone</th>
              <th className="text-left px-5 py-3 text-xs uppercase tracking-wider font-semibold">Email</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {selected && schemeStudents.map((s) => { const a = awardByStudent.get(s.id); return (
                <tr key={s.id} className="hover:bg-[#004080]/[0.03]">
                  <td className="px-5 py-3"><div className="font-medium text-slate-900">{s.name}</div><div className="text-xs text-slate-500">{s.studentId}</div></td>
                  <td className="px-5 py-3 text-slate-600">{s.programme}</td>
                  <td className="px-5 py-3 text-slate-600">Level {computeLevel(s, settings.currentAcademicYear)}</td>
                  <td className="px-5 py-3"><span className="text-[11px] px-2 py-1 rounded-full bg-slate-100 text-slate-700">{s.status}</span></td>
                  <td className="px-5 py-3">{a
                    ? <div><span className="inline-flex items-center text-[11px] px-2 py-1 rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">{a.coveragePercentage}% covered</span>{a.awardReference && <div className="text-xs text-slate-400 mt-0.5">{a.awardReference}</div>}</div>
                    : <span className="inline-flex items-center text-[11px] px-2 py-1 rounded-full bg-slate-100 text-slate-500">Not awarded yet</span>}</td>
                  <td className="px-5 py-3 text-slate-600">{s.phone || '—'}</td>
                  <td className="px-5 py-3 text-slate-600">{s.email || '—'}</td>
                </tr>
              ); })}
              {selected && schemeStudents.length === 0 && <tr><td colSpan={7} className="px-5 py-10 text-center text-slate-400">{students.length === 0 ? 'No students yet. Add students in Students & Beneficiaries first.' : 'No students found for this filter.'}</td></tr>}
              {!selected && <tr><td colSpan={7} className="px-5 py-10 text-center text-slate-400">Select a scheme card to see students.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setOpen(false)}>
          <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200"><h2 className="text-lg font-semibold">{editing ? 'Edit Scheme' : 'Add Scheme'}</h2><button type="button" onClick={() => setOpen(false)} className="p-2 rounded-lg hover:bg-slate-100"><X size={18} /></button></div>
            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="text-sm md:col-span-2"><span className="block text-slate-600 mb-1">Scheme Name</span><input required value={form.name} onChange={(e) => set('name', e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-[#004080]" /></label>
              <label className="text-sm"><span className="block text-slate-600 mb-1">Code</span><input value={form.code} onChange={(e) => set('code', e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
              <label className="text-sm"><span className="block text-slate-600 mb-1">Category</span><input value={form.category} onChange={(e) => set('category', e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
              <label className="text-sm"><span className="block text-slate-600 mb-1">Sponsor</span><input value={form.sponsor} onChange={(e) => set('sponsor', e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
              <label className="text-sm"><span className="block text-slate-600 mb-1">Default Coverage %</span><input type="number" value={form.defaultCoveragePercentage} onChange={(e) => set('defaultCoveragePercentage', Number(e.target.value))} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
              <label className="text-sm"><span className="block text-slate-600 mb-1">Status</span><select value={form.status} onChange={(e) => set('status', e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg"><option>Active</option><option>Inactive</option></select></label>
              <label className="text-sm md:col-span-2"><span className="block text-slate-600 mb-1">Description</span><textarea value={form.description} onChange={(e) => set('description', e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg min-h-[90px]" /></label>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2"><button type="button" onClick={() => setOpen(false)} className="px-4 py-2.5 rounded-lg border border-slate-200 text-slate-600">Cancel</button><button type="submit" className="px-4 py-2.5 rounded-lg bg-[#004080] text-white hover:bg-[#003366]">Save</button></div>
          </form>
        </div>
      )}
      <ConfirmDialog open={!!confirmDelete} title="Delete scheme?" message={`"${confirmDelete?.name || ''}" will be moved to the recycle bin. You can restore it before the retention period expires.`} confirmLabel="Move to Recycle Bin" danger onConfirm={doDelete} onCancel={() => setConfirmDelete(null)} />
    </div>
  );
}
