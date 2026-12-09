import { useEffect, useMemo, useRef, useState } from 'react';
import { Printer, FileText, Save, Upload, Mail, MessageCircle, Link2, Download, Image as ImageIcon, Search } from 'lucide-react';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { store, defaultLetterBody } from '../lib/store';
import { apiFetch } from '../lib/http';
import type { GeneratedLetter } from '../types';

export default function Letters() {
  const [students, setStudents] = useState(store.getStudents());
  const [schemes, setSchemes] = useState(store.getSchemes());
  const [awards, setAwards] = useState(store.getAwards());
  const [awardId, setAwardId] = useState(store.getAwards()[0]?.id || '');
  const [studentId, setStudentId] = useState('');
  const [query, setQuery] = useState('');
  const [openList, setOpenList] = useState(false);
  const [reference, setReference] = useState('');
  const [letterDate, setLetterDate] = useState(new Date().toISOString().slice(0, 10));
  const [signatoryName, setSignatoryName] = useState('REV. AUGUSTINE ARTHUR-NORMAN');
  const [signatoryTitle, setSignatoryTitle] = useState('SCHOLARSHIP COORDINATOR');
  const [coveragePct, setCoveragePct] = useState(100);
  const [body, setBody] = useState('');
  const [signature, setSignature] = useState<string | null>(null);
  const [printLetterhead, setPrintLetterhead] = useState(false);
  // letter history is on its own page; keep save for record tracking
  const [sendMsg, setSendMsg] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sync = () => { setStudents(store.getStudents()); setSchemes(store.getSchemes()); setAwards(store.getAwards()); };
    window.addEventListener('pusms-update', sync); window.addEventListener('focus', sync);
    return () => { window.removeEventListener('pusms-update', sync); window.removeEventListener('focus', sync); };
  }, []);

  // The picker lists EVERY student (searchable), not just awarded ones — a newly
  // added student must be selectable here. Their award, if any, is attached.
  const filteredStudents = useMemo(() => {
    const q = query.toLowerCase().trim();
    const base = [...students].sort((a, b) => a.name.localeCompare(b.name));
    if (!q) return base;
    return base.filter((s) => {
      const aw = awards.find((a) => a.studentId === s.id);
      const sc = schemes.find((x) => x.id === aw?.schemeId);
      return `${s.name} ${s.firstName} ${s.lastName} ${s.studentId} ${s.programme} ${sc?.name || ''} ${aw?.awardReference || ''}`.toLowerCase().includes(q);
    });
  }, [students, awards, schemes, query]);

  const award = useMemo(() => awards.find((a) => a.id === awardId), [awards, awardId]);
  const student = useMemo(() => students.find((s) => s.id === (studentId || award?.studentId)), [students, studentId, award]);
  const scheme = useMemo(() => schemes.find((s) => s.id === award?.schemeId), [schemes, award]);
  const canGenerate = !!(student && award && scheme);

  useEffect(() => {
    if (!award || !scheme) { setReference(''); setBody(''); return; }
    setReference(award.awardReference || `PU/BA/${String(award.id).replace(/\D/g, '').slice(-3).padStart(3, '0')}/${new Date().toLocaleDateString('en-GB', { month: '2-digit', year: '2-digit' })}`);
    setCoveragePct(award.coveragePercentage || scheme.defaultCoveragePercentage || 100);
    setBody(defaultLetterBody({ ...award, coveragePercentage: award.coveragePercentage || scheme.defaultCoveragePercentage || 100 }, scheme, award.academicYear));
  }, [awardId, awards, schemes]); // eslint-disable-line

  useEffect(() => {
    if (!award || !scheme) return;
    setBody(defaultLetterBody({ ...award, coveragePercentage: coveragePct }, scheme, award.academicYear));
  }, [coveragePct]); // eslint-disable-line

  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpenList(false); };
    document.addEventListener('mousedown', onDown); return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const saveLetter = () => {
    if (!award || !student) return;
    const entry: GeneratedLetter = { id: store.uid(), awardId: award.id, studentId: student.id, reference, letterDate, signatoryName, signatoryTitle, body, generatedAt: new Date().toISOString() };
    store.setLetters([entry, ...store.getLetters()]);
    store.addNotification({ title: 'Letter generated', message: `Letter ${reference} generated for ${student.name}.`, type: 'success', link: '/letter-history' });
  };

  const withLetterheadForExport = async <T,>(fn: () => Promise<T>) => {
    const node = document.getElementById('letter-print-area');
    const hadPlain = node?.classList.contains('print-plain');
    node?.classList.remove('print-plain');
    await new Promise(r => setTimeout(r, 60));
    try { return await fn(); } finally { if (hadPlain) node?.classList.add('print-plain'); }
  };

  const downloadWord = async () => {
    if (!canGenerate) return;
    await withLetterheadForExport(async () => {
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Letter</title></head><body>${document.getElementById('letter-print-area')?.outerHTML || ''}</body></html>`;
      const blob = new Blob([html], { type: 'application/msword' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${student?.studentId || 'letter'}-scholarship-letter.doc`; a.click(); URL.revokeObjectURL(a.href);
    });
  };
  const downloadPng = async () => {
    if (!canGenerate) return;
    const node = document.getElementById('letter-print-area');
    if (!node) return;
    await withLetterheadForExport(async () => {
      const dataUrl = await toPng(node, { cacheBust: true, pixelRatio: 2, backgroundColor: '#ffffff' });
      const a = document.createElement('a'); a.href = dataUrl; a.download = `${student?.studentId || 'letter'}-scholarship-letter.png`; a.click();
    });
  };
  const downloadPdf = async () => {
    if (!canGenerate) return;
    const node = document.getElementById('letter-print-area');
    if (!node) return;
    await withLetterheadForExport(async () => {
      const dataUrl = await toPng(node, { cacheBust: true, pixelRatio: 2, backgroundColor: '#ffffff' });
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      pdf.addImage(dataUrl, 'PNG', 0, 0, 210, 297, undefined, 'FAST');
      pdf.save(`${student?.studentId || 'letter'}-scholarship-letter.pdf`);
    });
  };

  const printLetter = () => {
    if (!canGenerate) return;
    saveLetter();
    const node = document.getElementById('letter-print-area');
    const hadPlain = node?.classList.contains('print-plain');
    if (!printLetterhead) node?.classList.add('print-plain'); else node?.classList.remove('print-plain');
    setTimeout(() => { window.print(); setTimeout(() => { if (hadPlain) node?.classList.add('print-plain'); else node?.classList.remove('print-plain'); }, 300); }, 120);
  };
  const onSig = (file?: File) => { if (!file) return; const r = new FileReader(); r.onload = () => setSignature(String(r.result)); r.readAsDataURL(file); };

  const sendEmail = async () => {
    if (!canGenerate) return;
    setSendMsg(null);
    const settings = store.getSettings();
    const message = `Dear ${student.firstName || 'Student'}, your scholarship award letter (${reference}) is ready. Please contact the Scholarship Office for the official copy.`;
    try {
      const payload = { to: [student.email], subject: `Scholarship Award Letter - ${student.name}`, text: `${message}\n\nReference: ${reference}\nDate: ${letterDate}` };
      const r = await apiFetch('/api/send-email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error || 'Failed');
      setSendMsg('EMAIL sent from app.');
    } catch (e: any) { setSendMsg(`Failed: ${e.message}. Check Settings > Integrations and run npm run server.`); }
  };

  const openWhatsApp = () => {
    if (!canGenerate) return;
    const phone = (student.phone || '').replace(/\D/g, '');
    if (!phone) { setSendMsg('Failed: Student has no phone number.'); return; }
    const intl = phone.startsWith('0') ? `233${phone.slice(1)}` : phone.startsWith('233') ? phone : phone;
    const text = `Subject: Scholarship Award Letter - ${student.name}\n\nDear ${student.firstName || 'Student'},\n\nYour scholarship award letter (${reference}) is ready. Please contact the Scholarship Office for the official copy.\n\nReference: ${reference}\nDate: ${letterDate}`;
    window.open(`https://wa.me/${intl}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
    setSendMsg('WhatsApp opened with a prefilled scholarship message.');
  };

  const copyShare = async () => {
    if (!canGenerate) return;
    const text = `Scholarship letter ${reference} for ${student?.name || ''} (${student?.studentId || ''}) is ready. Date: ${letterDate}.`;
    await navigator.clipboard?.writeText(text);
    setSendMsg('Share message copied. You can paste it into email/SMS/Drive share.');
  };

  const uploadDrive = async () => {
    if (!canGenerate) return;
    setSendMsg(null);
    try {
      const node = document.getElementById('letter-print-area');
      if (!node) throw new Error('Letter not found');
      const dataUrl = await withLetterheadForExport(async () => toPng(node, { cacheBust: true, pixelRatio: 2, backgroundColor: '#ffffff' }));
      const settings = store.getSettings();
      const r = await apiFetch('/api/upload-drive', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: `${student.studentId || 'letter'}-scholarship-letter.png`, dataBase64: dataUrl, folder: settings.googleDriveFolder }) });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error || 'Upload failed');
      const link = d.link || d.url || d.webViewLink || '';
      if (link) await navigator.clipboard?.writeText(link);
      setSendMsg(link ? `Uploaded to Drive. Link copied: ${link}` : 'Uploaded to Drive.');
    } catch (e: any) { setSendMsg(`Drive upload failed: ${e.message}. Configure GOOGLE_DRIVE_UPLOAD_URL on the server.`); }
  };

  const selectedLabel = student ? `${student.studentId} - ${student.name}` : '';
  const displayDate = letterDate ? new Date(letterDate).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';

  return (
    <div className="space-y-6 print:space-y-0">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 print:hidden">
        <div><p className="text-sm font-medium text-[#004080]">Letters</p><h1 className="text-3xl font-bold text-slate-900 mt-1">Scholarship Letter Generator</h1><p className="text-slate-500 mt-1">Select beneficiary, edit letter, upload signature, export, or send directly from PUSMS.</p></div>
        <div className="flex flex-wrap gap-2">
          <button onClick={saveLetter} disabled={!canGenerate} className="inline-flex items-center gap-2 px-3 py-2.5 bg-white/80 border border-slate-200 rounded-xl text-sm font-medium hover:bg-white disabled:opacity-50 disabled:cursor-not-allowed"><Save size={16}/> Save</button>
          <button onClick={downloadWord} disabled={!canGenerate} className="inline-flex items-center gap-2 px-3 py-2.5 bg-white/80 border border-slate-200 rounded-xl text-sm font-medium hover:bg-white disabled:opacity-50 disabled:cursor-not-allowed"><Download size={16}/> Word</button>
          <button onClick={downloadPdf} disabled={!canGenerate} className="inline-flex items-center gap-2 px-3 py-2.5 bg-white/80 border border-slate-200 rounded-xl text-sm font-medium hover:bg-white disabled:opacity-50 disabled:cursor-not-allowed"><FileText size={16}/> PDF</button>
          <button onClick={downloadPng} disabled={!canGenerate} className="inline-flex items-center gap-2 px-3 py-2.5 bg-white/80 border border-slate-200 rounded-xl text-sm font-medium hover:bg-white disabled:opacity-50 disabled:cursor-not-allowed"><ImageIcon size={16}/> PNG</button>
          <button onClick={printLetter} disabled={!canGenerate} className="inline-flex items-center gap-2 px-3 py-2.5 bg-[#004080] text-white rounded-xl text-sm font-medium hover:bg-[#003366] disabled:opacity-50 disabled:cursor-not-allowed"><Printer size={16}/> Print</button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[420px_1fr] gap-6 print:block">
        <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl p-5 shadow-sm space-y-4 print:hidden">
          <div className="relative" ref={wrapRef}>
            <label className="text-sm block"><span className="block text-slate-600 mb-1 font-medium">Select Beneficiary</span>
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={openList ? query : (query || selectedLabel)} onChange={(e) => { setQuery(e.target.value); setOpenList(true); }} onFocus={() => { setQuery(''); setOpenList(true); }} placeholder="Search by name, ID, programme..." className="w-full pl-9 pr-3 py-2.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-[#004080]/30" />
              </div>
            </label>
            {openList && <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-xl max-h-72 overflow-y-auto">
              {filteredStudents.map((s) => { const aw = awards.find((a) => a.studentId === s.id); const sc = schemes.find((x) => x.id === aw?.schemeId); const active = (studentId || award?.studentId) === s.id; return (
                <button key={s.id} onClick={() => { setStudentId(s.id); setAwardId(aw?.id || ''); setQuery(''); setOpenList(false); }} className={`w-full text-left px-3 py-2.5 hover:bg-slate-50 border-b border-slate-100 ${active ? 'bg-[#004080]/5' : ''}`}>
                  <div className="text-sm font-medium text-slate-900">{s.studentId} - {s.name}</div>
                  <div className="text-xs text-slate-500">{s.programme} • {sc ? sc.name : 'No award yet'}</div>
                </button>
              ); })}
              {filteredStudents.length === 0 && <div className="px-3 py-3 text-sm text-slate-400">No matching student found.</div>}
            </div>}
          </div>

          {student && <div className="text-sm bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-600 space-y-1">
            <div><span className="text-slate-400">Student:</span> <span className="font-medium text-slate-800">{student.name}</span></div>
            <div><span className="text-slate-400">ID/Programme:</span> {student.studentId} • {student.programme}</div>
            <div><span className="text-slate-400">Scheme:</span> {scheme?.name || '—'}</div>
          </div>}

          {student && !award && <div className="text-sm bg-amber-50 border border-amber-200 rounded-xl p-3 text-amber-700">
            No scholarship award recorded for this student yet. Record an award in <span className="font-medium">Awards &amp; Beneficiary History</span> to auto-fill and generate their letter.
          </div>}

          <div className="grid grid-cols-2 gap-3 text-sm">
            <label><span className="block text-slate-600 mb-1">Reference</span><input value={reference} onChange={e => setReference(e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
            <label><span className="block text-slate-600 mb-1">Date</span><input type="date" value={letterDate} onChange={e => setLetterDate(e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
            <label><span className="block text-slate-600 mb-1">Scholarship %</span><input type="number" min={0} max={100} value={coveragePct} onChange={e => setCoveragePct(Number(e.target.value))} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
            <label><span className="block text-slate-600 mb-1">Digital Signature</span><label className="flex items-center gap-2 px-3 py-2.5 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50"><Upload size={15}/> <span className="truncate">{signature ? 'Change signature' : 'Upload signature'}</span><input type="file" accept="image/*" className="hidden" onChange={e => onSig(e.target.files?.[0])} /></label></label>
            <label className="col-span-2"><span className="block text-slate-600 mb-1">Signatory Name</span><input value={signatoryName} onChange={e => setSignatoryName(e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
            <label className="col-span-2"><span className="block text-slate-600 mb-1">Signatory Title</span><input value={signatoryTitle} onChange={e => setSignatoryTitle(e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg" /></label>
          </div>
          <label className="text-sm block"><span className="block text-slate-600 mb-1">Letter Body</span><textarea value={body} onChange={e => setBody(e.target.value)} className="w-full px-3 py-2.5 border border-slate-200 rounded-lg min-h-[190px] outline-none focus:ring-2 focus:ring-[#004080]/30" /></label>
          <label className="inline-flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={printLetterhead} onChange={e => setPrintLetterhead(e.target.checked)} /> Show letterhead/footer in print preview (off = print on university letterhead paper)</label>

          <div className="grid grid-cols-2 gap-2 pt-2">
            <button onClick={sendEmail} disabled={!canGenerate} className="inline-flex items-center justify-center gap-2 px-3 py-2.5 border border-slate-200 rounded-lg text-sm hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"><Mail size={15}/> Send Email</button>
            <button onClick={openWhatsApp} disabled={!canGenerate} className="inline-flex items-center justify-center gap-2 px-3 py-2.5 border border-slate-200 rounded-lg text-sm hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"><MessageCircle size={15}/> Open WhatsApp</button>
            <button onClick={uploadDrive} disabled={!canGenerate} className="inline-flex items-center justify-center gap-2 px-3 py-2.5 border border-slate-200 rounded-lg text-sm hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"><Upload size={15}/> Upload to Drive</button>
            <button onClick={copyShare} disabled={!canGenerate} className="inline-flex items-center justify-center gap-2 px-3 py-2.5 border border-slate-200 rounded-lg text-sm hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"><Link2 size={15}/> Copy Share Msg</button>
          </div>
          {sendMsg && <p className={`text-xs ${sendMsg.includes('Failed') ? 'text-amber-600' : 'text-emerald-600'}`}>{sendMsg}</p>}
          <p className="text-xs text-slate-400">Email sends through the PUSMS server API (configure in Settings, run <code>npm run server</code>). WhatsApp opens your installed WhatsApp app with a prefilled scholarship message. Downloads/soft copies include letterhead; printing defaults to letterhead paper.</p>
        </div>

        <div className="bg-slate-200/60 p-4 rounded-2xl overflow-auto print:p-0 print:bg-white print:overflow-visible">
          <div id="letter-print-area" className={`${!printLetterhead ? 'print-plain' : ''} bg-white mx-auto shadow-lg print:shadow-none`} style={{ width: '210mm', minHeight: '297mm', height: '297mm', padding: '16mm 16mm 28mm', position: 'relative', fontFamily: 'Georgia, "Times New Roman", serif', color: '#1f2937', overflow: 'hidden' }}>
            <div className="letterhead" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, marginBottom: 14 }}>
              <img src="/pentecost-logo.jpg" alt="Pentecost University" style={{ width: 74, height: 74, objectFit: 'contain' }} />
              <div style={{ textAlign: 'center' }}>
                <h1 style={{ margin: 0, color: '#1f3763', fontFamily: 'Arial, sans-serif', fontSize: 26, letterSpacing: 0.4 }}>PENTECOST UNIVERSITY</h1>
                <p style={{ margin: '1px 0', fontFamily: 'Arial, sans-serif', fontSize: 11 }}>P.O. Box KN 1739, Kaneshie, Accra-Ghana</p>
                <p style={{ margin: '1px 0', fontFamily: 'Arial, sans-serif', fontSize: 11 }}>Tel: 0302417057/8, Website: www.pentvars.edu.gh</p>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 12.5, marginBottom: 12 }}><span>{reference}</span><span>{displayDate}</span></div>
            <div style={{ fontWeight: 700, textTransform: 'uppercase', lineHeight: 1.25, marginBottom: 12, fontSize: 12.5 }}>{(student?.name || '').toUpperCase()} ({student?.studentId})<br/>{student?.programme}<br/>PENTECOST UNIVERSITY<br/>{(student?.homeTown || 'SOWUTUOM').toUpperCase()} - {(student?.region || 'ACCRA').toUpperCase()}</div>
            <p style={{ fontSize: 13.5, margin: '0 0 8px' }}>Dear {student?.firstName ? student.firstName.charAt(0).toUpperCase() + student.firstName.slice(1).toLowerCase() : 'Student'},</p>
            <div style={{ textAlign: 'center', fontWeight: 700, textTransform: 'uppercase', fontSize: 13.5, margin: '8px 0 10px' }}>Pentecost University Bursary Award {award?.academicYear || ''} Academic Year</div>
            <div style={{ whiteSpace: 'pre-line', fontSize: 12.6, lineHeight: 1.35 }}>{body}</div>

            <div style={{ marginTop: 12, fontWeight: 700, fontSize: 12.5 }}>
              <p style={{ margin: '0 0 4px' }}>Yours faithfully,</p>
              <div style={{ width: 220, height: 44, borderBottom: '1px solid #111', marginBottom: 4, display: 'flex', alignItems: 'end' }}>{signature && <img src={signature} alt="Signature" style={{ maxWidth: 210, maxHeight: 42, objectFit: 'contain' }} />}</div>
              <div>{signatoryName}</div>
              <div style={{ fontWeight: 700 }}>{signatoryTitle}</div>
              <div style={{ marginTop: 4 }}>CC:</div>
              <ul style={{ margin: '2px 0 0 18px', fontWeight: 400, lineHeight: 1.3 }}><li>Chairman, Scholarship</li><li>Pro-VC</li><li>Registrar</li><li>Director of Finance</li></ul>
            </div>

            <div className="letter-footer" style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 34, background: '#1f3763', borderTop: '5px solid #d7a928' }} />
          </div>
        </div>
      </div>

    </div>
  );
}
