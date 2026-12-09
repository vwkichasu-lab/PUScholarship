import { useEffect, useMemo, useState } from 'react';
import { Plus, Edit2, Trash2, X, FileText, Calendar, DollarSign, Search } from 'lucide-react';
import { store } from '../lib/store';
import type { Award, AwardStatus } from '../types';
import ConfirmDialog from '../components/ConfirmDialog';

const empty = (): Omit<Award, 'id'> => {
  const s = store.getSchemes()[0];
  return { studentId: store.getStudents()[0]?.id || '', schemeId: s?.id || '', academicYear: '2025/2026', semester: 'First Semester', awardDate: new Date().toISOString().slice(0,10), endDate: '', awardReference: '', coveragePercentage: s?.defaultCoveragePercentage ?? 100, coversTuition: s?.coversTuition ?? true, coversAccommodation: s?.coversAccommodation ?? false, coversStipend: s?.coversStipend ?? false, feesPerSemester: 0, feesPerAcademicYear: 0, amount: 0, disbursed: 0, status: 'New Applicant', scholarshipStage: 'Newly Awarded', approvedBy: '', notes: '' };
};

export default function Awards() {
  const [items, setItems] = useState(store.getAwards());
  const [students, setStudents] = useState(store.getStudents());
  const schemes = store.getSchemes();
  const [letters, setLetters] = useState(store.getLetters());
  const [selectedId, setSelectedId] = useState<string | null>(items[0]?.id || null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Award | null>(null);
  const [form, setForm] = useState(empty());
  const [confirmDelete, setConfirmDelete] = useState<Award | null>(null);
  const [q, setQ] = useState('');

  useEffect(() => {
    const sync = () => { setItems(store.getAwards()); setStudents(store.getStudents()); setLetters(store.getLetters()); };
    window.addEventListener('pusms-update', sync); window.addEventListener('focus', sync);
    return () => { window.removeEventListener('pusms-update', sync); window.removeEventListener('focus', sync); };
  }, []);
  const persist = (next: Award[]) => { setItems(next); store.setAwards(next); };
  const persistStudents = (next: any[]) => { setStudents(next); store.setStudents(next); };
  const set = (k: string, v: any) => setForm((f) => ({ ...f, [k]: v }));

  const rows = useMemo(() => items.map((a) => ({ ...a, student: students.find((s) => s.id === a.studentId), scheme: schemes.find((s) => s.id === a.schemeId) })).filter((a) => {
    const ql = q.toLowerCase().trim();
    if (!ql) return true;
    return `${a.student?.name} ${a.student?.studentId} ${a.student?.programme} ${a.scheme?.name} ${a.status} ${a.academicYear} ${a.awardReference}`.toLowerCase().includes(ql);
  }), [items, students, schemes, q]);
  // Students with no award yet must still be visible here: they are listed after
  // the award rows and open the award form directly when selected.
  const unawarded = useMemo(() => {
    const withAward = new Set(items.map((a) => a.studentId));
    const ql = q.toLowerCase().trim();
    return students.filter((s) => !withAward.has(s.id)).filter((s) => !ql || `${s.name} ${s.studentId} ${s.programme} ${s.level} ${s.status}`.toLowerCase().includes(ql));
  }, [items, students, q]);
  const openAwardFor = (studentId: string) => { setEditing(null); setForm({ ...empty(), studentId }); setOpen(true); };
  const selected = rows.find((r) => r.id === selectedId) || null;
  const selectedLetters = useMemo(() => letters.filter((l) => l.studentId === selected?.studentId), [letters, selected?.studentId]);
  const lettersByYear = useMemo(() => {
    const map: Record<string, typeof selectedLetters> = {};
    selectedLetters.forEach((l) => { const y = items.find(a=>a.id===l.awardId)?.academicYear || new Date(l.generatedAt).getFullYear().toString(); (map[y] ||= []).push(l); });
    return map;
  }, [selectedLetters, items]);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = { ...form, amount: Number(form.amount), disbursed: Number(form.disbursed), coveragePercentage: Number(form.coveragePercentage), feesPerSemester: Number(form.feesPerSemester), feesPerAcademicYear: Number(form.feesPerAcademicYear) };
    if (editing) persist(items.map((i) => i.id === editing.id ? { ...editing, ...payload } : i));
    else { const n = { id: store.uid(), ...payload }; persist([n, ...items]); setSelectedId(n.id); }
    setOpen(false);
  };
  const doDelete = () => { if (!confirmDelete) return; store.moveToTrash('award', confirmDelete.awardReference || confirmDelete.id, confirmDelete); const next = items.filter((i) => i.id !== confirmDelete.id); persist(next); if (selectedId === confirmDelete.id) setSelectedId(next[0]?.id || null); setConfirmDelete(null); };

  const updateStatus = (awardId: string, status: AwardStatus) => {
    persist(items.map((a) => a.id === awardId ? { ...a, status } : a));
    const award = items.find(a=>a.id===awardId);
    if (award) {
      const stMap: Record<string, string> = { 'New Applicant': 'Current', 'Active/Current': 'Current', 'Renewal/Continued': 'Current', 'Completed': 'Graduated', 'Graduated': 'Graduated', 'Alumni': 'Alumni', 'Terminated': 'Withdrawn', 'Suspended': 'Suspended' };
      const studentStatus = stMap[status];
      if (studentStatus) persistStudents(students.map(s => s.id === award.studentId ? { ...s, status: studentStatus as any, graduationYear: (status === 'Completed' || status === 'Graduated' || status === 'Alumni') ? (s.graduationYear || new Date().getFullYear().toString()) : s.graduationYear } : s));
    }
  };
  const updateGradYear = (studentId: string, year: string) => { persistStudents(students.map(s => s.id === studentId ? { ...s, graduationYear: year } : s)); };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div><p className="text-sm font-medium text-[#004080]">Awards</p><h1 className="text-3xl font-bold text-slate-900 mt-1">Awards & Beneficiary History</h1><p className="text-slate-500 mt-1">Select an award row for details, fees, letters and status. Students without an award are listed too — select one to record their award.</p></div>
        <button onClick={() => { setEditing(null); setForm(empty()); setOpen(true); }} className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#004080] text-white rounded-xl text-sm font-medium hover:bg-[#003366]"><Plus size={16} /> Add Award</button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1.3fr_1fr] gap-6">
        <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200/70">
            <div className="relative"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input value={q} onChange={(e)=>setQ(e.target.value)} placeholder="Search by name, ID, programme, scheme, status, year..." className="w-full pl-9 pr-3 py-2.5 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-[#004080]/20" /></div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm border-collapse">
              <thead><tr className="bg-slate-50/90 text-slate-500 border-b border-slate-200"><th className="text-left px-4 py-3 text-xs uppercase tracking-wider">Student</th><th className="text-left px-4 py-3 text-xs uppercase tracking-wider">Scheme</th><th className="text-left px-4 py-3 text-xs uppercase tracking-wider">Year</th><th className="text-left px-4 py-3 text-xs uppercase tracking-wider">Status</th><th className="px-4 py-3"></th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((a) => (
                  <tr key={a.id} onClick={() => setSelectedId(a.id)} className={`cursor-pointer transition-colors ${selectedId===a.id ? 'bg-[#004080]/[0.07]' : 'hover:bg-[#004080]/[0.03]'}`}>
                    <td className="px-4 py-3"><div className="font-medium text-slate-900">{a.student?.name || 'Unknown'}</div><div className="text-xs text-slate-500">{a.student?.studentId}</div></td>
                    <td className="px-4 py-3 text-slate-600"><div>{a.scheme?.name}</div><div className="text-xs text-slate-400">{a.awardReference}</div></td>
                    <td className="px-4 py-3 text-slate-600">{a.academicYear}</td>
                    <td className="px-4 py-3"><span className={`text-[11px] px-2 py-1 rounded-full ${a.status === 'Active/Current' ? 'bg-emerald-50 text-emerald-700' : a.status === 'Renewal/Continued' ? 'bg-amber-50 text-amber-700' : a.status === 'Completed' || a.status === 'Graduated' || a.status === 'Alumni' ? 'bg-blue-50 text-blue-700' : a.status === 'New Applicant' ? 'bg-violet-50 text-violet-700' : 'bg-red-50 text-red-700'}`}>{a.status}</span></td>
                    <td className="px-4 py-3"><div className="flex justify-end gap-1"><button onClick={(e)=>{e.stopPropagation(); setEditing(a as any); setForm({...a} as any); setOpen(true);}} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500"><Edit2 size={15}/></button><button onClick={(e)=>{e.stopPropagation(); setConfirmDelete(a as any);}} className="p-2 rounded-lg hover:bg-red-50 text-slate-500 hover:text-red-600"><Trash2 size={15}/></button></div></td>
                  </tr>
                ))}
                {unawarded.map((s) => (
                  <tr key={`no-${s.id}`} onClick={() => openAwardFor(s.id)} className="cursor-pointer transition-colors hover:bg-[#004080]/[0.03]">
                    <td className="px-4 py-3"><div className="font-medium text-slate-900">{s.name}</div><div className="text-xs text-slate-500">{s.studentId}</div></td>
                    <td className="px-4 py-3"><span className="text-slate-400">No award yet</span><div className="text-xs text-[#004080]">Click to record one</div></td>
                    <td className="px-4 py-3 text-slate-400">—</td>
                    <td className="px-4 py-3"><span className="text-[11px] px-2 py-1 rounded-full bg-slate-100 text-slate-500">Not awarded</span></td>
                    <td className="px-4 py-3"><div className="flex justify-end"><button onClick={(e)=>{e.stopPropagation(); openAwardFor(s.id);}} title="Record award" className="p-2 rounded-lg hover:bg-[#004080]/10 text-[#004080]"><Plus size={15}/></button></div></td>
                  </tr>
                ))}
                {rows.length===0 && unawarded.length===0 && <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-400">{students.length === 0 ? 'No students yet. Add students in Students & Beneficiaries first.' : 'No awards recorded.'}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl shadow-sm p-5 space-y-4">
          {selected ? (
            <>
              <div>
                <p className="text-sm text-[#004080] font-medium">Scholarship Details</p>
                <h2 className="text-xl font-bold text-slate-900 mt-1">{selected.student?.name}</h2>
                <p className="text-sm text-slate-500">{selected.student?.studentId} • {selected.scheme?.name}</p>
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="bg-slate-50 rounded-xl p-3"><div className="text-slate-400 flex items-center gap-1"><Calendar size={14}/> Awarded</div><div className="font-medium text-slate-800 mt-1">{selected.awardDate || '—'}</div></div>
                <div className="bg-slate-50 rounded-xl p-3"><div className="text-slate-400 flex items-center gap-1"><Calendar size={14}/> Ends</div><div className="font-medium text-slate-800 mt-1">{selected.endDate || '—'}</div></div>
                <div className="bg-slate-50 rounded-xl p-3"><div className="text-slate-400 flex items-center gap-1"><DollarSign size={14}/> Fees / Semester</div><div className="font-medium text-slate-800 mt-1">GHS {Number(selected.feesPerSemester||0).toLocaleString()}</div></div>
                <div className="bg-slate-50 rounded-xl p-3"><div className="text-slate-400 flex items-center gap-1"><DollarSign size={14}/> Fees / Academic Year</div><div className="font-medium text-slate-800 mt-1">GHS {Number(selected.feesPerAcademicYear||0).toLocaleString()}</div></div>
              </div>
              <div className="text-sm space-y-2">
                <div className="flex justify-between"><span className="text-slate-500">Coverage</span><span className="font-medium text-slate-800">{selected.coveragePercentage}%</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Amount Awarded</span><span className="font-medium text-slate-800">GHS {Number(selected.amount||0).toLocaleString()}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Disbursed</span><span className="font-medium text-slate-800">GHS {Number(selected.disbursed||0).toLocaleString()}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Reference</span><span className="font-medium text-slate-800">{selected.awardReference || '—'}</span></div>
              </div>
              <div className="grid grid-cols-1 gap-3 text-sm">
                <label><span className="block text-slate-600 mb-1">Award Status</span><select value={selected.status} onChange={(e) => updateStatus(selected.id, e.target.value as AwardStatus)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg"><option>New Applicant</option><option>Active/Current</option><option>Renewal/Continued</option><option>Completed</option><option>Graduated</option><option>Alumni</option><option>Suspended</option><option>Terminated</option></select></label>
                {(selected.status === 'Completed' || selected.status === 'Graduated' || selected.status === 'Alumni' || selected.student?.status === 'Graduated' || selected.student?.status === 'Alumni') && (
                  <label><span className="block text-slate-600 mb-1">Graduation Year</span><input value={selected.student?.graduationYear || ''} onChange={(e) => updateGradYear(selected.studentId, e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" placeholder="2026" /></label>
                )}
              </div>
              <div>
                <p className="text-sm font-medium text-slate-800 mb-2 flex items-center gap-2"><FileText size={16} className="text-[#004080]"/> Letters Issued by Academic Year</p>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {Object.entries(lettersByYear).map(([year, ls]) => (
                    <div key={year} className="bg-slate-50 rounded-xl p-3"><p className="text-xs font-semibold text-slate-700 mb-1">{year}</p>{ls.map(l => <div key={l.id} className="text-xs text-slate-500 flex justify-between"><span>{l.reference}</span><span>{new Date(l.generatedAt).toLocaleDateString()}</span></div>)}</div>
                  ))}
                  {Object.keys(lettersByYear).length === 0 && <p className="text-xs text-slate-400">No letters issued for this beneficiary yet.</p>}
                </div>
              </div>
            </>
          ) : <p className="text-sm text-slate-400 py-10 text-center">Select an award row to view details.</p>}
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setOpen(false)}>
          <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 sticky top-0 bg-white z-10"><h2 className="text-lg font-semibold">{editing ? 'Edit Award' : 'Add Award'}</h2><button type="button" onClick={() => setOpen(false)} className="p-2 rounded-lg hover:bg-slate-100"><X size={18} /></button></div>
            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <label><span className="block text-slate-600 mb-1">Student</span><select value={form.studentId} onChange={(e)=>set('studentId',e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg">{students.map(s => <option key={s.id} value={s.id}>{s.name} ({s.studentId})</option>)}</select></label>
              <label><span className="block text-slate-600 mb-1">Scheme</span><select value={form.schemeId} onChange={(e)=>{const sc=schemes.find(x=>x.id===e.target.value); setForm(f=>({...f,schemeId:e.target.value,coveragePercentage:sc?.defaultCoveragePercentage??f.coveragePercentage,coversTuition:sc?.coversTuition??f.coversTuition,coversAccommodation:sc?.coversAccommodation??f.coversAccommodation,coversStipend:sc?.coversStipend??f.coversStipend}));}} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg">{schemes.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
              <label><span className="block text-slate-600 mb-1">Academic Year</span><input value={form.academicYear} onChange={e=>set('academicYear',e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
              <label><span className="block text-slate-600 mb-1">Semester</span><input value={form.semester} onChange={e=>set('semester',e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
              <label><span className="block text-slate-600 mb-1">Award Date</span><input type="date" value={form.awardDate} onChange={e=>set('awardDate',e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
              <label><span className="block text-slate-600 mb-1">End Date</span><input type="date" value={form.endDate} onChange={e=>set('endDate',e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
              <label><span className="block text-slate-600 mb-1">Award Reference</span><input value={form.awardReference} onChange={e=>set('awardReference',e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
              <label><span className="block text-slate-600 mb-1">Coverage %</span><input type="number" value={form.coveragePercentage} onChange={e=>set('coveragePercentage',Number(e.target.value))} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
              <label><span className="block text-slate-600 mb-1">Fees / Semester (GHS)</span><input type="number" value={form.feesPerSemester} onChange={e=>set('feesPerSemester',Number(e.target.value))} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
              <label><span className="block text-slate-600 mb-1">Fees / Academic Year (GHS)</span><input type="number" value={form.feesPerAcademicYear} onChange={e=>set('feesPerAcademicYear',Number(e.target.value))} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
              <label><span className="block text-slate-600 mb-1">Amount Awarded (GHS)</span><input type="number" value={form.amount} onChange={e=>set('amount',Number(e.target.value))} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
              <label><span className="block text-slate-600 mb-1">Disbursed (GHS)</span><input type="number" value={form.disbursed} onChange={e=>set('disbursed',Number(e.target.value))} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
              <label><span className="block text-slate-600 mb-1">Status</span><select value={form.status} onChange={e=>set('status',e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg"><option>New Applicant</option><option>Active/Current</option><option>Renewal/Continued</option><option>Completed</option><option>Graduated</option><option>Alumni</option><option>Suspended</option><option>Terminated</option></select></label>
              <label><span className="block text-slate-600 mb-1">Approved By</span><input value={form.approvedBy} onChange={e=>set('approvedBy',e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
              <label className="md:col-span-2"><span className="block text-slate-600 mb-1">Notes</span><textarea value={form.notes} onChange={e=>set('notes',e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg min-h-[90px]" /></label>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2 sticky bottom-0 bg-white"><button type="button" onClick={()=>setOpen(false)} className="px-4 py-2.5 rounded-lg border border-slate-200 text-slate-600">Cancel</button><button type="submit" className="px-4 py-2.5 rounded-lg bg-[#004080] text-white hover:bg-[#003366]">Save</button></div>
          </form>
        </div>
      )}
      <ConfirmDialog open={!!confirmDelete} title="Delete award?" message={`This award record will be moved to the recycle bin.`} confirmLabel="Move to Recycle Bin" danger onConfirm={doDelete} onCancel={() => setConfirmDelete(null)} />
    </div>
  );
}
