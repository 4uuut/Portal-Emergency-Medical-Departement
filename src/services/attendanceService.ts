import Papa from 'papaparse';
import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  ATTENDANCE_STATUSES,
  type AttendanceReportRecord,
  type AttendanceStatus,
  BLUEPRINT_LIMITS,
  type DutyBatchRecord,
  type LatestBatchScope,
  type MemberRecapSummary,
  type MemberRecord,
  type MonthlyRecapRow,
  type ParsedCsvResult,
  type ParsedDutyRow,
  type ParsedSamdMemberPreview,
  type PeriodChartPoint,
} from '../types/attendance';
import { recordActivityLog } from './activityLogService';

export function sanitizeCode(raw: string): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned.slice(0, BLUEPRINT_LIMITS.memberCodeMax);
}

export function compareMemberCodesDesc(codeA: string, codeB: string): number {
  return codeB.localeCompare(codeA, 'id', { numeric: true });
}

export function suggestNextMemberCode(members: MemberRecord[]): string {
  let maxNum = 0;
  for (const m of members) {
    const match = /(\d+)$/.exec(m.memberCode);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }
  return `SAMD-${String(maxNum + 1).padStart(3, '0')}`;
}

export function clampString(raw: string, maxLen: number): string {
  return raw.trim().slice(0, maxLen);
}

export function formatRupiah(amount: number): string {
  if (!amount) return 'Rp0';
  return 'Rp' + Math.round(amount).toLocaleString('id-ID');
}

export function parseRupiah(raw: string): number {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  if (!digits) return 0;
  const val = Number(digits);
  return Number.isFinite(val) ? Math.min(1000000000, Math.max(0, val)) : 0;
}

export function computeDurationMinutes(
  checkIn: string,
  checkOut: string,
  status: AttendanceStatus,
): number {
  if (status === 'Izin' || status === 'Alpa') {
    return 0;
  }
  const inMatch = /^(\d{1,2}):(\d{2})$/.exec(checkIn.trim());
  const outMatch = /^(\d{1,2}):(\d{2})$/.exec(checkOut.trim());
  if (!inMatch || !outMatch) {
    return 0;
  }
  const inH = Number(inMatch[1]);
  const inM = Number(inMatch[2]);
  const outH = Number(outMatch[1]);
  const outM = Number(outMatch[2]);
  if (inH > 23 || inM > 59 || outH > 23 || outM > 59) {
    return 0;
  }
  let diff = outH * 60 + outM - (inH * 60 + inM);
  if (diff < 0) {
    diff += 24 * 60;
  }
  return Math.max(0, Math.min(1440, diff));
}

export function formatMinutesToHours(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours === 0) return `${mins} mnt`;
  if (mins === 0) return `${hours} jam`;
  return `${hours}j ${mins}m`;
}

export function normalizeDateString(raw: string): string {
  const trimmed = raw.trim();
  if (BLUEPRINT_LIMITS.datePattern.test(trimmed)) {
    return trimmed;
  }
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    const year = dmy[3];
    return `${year}-${month}-${day}`;
  }
  return trimmed;
}

export function normalizeStatus(raw: string): AttendanceStatus | null {
  const trimmed = raw.trim();
  if (trimmed === '✅' || trimmed.includes('✅')) return 'Hadir';
  if (trimmed === '📝' || trimmed.includes('📝')) return 'Izin';
  if (trimmed === '❌' || trimmed.includes('❌')) return 'Alpa';

  const lower = trimmed.toLowerCase();
  if (lower === 'hadir' || lower === 'present' || lower === 'h') return 'Hadir';
  if (lower === 'terlambat' || lower === 'telat' || lower === 'late' || lower === 't') {
    return 'Terlambat';
  }
  if (lower === 'izin' || lower === 'sakit' || lower === 'cuti' || lower === 'i') {
    return 'Izin';
  }
  if (
    lower === 'alpa' ||
    lower === 'alpha' ||
    lower === 'absen' ||
    lower === 'apsen' ||
    lower === 'absent' ||
    lower === 'tidak hadir' ||
    lower === 'a'
  ) {
    return 'Alpa';
  }
  const exact = ATTENDANCE_STATUSES.find((s) => s.toLowerCase() === lower);
  return exact ?? null;
}

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  januari: 0,
  feb: 1,
  februari: 1,
  mar: 2,
  maret: 2,
  apr: 3,
  april: 3,
  mei: 4,
  may: 4,
  jun: 5,
  juni: 5,
  jul: 6,
  juli: 6,
  agu: 7,
  agt: 7,
  agustus: 7,
  aug: 7,
  sep: 8,
  september: 8,
  okt: 9,
  oktober: 9,
  oct: 9,
  nov: 10,
  november: 10,
  des: 11,
  desember: 11,
  dec: 11,
};

export function inferStartDateFromFilename(fileName: string): string {
  const m = /(\d{1,2})[\s_-]+([A-Za-z]{3,9})/.exec(fileName);
  if (m) {
    const day = Number(m[1]);
    const monthKey = m[2].toLowerCase();
    const month = MONTH_MAP[monthKey];
    if (month !== undefined && day >= 1 && day <= 31) {
      const year = new Date().getFullYear();
      const d = new Date(Date.UTC(year, month, day));
      return d.toISOString().slice(0, 10);
    }
  }
  return new Date().toISOString().slice(0, 10);
}

export function inferPeriodLabelFromFilename(fileName: string): string {
  const m = /(\d{1,2}[\s_-]+[A-Za-z]+[\s_-]+-[\s_-]+\d{1,2}[\s_-]+[A-Za-z]+)/i.exec(
    fileName,
  );
  if (m) {
    return clampString(
      m[1].replace(/[_]+/g, ' ').replace(/\s+/g, ' '),
      BLUEPRINT_LIMITS.periodLabelMax,
    );
  }
  return `Periode ${new Date().toISOString().slice(0, 7)}`;
}

function cleanSamdRank(rawRank: string): string {
  return rawRank
    .replace(/[\r\n]+/g, ' ')
    .replace(/^[^\p{L}\p{N}]+/gu, '')
    .replace(/^[〢|/\s]+/, '')
    .trim();
}

function mapRankToDivision(rank: string): string {
  const lower = rank.toLowerCase();
  if (
    lower.includes('kepala rumah sakit') ||
    lower.includes('wakil kepala') ||
    lower.includes('konsultan medis')
  ) {
    return 'Pimpinan Medis';
  }
  if (lower.includes('kepala ruangan')) {
    return 'Kepala Ruangan';
  }
  if (lower.includes('dokter')) {
    return 'Dokter & Spesialis';
  }
  if (lower.includes('perawat')) {
    return 'Keperawatan';
  }
  if (lower.includes('administrasi')) {
    return 'Administrasi Medis';
  }
  if (lower.includes('import')) {
    return 'Anggota Import';
  }
  return 'IGD';
}

function parseNameAndUsername(rawName: string): {
  fullName: string;
  username: string;
} {
  const cleaned = rawName.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  const match = /^(.*?)\(\s*([^)]+?)\s*\)$/.exec(cleaned);
  if (match) {
    return {
      fullName: clampString(match[1], BLUEPRINT_LIMITS.fullNameMax),
      username: clampString(match[2], BLUEPRINT_LIMITS.usernameMax),
    };
  }
  return {
    fullName: clampString(cleaned, BLUEPRINT_LIMITS.fullNameMax),
    username: '',
  };
}

function buildDayDatesFromRow2(
  row2: string[],
  startDateIso: string,
  dayColStart: number,
  dayColEnd: number,
): Array<{ colIndex: number; dayLabel: string; date: string }> {
  const baseDate = BLUEPRINT_LIMITS.datePattern.test(startDateIso)
    ? new Date(`${startDateIso}T00:00:00Z`)
    : new Date();
  let curYear = baseDate.getUTCFullYear();
  let curMonth = baseDate.getUTCMonth();
  let prevDay = -1;

  const result: Array<{ colIndex: number; dayLabel: string; date: string }> = [];
  for (let col = dayColStart; col <= dayColEnd; col++) {
    const rawCell = (row2[col] ?? '').trim();
    const dayNum = Number(rawCell);
    if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > 31) {
      continue;
    }
    if (prevDay !== -1 && dayNum < prevDay) {
      curMonth += 1;
      if (curMonth > 11) {
        curMonth = 0;
        curYear += 1;
      }
    }
    prevDay = dayNum;
    const d = new Date(Date.UTC(curYear, curMonth, dayNum));
    result.push({
      colIndex: col,
      dayLabel: String(dayNum),
      date: d.toISOString().slice(0, 10),
    });
  }
  return result;
}

export function buildMemberRecaps(
  members: MemberRecord[],
  reports: AttendanceReportRecord[],
): MemberRecapSummary[] {
  const map = new Map<string, MemberRecapSummary>();

  for (const m of members) {
    map.set(m.memberCode, {
      memberId: m.id,
      memberCode: m.memberCode,
      fullName: m.fullName,
      username: m.username ?? '',
      division: m.division,
      position: m.position,
      reqGaji: Boolean(m.reqGaji),
      baseSalary: m.baseSalary ?? 0,
      deduction: m.deduction ?? 0,
      bonus: m.bonus ?? 0,
      netSalary: m.netSalary ?? 0,
      isActive: m.isActive,
      hadirCount: 0,
      terlambatCount: 0,
      izinCount: 0,
      alpaCount: 0,
      totalEntries: 0,
      totalMinutes: 0,
      attendanceRate: 0,
      lastDate: null,
      lastStatus: null,
    });
  }

  for (const r of reports) {
    let summary = map.get(r.memberCode);
    if (!summary) {
      summary = {
        memberId: r.memberId,
        memberCode: r.memberCode,
        fullName: r.memberName,
        username: '',
        division: r.division,
        position: 'Anggota Medis',
        reqGaji: false,
        baseSalary: 0,
        deduction: 0,
        bonus: 0,
        netSalary: 0,
        isActive: true,
        hadirCount: 0,
        terlambatCount: 0,
        izinCount: 0,
        alpaCount: 0,
        totalEntries: 0,
        totalMinutes: 0,
        attendanceRate: 0,
        lastDate: null,
        lastStatus: null,
      };
      map.set(r.memberCode, summary);
    }

    summary.totalEntries += 1;
    summary.totalMinutes += r.durationMinutes || 0;
    if (r.status === 'Hadir') summary.hadirCount += 1;
    else if (r.status === 'Terlambat') summary.terlambatCount += 1;
    else if (r.status === 'Izin') summary.izinCount += 1;
    else if (r.status === 'Alpa') summary.alpaCount += 1;

    if (!summary.lastDate || r.date > summary.lastDate) {
      summary.lastDate = r.date;
      summary.lastStatus = r.status;
    }
  }

  for (const summary of map.values()) {
    if (summary.totalEntries > 0) {
      const attended = summary.hadirCount + summary.terlambatCount;
      summary.attendanceRate = Math.round((attended / summary.totalEntries) * 100);
    }
  }

  return Array.from(map.values()).sort((a, b) =>
    compareMemberCodesDesc(a.memberCode, b.memberCode),
  );
}

const ID_MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agt',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const ID_MONTH_LONG = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

function parseBatchTimestamp(batchId: string): number {
  const m = /^batch-(\d+)$/.exec(batchId);
  return m ? Number(m[1]) : 0;
}

function formatShortIndoDate(iso: string): string {
  if (!BLUEPRINT_LIMITS.datePattern.test(iso)) return iso;
  const [, mm, dd] = iso.split('-');
  const monthIdx = Number(mm) - 1;
  return `${Number(dd)} ${ID_MONTH_SHORT[monthIdx] ?? mm}`;
}

export function resolveLatestBatchScope(
  members: MemberRecord[],
  reports: AttendanceReportRecord[],
): LatestBatchScope {
  const batchIds = new Set<string>();
  for (const m of members) {
    if (m.lastBatchId && m.lastBatchId.startsWith('batch-')) {
      batchIds.add(m.lastBatchId);
    }
  }
  for (const r of reports) {
    if (r.uploadBatchId && r.uploadBatchId.startsWith('batch-')) {
      batchIds.add(r.uploadBatchId);
    }
  }

  if (batchIds.size === 0) {
    const dates = reports.map((r) => r.date).sort();
    const label =
      dates.length > 0
        ? `${formatShortIndoDate(dates[0])} – ${formatShortIndoDate(dates[dates.length - 1])}`
        : 'Periode Aktif';
    return {
      latestBatchId: null,
      latestPeriodLabel: label,
      latestMembers: members,
      latestReports: reports,
      batchCount: 0,
    };
  }

  const sortedBatches = Array.from(batchIds).sort(
    (a, b) => parseBatchTimestamp(b) - parseBatchTimestamp(a),
  );
  const latestBatchId = sortedBatches[0];

  const latestReports = reports.filter(
    (r) => r.uploadBatchId === latestBatchId,
  );

  const flaggedMembers = members.filter(
    (m) => m.lastBatchId === latestBatchId,
  );

  let latestMembers: MemberRecord[];
  if (flaggedMembers.length > 0) {
    latestMembers = flaggedMembers;
  } else {
    const reportCodes = new Set(latestReports.map((r) => r.memberCode));
    latestMembers =
      reportCodes.size > 0
        ? members.filter((m) => reportCodes.has(m.memberCode))
        : members;
  }

  const storedLabel = flaggedMembers.find((m) => m.lastPeriodLabel)?.lastPeriodLabel;
  let latestPeriodLabel = storedLabel ?? '';
  if (!latestPeriodLabel && latestReports.length > 0) {
    const dates = latestReports.map((r) => r.date).sort();
    latestPeriodLabel = `${formatShortIndoDate(dates[0])} – ${formatShortIndoDate(dates[dates.length - 1])}`;
  }

  return {
    latestBatchId,
    latestPeriodLabel: latestPeriodLabel || 'Laporan CSV Terbaru',
    latestMembers,
    latestReports,
    batchCount: sortedBatches.length,
  };
}

export function buildDailyChartSeries(
  reports: AttendanceReportRecord[],
  limit = 14,
): PeriodChartPoint[] {
  const map = new Map<
    string,
    PeriodChartPoint & { memberSet: Set<string> }
  >();

  for (const r of reports) {
    if (!BLUEPRINT_LIMITS.datePattern.test(r.date)) continue;
    let entry = map.get(r.date);
    if (!entry) {
      entry = {
        key: r.date,
        label: `${formatShortIndoDate(r.date)} ${r.date.slice(0, 4)}`,
        shortLabel: r.date.slice(5),
        hadir: 0,
        terlambat: 0,
        izin: 0,
        alpa: 0,
        total: 0,
        minutes: 0,
        uniqueMembers: 0,
        rate: 0,
        memberSet: new Set<string>(),
      };
      map.set(r.date, entry);
    }
    if (r.status === 'Hadir') entry.hadir += 1;
    else if (r.status === 'Terlambat') entry.terlambat += 1;
    else if (r.status === 'Izin') entry.izin += 1;
    else entry.alpa += 1;
    entry.total += 1;
    entry.minutes += r.durationMinutes || 0;
    entry.memberSet.add(r.memberCode);
  }

  return Array.from(map.values())
    .sort((a, b) => a.key.localeCompare(b.key))
    .slice(-limit)
    .map(({ memberSet, ...rest }) => {
      const attended = rest.hadir + rest.terlambat;
      return {
        ...rest,
        uniqueMembers: memberSet.size,
        rate: rest.total > 0 ? Math.round((attended / rest.total) * 100) : 0,
      };
    });
}

export function buildWeeklyChartSeries(
  reports: AttendanceReportRecord[],
  limit = 12,
): PeriodChartPoint[] {
  const map = new Map<
    string,
    PeriodChartPoint & { memberSet: Set<string> }
  >();

  for (const r of reports) {
    if (!BLUEPRINT_LIMITS.datePattern.test(r.date)) continue;
    const d = new Date(`${r.date}T00:00:00Z`);
    // Group Sunday–Saturday weeks so SAMD weekly sheets (Sun–Sat) align cleanly in one bar
    const start = new Date(d);
    start.setUTCDate(d.getUTCDate() - d.getUTCDay());
    const end = new Date(start);
    end.setUTCDate(start.getUTCDate() + 6);

    const startIso = start.toISOString().slice(0, 10);
    const endIso = end.toISOString().slice(0, 10);

    let entry = map.get(startIso);
    if (!entry) {
      const startShort = formatShortIndoDate(startIso);
      const endShort = formatShortIndoDate(endIso);
      entry = {
        key: startIso,
        label: `Minggu ${startShort} – ${endShort} ${endIso.slice(0, 4)}`,
        shortLabel: `${startShort.split(' ')[0]}–${endShort}`,
        hadir: 0,
        terlambat: 0,
        izin: 0,
        alpa: 0,
        total: 0,
        minutes: 0,
        uniqueMembers: 0,
        rate: 0,
        memberSet: new Set<string>(),
      };
      map.set(startIso, entry);
    }

    if (r.status === 'Hadir') entry.hadir += 1;
    else if (r.status === 'Terlambat') entry.terlambat += 1;
    else if (r.status === 'Izin') entry.izin += 1;
    else entry.alpa += 1;
    entry.total += 1;
    entry.minutes += r.durationMinutes || 0;
    entry.memberSet.add(r.memberCode);
  }

  return Array.from(map.values())
    .sort((a, b) => a.key.localeCompare(b.key))
    .slice(-limit)
    .map(({ memberSet, ...rest }) => {
      const attended = rest.hadir + rest.terlambat;
      return {
        ...rest,
        uniqueMembers: memberSet.size,
        rate: rest.total > 0 ? Math.round((attended / rest.total) * 100) : 0,
      };
    });
}

export function buildMonthlyChartSeries(
  reports: AttendanceReportRecord[],
  limit = 12,
): PeriodChartPoint[] {
  const map = new Map<
    string,
    PeriodChartPoint & { memberSet: Set<string> }
  >();

  for (const r of reports) {
    if (!BLUEPRINT_LIMITS.datePattern.test(r.date)) continue;
    const monthKey = r.date.slice(0, 7); // YYYY-MM
    let entry = map.get(monthKey);
    if (!entry) {
      const [yyyy, mm] = monthKey.split('-');
      const monthIdx = Number(mm) - 1;
      entry = {
        key: monthKey,
        label: `${ID_MONTH_LONG[monthIdx] ?? mm} ${yyyy}`,
        shortLabel: `${ID_MONTH_SHORT[monthIdx] ?? mm} ${yyyy.slice(2)}`,
        hadir: 0,
        terlambat: 0,
        izin: 0,
        alpa: 0,
        total: 0,
        minutes: 0,
        uniqueMembers: 0,
        rate: 0,
        memberSet: new Set<string>(),
      };
      map.set(monthKey, entry);
    }

    if (r.status === 'Hadir') entry.hadir += 1;
    else if (r.status === 'Terlambat') entry.terlambat += 1;
    else if (r.status === 'Izin') entry.izin += 1;
    else entry.alpa += 1;
    entry.total += 1;
    entry.minutes += r.durationMinutes || 0;
    entry.memberSet.add(r.memberCode);
  }

  return Array.from(map.values())
    .sort((a, b) => a.key.localeCompare(b.key))
    .slice(-limit)
    .map(({ memberSet, ...rest }) => {
      const attended = rest.hadir + rest.terlambat;
      return {
        ...rest,
        uniqueMembers: memberSet.size,
        rate: rest.total > 0 ? Math.round((attended / rest.total) * 100) : 0,
      };
    });
}

function pickField(row: Record<string, string>, keys: string[]): string {
  const entries = Object.entries(row);
  for (const key of keys) {
    const found = entries.find(
      ([k]) => k.trim().toLowerCase().replace(/[\s_-]+/g, '') === key,
    );
    if (found && found[1] !== undefined) {
      return String(found[1]).trim();
    }
  }
  return '';
}

export function parseDutyCsv(
  rawText: string,
  startDateIso?: string,
): ParsedCsvResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { format: 'standard', dayDates: [], samdMembers: [], rows: [] };
  }

  const matrixParsed = Papa.parse<string[]>(trimmed, {
    header: false,
    skipEmptyLines: true,
  });

  const grid = matrixParsed.data;
  const row0 = (grid[0] ?? []).map((c) => (c ?? '').trim().toUpperCase());
  const row1 = (grid[1] ?? []).map((c) => (c ?? '').trim().toUpperCase());

  const isSamdMatrix =
    row0.includes('NO') &&
    row0.includes('NAMA') &&
    row0.includes('PANGKAT') &&
    (row0.includes('TANGGAL') || row1.includes('DUTY'));

  if (isSamdMatrix && grid.length >= 3) {
    const noIdx = row0.indexOf('NO');
    const namaIdx = row0.indexOf('NAMA');
    const reqGajiIdx = row0.indexOf('REQ GAJI');
    const pangkatIdx = row0.indexOf('PANGKAT');
    const tanggalIdx = row0.indexOf('TANGGAL');
    const totalIdx = row0.indexOf('TOTAL');
    const salaryIdx = row0.indexOf('SALARY');

    const dayColStart = tanggalIdx !== -1 ? tanggalIdx : pangkatIdx + 1;
    const dayColEnd =
      totalIdx !== -1 ? totalIdx - 1 : Math.min(row1.length - 1, dayColStart + 6);

    const dayDates = buildDayDatesFromRow2(
      grid[1] ?? [],
      startDateIso || new Date().toISOString().slice(0, 10),
      dayColStart,
      dayColEnd,
    );

    const dutyColIdx = totalIdx !== -1 ? totalIdx : dayColEnd + 1;
    const cutiColIdx = dutyColIdx + 1;
    const absenColIdx = dutyColIdx + 2;
    const baseSalaryIdx = salaryIdx !== -1 ? salaryIdx : absenColIdx + 1;
    const deductionIdx = baseSalaryIdx + 1;
    const bonusIdx = baseSalaryIdx + 2;
    const netSalaryIdx = baseSalaryIdx + 3;

    const samdMembers: ParsedSamdMemberPreview[] = [];
    const rows: ParsedDutyRow[] = [];
    let rowCounter = 1;

    for (let r = 2; r < grid.length; r++) {
      const cells = grid[r] ?? [];
      const noNum = Number((cells[noIdx] ?? '').trim());
      const rawName = (cells[namaIdx] ?? '').trim();
      if (!Number.isInteger(noNum) || noNum <= 0 || !rawName) {
        continue;
      }

      const { fullName, username } = parseNameAndUsername(rawName);
      if (fullName.length < BLUEPRINT_LIMITS.fullNameMin) {
        continue;
      }

      const memberCode = `SAMD-${String(noNum).padStart(3, '0')}`;
      const rawRank = cleanSamdRank(cells[pangkatIdx] ?? '');
      const position = clampString(
        rawRank || 'Anggota Medis',
        BLUEPRINT_LIMITS.positionMax,
      );
      const division = clampString(
        mapRankToDivision(position),
        BLUEPRINT_LIMITS.divisionMax,
      );
      const reqGajiCell = reqGajiIdx !== -1 ? (cells[reqGajiIdx] ?? '').trim() : '';
      const reqGaji =
        reqGajiCell.includes('✅') ||
        reqGajiCell.includes('✔') ||
        reqGajiCell.includes('☑') ||
        reqGajiCell.toUpperCase() === 'TRUE';

      const sheetDutyCount = Number((cells[dutyColIdx] ?? '').trim()) || 0;
      const sheetLeaveCount = Number((cells[cutiColIdx] ?? '').trim()) || 0;
      const sheetAbsentCount = Number((cells[absenColIdx] ?? '').trim()) || 0;

      const baseSalary = parseRupiah(cells[baseSalaryIdx] ?? '');
      const deduction = parseRupiah(cells[deductionIdx] ?? '');
      const bonus = parseRupiah(cells[bonusIdx] ?? '');
      const netSalary = parseRupiah(cells[netSalaryIdx] ?? '');

      const dailyStatuses: ParsedSamdMemberPreview['dailyStatuses'] = [];

      for (const dCol of dayDates) {
        const rawMark = (cells[dCol.colIndex] ?? '').trim();
        const status = rawMark ? normalizeStatus(rawMark) : null;
        dailyStatuses.push({
          date: dCol.date,
          dayLabel: dCol.dayLabel,
          status,
        });

        if (!status) continue;

        const isPresent = status === 'Hadir' || status === 'Terlambat';
        const checkInTime = isPresent ? '08:00' : '-';
        const checkOutTime = isPresent ? '16:00' : '-';
        const durationMinutes = isPresent ? 480 : 0;

        rows.push({
          rowIndex: rowCounter++,
          reportId: `${memberCode}_${dCol.date}`,
          memberCode,
          memberName: fullName,
          username,
          division,
          position,
          reqGaji,
          baseSalary,
          deduction,
          bonus,
          netSalary,
          sheetDutyCount,
          sheetLeaveCount,
          sheetAbsentCount,
          date: dCol.date,
          shiftName: 'Duty Medis Harian',
          dutyTask: `${position} · Rekap Harian SAMD`,
          checkInTime,
          checkOutTime,
          durationMinutes,
          status,
          notes:
            status === 'Hadir'
              ? 'Hadir duty sesuai laporan mingguan SAMD.'
              : status === 'Izin'
                ? 'Izin tercatat pada lembar absensi SAMD.'
                : 'Absen / Alpha (potongan Rp200.000 sesuai ketentuan SAMD).',
          errors: [],
        });
      }

      samdMembers.push({
        no: noNum,
        memberCode,
        fullName,
        username,
        position,
        division,
        reqGaji,
        baseSalary,
        deduction,
        bonus,
        netSalary,
        sheetDutyCount,
        sheetLeaveCount,
        sheetAbsentCount,
        dailyStatuses,
      });
    }

    return {
      format: 'samd_matrix',
      dayDates: dayDates.map((d) => ({ dayLabel: d.dayLabel, date: d.date })),
      samdMembers,
      rows,
    };
  }

  // Fallback: standard flat CSV format
  const parsed = Papa.parse<Record<string, string>>(trimmed, {
    header: true,
    skipEmptyLines: true,
  });

  const rows: ParsedDutyRow[] = parsed.data.map((row, idx) => {
    const errors: string[] = [];
    const rawCode = pickField(row, [
      'membercode',
      'kode',
      'kodeanggota',
      'id',
      'idanggota',
      'nik',
    ]);
    const memberCode = sanitizeCode(rawCode);
    const memberName = clampString(
      pickField(row, ['membername', 'nama', 'namaanggota', 'fullname', 'name']),
      BLUEPRINT_LIMITS.fullNameMax,
    );
    const division = clampString(
      pickField(row, ['division', 'divisi', 'unit', 'bagian']) ||
        'Keperawatan',
      BLUEPRINT_LIMITS.divisionMax,
    );
    const position = clampString(
      pickField(row, ['position', 'pangkat', 'jabatan', 'peran', 'role']) ||
        'Anggota Medis',
      BLUEPRINT_LIMITS.positionMax,
    );
    const rawDate = pickField(row, ['date', 'tanggal', 'tgl']);
    const date = normalizeDateString(rawDate);
    const shiftName = clampString(
      pickField(row, ['shiftname', 'shift', 'jadwal']) || 'Shift Reguler',
      BLUEPRINT_LIMITS.shiftNameMax,
    );
    const dutyTask = clampString(
      pickField(row, ['dutytask', 'duty', 'tugas', 'tugasduty', 'pos']) ||
        'Duty Medis Harian',
      BLUEPRINT_LIMITS.dutyTaskMax,
    );
    const checkInTime = clampString(
      pickField(row, ['checkintime', 'checkin', 'jammasuk', 'masuk']) || '-',
      BLUEPRINT_LIMITS.timeMax,
    );
    const checkOutTime = clampString(
      pickField(row, ['checkouttime', 'checkout', 'jamkeluar', 'keluar']) ||
        '-',
      BLUEPRINT_LIMITS.timeMax,
    );
    const rawStatus =
      pickField(row, ['status', 'kehadiran', 'keteranganstatus']) || 'Hadir';
    const status = normalizeStatus(rawStatus);
    const notes = clampString(
      pickField(row, ['notes', 'catatan', 'keterangan', 'remarks']),
      BLUEPRINT_LIMITS.notesMax,
    );

    if (
      memberCode.length < BLUEPRINT_LIMITS.memberCodeMin ||
      !BLUEPRINT_LIMITS.idPattern.test(memberCode)
    ) {
      errors.push('Kode anggota tidak valid (min 2 karakter alfanumerik/strip)');
    }
    if (memberName.length < BLUEPRINT_LIMITS.fullNameMin) {
      errors.push('Nama anggota wajib diisi');
    }
    if (!BLUEPRINT_LIMITS.datePattern.test(date)) {
      errors.push('Format tanggal harus YYYY-MM-DD');
    }
    if (!status) {
      errors.push(
        `Status "${rawStatus}" tidak dikenal (gunakan Hadir/Terlambat/Izin/Alpa)`,
      );
    }

    const finalStatus: AttendanceStatus = status ?? 'Hadir';
    const durationMinutes = computeDurationMinutes(
      checkInTime,
      checkOutTime,
      finalStatus,
    );

    return {
      rowIndex: idx + 1,
      memberCode,
      memberName,
      division,
      position,
      date,
      shiftName,
      dutyTask,
      checkInTime,
      checkOutTime,
      durationMinutes,
      status: finalStatus,
      notes,
      errors,
    };
  });

  return { format: 'standard', dayDates: [], samdMembers: [], rows };
}

export async function uploadDutyBatch(params: {
  rows: ParsedDutyRow[];
  samdMembers?: ParsedSamdMemberPreview[];
  fileName: string;
  periodLabel: string;
  existingMemberCodes: Set<string>;
  existingReportIds?: Set<string>;
}): Promise<{
  batchId: string;
  periodLabel: string;
  memberCount: number;
  reportCount: number;
}> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Anda harus login sebagai atasan untuk mengunggah laporan.');
  }

  const validRows = params.rows.filter((r) => r.errors.length === 0);
  const samdMembers = params.samdMembers ?? [];
  if (validRows.length === 0 && samdMembers.length === 0) {
    throw new Error('Tidak ada data valid untuk disimpan.');
  }

  const batchId = `batch-${Date.now()}`;
  const cleanFileName = clampString(
    params.fileName || 'laporan-duty.csv',
    BLUEPRINT_LIMITS.fileNameMax,
  );
  const cleanPeriod = clampString(
    params.periodLabel || 'Periode Terbaru',
    BLUEPRINT_LIMITS.periodLabelMax,
  );
  const uploaderName = clampString(
    user.displayName || user.email || 'Atasan',
    BLUEPRINT_LIMITS.fullNameMax,
  );

  // Build unique member payload map (from SAMD matrix members + any rows)
  interface MemberUpsertPayload {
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
    sheetDutyCount: number;
    sheetLeaveCount: number;
    sheetAbsentCount: number;
  }

  const memberMap = new Map<string, MemberUpsertPayload>();
  for (const m of samdMembers) {
    memberMap.set(m.memberCode, {
      memberCode: m.memberCode,
      fullName: m.fullName,
      username: m.username,
      division: m.division,
      position: m.position,
      reqGaji: m.reqGaji,
      baseSalary: m.baseSalary,
      deduction: m.deduction,
      bonus: m.bonus,
      netSalary: m.netSalary,
      sheetDutyCount: m.sheetDutyCount,
      sheetLeaveCount: m.sheetLeaveCount,
      sheetAbsentCount: m.sheetAbsentCount,
    });
  }
  for (const r of validRows) {
    if (!memberMap.has(r.memberCode)) {
      memberMap.set(r.memberCode, {
        memberCode: r.memberCode,
        fullName: r.memberName,
        username: r.username ?? '',
        division: r.division,
        position: r.position,
        reqGaji: r.reqGaji ?? false,
        baseSalary: r.baseSalary ?? 0,
        deduction: r.deduction ?? 0,
        bonus: r.bonus ?? 0,
        netSalary: r.netSalary ?? 0,
        sheetDutyCount: r.sheetDutyCount ?? 0,
        sheetLeaveCount: r.sheetLeaveCount ?? 0,
        sheetAbsentCount: r.sheetAbsentCount ?? 0,
      });
    }
  }

  // Phase 1: Commit ALL member creates/updates first so exists(/members/{id}) always passes
  const memberEntries = Array.from(memberMap.values());
  const CHUNK_SIZE = 250;
  for (let i = 0; i < memberEntries.length; i += CHUNK_SIZE) {
    const chunk = memberEntries.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const m of chunk) {
      const ref = doc(db, 'members', m.memberCode);
      if (params.existingMemberCodes.has(m.memberCode)) {
        batch.update(ref, {
          fullName: m.fullName,
          username: m.username,
          division: m.division,
          position: m.position,
          reqGaji: m.reqGaji,
          baseSalary: m.baseSalary,
          deduction: m.deduction,
          bonus: m.bonus,
          netSalary: m.netSalary,
          sheetDutyCount: m.sheetDutyCount,
          sheetLeaveCount: m.sheetLeaveCount,
          sheetAbsentCount: m.sheetAbsentCount,
          lastBatchId: batchId,
          lastPeriodLabel: cleanPeriod,
          isActive: true,
          isPublished: true,
          updatedBy: user.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(ref, {
          memberCode: m.memberCode,
          fullName: m.fullName,
          username: m.username,
          division: m.division,
          position: m.position,
          reqGaji: m.reqGaji,
          baseSalary: m.baseSalary,
          deduction: m.deduction,
          bonus: m.bonus,
          netSalary: m.netSalary,
          sheetDutyCount: m.sheetDutyCount,
          sheetLeaveCount: m.sheetLeaveCount,
          sheetAbsentCount: m.sheetAbsentCount,
          lastBatchId: batchId,
          lastPeriodLabel: cleanPeriod,
          isActive: true,
          isPublished: true,
          updatedBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'members');
    }
  }

  // Phase 2: Commit attendanceReports in chunks of 10 so rules stay strictly below Firestore's 20 exists() calls per batch limit
  const existingReports = params.existingReportIds ?? new Set<string>();
  const REPORT_CHUNK_SIZE = 10;
  const reportChunks: Array<{ chunk: ParsedDutyRow[]; offset: number }> = [];
  for (let i = 0; i < validRows.length; i += REPORT_CHUNK_SIZE) {
    reportChunks.push({
      chunk: validRows.slice(i, i + REPORT_CHUNK_SIZE),
      offset: i,
    });
  }

  const CONCURRENCY = 5;
  for (let g = 0; g < reportChunks.length; g += CONCURRENCY) {
    const group = reportChunks.slice(g, g + CONCURRENCY);
    await Promise.all(
      group.map(async ({ chunk, offset }) => {
        const batch = writeBatch(db);
        for (let j = 0; j < chunk.length; j++) {
          const row = chunk[j];
          const docId =
            row.reportId ||
            `${row.memberCode}_${row.date}_${batchId}_${offset + j}`;
          const ref = doc(db, 'attendanceReports', docId);
          if (existingReports.has(docId)) {
            batch.update(ref, {
              memberCode: row.memberCode,
              memberName: row.memberName,
              division: row.division,
              date: row.date,
              shiftName: row.shiftName,
              dutyTask: row.dutyTask,
              checkInTime: row.checkInTime,
              checkOutTime: row.checkOutTime,
              durationMinutes: row.durationMinutes,
              status: row.status,
              notes: row.notes,
              uploadBatchId: batchId,
              isPublished: true,
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(ref, {
              memberId: row.memberCode,
              memberCode: row.memberCode,
              memberName: row.memberName,
              division: row.division,
              date: row.date,
              shiftName: row.shiftName,
              dutyTask: row.dutyTask,
              checkInTime: row.checkInTime,
              checkOutTime: row.checkOutTime,
              durationMinutes: row.durationMinutes,
              status: row.status,
              notes: row.notes,
              uploadBatchId: batchId,
              isPublished: true,
              createdBy: user.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
        try {
          await batch.commit();
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, 'attendanceReports');
        }
      }),
    );
  }

  // Phase 3: Audit batch document
  try {
    await setDoc(doc(db, 'dutyBatches', batchId), {
      fileName: cleanFileName,
      periodLabel: cleanPeriod,
      recordCount: Math.max(1, validRows.length || memberEntries.length),
      uploadedBy: user.uid,
      uploadedByName: uploaderName,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `dutyBatches/${batchId}`);
  }

  await recordActivityLog({
    actionType: 'UPLOAD_CSV',
    targetLabel: `${cleanPeriod} (${cleanFileName})`,
    details: `Mengunggah ${memberEntries.length} anggota dan ${validRows.length} catatan kehadiran`,
  });

  return {
    batchId,
    periodLabel: cleanPeriod,
    memberCount: memberEntries.length,
    reportCount: validRows.length,
  };
}

export async function createSingleAttendanceReport(input: {
  memberCode: string;
  memberName: string;
  division: string;
  position: string;
  date: string;
  shiftName: string;
  dutyTask: string;
  checkInTime: string;
  checkOutTime: string;
  status: AttendanceStatus;
  notes: string;
  memberAlreadyExists: boolean;
  uploadBatchId?: string;
  periodLabel?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Autentikasi diperlukan.');

  const code = sanitizeCode(input.memberCode);
  if (code.length < 2) throw new Error('Kode anggota minimal 2 karakter.');
  if (!BLUEPRINT_LIMITS.datePattern.test(input.date)) {
    throw new Error('Format tanggal harus YYYY-MM-DD.');
  }

  const activeBatchId = clampString(input.uploadBatchId ?? '', 64);
  const activePeriodLabel = clampString(input.periodLabel ?? '', BLUEPRINT_LIMITS.periodLabelMax);

  if (!input.memberAlreadyExists) {
    try {
      await setDoc(doc(db, 'members', code), {
        memberCode: code,
        fullName: clampString(input.memberName, BLUEPRINT_LIMITS.fullNameMax),
        username: '',
        division: clampString(input.division, BLUEPRINT_LIMITS.divisionMax),
        position: clampString(
          input.position || 'Anggota Medis',
          BLUEPRINT_LIMITS.positionMax,
        ),
        reqGaji: false,
        baseSalary: 0,
        deduction: 0,
        bonus: 0,
        netSalary: 0,
        sheetDutyCount: 0,
        sheetLeaveCount: 0,
        sheetAbsentCount: 0,
        lastBatchId: activeBatchId,
        lastPeriodLabel: activePeriodLabel,
        isActive: true,
        isPublished: true,
        updatedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `members/${code}`);
    }
  } else if (activeBatchId) {
    try {
      await updateDoc(doc(db, 'members', code), {
        lastBatchId: activeBatchId,
        ...(activePeriodLabel ? { lastPeriodLabel: activePeriodLabel } : {}),
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `members/${code}`);
    }
  }

  const durationMinutes = computeDurationMinutes(
    input.checkInTime,
    input.checkOutTime,
    input.status,
  );
  const reportId = `${code}_${input.date}_${Date.now()}`;

  try {
    await setDoc(doc(db, 'attendanceReports', reportId), {
      memberId: code,
      memberCode: code,
      memberName: clampString(input.memberName, BLUEPRINT_LIMITS.fullNameMax),
      division: clampString(input.division, BLUEPRINT_LIMITS.divisionMax),
      date: input.date,
      shiftName: clampString(input.shiftName, BLUEPRINT_LIMITS.shiftNameMax),
      dutyTask: clampString(input.dutyTask, BLUEPRINT_LIMITS.dutyTaskMax),
      checkInTime: clampString(
        input.checkInTime || '-',
        BLUEPRINT_LIMITS.timeMax,
      ),
      checkOutTime: clampString(
        input.checkOutTime || '-',
        BLUEPRINT_LIMITS.timeMax,
      ),
      durationMinutes,
      status: input.status,
      notes: clampString(input.notes, BLUEPRINT_LIMITS.notesMax),
      uploadBatchId: activeBatchId,
      isPublished: true,
      createdBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordActivityLog({
      actionType: 'CREATE_REPORT',
      targetLabel: `${input.memberName} (${code})`,
      details: `Input duty manual ${input.status} tanggal ${input.date} (${input.shiftName})`,
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `attendanceReports/${reportId}`,
    );
  }
}

export async function upsertManualMember(input: {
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
  isEdit: boolean;
  lastBatchId?: string;
  lastPeriodLabel?: string;
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Autentikasi atasan diperlukan.');

  const code = sanitizeCode(input.memberCode);
  if (
    code.length < BLUEPRINT_LIMITS.memberCodeMin ||
    !BLUEPRINT_LIMITS.idPattern.test(code)
  ) {
    throw new Error('Kode anggota wajib minimal 2 karakter (huruf, angka, atau strip).');
  }

  const cleanName = clampString(input.fullName, BLUEPRINT_LIMITS.fullNameMax);
  if (cleanName.length < BLUEPRINT_LIMITS.fullNameMin) {
    throw new Error('Nama lengkap anggota minimal 2 karakter.');
  }

  const cleanUsername = clampString(input.username, BLUEPRINT_LIMITS.usernameMax);
  const cleanDivision = clampString(
    input.division || 'Keperawatan',
    BLUEPRINT_LIMITS.divisionMax,
  );
  const cleanPosition = clampString(
    input.position || 'Anggota Medis',
    BLUEPRINT_LIMITS.positionMax,
  );
  const clampNum = (v: number) =>
    Number.isFinite(v) ? Math.min(1000000000, Math.max(0, Math.round(v))) : 0;

  const baseSalary = clampNum(input.baseSalary);
  const deduction = clampNum(input.deduction);
  const bonus = clampNum(input.bonus);
  const netSalary = clampNum(input.netSalary);
  const activeBatchId = clampString(input.lastBatchId ?? '', 64);
  const activePeriodLabel = clampString(
    input.lastPeriodLabel ?? '',
    BLUEPRINT_LIMITS.periodLabelMax,
  );

  const path = `members/${code}`;
  try {
    if (input.isEdit) {
      await updateDoc(doc(db, 'members', code), {
        fullName: cleanName,
        username: cleanUsername,
        division: cleanDivision,
        position: cleanPosition,
        reqGaji: Boolean(input.reqGaji),
        baseSalary,
        deduction,
        bonus,
        netSalary,
        isActive: Boolean(input.isActive),
        isPublished: true,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'members', code), {
        memberCode: code,
        fullName: cleanName,
        username: cleanUsername,
        division: cleanDivision,
        position: cleanPosition,
        reqGaji: Boolean(input.reqGaji),
        baseSalary,
        deduction,
        bonus,
        netSalary,
        sheetDutyCount: 0,
        sheetLeaveCount: 0,
        sheetAbsentCount: 0,
        lastBatchId: activeBatchId,
        lastPeriodLabel: activePeriodLabel,
        isActive: Boolean(input.isActive),
        isPublished: true,
        updatedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await recordActivityLog({
      actionType: 'UPSERT_MEMBER',
      targetLabel: `${cleanName} (${code})`,
      details: input.isEdit
        ? `Memperbarui data anggota ${cleanPosition} · ${cleanDivision}`
        : `Menambahkan anggota medis baru secara manual (${cleanPosition} · ${cleanDivision})`,
    });
  } catch (error) {
    handleFirestoreError(
      error,
      input.isEdit ? OperationType.UPDATE : OperationType.CREATE,
      path,
    );
  }
  return code;
}

export async function deleteManualMember(input: {
  memberCode: string;
  fullName: string;
  reports: AttendanceReportRecord[];
}): Promise<number> {
  const user = auth.currentUser;
  if (!user) throw new Error('Autentikasi atasan diperlukan.');

  const relatedReports = input.reports.filter(
    (r) => r.memberCode === input.memberCode,
  );
  const CHUNK = 250;
  for (let i = 0; i < relatedReports.length; i += CHUNK) {
    const slice = relatedReports.slice(i, i + CHUNK);
    const wb = writeBatch(db);
    for (const r of slice) {
      wb.delete(doc(db, 'attendanceReports', r.id));
    }
    try {
      await wb.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'attendanceReports');
    }
  }

  try {
    await deleteDoc(doc(db, 'members', input.memberCode));
    await recordActivityLog({
      actionType: 'DELETE_MEMBER',
      targetLabel: `${input.fullName} (${input.memberCode})`,
      details: `Menghapus anggota medis beserta ${relatedReports.length} catatan duty terkait`,
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `members/${input.memberCode}`,
    );
  }
  return relatedReports.length;
}

export async function updateAttendanceReport(
  reportId: string,
  updates: {
    date: string;
    shiftName: string;
    dutyTask: string;
    checkInTime: string;
    checkOutTime: string;
    status: AttendanceStatus;
    notes: string;
  },
  memberLabel?: string,
): Promise<void> {
  const durationMinutes = computeDurationMinutes(
    updates.checkInTime,
    updates.checkOutTime,
    updates.status,
  );
  const path = `attendanceReports/${reportId}`;
  try {
    await updateDoc(doc(db, 'attendanceReports', reportId), {
      date: updates.date,
      shiftName: clampString(updates.shiftName, BLUEPRINT_LIMITS.shiftNameMax),
      dutyTask: clampString(updates.dutyTask, BLUEPRINT_LIMITS.dutyTaskMax),
      checkInTime: clampString(
        updates.checkInTime || '-',
        BLUEPRINT_LIMITS.timeMax,
      ),
      checkOutTime: clampString(
        updates.checkOutTime || '-',
        BLUEPRINT_LIMITS.timeMax,
      ),
      durationMinutes,
      status: updates.status,
      notes: clampString(updates.notes, BLUEPRINT_LIMITS.notesMax),
      updatedAt: serverTimestamp(),
    });
    await recordActivityLog({
      actionType: 'UPDATE_REPORT',
      targetLabel: memberLabel || reportId,
      details: `Ubah status ke ${updates.status} untuk tanggal ${updates.date}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAttendanceReport(
  reportId: string,
  memberLabel?: string,
): Promise<void> {
  const path = `attendanceReports/${reportId}`;
  try {
    await deleteDoc(doc(db, 'attendanceReports', reportId));
    await recordActivityLog({
      actionType: 'DELETE_REPORT',
      targetLabel: memberLabel || reportId,
      details: `Menghapus catatan absensi (${reportId})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function toggleMemberReqGaji(input: {
  memberCode: string;
  fullName: string;
  nextReqGaji: boolean;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Autentikasi atasan diperlukan.');
  const path = `members/${input.memberCode}`;
  try {
    await updateDoc(doc(db, 'members', input.memberCode), {
      reqGaji: input.nextReqGaji,
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    });
    await recordActivityLog({
      actionType: 'TOGGLE_REQ_GAJI',
      targetLabel: `${input.fullName} (${input.memberCode})`,
      details: input.nextReqGaji
        ? 'Mengaktifkan centang Req Gaji (Sudah)'
        : 'Membatalkan centang Req Gaji (Belum)',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function rollbackDutyBatch(input: {
  batch: DutyBatchRecord;
  reports: AttendanceReportRecord[];
  members: MemberRecord[];
}): Promise<{ deletedReports: number; updatedMembers: number }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Autentikasi atasan diperlukan.');

  const batchReports = input.reports.filter(
    (r) => r.uploadBatchId === input.batch.id,
  );
  const affectedMembers = input.members.filter(
    (m) => m.lastBatchId === input.batch.id,
  );

  // Delete attendanceReports belonging to this batch in chunks of 250
  const CHUNK = 250;
  for (let i = 0; i < batchReports.length; i += CHUNK) {
    const slice = batchReports.slice(i, i + CHUNK);
    const wb = writeBatch(db);
    for (const r of slice) {
      wb.delete(doc(db, 'attendanceReports', r.id));
    }
    try {
      await wb.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'attendanceReports');
    }
  }

  // Clear lastBatchId on affected members so resolveLatestBatchScope reverts cleanly
  for (let i = 0; i < affectedMembers.length; i += CHUNK) {
    const slice = affectedMembers.slice(i, i + CHUNK);
    const wb = writeBatch(db);
    for (const m of slice) {
      wb.update(doc(db, 'members', m.memberCode), {
        lastBatchId: '',
        lastPeriodLabel: '',
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await wb.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'members');
    }
  }

  // Delete batch audit entry
  try {
    await deleteDoc(doc(db, 'dutyBatches', input.batch.id));
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `dutyBatches/${input.batch.id}`,
    );
  }

  await recordActivityLog({
    actionType: 'ROLLBACK_BATCH',
    targetLabel: `${input.batch.periodLabel} (${input.batch.fileName})`,
    details: `Rollback batch: menghapus ${batchReports.length} catatan kehadiran`,
  });

  return {
    deletedReports: batchReports.length,
    updatedMembers: affectedMembers.length,
  };
}

export function listAvailableMonths(
  reports: AttendanceReportRecord[],
): Array<{ key: string; label: string; reportCount: number }> {
  const counts = new Map<string, number>();
  for (const r of reports) {
    if (!BLUEPRINT_LIMITS.datePattern.test(r.date)) continue;
    const key = r.date.slice(0, 7);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([key, reportCount]) => {
      const [yyyy, mm] = key.split('-');
      const idx = Number(mm) - 1;
      return {
        key,
        label: `${ID_MONTH_LONG[idx] ?? mm} ${yyyy}`,
        reportCount,
      };
    });
}

export function buildMonthlyReportSummary(
  members: MemberRecord[],
  reports: AttendanceReportRecord[],
  monthKey: string,
): MonthlyRecapRow[] {
  const memberMeta = new Map(members.map((m) => [m.memberCode, m]));
  const monthReports = reports.filter((r) => r.date.startsWith(`${monthKey}-`));
  const map = new Map<string, MonthlyRecapRow>();

  for (const r of monthReports) {
    let row = map.get(r.memberCode);
    if (!row) {
      const meta = memberMeta.get(r.memberCode);
      row = {
        memberCode: r.memberCode,
        fullName: meta?.fullName ?? r.memberName,
        username: meta?.username ?? '',
        division: meta?.division ?? r.division,
        position: meta?.position ?? 'Anggota Medis',
        reqGaji: Boolean(meta?.reqGaji),
        hadirCount: 0,
        terlambatCount: 0,
        izinCount: 0,
        alpaCount: 0,
        totalEntries: 0,
        totalMinutes: 0,
        attendanceRate: 0,
        baseSalary: meta?.baseSalary ?? 0,
        deduction: meta?.deduction ?? 0,
        bonus: meta?.bonus ?? 0,
        netSalary: meta?.netSalary ?? 0,
      };
      map.set(r.memberCode, row);
    }

    row.totalEntries += 1;
    row.totalMinutes += r.durationMinutes || 0;
    if (r.status === 'Hadir') row.hadirCount += 1;
    else if (r.status === 'Terlambat') row.terlambatCount += 1;
    else if (r.status === 'Izin') row.izinCount += 1;
    else if (r.status === 'Alpa') row.alpaCount += 1;
  }

  for (const row of map.values()) {
    const attended = row.hadirCount + row.terlambatCount;
    row.attendanceRate =
      row.totalEntries > 0 ? Math.round((attended / row.totalEntries) * 100) : 0;
  }

  return Array.from(map.values()).sort((a, b) =>
    compareMemberCodesDesc(a.memberCode, b.memberCode),
  );
}

export async function seedSampleDutyData(
  existingMemberCodes: Set<string>,
  existingReportIds?: Set<string>,
) {
  const sampleCsv = [
    'NO,NAMA,REQ GAJI,PANGKAT,TANGGAL,,,,,,,TOTAL,,,SALARY,,,,',
    ',,,,29,30,1,2,3,4,5,DUTY,CUTI,ABSEN,GAJI AWAL,POTONGAN,BONUS,TOTAL',
    '1,Charles Carrington ( bane.89 ),✅,🩺〢Wakil Kepala Rumah Sakit,✅,✅,,,,,,2,0,0,"Rp.10,000,000",Rp.0,Rp.0,"Rp.10,000,000"',
    '2,Justine Arthemis ( helznur ),✅,🩺〢Konsultan Medis Utama,✅,✅,,,,,,2,0,0,"Rp.15,000,000",Rp.0,Rp.0,"Rp.15,000,000"',
    '3,Alvaro Arthemis ( rumere2705 ),✅,🩺〢Konsultan Medis Utama ( Trial ),✅,✅,,,,,,2,0,0,"Rp.10,000,000",Rp.0,Rp.0,"Rp.10,000,000"',
    '4,Oliver_Theodore ( asep_ganz ),✅,🩺〢Kepala Ruangan,✅,✅,,,,,,2,0,0,"Rp.10,000,000",Rp.0,Rp.0,"Rp.10,000,000"',
    '9,Valenxya_Arthemis ( alishamichaila13 ),✅,🩺〢Dokter Gigi,✅,✅,,,,,,2,0,0,"Rp.9,500,000",Rp.0,Rp.0,"Rp.9,500,000"',
    '12,Syaif Arthemis ( bull1108. ),✅,🩺〢Dokter Spesialis Saraf,✅,📝,,,,,,1,1,0,"Rp.9,500,000",Rp.0,Rp.0,"Rp.9,500,000"',
    '16,Kaji Mahardika ( novawell ),✅,🩺〢Perawat Pemula,✅,📝,,,,,,1,1,0,"Rp.3,500,000",Rp.0,Rp.0,"Rp.3,500,000"',
    '28,Ahmad Mulyadi ( senpai015325 ),✅,🩺〢Petugas Administrasi,✅,✅,,,,,,2,0,0,"Rp.3,000,000",Rp.0,Rp.0,"Rp.3,000,000"',
    '147,Fadhill Gantenk ( fadilgantenkbanget ),❌,Import,❌,❌,,,,,,0,0,2,"Rp.2,000,000","Rp.200,000",Rp.0,"Rp.1,800,000"',
  ].join('\n');

  const parsed = parseDutyCsv(sampleCsv, '2026-11-29');
  return uploadDutyBatch({
    rows: parsed.rows,
    samdMembers: parsed.samdMembers,
    fileName: 'contoh-apsensi-samd-29-nov-05-des.csv',
    periodLabel: '29 Nov - 05 Des',
    existingMemberCodes,
    existingReportIds,
  });
}

export function downloadDutyTemplateCsv(): void {
  const csv = [
    'NO,NAMA,REQ GAJI,PANGKAT,TANGGAL,,,,,,,TOTAL,,,SALARY,,,,',
    ',,,,29,30,1,2,3,4,5,DUTY,CUTI,ABSEN,GAJI AWAL,POTONGAN,BONUS,TOTAL',
    '1,Charles Carrington ( bane.89 ),✅,🩺〢Wakil Kepala Rumah Sakit,✅,✅,,,,,,2,0,0,"Rp.10,000,000",Rp.0,Rp.0,"Rp.10,000,000"',
    '2,Kaji Mahardika ( novawell ),✅,🩺〢Perawat Pemula,✅,📝,,,,,,1,1,0,"Rp.3,500,000",Rp.0,Rp.0,"Rp.3,500,000"',
    '3,Fadhill Gantenk ( fadilgantenkbanget ),❌,Import,❌,,,,,,,0,0,1,"Rp.2,000,000","Rp.200,000",Rp.0,"Rp.1,800,000"',
  ].join('\n');

  triggerCsvDownload(csv, 'template-apsensi-samd-mingguan.csv');
}

export function exportRecapCsv(recaps: MemberRecapSummary[]): void {
  const header =
    'Kode,Nama Lengkap,Username,Pangkat,Divisi,Req Gaji,Hadir,Terlambat,Izin,Alpa,Total Sesi,Total Jam Duty,Persentase Kehadiran,Gaji Awal,Potongan,Bonus,Total Gaji';
  const lines = recaps.map((r) =>
    [
      r.memberCode,
      `"${r.fullName.replace(/"/g, '""')}"`,
      `"${r.username.replace(/"/g, '""')}"`,
      `"${r.position.replace(/"/g, '""')}"`,
      `"${r.division.replace(/"/g, '""')}"`,
      r.reqGaji ? 'Sudah' : 'Belum',
      r.hadirCount,
      r.terlambatCount,
      r.izinCount,
      r.alpaCount,
      r.totalEntries,
      `"${formatMinutesToHours(r.totalMinutes)}"`,
      `${r.attendanceRate}%`,
      `"${formatRupiah(r.baseSalary)}"`,
      `"${formatRupiah(r.deduction)}"`,
      `"${formatRupiah(r.bonus)}"`,
      `"${formatRupiah(r.netSalary)}"`,
    ].join(','),
  );
  const today = new Date().toISOString().slice(0, 10);
  triggerCsvDownload(
    [header, ...lines].join('\n'),
    `rekapitulasi-samd-ems-${today}.csv`,
  );
}

export function exportMonthlyRecapCsv(
  monthKey: string,
  rows: MonthlyRecapRow[],
): void {
  const header =
    'Bulan,Kode,Nama Lengkap,Username,Pangkat,Divisi,Req Gaji,Hadir,Terlambat,Izin,Alpa,Total Duty,Total Jam,Kehadiran %,Gaji Terakhir';
  const lines = rows.map((r) =>
    [
      monthKey,
      r.memberCode,
      `"${r.fullName.replace(/"/g, '""')}"`,
      `"${r.username.replace(/"/g, '""')}"`,
      `"${r.position.replace(/"/g, '""')}"`,
      `"${r.division.replace(/"/g, '""')}"`,
      r.reqGaji ? 'Sudah' : 'Belum',
      r.hadirCount,
      r.terlambatCount,
      r.izinCount,
      r.alpaCount,
      r.totalEntries,
      `"${formatMinutesToHours(r.totalMinutes)}"`,
      `${r.attendanceRate}%`,
      `"${formatRupiah(r.reqGaji ? r.netSalary : 0)}"`,
    ].join(','),
  );
  triggerCsvDownload(
    [header, ...lines].join('\n'),
    `rekap-bulanan-ems-${monthKey}.csv`,
  );
}

function triggerCsvDownload(content: string, filename: string): void {
  const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
