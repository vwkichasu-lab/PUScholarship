import { useEffect, useMemo, useState } from 'react';
import { FileText, Search, Eye, X, Printer, Download } from 'lucide-react';
import { toPng } from 'html-to-image';
import { store } from '../lib/store';
import type { GeneratedLetter } from '../types';

export default function LetterHistory() {
  const [letters, setLetters] = useState<GeneratedLetter[]>(store.getLetters());
  const [students, setStudents] = useState(store.getStudents());
  const [awards, setAwards] = useState(store.getAwards());
  const [q, setQ] = useState('');
  const [view, setView] = useState<GeneratedLetter | null>(null);

  useEffect(() => {
    const sync = () => { setLetters(store.getLetters()); setStudents(store.getStudents()); setAwards(store.getAwards()); };
    sync();
    window.addEventListener('pusms-update', sync); window.addEventListener('focus', sync);
    return () => { window.removeEventListener('pusms-update', sync); window.removeEventListener('focus', sync); };
  }, []);

  const rows = useMemo(() => {
    const ql = q.toLowerCase().trim();
    return letters.map((l) => {
      const st = students.find((s) => s.id === l.studentId);
      const aw = awards.find((a) => a.id === l.awardId);
      return { ...l, student: st, award: aw };
    }).filter((r) => !ql || `${r.student?.name} ${r.student?.studentId} ${r.reference} ${r.signatoryName} ${r.letterDate}`.toLowerCase().includes(ql));
  }, [letters, students, awards, q]);

  const selectedStudent = view ? students.find((s) => s.id === view.studentId) : null;
  const selectedAward = view ? awards.find((a) => a.id === view.awardId) : null;
  const displayDate = view?.letterDate ? new Date(view.letterDate).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';

  const downloadPng = async () => {
    const node = document.getElementById('history-letter-view');
    if (!node) return;
    const dataUrl = await toPng(node, { cacheBust: true, pixelRatio: 2, backgroundColor: '#ffffff' });
    const a = document.createElement('a'); a.href = dataUrl; a.download = `${selectedStudent?.studentId || 'letter'}-${view?.reference || 'history'}.png`; a.click();
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-[#004080]">Letters</p>
        <h1 className="text-3xl font-bold text-slate-900 mt-1">Generated Letter History</h1>
        <p className="text-slate-500 mt-1">View previously generated scholarship letters and their details.</p>
      </div>

      <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/70 flex flex-col md:flex-row md:items-center gap-3 justify-between">
          <div className="flex items-center gap-2 font-semibold text-slate-900"><FileText size={18} className="text-[#004080]" /> Letter Records <span className="text-sm font-normal text-slate-500">({rows.length})</span></div>
          <div className="relative w-full md:w-80">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by student, ID, reference..." className="w-full pl-9 pr-3 py-2.5 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-[#004080]/20" />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm border-collapse">
            <thead><tr className="bg-slate-50/90 text-slate-500 border-b border-slate-200">
              <th className="text-left px-5 py-3 text-xs uppercase tracking-wider font-semibold">Student</th>
              <th className="text-left px-5 py-3 text-xs uppercase tracking-wider font-semibold">Reference</th>
              <th className="text-left px-5 py-3 text-xs uppercase tracking-wider font-semibold">Letter Date</th>
              <th className="text-left px-5 py-3 text-xs uppercase tracking-wider font-semibold">Signatory</th>
              <th className="text-left px-5 py-3 text-xs uppercase tracking-wider font-semibold">Generated</th>
              <th className="text-right px-5 py-3 text-xs uppercase tracking-wider font-semibold">Action</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-[#004080]/[0.03]">
                  <td className="px-5 py-3"><div className="font-medium text-slate-900">{r.student?.name || 'Unknown'}</div><div className="text-xs text-slate-500">{r.student?.studentId || '—'}</div></td>
                  <td className="px-5 py-3 text-slate-700">{r.reference}</td>
                  <td className="px-5 py-3 text-slate-600">{r.letterDate ? new Date(r.letterDate).toLocaleDateString() : '—'}</td>
                  <td className="px-5 py-3 text-slate-600"><div>{r.signatoryName}</div><div className="text-xs text-slate-400">{r.signatoryTitle}</div></td>
                  <td className="px-5 py-3 text-slate-500">{new Date(r.generatedAt).toLocaleString()}</td>
                  <td className="px-5 py-3 text-right"><button onClick={() => setView(r)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs"><Eye size={14}/> View</button></td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={6} className="px-5 py-12 text-center text-slate-400">No generated letters found.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {view && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setView(null)}>
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-h-[95vh] overflow-auto w-full max-w-[920px]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
              <div><h2 className="font-semibold text-slate-900">Letter Preview</h2><p className="text-sm text-slate-500">{view.reference} — {selectedStudent?.name}</p></div>
              <div className="flex gap-2">
                <button onClick={downloadPng} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-sm hover:bg-slate-50"><Download size={15}/> PNG</button>
                <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-sm hover:bg-slate-50"><Printer size={15}/> Print</button>
                <button onClick={() => setView(null)} className="p-2 rounded-lg hover:bg-slate-100"><X size={18}/></button>
              </div>
            </div>
            <div className="p-4 bg-slate-100 overflow-auto">
              <div id="history-letter-view" className="bg-white mx-auto shadow-lg" style={{ width: '210mm', minHeight: '297mm', height: '297mm', padding: '16mm 16mm 28mm', position: 'relative', fontFamily: 'Georgia, "Times New Roman", serif', color: '#1f2937', overflow: 'hidden' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, marginBottom: 14 }}>
                  <img src="/pentecost-logo.jpg" alt="Pentecost University" style={{ width: 74, height: 74, objectFit: 'contain' }} />
                  <div style={{ textAlign: 'center' }}>
                    <h1 style={{ margin: 0, color: '#1f3763', fontFamily: 'Arial, sans-serif', fontSize: 26, letterSpacing: 0.4 }}>PENTECOST UNIVERSITY</h1>
                    <p style={{ margin: '1px 0', fontFamily: 'Arial, sans-serif', fontSize: 11 }}>P.O. Box KN 1739, Kaneshie, Accra-Ghana</p>
                    <p style={{ margin: '1px 0', fontFamily: 'Arial, sans-serif', fontSize: 11 }}>Tel: 0302417057/8, Website: www.pentvars.edu.gh</p>
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 12.5, marginBottom: 12 }}><span>{view.reference}</span><span>{displayDate}</span></div>
                <div style={{ fontWeight: 700, textTransform: 'uppercase', lineHeight: 1.25, marginBottom: 12, fontSize: 12.5 }}>{(selectedStudent?.name || '').toUpperCase()} ({selectedStudent?.studentId})<br/>{selectedStudent?.programme}<br/>PENTECOST UNIVERSITY<br/>{(selectedStudent?.homeTown || 'SOWUTUOM').toUpperCase()} - {(selectedStudent?.region || 'ACCRA').toUpperCase()}</div>
                <p style={{ fontSize: 13.5, margin: '0 0 8px' }}>Dear {selectedStudent?.firstName ? selectedStudent.firstName.charAt(0).toUpperCase() + selectedStudent.firstName.slice(1).toLowerCase() : 'Student'},</p>
                <div style={{ textAlign: 'center', fontWeight: 700, textTransform: 'uppercase', fontSize: 13.5, margin: '8px 0 10px' }}>Pentecost University Bursary Award {selectedAward?.academicYear || ''} Academic Year</div>
                <div style={{ whiteSpace: 'pre-line', fontSize: 12.6, lineHeight: 1.35 }}>{view.body}</div>
                <div style={{ marginTop: 12, fontWeight: 700, fontSize: 12.5 }}>
                  <p style={{ margin: '0 0 4px' }}>Yours faithfully,</p>
                  <div style={{ width: 220, height: 44, borderBottom: '1px solid #111', marginBottom: 4 }} />
                  <div>{view.signatoryName}</div>
                  <div style={{ fontWeight: 700 }}>{view.signatoryTitle}</div>
                  <div style={{ marginTop: 4 }}>CC:</div>
                  <ul style={{ margin: '2px 0 0 18px', fontWeight: 400, lineHeight: 1.3 }}><li>Chairman, Scholarship</li><li>Pro-VC</li><li>Registrar</li><li>Director of Finance</li></ul>
                </div>
                <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 34, background: '#1f3763', borderTop: '5px solid #d7a928' }} />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
