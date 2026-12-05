import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Search, Edit2, Trash2, X, Users, GraduationCap, UserCheck, Clock, Mail, Phone, MapPin, Download, Upload } from 'lucide-react';
import { store, computeLevel } from '../lib/store';
import type { Student, StudentStatus } from '../types';
import ConfirmDialog from '../components/ConfirmDialog';

const emptyForm = (): Omit<Student, 'id' | 'name'> => ({
  studentId: '', firstName: '', middleName: '', lastName: '', gender: 'Female', email: '', phone: '',
  programme: '', department: '', faculty: '', level: '100', admissionYear: String(new Date().getFullYear()),
  graduationYear: '', studentBatch: '', dateOfBirth: '', homeTown: '', region: '', district: '', country: 'Ghana',
  status: 'Current', notes: '',
});
const fullName = (f: { firstName: string; middleName: string; lastName: string; name?: string }) => [f.firstName, f.middleName, f.lastName].filter(Boolean).join(' ').trim() || f.name || '';
const statusStyle: Record<string, string> = { Current: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200', Past: 'bg-slate-100 text-slate-700 ring-1 ring-slate-200', Graduated: 'bg-blue-50 text-blue-700 ring-1 ring-blue-200', Alumni: 'bg-violet-50 text-violet-700 ring-1 ring-violet-200', Suspended: 'bg-red-50 text-red-700 ring-1 ring-red-200', Withdrawn: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200' };
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('');

export default function Students() {
  const [students, setStudents] = useState<Student[]>(store.getStudents());
  const [awards, setAwards] = useState(store.getAwards());
  const [schemes, setSchemes] = useState(store.getSchemes());
  const [settings, setSettings] = useState(store.getSettings());

  useEffect(() => { const sync = () => { setStudents(store.getStudents()); setAwards(store.getAwards()); setSchemes(store.getSchemes()); setSettings(store.getSettings()); }; window.addEventListener('pusms-update', sync); window.addEventListener('focus', sync); return () => { window.removeEventListener('pusms-update', sync); window.removeEventListener('focus', sync); }; }, []);
  const [q, setQ] = useState('');
  const [filterBy, setFilterBy] = useState('all');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Student | null>(null);
  const [form, setForm] = useState(emptyForm());
  const [confirmDelete, setConfirmDelete] = useState<Student | null>(null);
  const [confirmSave, setConfirmSave] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [importMsg, setImportMsg] = useState<string | null>(null);

  const exportCsv = () => {
    const rows = [
      ['Student ID','First Name','Middle Name','Last Name','Gender','Email','Phone','Programme','Department','Faculty','Level','Admission Year','Graduation Year','Status','Home Town','Region','District','Country','Notes'],
      ...filtered.map(s => [s.studentId, s.firstName, s.middleName, s.lastName, s.gender, s.email, s.phone, s.programme, s.department, s.faculty, computeLevel(s, settings.currentAcademicYear), s.admissionYear, s.graduationYear, s.status, s.homeTown, s.region, s.district, s.country, s.notes])
    ];
    const csv = rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'pusms-students.csv'; a.click(); URL.revokeObjectURL(url);
  };

  const parseCsv = (text: string) => {
    const rows: string[][] = []; let row: string[] = []; let cur = ''; let inQ = false;
    for (let i = 0; i < text.length; i++) { const ch = text[i], nx = text[i+1];
      if (inQ) { if (ch === '"' && nx === '"') { cur += '"'; i++; } else if (ch === '"') inQ = false; else cur += ch; }
      else { if (ch === '"') inQ = true; else if (ch === ',') { row.push(cur); cur=''; } else if (ch === '\n') { row.push(cur); rows.push(row.map(c=>c.replace(/\r$/,''))); row=[]; cur=''; } else cur += ch; }
    }
    if (cur.length || row.length) { row.push(cur.replace(/\r$/, '')); rows.push(row); }
    return rows.filter(r => r.some(c => c.trim() !== ''));
  };

  const importCsv = async (file: File) => {
    const text = await file.text();
    const rows = parseCsv(text);
    if (rows.length < 2) { setImportMsg('Import failed: CSV has no data rows.'); return; }
    const headers = rows[0].map(h => h.trim().toLowerCase());
    const idx = (name: string, alts: string[] = []) => { const keys = [name, ...alts].map(k=>k.toLowerCase()); return headers.findIndex(h => keys.includes(h)); };
    const gi = (r: string[], name: string, alts: string[] = []) => { const i = idx(name, alts); return i >= 0 ? (r[i] || '').trim() : ''; };
    const imported: Student[] = [];
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const firstName = gi(r,'first name',['firstname','first']); const middleName = gi(r,'middle name',['middlename','middle']); const lastName = gi(r,'last name',['lastname','last','surname']);
      const name = [firstName,middleName,lastName].filter(Boolean).join(' ') || gi(r,'name',['student name','full name']);
      if (!name && !gi(r,'student id',['studentid','id'])) continue;
      imported.push({
        id: store.uid(),
        studentId: gi(r,'student id',['studentid','id']) || `IMP-${Date.now().toString().slice(-6)}-${i}`,
        firstName, middleName, lastName, name: name || 'Imported Student',
        gender: (gi(r,'gender') || 'Female') as any,
        email: gi(r,'email',['email address']), phone: gi(r,'phone',['phone number','mobile']),
        programme: gi(r,'programme',['program']), department: gi(r,'department'), faculty: gi(r,'faculty',['faculty/school','school']),
        level: gi(r,'level') || '100', admissionYear: gi(r,'admission year',['admissionyear','year admitted']) || String(new Date().getFullYear()),
        graduationYear: gi(r,'graduation year',['graduationyear','year of completion']), studentBatch: gi(r,'student batch',['batch']),
        dateOfBirth: gi(r,'date of birth',['dob']), homeTown: gi(r,'home town',['hometown']), region: gi(r,'region'), district: gi(r,'district'), country: gi(r,'country') || 'Ghana',
        status: (gi(r,'status') || 'Current') as StudentStatus, notes: gi(r,'notes',['note']),
      });
    }
    if (!imported.length) { setImportMsg('No valid student rows found.'); return; }
    persist([...imported, ...students]);
    setImportMsg(`Imported ${imported.length} student(s) successfully.`);
  };

  const studentSchemes = (id: string) => awards.filter((a) => a.studentId === id).map((a) => schemes.find((s) => s.id === a.schemeId)?.name).filter(Boolean) as string[];

  const filtered = useMemo(() => {
    const ql = q.toLowerCase().trim();
    const rows = students.filter((s) => {
      const computed = computeLevel(s, settings.currentAcademicYear);
      const sch = studentSchemes(s.id).join(' ');
      if (!ql) return true;
      const map: Record<string, string> = {
        name: s.name,
        id: s.studentId,
        programme: s.programme,
        level: `level ${computed} ${computed}`,
        status: s.status,
        scholarship: sch,
        all: `${s.name} ${s.studentId} ${s.programme} ${computed} ${s.status} ${sch} ${s.email} ${s.phone}`,
      };
      return (map[filterBy] || map.all).toLowerCase().includes(ql);
    });
    const by = (s: Student) => {
      const computed = computeLevel(s, settings.currentAcademicYear);
      const sch = studentSchemes(s.id).join(', ');
      const map: Record<string, string> = { name: s.name, id: s.studentId, programme: s.programme, level: computed, status: s.status, scholarship: sch, all: s.name };
      return (map[filterBy] || s.name).toLowerCase?.() ?? String(map[filterBy] || s.name);
    };
    return rows.sort((a, b) => {
      const av = by(a), bv = by(b);
      const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: 'base' });
      return cmp !== 0 ? cmp : a.name.localeCompare(b.name);
    });
  }, [students, q, filterBy, awards, schemes, settings.currentAcademicYear]);

  const counts = useMemo(() => ({
    total: students.length,
    current: students.filter((s) => s.status === 'Current').length,
    graduated: students.filter((s) => s.status === 'Graduated' || s.status === 'Alumni').length,
    other: students.filter((s) => !['Current', 'Graduated', 'Alumni'].includes(s.status)).length,
  }), [students]);

  const persist = (next: Student[]) => { setStudents(next); store.setStudents(next); };
  const openNew = () => { setEditing(null); setForm(emptyForm()); setOpen(true); };
  const openEdit = (s: Student) => { setEditing(s); const { id: _id, name: _n, ...rest } = s; setForm({ ...emptyForm(), ...rest }); setOpen(true); };
  const doSave = () => {
    const name = fullName(form);
    if (editing) persist(students.map((s) => s.id === editing.id ? { ...s, ...form, name } : s));
    else persist([{ id: store.uid(), ...form, name }, ...students]);
    setOpen(false); setConfirmSave(false);
  };
  const save = (e: React.FormEvent) => { e.preventDefault(); if (editing) { setConfirmSave(true); return; } doSave(); };
  const doDelete = () => { if (!confirmDelete) return; store.moveToTrash('student', confirmDelete.name, confirmDelete); persist(students.filter((s) => s.id !== confirmDelete.id)); setConfirmDelete(null); };
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const stats = [
    { label: 'Total Beneficiaries', value: counts.total, icon: Users, color: 'text-[#004080]', bg: 'bg-[#004080]/10' },
    { label: 'Current', value: counts.current, icon: UserCheck, color: 'text-emerald-600', bg: 'bg-emerald-50' },
    { label: 'Graduated / Alumni', value: counts.graduated, icon: GraduationCap, color: 'text-blue-600', bg: 'bg-blue-50' },
    { label: 'Other Statuses', value: counts.other, icon: Clock, color: 'text-amber-600', bg: 'bg-amber-50' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-[#004080]">Records Management</p>
          <h1 className="text-3xl font-bold text-slate-900 mt-1">Students & Beneficiaries</h1>
          <p className="text-slate-500 mt-1">Manage current and historical scholarship beneficiary records in a structured registry.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) await importCsv(f); e.target.value = ''; }} />
          <button onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-2 px-4 py-2.5 bg-white/80 border border-slate-200 text-slate-700 rounded-xl text-sm font-medium hover:bg-white"><Upload size={16} /> Import CSV</button>
          <button onClick={exportCsv} className="inline-flex items-center gap-2 px-4 py-2.5 bg-white/80 border border-slate-200 text-slate-700 rounded-xl text-sm font-medium hover:bg-white"><Download size={16} /> Export CSV (Excel)</button>
          <button onClick={openNew} className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#004080] text-white rounded-xl text-sm font-medium hover:bg-[#003366] shadow-sm transition-colors"><Plus size={16} /> Add Student</button>
        </div>
      </div>
      {importMsg && <div className={`px-4 py-3 rounded-xl text-sm border ${importMsg.toLowerCase().includes('fail') || importMsg.toLowerCase().includes('no valid') ? 'bg-amber-50 border-amber-200 text-amber-700' : 'bg-emerald-50 border-emerald-200 text-emerald-700'}`}>{importMsg}</div>}

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {stats.map((s) => { const Icon = s.icon; return (
          <div key={s.label} className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl p-4 shadow-sm">
            <div className="flex items-center justify-between"><div className={`${s.bg} ${s.color} w-10 h-10 rounded-xl flex items-center justify-center`}><Icon size={20} /></div><span className="text-2xl font-bold text-slate-900">{s.value}</span></div>
            <p className="text-sm text-slate-500 mt-3">{s.label}</p>
          </div>
        ); })}
      </div>

      <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/70">
          <div className="flex flex-col md:flex-row gap-3">
            <select value={filterBy} onChange={(e) => setFilterBy(e.target.value)} className="px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm md:w-56 outline-none focus:ring-2 focus:ring-[#004080]/20 focus:border-[#004080]">
              <option value="all">All Fields</option>
              <option value="name">Name</option>
              <option value="id">Student ID</option>
              <option value="programme">Programme</option>
              <option value="level">Level</option>
              <option value="status">Status</option>
              <option value="scholarship">Scholarship Type</option>
            </select>
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${filterBy === 'all' ? 'by name, ID, programme, level, status, scholarship...' : filterBy + '...'}`} className="w-full pl-9 pr-3 py-2.5 bg-white border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-[#004080]/30 focus:border-[#004080]" />
            </div>
            <div className="text-sm text-slate-500 whitespace-nowrap px-2 self-center">Showing <span className="font-semibold text-slate-800">{filtered.length}</span> of {students.length}</div>
          </div>
        </div>

        <div className="overflow-auto max-h-[65vh]">
          <table className="w-full min-w-[1200px] text-sm border-collapse">
            <thead className="sticky top-0 z-20"><tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <th className="text-left px-5 py-3.5 font-semibold text-xs uppercase tracking-wider sticky left-0 bg-slate-50 z-30">Student</th>
              <th className="text-left px-5 py-3.5 font-semibold text-xs uppercase tracking-wider">Programme & Department</th>
              <th className="text-left px-5 py-3.5 font-semibold text-xs uppercase tracking-wider">Level / Year</th>
              <th className="text-left px-5 py-3.5 font-semibold text-xs uppercase tracking-wider">Scholarship</th>
              <th className="text-left px-5 py-3.5 font-semibold text-xs uppercase tracking-wider">Contact</th>
              <th className="text-left px-5 py-3.5 font-semibold text-xs uppercase tracking-wider">Status</th>
              <th className="text-right px-5 py-3.5 font-semibold text-xs uppercase tracking-wider">Actions</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((s, idx) => { const lvl = computeLevel(s, settings.currentAcademicYear); const sch = studentSchemes(s.id); return (
                <tr key={s.id} className={`group hover:bg-[#004080]/[0.03] transition-colors ${idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/40'}`}>
                  <td className={`px-5 py-4 sticky left-0 z-10 ${idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'} group-hover:bg-[#f4f8ff] border-r border-slate-100`}><div className="flex items-center gap-3"><div className="w-10 h-10 rounded-full bg-[#004080]/10 text-[#004080] flex items-center justify-center font-semibold text-sm shrink-0">{initials(s.name)}</div><div><p className="font-semibold text-slate-900 whitespace-nowrap">{s.name}</p><p className="text-xs text-slate-500 whitespace-nowrap">{s.studentId}{s.gender ? ` • ${s.gender}` : ''}</p></div></div></td>
                  <td className="px-5 py-4 whitespace-nowrap"><p className="text-slate-800 font-medium">{s.programme || '—'}</p><p className="text-xs text-slate-500">{s.department || s.faculty || '—'}</p></td>
                  <td className="px-5 py-4 whitespace-nowrap"><p className="text-slate-800 font-medium">Level {lvl}</p><p className="text-xs text-slate-500">{s.admissionYear ? `Admitted ${s.admissionYear}` : '—'}{s.graduationYear ? ` • Grad ${s.graduationYear}` : ''}</p></td>
                  <td className="px-5 py-4 whitespace-nowrap"><div className="flex items-center gap-1.5">{sch.length ? sch.map((n) => <span key={n} className="inline-flex whitespace-nowrap text-[11px] px-2.5 py-1 rounded-full bg-[#004080]/8 text-[#004080] ring-1 ring-[#004080]/15">{n}</span>) : <span className="text-slate-400 text-xs">—</span>}</div></td>
                  <td className="px-5 py-4 whitespace-nowrap"><div className="space-y-1 text-slate-600"><div className="flex items-center gap-2"><Mail size={13} className="text-slate-400 shrink-0" /><span>{s.email || '—'}</span></div><div className="flex items-center gap-2"><Phone size={13} className="text-slate-400 shrink-0" /><span>{s.phone || '—'}</span></div>{(s.homeTown || s.region) && <div className="flex items-center gap-2"><MapPin size={13} className="text-slate-400 shrink-0" /><span>{[s.homeTown, s.region].filter(Boolean).join(', ')}</span></div>}</div></td>
                  <td className="px-5 py-4 whitespace-nowrap"><span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${statusStyle[s.status] || 'bg-slate-100 text-slate-600'}`}>{s.status}</span></td>
                  <td className="px-5 py-4"><div className="flex justify-end gap-1"><button onClick={() => openEdit(s)} className="p-2 rounded-lg hover:bg-[#004080]/10 text-slate-500 hover:text-[#004080] transition-colors" title="Edit"><Edit2 size={16} /></button><button onClick={() => setConfirmDelete(s)} className="p-2 rounded-lg hover:bg-red-50 text-slate-500 hover:text-red-600 transition-colors" title="Delete"><Trash2 size={16} /></button></div></td>
                </tr>
              ); })}
              {filtered.length === 0 && <tr><td colSpan={7} className="px-5 py-14 text-center"><div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3"><Users size={22} /></div><p className="font-medium text-slate-700">No students found</p><p className="text-sm text-slate-400 mt-1">Try adjusting your search or filters.</p></td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setOpen(false)}>
          <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 sticky top-0 bg-white z-10"><div><h2 className="text-lg font-semibold text-slate-900">{editing ? 'Edit Student' : 'Add Student'}</h2><p className="text-sm text-slate-500">Capture beneficiary identity, academic, and contact details.</p></div><button type="button" onClick={() => setOpen(false)} className="p-2 rounded-lg hover:bg-slate-100"><X size={18} /></button></div>
            <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-4">
              {([['Student ID','studentId'],['First Name','firstName'],['Middle Name','middleName'],['Last Name','lastName'],['Email','email'],['Phone','phone'],['Programme','programme'],['Department','department'],['Faculty/School','faculty'],['Admission Year','admissionYear'],['Graduation Year','graduationYear'],['Student Batch','studentBatch'],['Date of Birth','dateOfBirth'],['Home Town','homeTown'],['Region','region'],['District','district'],['Country','country']] as const).map(([label, key]) => (
                <label key={key} className="text-sm"><span className="block text-slate-600 mb-1 font-medium">{label}</span><input type={key==='dateOfBirth'?'date':'text'} required={['studentId','firstName','lastName'].includes(key)} value={(form as any)[key]} onChange={(e) => set(key, e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-[#004080]/20 focus:border-[#004080]" /></label>
              ))}
              <label className="text-sm"><span className="block text-slate-600 mb-1 font-medium">Gender</span><select value={form.gender} onChange={(e) => set('gender', e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg"><option>Female</option><option>Male</option></select></label>
              <label className="text-sm"><span className="block text-slate-600 mb-1 font-medium">Level</span><select value={form.level} onChange={(e) => set('level', e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg">{['100','200','300','400','500','600'].map(l => <option key={l}>{l}</option>)}</select></label>
              <label className="text-sm"><span className="block text-slate-600 mb-1 font-medium">Status</span><select value={form.status} onChange={(e) => set('status', e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg">{['Current','Past','Graduated','Alumni','Suspended','Withdrawn'].map(s => <option key={s}>{s}</option>)}</select></label>
              <label className="text-sm md:col-span-3"><span className="block text-slate-600 mb-1 font-medium">Notes</span><textarea value={form.notes} onChange={(e) => set('notes', e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg min-h-[90px] outline-none focus:ring-2 focus:ring-[#004080]/20 focus:border-[#004080]" /></label>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2 sticky bottom-0 bg-white"><button type="button" onClick={() => setOpen(false)} className="px-4 py-2.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">Cancel</button><button type="submit" className="px-4 py-2.5 rounded-lg bg-[#004080] text-white hover:bg-[#003366]">{editing ? 'Save Changes' : 'Add Student'}</button></div>
          </form>
        </div>
      )}
      <ConfirmDialog open={!!confirmDelete} title="Delete student record?" message={`"${confirmDelete?.name || ''}" will be moved to the recycle bin. You can restore it before the retention period expires.`} confirmLabel="Move to Recycle Bin" danger onConfirm={doDelete} onCancel={() => setConfirmDelete(null)} />
      <ConfirmDialog open={confirmSave} title="Save changes?" message="Confirm you want to update this student record." confirmLabel="Save Changes" onConfirm={doSave} onCancel={() => setConfirmSave(false)} />
    </div>
  );
}
