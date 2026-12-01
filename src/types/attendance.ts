import type { Timestamp } from 'firebase/firestore';

export type AttendanceStatus = 'Hadir' | 'Terlambat' | 'Izin' | 'Alpa';

export const ATTENDANCE_STATUSES: AttendanceStatus[] = [
  'Hadir',
  'Terlambat',
  'Izin',
  'Alpa',
];

export const DIVISIONS = [
  'Pimpinan Medis',
  'Kepala Ruangan',
  'Dokter & Spesialis',
  'Keperawatan',
  'Administrasi Medis',
  'Anggota Import',
  'IGD',
  'Rawat Inap',
] as const;

export type SupervisorRank =
  | 'Kepala Rumah Sakit'
  | 'Wakil Kepala Rumah Sakit'
  | 'Konsultan Medis Utama'
  | 'Konsultan Medis Utama ( Trial )'
  | 'Kepala Ruangan';

export const SUPERVISOR_RANKS: SupervisorRank[] = [
  'Kepala Rumah Sakit',
  'Wakil Kepala Rumah Sakit',
  'Konsultan Medis Utama',
  'Konsultan Medis Utama ( Trial )',
  'Kepala Ruangan',
];

export const INITIAL_SUPERVISOR_ROSTER: Array<{
  fullName: string;
  username: string;
  rank: SupervisorRank;
}> = [
  {
    fullName: 'Charles Carrington',
    username: 'bane.89',
    rank: 'Wakil Kepala Rumah Sakit',
  },
  {
    fullName: 'Justine Arthemis',
    username: 'helznur',
    rank: 'Konsultan Medis Utama',
  },
  {
    fullName: 'Alvaro Arthemis',
    username: 'rumere2705',
    rank: 'Konsultan Medis Utama ( Trial )',
  },
  {
    fullName: 'Oliver_Theodore',
    username: 'asep_ganz',
    rank: 'Kepala Ruangan',
  },
  {
    fullName: 'Leonard Carrington',
    username: 'LinuxSamp',
    rank: 'Kepala Ruangan',
  },
  {
    fullName: 'Jackson_James',
    username: 'dapito30605',
    rank: 'Kepala Ruangan',
  },
  {
    fullName: 'Hendra_Wijaya',
    username: 'adit12340962',
    rank: 'Kepala Ruangan',
  },
  {
    fullName: 'Vian_Malfian',
    username: 'viann_me',
    rank: 'Kepala Ruangan',
  },
];

export const BLUEPRINT_LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  emailPattern: /^[a-z0-9._+-]+@[a-z0-9.-]+$/,
  datePattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  memberCodeMin: 2,
  memberCodeMax: 32,
  accountIdMin: 2,
  accountIdMax: 64,
  fullNameMin: 2,
  fullNameMax: 100,
  usernameMin: 2,
  usernameMax: 64,
  emailMax: 160,
  divisionMin: 2,
  divisionMax: 60,
  positionMin: 2,
  positionMax: 80,
  shiftNameMax: 60,
  dutyTaskMax: 160,
  timeMax: 10,
  notesMax: 300,
  fileNameMax: 120,
  periodLabelMax: 80,
} as const;

export interface AdminUserRecord {
  uid: string;
  email: string;
  displayName: string;
  role: 'super_admin' | 'atasan';
  rank?: SupervisorRank;
  username?: string;
  createdBy: string;
  createdAt?: Timestamp | null;
}

export interface SupervisorAccountRecord {
  id: string;
  accountId: string;
  fullName: string;
  username: string;
  rank: SupervisorRank;
  linkedEmail: string;
  accessCode?: string;
  isActive: boolean;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface MemberRecord {
  id: string;
  memberCode: string;
  fullName: string;
  username?: string;
  division: string;
  position: string;
  reqGaji?: boolean;
  baseSalary?: number;
  deduction?: number;
  bonus?: number;
  netSalary?: number;
  sheetDutyCount?: number;
  sheetLeaveCount?: number;
  sheetAbsentCount?: number;
  lastBatchId?: string;
  lastPeriodLabel?: string;
  isActive: boolean;
  isPublished: boolean;
  updatedBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AttendanceReportRecord {
  id: string;
  memberId: string;
  memberCode: string;
  memberName: string;
  division: string;
  date: string;
  shiftName: string;
  dutyTask: string;
  checkInTime: string;
  checkOutTime: string;
  durationMinutes: number;
  status: AttendanceStatus;
  notes: string;
  uploadBatchId: string;
  isPublished: boolean;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface DutyBatchRecord {
  id: string;
  fileName: string;
  periodLabel: string;
  recordCount: number;
  uploadedBy: string;
  uploadedByName: string;
  createdAt?: Timestamp | null;
}

export interface MemberRecapSummary {
  memberId: string;
  memberCode: string;
  fullName: string;
  username: string;
  division: string;
  position: string;
  reqGaji: boolean;
  baseSalary: number;
  deduction: number;
  bonus: number;
  netSalary: number;
  isActive: boolean;
  hadirCount: number;
  terlambatCount: number;
  izinCount: number;
  alpaCount: number;
  totalEntries: number;
  totalMinutes: number;
  attendanceRate: number;
  lastDate: string | null;
  lastStatus: AttendanceStatus | null;
}

export interface ParsedDutyRow {
  rowIndex: number;
  reportId?: string;
  memberCode: string;
  memberName: string;
  username?: string;
  division: string;
  position: string;
  reqGaji?: boolean;
  baseSalary?: number;
  deduction?: number;
  bonus?: number;
  netSalary?: number;
  sheetDutyCount?: number;
  sheetLeaveCount?: number;
  sheetAbsentCount?: number;
  date: string;
  shiftName: string;
  dutyTask: string;
  checkInTime: string;
  checkOutTime: string;
  durationMinutes: number;
  status: AttendanceStatus;
  notes: string;
  errors: string[];
}

export interface ParsedSamdMemberPreview {
  no: number;
  memberCode: string;
  fullName: string;
  username: string;
  position: string;
  division: string;
  reqGaji: boolean;
  baseSalary: number;
  deduction: number;
  bonus: number;
  netSalary: number;
  sheetDutyCount: number;
  sheetLeaveCount: number;
  sheetAbsentCount: number;
  dailyStatuses: Array<{ date: string; dayLabel: string; status: AttendanceStatus | null }>;
}

export interface ParsedCsvResult {
  format: 'samd_matrix' | 'standard';
  dayDates: Array<{ dayLabel: string; date: string }>;
  samdMembers: ParsedSamdMemberPreview[];
  rows: ParsedDutyRow[];
}

export interface PeriodChartPoint {
  key: string;
  label: string;
  shortLabel: string;
  hadir: number;
  terlambat: number;
  izin: number;
  alpa: number;
  total: number;
  minutes: number;
  uniqueMembers: number;
  rate: number;
}

export interface LatestBatchScope {
  latestBatchId: string | null;
  latestPeriodLabel: string;
  latestMembers: MemberRecord[];
  latestReports: AttendanceReportRecord[];
  batchCount: number;
}

export type LeaveType = 'Izin' | 'Sakit' | 'Cuti';
export type LeaveRequestStatus = 'Menunggu' | 'Disetujui' | 'Ditolak';

export interface LeaveRequestRecord {
  id: string;
  requestId: string;
  memberCode: string;
  memberName: string;
  division: string;
  date: string;
  leaveType: LeaveType;
  reason: string;
  status: LeaveRequestStatus;
  reviewNotes: string;
  reviewedBy: string;
  reviewedByName: string;
  isPublished: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type ActivityActionType =
  | 'UPLOAD_CSV'
  | 'ROLLBACK_BATCH'
  | 'CREATE_REPORT'
  | 'UPDATE_REPORT'
  | 'DELETE_REPORT'
  | 'TOGGLE_REQ_GAJI'
  | 'UPSERT_MEMBER'
  | 'DELETE_MEMBER'
  | 'APPROVE_LEAVE'
  | 'REJECT_LEAVE'
  | 'UPSERT_SUPERVISOR'
  | 'DELETE_SUPERVISOR';

export interface ActivityLogRecord {
  id: string;
  logId: string;
  actorUid: string;
  actorName: string;
  actorRank: string;
  actionType: ActivityActionType;
  targetLabel: string;
  details: string;
  createdAt?: Timestamp | null;
}

export interface MonthlyRecapRow {
  memberCode: string;
  fullName: string;
  username: string;
  division: string;
  position: string;
  reqGaji: boolean;
  hadirCount: number;
  terlambatCount: number;
  izinCount: number;
  alpaCount: number;
  totalEntries: number;
  totalMinutes: number;
  attendanceRate: number;
  baseSalary: number;
  deduction: number;
  bonus: number;
  netSalary: number;
}

