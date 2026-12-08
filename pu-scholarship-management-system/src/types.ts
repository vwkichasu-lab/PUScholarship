export type StudentStatus = 'Current' | 'Past' | 'Graduated' | 'Suspended' | 'Withdrawn' | 'Alumni';
export type AwardStatus = 'New Applicant' | 'Active/Current' | 'Renewal/Continued' | 'Completed' | 'Graduated' | 'Alumni' | 'Suspended' | 'Terminated';

export interface Student {
  id: string;
  studentId: string;
  firstName: string;
  middleName: string;
  lastName: string;
  name: string;
  gender: string;
  email: string;
  phone: string;
  programme: string;
  department: string;
  faculty: string;
  level: string;
  admissionYear: string;
  graduationYear: string;
  studentBatch: string;
  dateOfBirth: string;
  homeTown: string;
  region: string;
  district: string;
  country: string;
  status: StudentStatus;
  notes: string;
}

export interface ScholarshipScheme {
  id: string;
  name: string;
  code: string;
  category: string;
  sponsor: string;
  coverage: string;
  defaultCoveragePercentage: number;
  coversTuition: boolean;
  coversAccommodation: boolean;
  coversStipend: boolean;
  renewable: boolean;
  description: string;
  status: 'Active' | 'Inactive';
}

export interface Award {
  id: string;
  studentId: string;
  schemeId: string;
  academicYear: string;
  semester: string;
  awardDate: string;
  endDate: string;
  awardReference: string;
  coveragePercentage: number;
  coversTuition: boolean;
  coversAccommodation: boolean;
  coversStipend: boolean;
  feesPerSemester: number;
  feesPerAcademicYear: number;
  amount: number;
  disbursed: number;
  status: AwardStatus;
  scholarshipStage: 'Newly Awarded' | 'Existing Beneficiary';
  approvedBy: string;
  notes: string;
}

export interface AcademicRecord {
  id: string;
  studentId: string;
  academicYear: string;
  semester: string;
  gpa: number;
  cgpa: number;
  remarks: string;
}

export interface MessageAttachment {
  filename: string;
  contentBase64?: string;
  contentType?: string;
  size?: number;
}

export interface MessageLog {
  id: string;
  type: 'Email' | 'SMS' | 'WhatsApp' | 'Announcement';
  subject: string;
  body: string;
  recipients: string[];
  recipientNames: string[];
  status: 'Queued' | 'Sent' | 'Delivered' | 'Read' | 'Logged' | 'Received' | 'Failed' | 'Draft' | 'Scheduled';
  direction: 'outbound' | 'inbound';
  from?: string;
  fromName?: string;
  to?: string[];
  cc?: string[];
  bcc?: string[];
  attachments?: MessageAttachment[];
  labels?: string[];
  starred?: boolean;
  read?: boolean;
  archived?: boolean;
  deleted?: boolean;
  snoozedUntil?: string;
  threadId?: string;
  at: string;
}

export interface GeneratedLetter {
  id: string;
  awardId: string;
  studentId: string;
  reference: string;
  letterDate: string;
  signatoryName: string;
  signatoryTitle: string;
  body: string;
  generatedAt: string;
}

export interface TrashItem {
  id: string;
  entity: 'student' | 'scheme' | 'award' | 'academic' | 'message' | 'letter';
  label: string;
  data: any;
  deletedAt: string;
  expiresAt: string;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'message';
  read: boolean;
  createdAt: string;
  link?: string;
  mailId?: string;
}

export interface AppSettings {
  currentAcademicYear: string;
  trashRetention: '24h' | '7d' | '30d' | '365d' | '5y';
  fontFamily: 'Inter' | 'Arial' | 'Georgia' | 'Times New Roman';
  fontSize: 'sm' | 'md' | 'lg';
  timezone: string;
  dateFormat: string;
  emailNotifications: boolean;
  smsNotifications: boolean;
  smtpHost: string;
  smtpPort: string;
  smtpUser: string;
  smtpPass: string;
  smsProvider: 'generic' | 'arkesel';
  smsGatewayUrl: string;
  smsApiKey: string;
  smsSenderId: string;
  googleDriveFolder: string;
}

export interface User {
  name: string;
  username?: string;
  email: string;
  role: string;
  title: string;
  id?: string;
  /** machine-readable role: 'super_admin' | 'admin' */
  roleKey?: 'super_admin' | 'admin';
}

export interface AdminUser {
  id: string;
  username: string;
  email: string;
  displayName: string;
  role: 'super_admin' | 'admin';
  status: 'active' | 'disabled';
  mustChangePassword: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
  hasPassword: boolean;
}

export interface ActivityEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  target: string;
  detail: string;
  level: 'info' | 'warn' | 'error';
  ip: string;
}

export interface SystemInfo {
  now: string;
  platform: string;
  region: string;
  nodeVersion: string;
  uptimeSec: number;
  memoryMB: number;
  database: { configured: boolean; driver: string; table: string };
  integrations: Record<string, boolean>;
  users: { total: number; active: number; superAdmins: number; pendingPasswordChange: number };
  activity: { total: number; errors: number; warnings: number; cap: number };
  tableCounts: Record<string, number>;
  settingsPresent: boolean;
  unlockCodeSet: boolean;
  rateLimit: string;
}
