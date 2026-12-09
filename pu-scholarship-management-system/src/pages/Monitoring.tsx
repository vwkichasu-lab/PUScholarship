import { useEffect, useMemo, useState } from 'react';
import { Plus, X, Trash2, Calculator, Search } from 'lucide-react';
import { store } from '../lib/store';
import type { AcademicRecord } from '../types';
import ConfirmDialog from '../components/ConfirmDialog';

function classify(cgpa: number) {
  if (cgpa >= 3.6) return 'First Class';
  if (cgpa >= 3.0) return 'Second Class Upper';
  if (cgpa >= 2.5) return 'Second Class Lower';
  if (cgpa >= 2.0) return 'Third Class';
  if (cgpa >= 1.0) return 'Pass';
  return 'Fail';
}

export default function Monitoring() {
  const [items, setItems] = useState(store.getAcademics());
  const [students, setStudents] = useState(store.getStudents());
  const [open, setOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<AcademicRecord | null>(null);
  const [q, setQ] = useState('');
  const [picker, setPicker] = useState('');
  const [form, setForm] = useState<Omit<AcademicRecord, 'id'>>({ studentId: students[0]?.id || '', academicYear: '2025/2026', semester: 'Semester 1', gpa: 0, cgpa: 0, remarks: '' });

  useEffect(() => { const sync = () => { setItems(store.getAcademics()); setStudents(store.getStudents()); }; window.addEventListener('pusms-update', sync); window.addEventListener('focus', sync); return () => { window.removeEventListener('pusms-update', sync); window.removeEventListener('focus', sync); }; }, []);
  const persist = (next: AcademicRecord[]) => { setItems(next); store.setAcademics(next); };
  // Picking a student (from the header selector or a CGPA card) opens the record
  // form prefilled for that student, so a newly added student can be completed
  // straight away.
  const openForm = (studentId?: string) => {
    setForm({ studentId: studentId || students[0]?.id || '', academicYear: store.getSettings().currentAcademicYear, semester: 'Semester 1', gpa: 0, cgpa: 0, remarks: '' });
    setOpen(true);
  };

  const selectedStudentRecords = useMemo(() => items.filter((i) => i.studentId === form.studentId).sort((a,b)=> (a.academicYear+a.semester).localeCompare(b.academicYear+b.semester)), [items, form.studentId]);
  const computedCgpa = useMemo(() => {
    const recs = selectedStudentRecords;
    if (!recs.length) return Number(form.gpa || 0);
    const all = [...recs, { gpa: Number(form.gpa || 0) }];
    return all.reduce((s,r)=>s+Number(r.gpa||0),0) / all.length;
  }, [selectedStudentRecords, form.gpa]);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const rec: AcademicRecord = { id: store.uid(), ...form, gpa: Number(form.gpa), cgpa: Number(computedCgpa.toFixed(2)) };
    persist([rec, ...items]);
    setOpen(false);
  };

  const rows = items.map((r) => ({ ...r, student: students.find((s) => s.id === r.studentId)?.name || 'Unknown', studentIdNum: students.find((s) => s.id === r.studentId)?.studentId || '' })).filter((r) => `${r.student} ${r.studentIdNum} ${r.academicYear} ${r.semester} ${r.remarks}`.toLowerCase().includes(q.toLowerCase()));
  const byStudent = students.map((s) => {
    const recs = items.filter(i=>i.studentId===s.id).sort((a,b)=> (a.academicYear+a.semester).localeCompare(b.academicYear+b.semester));
    const cgpa = recs.length ? recs.reduce((sum,r)=>sum+Number(r.gpa||0),0)/recs.length : null;
    return { student: s, recs, cgpa };
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div><p className="text-sm font-medium text-[#004080]">Monitoring</p><h1 className="text-3xl font-bold text-slate-900 mt-1">Academic Monitoring</h1><p className="text-slate-500 mt-1">Select a student to complete their record, track semester GPA, auto-calculate CGPA, and monitor PU classification.</p></div>
        <div className="flex flex-wrap items-center gap-2">
          {students.length > 0 && (
            <select value={picker} onChange={(e) => { const v = e.target.value; if (!v) return; setPicker(''); openForm(v); }} className="px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-[#004080]/20 focus:border-[#004080]">
              <option value="">Select a student…</option>
              {students.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.studentId})</option>)}
            </select>
          )}
          <button onClick={() => openForm()} className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#004080] text-white rounded-xl text-sm font-medium hover:bg-[#003366]"><Plus size={16} /> Add Result</button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200/70 space-y-3">
            <div className="font-semibold text-slate-900">Semester Results</div>
            <div className="relative"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input value={q} onChange={(e)=>setQ(e.target.value)} placeholder="Search by student, year, semester..." className="w-full pl-9 pr-3 py-2.5 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-[#004080]/20" /></div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[680px]">
              <thead><tr className="bg-slate-50/80 text-slate-500 border-b border-slate-200"><th className="text-left px-4 py-3 text-xs uppercase">Student</th><th className="text-left px-4 py-3 text-xs uppercase">Period</th><th className="text-left px-4 py-3 text-xs uppercase">GPA</th><th className="text-left px-4 py-3 text-xs uppercase">CGPA</th><th className="text-left px-4 py-3 text-xs uppercase">Class</th><th className="px-4 py-3"></th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-medium text-slate-900">{r.student}</td>
                    <td className="px-4 py-3 text-slate-600">{r.academicYear}<div className="text-xs text-slate-400">{r.semester}</div></td>
                    <td className="px-4 py-3 text-slate-700">{Number(r.gpa).toFixed(2)}</td>
                    <td className="px-4 py-3 font-medium text-slate-800">{Number(r.cgpa).toFixed(2)}</td>
                    <td className="px-4 py-3"><span className="text-[11px] px-2 py-1 rounded-full bg-[#004080]/8 text-[#004080]">{classify(Number(r.cgpa))}</span></td>
                    <td className="px-4 py-3 text-right"><button onClick={() => setConfirmDelete(r)} className="p-2 rounded-lg hover:bg-red-50 text-slate-500 hover:text-red-600"><Trash2 size={15} /></button></td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-400">No academic records yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl shadow-sm p-5">
          <div className="flex items-center gap-2 font-semibold text-slate-900 mb-4"><Calculator size={18} className="text-[#004080]" /> CGPA Summary (PU Grading)</div>
          <div className="space-y-3">
            {byStudent.map(({ student, recs, cgpa }) => (
              <button key={student.id} onClick={() => openForm(student.id)} title="Record a semester result for this student" className="w-full text-left border border-slate-200 rounded-xl p-3 bg-slate-50/50 hover:border-[#004080]/40 hover:bg-white transition-colors cursor-pointer">
                <div className="flex justify-between gap-3"><div><p className="font-medium text-slate-900">{student.name}</p><p className="text-xs text-slate-500">{recs.length ? `${recs.length} semester(s) recorded` : 'No records yet'}</p></div><div className="text-right"><p className="font-bold text-[#004080]">{cgpa !== null ? cgpa.toFixed(2) : '—'}</p><p className="text-xs text-slate-500">{cgpa !== null ? classify(cgpa) : 'Add first result →'}</p></div></div>
              </button>
            ))}
            {byStudent.length === 0 && <p className="text-sm text-slate-400">No students yet. Add students in Students &amp; Beneficiaries first.</p>}
          </div>
          <div className="mt-4 text-xs text-slate-500 border-t border-slate-200 pt-3 space-y-1">
            <p><span className="font-medium text-slate-700">PU Classification:</span> 3.60–4.00 First Class, 3.00–3.59 Second Upper, 2.50–2.99 Second Lower, 2.00–2.49 Third Class, 1.00–1.99 Pass, below 1.00 Fail.</p>
          </div>
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setOpen(false)}>
          <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200"><h2 className="text-lg font-semibold">Add Semester Result</h2><button type="button" onClick={() => setOpen(false)} className="p-2 rounded-lg hover:bg-slate-100"><X size={18} /></button></div>
            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <label className="md:col-span-2"><span className="block text-slate-600 mb-1">Student</span><select value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg">{students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
              <label><span className="block text-slate-600 mb-1">Academic Year</span><input value={form.academicYear} onChange={(e) => setForm({ ...form, academicYear: e.target.value })} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
              <label><span className="block text-slate-600 mb-1">Semester</span><select value={form.semester} onChange={(e) => setForm({ ...form, semester: e.target.value })} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg"><option>Semester 1</option><option>Semester 2</option></select></label>
              <label><span className="block text-slate-600 mb-1">Semester GPA</span><input type="number" step="0.01" min="0" max="4" value={form.gpa} onChange={(e) => setForm({ ...form, gpa: Number(e.target.value) })} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
              <label><span className="block text-slate-600 mb-1">Computed CGPA (preview)</span><input readOnly value={computedCgpa.toFixed(2)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg bg-slate-50" /></label>
              <label className="md:col-span-2"><span className="block text-slate-600 mb-1">Remarks / Follow-up</span><textarea value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg min-h-[90px]" /></label>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2"><button type="button" onClick={() => setOpen(false)} className="px-4 py-2.5 rounded-lg border border-slate-200 text-slate-600">Cancel</button><button type="submit" className="px-4 py-2.5 rounded-lg bg-[#004080] text-white hover:bg-[#003366]">Save Result</button></div>
          </form>
        </div>
      )}
      <ConfirmDialog open={!!confirmDelete} title="Delete academic record?" message="This record will be moved to the recycle bin." confirmLabel="Move to Recycle Bin" danger onConfirm={() => { if(!confirmDelete) return; store.moveToTrash('academic', `${confirmDelete.academicYear} ${confirmDelete.semester}`, confirmDelete); persist(items.filter(i=>i.id!==confirmDelete.id)); setConfirmDelete(null); }} onCancel={() => setConfirmDelete(null)} />
    </div>
  );
}
