import type { Student, ScholarshipScheme, Award, AcademicRecord, MessageLog, User, GeneratedLetter, TrashItem, AppNotification, AppSettings } from '../types';
import { apiFetch, getToken, setToken } from './http';

const KEYS = {
  students: 'pusms_students_v2',
  schemes: 'pusms_schemes_v2',
  awards: 'pusms_awards_v2',
  academics: 'pusms_academics_v2',
  messages: 'pusms_messages_v2',
  letters: 'pusms_letters_v2',
  trash: 'pusms_trash_v1',
  notifications: 'pusms_notifications_v1',
  settings: 'pusms_settings_v1',
  user: 'pusms_user',
  account: 'pusms_account_v1',
};

const CLEARED_FLAG = 'pusms_demo_cleared_v1';
try {
  if (typeof localStorage !== 'undefined' && !localStorage.getItem(CLEARED_FLAG)) {
    [KEYS.students, KEYS.schemes, KEYS.awards, KEYS.academics, KEYS.messages, KEYS.letters, KEYS.trash, KEYS.notifications].forEach(k => localStorage.removeItem(k));
    localStorage.setItem(CLEARED_FLAG, '1');
  }
} catch {}

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export const defaultSettings: AppSettings = {
  currentAcademicYear: '2025/2026',
  trashRetention: '30d',
  fontFamily: 'Inter',
  fontSize: 'md',
  timezone: 'Africa/Accra',
  dateFormat: 'DD MMM YYYY',
  emailNotifications: true,
  smsNotifications: false,
  smtpHost: 'smtp.gmail.com',
  smtpPort: '587',
  smtpUser: 'pentvarsscholarship@gmail.com',
  smtpPass: '',
  smsProvider: 'arkesel',
  smsGatewayUrl: 'https://sms.arkesel.com/api/v2/sms/send',
  smsApiKey: '',
  smsSenderId: 'PUSMS',
  googleDriveFolder: '',
};

export function retentionMs(ret: AppSettings['trashRetention']) {
  const day = 86400000;
  if (ret === '24h') return day;
  if (ret === '7d') return 7 * day;
  if (ret === '30d') return 30 * day;
  if (ret === '365d') return 365 * day;
  return 5 * 365 * day;
}

export function computeLevel(student: Student, currentAcademicYear: string) {
  const base = parseInt(student.admissionYear || '0', 10);
  const cur = parseInt((currentAcademicYear || '').split('/')[0] || '0', 10);
  if (!base || !cur) return student.level;
  const diff = Math.max(0, cur - base);
  const lvl = Math.min(400, 100 + diff * 100);
  return String(lvl);
}

const mkStudent = (s: Omit<Student, 'name'> & { name?: string }): Student => ({
  ...s,
  name: s.name || [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' '),
});

// Built-in scholarship scheme catalog — offline/local fallback ONLY.
// The server (api-core.mjs / mysql-db.mjs / db.mjs) serves the same catalog when
// the database has no `schemes` row, which is what production relies on.
// KEEP IN SYNC with seed-schemes.mjs.
export const seedSchemes: ScholarshipScheme[] = [
  { id: 'sch-pu-bursary', name: 'PU Bursary', code: 'PU-BA', category: 'Bursary', sponsor: 'Pentecost University', coverage: 'Full', defaultCoveragePercentage: 100, coversTuition: true, coversAccommodation: false, coversStipend: false, renewable: true, description: 'Full tuition support excluding hostel/accommodation fees for selected students.', status: 'Active' },
  { id: 'sch-copcef', name: 'COPCEF', code: 'COPCEF', category: 'Bursary', sponsor: "The Church of Pentecost Chairman's Education Foundation", coverage: 'Full', defaultCoveragePercentage: 100, coversTuition: true, coversAccommodation: false, coversStipend: false, renewable: true, description: 'Tuition support for brilliant but needy students sponsored by the Chairman\u2019s Education Foundation (COPCEF).', status: 'Active' },
  { id: 'sch-area', name: 'Area Scholarship', code: 'COP-AS', category: 'Area', sponsor: 'The Church of Pentecost (Area)', coverage: 'Partial', defaultCoveragePercentage: 50, coversTuition: true, coversAccommodation: false, coversStipend: false, renewable: true, description: 'Partial tuition support for students recommended by a Church of Pentecost Area, District, PIWC, or Local Assembly.', status: 'Active' },
  { id: 'sch-district', name: 'District Scholarship', code: 'COP-DS', category: 'District', sponsor: 'The Church of Pentecost (District)', coverage: 'Partial', defaultCoveragePercentage: 75, coversTuition: true, coversAccommodation: false, coversStipend: false, renewable: true, description: 'Tuition support for students recommended by a Church of Pentecost District or Local Assembly.', status: 'Active' },
];

export const seedStudents: Student[] = [];

export const seedAwards: Award[] = [];

export const seedAcademics: AcademicRecord[] = [];

export const seedMessages: MessageLog[] = [];

export function defaultLetterBody(award: Award, scheme: ScholarshipScheme, academicYear: string) {
  const pct = Number(award.coveragePercentage || scheme.defaultCoveragePercentage || 0);
  const accommodation = award.coversAccommodation ? 'including accommodation' : 'excluding hostel fees';
  return `Congratulations!\n\nI am glad to inform you that you have been awarded ${pct}% ${scheme.name} support on your fees (${accommodation}) for the ${academicYear} Academic Year.\n\nPlease, note that this scholarship support is renewable yearly, for which you are expected to reapply each academic year.\n\nThe scholarship's continuity depends on your academic performance, which will be checked and advised by the scholarship board.\n\nAs a beneficiary of the award, you are expected to meet the outlined expectations below;\n- Excellent academic performance\n- Being good ambassadors of PU\n- Work for PU on a subsidized rate\n- Be disciplined individuals and have a good moral standard\n- Promote and support PU recruitment activities\n\nAlso, you are required to submit a short report to the Committee on how beneficial the scholarship support has been to you at the end of every semester.\n\nPlease, indicate your acceptance or otherwise to the Chairman of the Scholarship Committee within a week of receipt of this letter.\n\nI wish you well in your studies.`;
}

function load<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(key); if (!raw) return fallback; return JSON.parse(raw) as T; } catch { return fallback; }
}
function save<T>(key: string, value: T) { localStorage.setItem(key, JSON.stringify(value)); window.dispatchEvent(new Event('pusms-update')); }

export const store = {
  _cache: null as any as null | Record<string, any>,
  _loaded: false,
  async init() {
    if (this._loaded) return;
    if (!getToken()) { this._loaded = true; return; }
    try {
      const r = await apiFetch('/api/db/all');
      const d = await r.json();
      if (r.status === 401) { setToken(''); this._loaded = true; return; }
      if (d?.ok && d.data) {
        this._cache = d.data;
        // mirror to localStorage as offline cache
        if (Array.isArray(d.data.students)) localStorage.setItem(KEYS.students, JSON.stringify(d.data.students));
        if (Array.isArray(d.data.schemes)) localStorage.setItem(KEYS.schemes, JSON.stringify(d.data.schemes));
        if (Array.isArray(d.data.awards)) localStorage.setItem(KEYS.awards, JSON.stringify(d.data.awards));
        if (Array.isArray(d.data.academics)) localStorage.setItem(KEYS.academics, JSON.stringify(d.data.academics));
        if (Array.isArray(d.data.messages)) localStorage.setItem(KEYS.messages, JSON.stringify(d.data.messages));
        if (Array.isArray(d.data.letters)) localStorage.setItem(KEYS.letters, JSON.stringify(d.data.letters));
        if (Array.isArray(d.data.trash)) localStorage.setItem(KEYS.trash, JSON.stringify(d.data.trash));
        if (Array.isArray(d.data.notifications)) localStorage.setItem(KEYS.notifications, JSON.stringify(d.data.notifications));
        if (d.data.settings) localStorage.setItem(KEYS.settings, JSON.stringify(d.data.settings));
      }
    } catch {
      // offline/fallback to localStorage
    }
    this._loaded = true;
  },
  _sync(table: string, items: any) {
    try { localStorage.setItem((KEYS as any)[table] || table, JSON.stringify(items)); } catch {}
    window.dispatchEvent(new Event('pusms-update'));
    const body = JSON.stringify({ items });
    const put = (opts: RequestInit) => apiFetch(`/api/db/${table}`, { method: 'PUT', body, ...opts });
    // keepalive lets the write finish even when the user navigates straight
    // after saving; if the browser rejects it (payload over the keepalive
    // quota), retry as a normal request.
    put({ keepalive: true }).catch(() => put({}).catch(() => {}));
  },
  _getTable<T>(table: keyof typeof KEYS, fallback: T): T {
    const c = this._cache?.[table as string];
    if (c !== undefined && c !== null) return c as T;
    return load<T>((KEYS as any)[table], fallback);
  },
  getStudents: function() { return this._getTable('students', seedStudents); },
  setStudents: function(v: Student[]) { this._cache = { ...(this._cache||{}), students: v }; this._sync('students', v); },
  getSchemes: function() { return this._getTable('schemes', seedSchemes); },
  setSchemes: function(v: ScholarshipScheme[]) { this._cache = { ...(this._cache||{}), schemes: v }; this._sync('schemes', v); },
  getAwards: function() { return this._getTable('awards', seedAwards); },
  setAwards: function(v: Award[]) { this._cache = { ...(this._cache||{}), awards: v }; this._sync('awards', v); },
  getAcademics: function() { return this._getTable('academics', seedAcademics); },
  setAcademics: function(v: AcademicRecord[]) { this._cache = { ...(this._cache||{}), academics: v }; this._sync('academics', v); },
  getMessages: function() { return (this._getTable('messages', seedMessages) as MessageLog[]).map((m: any) => { const type = m.type === 'Announcement' && (m.subject === 'WhatsApp' || /whatsapp/i.test(m.from || '')) ? 'WhatsApp' : (m.type || 'Email'); return { direction: 'outbound', status: m.status || 'Logged', ...m, type }; }); },
  setMessages: function(v: MessageLog[]) { this._cache = { ...(this._cache||{}), messages: v }; this._sync('messages', v); },
  getLetters: function() { return this._getTable('letters', [] as GeneratedLetter[]); },
  setLetters: function(v: GeneratedLetter[]) { this._cache = { ...(this._cache||{}), letters: v }; this._sync('letters', v); },
  getTrash: function() { return this._getTable('trash', [] as TrashItem[]); },
  setTrash: function(v: TrashItem[]) { this._cache = { ...(this._cache||{}), trash: v }; this._sync('trash', v); },
  getNotifications: function() { return this._getTable('notifications', [] as AppNotification[]); },
  setNotifications: function(v: AppNotification[]) { this._cache = { ...(this._cache||{}), notifications: v }; this._sync('notifications', v); },
  getSettings: function() { return { ...defaultSettings, ...(this._getTable('settings', {}) as Partial<AppSettings>) }; },
  setSettings: function(v: AppSettings) { this._cache = { ...(this._cache||{}), settings: v }; this._sync('settings', v); },
  getUser: function() {
    const u = load<User | null>(KEYS.user, null);
    if (u && u.email === 'scholarship.secretary@pentvars.edu.gh') { const fixed = { ...u, email: 'pentvarsscholarship@gmail.com' }; this.setUser(fixed); return fixed; }
    return u;
  },
  setUser: function(v: User | null) { try { localStorage.setItem(KEYS.user, JSON.stringify(v)); } catch {} window.dispatchEvent(new Event('pusms-update')); },
  uid,
  purgeExpiredTrash: function() {
    const now = Date.now();
    const items = this.getTrash().filter((t: TrashItem) => new Date(t.expiresAt).getTime() > now);
    this.setTrash(items);
    return items;
  },
  moveToTrash: function(entity: TrashItem['entity'], label: string, data: any) {
    const settings = this.getSettings();
    const now = new Date();
    const item: TrashItem = { id: uid(), entity, label, data, deletedAt: now.toISOString(), expiresAt: new Date(now.getTime() + retentionMs(settings.trashRetention)).toISOString() };
    const trash = this.getTrash();
    this.setTrash([item, ...trash]);
    return item;
  },
  restoreFromTrash: function(id: string) {
    const trash = this.getTrash();
    const item = trash.find((t: TrashItem) => t.id === id);
    if (!item) return null;
    this.setTrash(trash.filter((t: TrashItem) => t.id !== id));
    return item;
  },
  addNotification: function(n: Omit<AppNotification, 'id' | 'read' | 'createdAt'>) {
    const list = this.getNotifications();
    const item: AppNotification = { id: uid(), read: false, createdAt: new Date().toISOString(), ...n };
    this.setNotifications([item, ...list]);
    return item;
  },
};

