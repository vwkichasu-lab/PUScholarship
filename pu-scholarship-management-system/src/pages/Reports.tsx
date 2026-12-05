import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Download, FileSpreadsheet, GraduationCap, Users, Info, ChevronLeft, ChevronRight, ChevronDown, Eye, EyeOff, Layers, Database } from 'lucide-react';
import { store } from '../lib/store';

function downloadCsv(filename: string, rows: string[][]) {
  const csv = rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); URL.revokeObjectURL(url);
}

const yearStart = (y: string) => { const m = String(y || '').match(/(\d{4})/); return m ? parseInt(m[1], 10) : 9999; };
const sortYears = (years: string[]) => Array.from(new Set(years.filter(Boolean))).sort((a, b) => yearStart(a) - yearStart(b) || a.localeCompare(b));

type ChartItem = { key: string; label: string; value: number; subLabel?: string; tooltipLines?: string[]; badge?: string };

function BarChartCard({
  title, subtitle, icon, items, color, totalLabel, totalValue, note, defaultWindow = 5,
}: {
  title: string; subtitle: string; icon: ReactNode; items: ChartItem[]; color: { from: string; mid: string; to: string; soft: string; text: string; ring: string };
  totalLabel?: string; totalValue?: string | number; note?: string; defaultWindow?: number;
}) {
  const [showAll, setShowAll] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const pageSize = defaultWindow;
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const latestPage = totalPages - 1;
  const [page, setPage] = useState(latestPage);
  const activePage = Math.min(page, totalPages - 1);
  const visible = showAll ? items : items.slice(activePage * pageSize, activePage * pageSize + pageSize);
  const max = Math.max(1, ...items.map(i => i.value));

  useEffect(() => { setPage(latestPage); }, [latestPage, items.length]);

  return (
    <div className="bg-white/80 backdrop-blur-md border border-white/70 rounded-2xl shadow-sm overflow-hidden">
      <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div className="flex items-center gap-2">
          <div className={`w-10 h-10 rounded-xl ${color.soft} ${color.text} flex items-center justify-center`}>{icon}</div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">{title}</h2>
            <p className="text-sm text-slate-500">{subtitle}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {totalLabel !== undefined && (
            <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-[11px] uppercase tracking-wide text-slate-500">{totalLabel}</p>
              <p className="text-lg font-bold text-[#002855]">{totalValue}</p>
            </div>
          )}
          {!collapsed && items.length > pageSize && (
            <div className="flex items-center gap-2">
              {!showAll && (
                <>
                  <button onClick={() => setPage(p => Math.max(0, p - 1))} disabled={activePage === 0} className="p-2 rounded-lg border border-slate-200 bg-white disabled:opacity-40 hover:bg-slate-50" title="Previous"><ChevronLeft size={16} /></button>
                  <span className="text-xs text-slate-500 min-w-[70px] text-center">{activePage + 1} / {totalPages}</span>
                  <button onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))} disabled={activePage >= totalPages - 1} className="p-2 rounded-lg border border-slate-200 bg-white disabled:opacity-40 hover:bg-slate-50" title="Next"><ChevronRight size={16} /></button>
                </>
              )}
              <button onClick={() => { setShowAll(v => !v); setPage(latestPage); }} className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50">{showAll ? 'Show recent' : 'View all'}</button>
            </div>
          )}
          <button onClick={() => setCollapsed(v => !v)} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50">
            <ChevronDown size={16} className={`transition-transform ${collapsed ? '' : 'rotate-180'}`} /> {collapsed ? 'Expand' : 'Collapse'}
          </button>
        </div>
      </div>

      {!collapsed && <div className="p-5 sm:p-6">
        <div className="grid grid-cols-1 xl:grid-cols-[1.6fr_1fr] gap-6 items-start">
          <div className="min-w-0">
            <div className="overflow-x-auto pb-2">
              <div style={{ minWidth: `${Math.max(520, visible.length * 110)}px` }}>
                <div className="relative h-[340px] sm:h-[380px] px-2">
                  <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
                    {[...Array(5)].map((_, i) => (
                      <div key={i} className="flex items-center gap-3">
                        <span className="w-6 text-[11px] text-slate-400 text-right">{Math.round((max * (4 - i)) / 4)}</span>
                        <div className="flex-1 border-t border-dashed border-slate-200" />
                      </div>
                    ))}
                  </div>
                  <div className="absolute left-9 right-0 top-3 bottom-8 flex items-end gap-3 sm:gap-5">
                    {visible.map((item) => {
                      const h = max > 0 ? (item.value / max) * 100 : 0;
                      const barHeight = item.value === 0 ? 2 : Math.max(8, h);
                      return (
                        <div key={item.key} className="flex-1 min-w-[72px] max-w-[140px] flex flex-col items-center justify-end h-full group">
                          <div className="mb-2 flex flex-col items-center">
                            <div className="px-2.5 py-1 rounded-full bg-[#002855] text-white text-xs font-bold shadow-sm">{item.value}</div>
                            <div className="mt-1 w-px h-3 bg-slate-300" />
                          </div>
                          <div className="w-full relative" style={{ height: `${barHeight}%` }}>
                            <div className="absolute inset-0 rounded-t-[14px] rounded-b-[6px] border shadow-[0_10px_20px_rgba(0,64,128,0.12)]" style={{ background: `linear-gradient(to top, ${color.from}, ${color.mid}, ${color.to})`, borderColor: `${color.to}66` }} />
                            <div className="absolute inset-x-[10%] top-2 h-3 rounded-full bg-white/25" />
                            <div className="absolute inset-y-2 left-2 w-2 rounded-full bg-white/15" />
                            <div className="absolute -top-12 left-1/2 -translate-x-1/2 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity pointer-events-none z-10">
                              <div className="bg-slate-900 text-white text-[11px] rounded-lg px-3 py-2 shadow-lg whitespace-nowrap">
                                <div className="font-semibold">{item.label}</div>
                                <div>Count: {item.value}</div>
                                {(item.tooltipLines || []).map((l, i) => <div key={i}>{l}</div>)}
                              </div>
                            </div>
                            <button className={`absolute inset-0 w-full h-full rounded-t-[14px] rounded-b-[6px] focus:outline-none focus:ring-2 ${color.ring}`} aria-label={`${item.label}: ${item.value}`} />
                          </div>
                          <div className="mt-3 text-center px-1">
                            <div className="text-xs sm:text-sm font-semibold text-slate-800 whitespace-nowrap">{item.label}</div>
                            {item.subLabel && <div className="text-[11px] text-slate-500 truncate max-w-[120px]">{item.subLabel}</div>}
                          </div>
                        </div>
                      );
                    })}
                    {visible.length === 0 && <div className="w-full h-full flex items-center justify-center text-sm text-slate-400">No data.</div>}
                  </div>
                </div>
                <div className="ml-9 mt-2 flex items-center gap-4 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-2"><span className="w-3 h-3 rounded-sm" style={{ background: `linear-gradient(to top, ${color.from}, ${color.to})` }} /> {totalLabel || 'Count'}</span>
                </div>
              </div>
            </div>
            {note && <div className="mt-4 flex items-start gap-2 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-3"><Info size={14} className="mt-0.5 shrink-0 text-[#004080]" /><p>{note}</p></div>}
          </div>

          <div className="space-y-3">
            {visible.map((item) => (
              <div key={item.key} className="rounded-xl border border-slate-200 bg-gradient-to-r from-white to-slate-50 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{item.label}</p>
                    {item.subLabel && <p className="text-xs text-slate-500 mt-0.5 truncate">{item.subLabel}</p>}
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-2xl font-bold leading-none" style={{ color: color.from }}>{item.value}</p>
                    <p className="text-[11px] text-slate-500 mt-1">count</p>
                  </div>
                </div>
              </div>
            ))}
            {visible.length === 0 && <p className="text-sm text-slate-400">No data yet.</p>}
          </div>
        </div>
      </div>}
    </div>
  );
}

export default function Reports() {
  const students = store.getStudents();
  const schemes = store.getSchemes();
  const awards = store.getAwards();
  const settings = store.getSettings();
  const academics = store.getAcademics();
  const [showAlumni, setShowAlumni] = useState(false);

  const summary = useMemo(() => {
    const byStatus = students.reduce<Record<string, number>>((acc, s) => { acc[s.status] = (acc[s.status] || 0) + 1; return acc; }, {});
    const byScheme = awards.reduce<Record<string, number>>((acc, a) => { const name = schemes.find(s => s.id === a.schemeId)?.name || 'Unknown'; acc[name] = (acc[name] || 0) + 1; return acc; }, {});
    const awarded = awards.reduce((s, a) => s + Number(a.amount || 0), 0);
    const disbursed = awards.reduce((s, a) => s + Number(a.disbursed || 0), 0);
    return { byStatus, byScheme, awarded, disbursed };
  }, [students, awards, schemes]);

  const yearStats = useMemo(() => {
    const years = sortYears([settings.currentAcademicYear, ...awards.map(a => a.academicYear), ...academics.map(a => a.academicYear)]);
    return years.map((year) => {
      const yearAwards = awards.filter(a => a.academicYear === year);
      const sponsoredIds = Array.from(new Set(yearAwards.map(a => a.studentId).filter(Boolean)));
      const finishedAwards = yearAwards.filter(a => ['Completed', 'Graduated', 'Alumni'].includes(a.status));
      const finishedIds = Array.from(new Set(finishedAwards.map(a => a.studentId).filter(Boolean)));
      const finishedStudents = finishedIds.map(id => students.find(s => s.id === id)).filter(Boolean);
      return {
        year,
        sponsored: sponsoredIds.length,
        finished: finishedIds.length,
        finishedNames: finishedStudents.map(s => s!.name),
        finishedDetails: finishedStudents.map(s => ({ name: s!.name, graduationYear: s!.graduationYear || '—', status: s!.status })),
      };
    });
  }, [awards, students, settings.currentAcademicYear, academics]);

  const alumni = useMemo(() => {
    return students
      .filter(s => s.status === 'Graduated' || s.status === 'Alumni' || !!s.graduationYear)
      .map(s => ({
        ...s,
        completionYear: s.graduationYear || awards.find(a => a.studentId === s.id && ['Completed', 'Graduated', 'Alumni'].includes(a.status))?.academicYear?.split('/')[1] || '—',
      }))
      .sort((a, b) => String(b.completionYear).localeCompare(String(a.completionYear)) || a.name.localeCompare(b.name));
  }, [students, awards]);

  const totalSponsoredUnique = new Set(awards.map(a => a.studentId).filter(Boolean)).size;

  const yearChartItems: ChartItem[] = yearStats.map(y => ({
    key: y.year,
    label: y.year,
    value: y.sponsored,
    subLabel: `${y.finished} finished`,
    tooltipLines: [`Sponsored: ${y.sponsored}`, `Finished: ${y.finished}`, ...(y.finishedNames.length ? [`Finished: ${y.finishedNames.join(', ')}`] : [])],
  }));

  const schemeChartItems: ChartItem[] = Object.entries(summary.byScheme).map(([name, count]) => ({
    key: name,
    label: name.replace(' 2025/2026', '').replace(' Scholarship', ''),
    value: count,
    subLabel: name,
    tooltipLines: [`Awards: ${count}`],
  }));

  const coverageChartItems: ChartItem[] = [
    { key: 'students', label: 'Students', value: students.length, subLabel: 'Total students', tooltipLines: ['All student records in system'] },
    { key: 'schemes', label: 'Schemes', value: schemes.length, subLabel: 'Total schemes', tooltipLines: ['Scholarship schemes'] },
    { key: 'awards', label: 'Awards', value: awards.length, subLabel: 'Award records', tooltipLines: ['All award records'] },
    { key: 'messages', label: 'Messages', value: store.getMessages().length, subLabel: 'Communication logs', tooltipLines: ['Logged messages'] },
    { key: 'letters', label: 'Letters', value: store.getLetters().length, subLabel: 'Generated letters', tooltipLines: ['Generated letter records'] },
  ];

  const exportBeneficiaries = () => downloadCsv('pusms-beneficiaries.csv', [
    ['Student ID','Name','Programme','Level','Status','Graduation Year','Email','Phone'],
    ...students.map(s => [s.studentId, s.name, s.programme, s.level, s.status, s.graduationYear || '', s.email, s.phone]),
  ]);
  const exportAwards = () => downloadCsv('pusms-awards.csv', [
    ['Student','Scheme','Academic Year','Semester','Amount','Disbursed','Status','Approved By'],
    ...awards.map(a => [students.find(s=>s.id===a.studentId)?.name || '', schemes.find(s=>s.id===a.schemeId)?.name || '', a.academicYear, a.semester, String(a.amount), String(a.disbursed), a.status, a.approvedBy]),
  ]);
  const exportYearSummary = () => downloadCsv('pusms-sponsored-by-academic-year.csv', [
    ['Academic Year','Sponsored (Unique Students)','Finished With Scholarship (Unique Students)','Finished Students'],
    ...yearStats.map(y => [y.year, String(y.sponsored), String(y.finished), y.finishedNames.join('; ')]),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-[#004080]">Reporting</p>
          <h1 className="text-3xl font-bold text-slate-900 mt-1">Reports & Exports</h1>
          <p className="text-slate-500 mt-1">Generate summaries and export records for authorised reporting.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={exportBeneficiaries} className="inline-flex items-center gap-2 px-4 py-2.5 bg-white/80 border border-slate-200 rounded-xl text-sm font-medium hover:bg-white"><FileSpreadsheet size={16} /> Export Beneficiaries</button>
          <button onClick={exportAwards} className="inline-flex items-center gap-2 px-4 py-2.5 bg-white/80 border border-slate-200 rounded-xl text-sm font-medium hover:bg-white"><Download size={16} /> Export Awards</button>
          <button onClick={exportYearSummary} className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#004080] text-white rounded-xl text-sm font-medium hover:bg-[#003366]"><Download size={16} /> Export Year Summary</button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {Object.entries(summary.byStatus).map(([k, v]) => (
          <div key={k} className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl p-5 shadow-sm">
            <p className="text-sm text-slate-500">{k} Beneficiaries</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{v}</p>
          </div>
        ))}
        <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl p-5 shadow-sm">
          <p className="text-sm text-slate-500">Total Awarded</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">GHS {summary.awarded.toLocaleString()}</p>
          <p className="text-xs text-slate-500 mt-1">Disbursed: GHS {summary.disbursed.toLocaleString()}</p>
        </div>
      </div>

      <BarChartCard
        title="People Sponsored by Academic Year"
        subtitle="Unique scholarship beneficiaries per academic year (real system data)."
        icon={<Users size={20} />}
        items={yearChartItems}
        color={{ from: '#0b3f78', mid: '#2f7fd6', to: '#8fc5ff', soft: 'bg-[#004080]/10', text: 'text-[#004080]', ring: 'focus:ring-[#E0A000]' }}
        totalLabel="Unique Sponsored"
        totalValue={totalSponsoredUnique}
        note="Counting rule: “Sponsored” counts unique students with an award record in that academic year (a student with multiple awards in the same year is counted once). “Finished” counts unique students in that year whose award status is Completed, Graduated, or Alumni. Years come from system award/academic records and the current academic year setting. New academic years appear automatically."
        defaultWindow={5}
      />

      <BarChartCard
        title="Awards by Scheme"
        subtitle="Award records grouped by scholarship scheme."
        icon={<Layers size={20} />}
        items={schemeChartItems}
        color={{ from: '#7a4a00', mid: '#d48a00', to: '#ffd27a', soft: 'bg-[#E0A000]/15', text: 'text-[#b77900]', ring: 'focus:ring-[#004080]' }}
        totalLabel="Award Records"
        totalValue={awards.length}
        note="Each bar shows the number of award records for the scheme (from real award data)."
        defaultWindow={5}
      />

      <BarChartCard
        title="System Coverage"
        subtitle="Live counts from the current system dataset."
        icon={<Database size={20} />}
        items={coverageChartItems}
        color={{ from: '#0f766e', mid: '#14a39a', to: '#99e6df', soft: 'bg-teal-50', text: 'text-teal-700', ring: 'focus:ring-teal-500' }}
        totalLabel="Total Records"
        totalValue={students.length + schemes.length + awards.length + store.getMessages().length + store.getLetters().length}
        note="Counts are calculated from current students, schemes, awards, communication logs, and generated letters in the system."
        defaultWindow={5}
      />

      <div className="bg-white/75 backdrop-blur-md border border-white/70 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#E0A000]/15 text-[#b77900] flex items-center justify-center"><GraduationCap size={20} /></div>
            <div>
              <h2 className="font-semibold text-slate-900">Scholarship Completion / Alumni</h2>
              <p className="text-sm text-slate-500">Students in the system who have completed/graduated, with year of completion.</p>
            </div>
          </div>
          <button onClick={() => setShowAlumni(v => !v)} className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium hover:bg-slate-50">
            {showAlumni ? <EyeOff size={16} /> : <Eye size={16} />} {showAlumni ? 'Hide' : 'View'} Alumni
          </button>
        </div>
        {showAlumni && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[720px]">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-slate-500 uppercase">Student</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-slate-500 uppercase">Student ID</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-slate-500 uppercase">Programme</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-slate-500 uppercase">Status</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-slate-500 uppercase">Completion Year</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-slate-500 uppercase">Scholarship Record</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {alumni.map((s) => {
                  const award = awards.find(a => a.studentId === s.id);
                  const scheme = schemes.find(sc => sc.id === award?.schemeId);
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3 font-medium text-slate-900">{s.name}</td>
                      <td className="px-5 py-3 text-slate-600">{s.studentId}</td>
                      <td className="px-5 py-3 text-slate-600">{s.programme}</td>
                      <td className="px-5 py-3"><span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-medium ${s.status === 'Alumni' || s.status === 'Graduated' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{s.status}</span></td>
                      <td className="px-5 py-3 font-medium text-slate-800">{s.completionYear}</td>
                      <td className="px-5 py-3 text-slate-600">{scheme?.name || award?.status || '—'}</td>
                    </tr>
                  );
                })}
                {alumni.length === 0 && <tr><td colSpan={6} className="px-5 py-10 text-center text-slate-400">No alumni/completed scholarship records yet.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

