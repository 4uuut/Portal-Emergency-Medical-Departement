import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CalendarPlus,
  Check,
  CheckCircle2,
  ClipboardList,
  RotateCcw,
  Search,
  Send,
  Share2,
  Stethoscope,
  X,
  XCircle,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import {
  buildMemberRecaps,
  formatMinutesToHours,
  formatRupiah,
  resolveLatestBatchScope,
} from '../services/attendanceService';
import { submitLeaveRequest } from '../services/leaveService';
import type { AttendanceStatus, LeaveType } from '../types/attendance';
import { AdminRecapCharts } from './AdminRecapCharts';
import { MemberDetailPanel } from './MemberDetailPanel';
import { StatusIndicator } from './StatusIndicator';
import type { ActiveSection } from './TopBar';

const VALID_STATUS_FILTERS: ReadonlyArray<'Semua' | AttendanceStatus> = [
  'Semua',
  'Hadir',
  'Terlambat',
  'Izin',
  'Alpa',
];

function getInitialPortalParams() {
  if (typeof window === 'undefined') {
    return {
      status: 'Semua' as 'Semua' | AttendanceStatus,
      division: 'Semua',
      period: 'latest' as 'latest' | '7' | '30' | 'all',
      q: '',
      member: null as string | null,
    };
  }
  const sp = new URLSearchParams(window.location.search);
  const rawStatus = sp.get('status') ?? 'Semua';
  const status = VALID_STATUS_FILTERS.includes(
    rawStatus as 'Semua' | AttendanceStatus,
  )
    ? (rawStatus as 'Semua' | AttendanceStatus)
    : 'Semua';
  const rawPeriod = sp.get('periode') ?? 'latest';
  const period: 'latest' | '7' | '30' | 'all' =
    rawPeriod === 'latest' ||
    rawPeriod === '7' ||
    rawPeriod === '30' ||
    rawPeriod === 'all'
      ? rawPeriod
      : 'latest';
  return {
    status,
    division: sp.get('unit') || 'Semua',
    period,
    q: sp.get('q') || '',
    member: sp.get('anggota') || null,
  };
}

interface MemberPortalProps {
  section: Exclude<ActiveSection, 'admin'>;
  onNavigate: (section: ActiveSection) => void;
}

export function MemberPortal({ section, onNavigate }: MemberPortalProps) {
  const { members, reports, leaveRequests, dataLoading, user } = useFirebase();

  const initialParams = useMemo(() => getInitialPortalParams(), []);
  const [searchQuery, setSearchQuery] = useState(initialParams.q);
  const [divisionFilter, setDivisionFilter] = useState<string>(
    initialParams.division,
  );
  const [statusFilter, setStatusFilter] = useState<'Semua' | AttendanceStatus>(
    initialParams.status,
  );
  const [periodMode, setPeriodMode] = useState<'latest' | '7' | '30' | 'all'>(
    initialParams.period,
  );
  const [selectedMemberCode, setSelectedMemberCode] = useState<string | null>(
    initialParams.member,
  );
  const [showAllReports, setShowAllReports] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<'link' | 'summary' | null>(
    null,
  );

  const [showLeavePanel, setShowLeavePanel] = useState(false);
  const [leaveMemberCode, setLeaveMemberCode] = useState('');
  const [leaveDate, setLeaveDate] = useState(
    () => new Date().toISOString().slice(0, 10),
  );
  const [leaveType, setLeaveType] = useState<LeaveType>('Izin');
  const [leaveReason, setLeaveReason] = useState('');
  const [isSubmittingLeave, setIsSubmittingLeave] = useState(false);
  const [leaveFeedback, setLeaveFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const latestScope = useMemo(
    () => resolveLatestBatchScope(members, reports),
    [members, reports],
  );

  // Sync filters and selected member to URL query parameters so anyone opening the link sees the exact same view
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.set('section', section);
    if (statusFilter !== 'Semua') {
      url.searchParams.set('status', statusFilter);
    } else {
      url.searchParams.delete('status');
    }
    if (divisionFilter !== 'Semua') {
      url.searchParams.set('unit', divisionFilter);
    } else {
      url.searchParams.delete('unit');
    }
    if (periodMode !== 'latest') {
      url.searchParams.set('periode', periodMode);
    } else {
      url.searchParams.delete('periode');
    }
    if (searchQuery.trim()) {
      url.searchParams.set('q', searchQuery.trim());
    } else {
      url.searchParams.delete('q');
    }
    if (selectedMemberCode) {
      url.searchParams.set('anggota', selectedMemberCode);
    } else {
      url.searchParams.delete('anggota');
    }
    window.history.replaceState({}, '', `${url.pathname}${url.search}`);
  }, [
    section,
    statusFilter,
    divisionFilter,
    periodMode,
    searchQuery,
    selectedMemberCode,
  ]);

  // Automatically reset public report display whenever a newer CSV batch is uploaded
  const prevBatchIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (
      prevBatchIdRef.current !== null &&
      latestScope.latestBatchId &&
      latestScope.latestBatchId !== prevBatchIdRef.current
    ) {
      setPeriodMode('latest');
      setSearchQuery('');
      setDivisionFilter('Semua');
      setStatusFilter('Semua');
      setSelectedMemberCode(null);
      setShowAllReports(false);
    }
    prevBatchIdRef.current = latestScope.latestBatchId;
  }, [latestScope.latestBatchId]);

  const scopedMembers =
    periodMode === 'latest' && latestScope.latestBatchId
      ? latestScope.latestMembers
      : members;

  const periodFilteredReports = useMemo(() => {
    if (periodMode === 'latest' && latestScope.latestBatchId) {
      return latestScope.latestReports;
    }
    if (periodMode === 'all' || periodMode === 'latest') return reports;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - Number(periodMode));
    const cutoffStr = cutoff.toISOString().slice(0, 10);
    return reports.filter((r) => r.date >= cutoffStr);
  }, [reports, periodMode, latestScope]);

  const divisions = useMemo(() => {
    const set = new Set<string>();
    scopedMembers.forEach((m) => set.add(m.division));
    periodFilteredReports.forEach((r) => set.add(r.division));
    return ['Semua', ...Array.from(set).sort((a, b) => a.localeCompare(b, 'id'))];
  }, [scopedMembers, periodFilteredReports]);

  const recaps = useMemo(
    () => buildMemberRecaps(scopedMembers, periodFilteredReports),
    [scopedMembers, periodFilteredReports],
  );

  const memberNameByCode = useMemo(() => {
    const map = new Map<string, { fullName: string; username: string; position: string }>();
    for (const m of recaps) {
      map.set(m.memberCode, {
        fullName: m.fullName,
        username: m.username,
        position: m.position,
      });
    }
    return map;
  }, [recaps]);

  const reportsMatchingBaseFilters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return periodFilteredReports.filter((r) => {
      if (divisionFilter !== 'Semua' && r.division !== divisionFilter) {
        return false;
      }
      if (q) {
        const meta = memberNameByCode.get(r.memberCode);
        const matches =
          r.memberName.toLowerCase().includes(q) ||
          r.memberCode.toLowerCase().includes(q) ||
          r.dutyTask.toLowerCase().includes(q) ||
          r.division.toLowerCase().includes(q) ||
          (meta?.username.toLowerCase().includes(q) ?? false) ||
          (meta?.position.toLowerCase().includes(q) ?? false);
        if (!matches) return false;
      }
      return true;
    });
  }, [periodFilteredReports, divisionFilter, searchQuery, memberNameByCode]);

  const statusCounts = useMemo(() => {
    const counts: Record<'Semua' | AttendanceStatus, number> = {
      Semua: reportsMatchingBaseFilters.length,
      Hadir: 0,
      Terlambat: 0,
      Izin: 0,
      Alpa: 0,
    };
    for (const r of reportsMatchingBaseFilters) {
      if (r.status === 'Hadir') counts.Hadir += 1;
      else if (r.status === 'Terlambat') counts.Terlambat += 1;
      else if (r.status === 'Izin') counts.Izin += 1;
      else if (r.status === 'Alpa') counts.Alpa += 1;
    }
    return counts;
  }, [reportsMatchingBaseFilters]);

  const filteredRecaps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return recaps.filter((m) => {
      if (divisionFilter !== 'Semua' && m.division !== divisionFilter) {
        return false;
      }
      if (statusFilter === 'Hadir' && m.hadirCount === 0) return false;
      if (statusFilter === 'Terlambat' && m.terlambatCount === 0) return false;
      if (statusFilter === 'Izin' && m.izinCount === 0) return false;
      if (statusFilter === 'Alpa' && m.alpaCount === 0) return false;
      if (q) {
        const matches =
          m.fullName.toLowerCase().includes(q) ||
          m.username.toLowerCase().includes(q) ||
          m.memberCode.toLowerCase().includes(q) ||
          m.position.toLowerCase().includes(q) ||
          m.division.toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [recaps, divisionFilter, statusFilter, searchQuery]);

  const filteredReports = useMemo(() => {
    if (statusFilter === 'Semua') return reportsMatchingBaseFilters;
    return reportsMatchingBaseFilters.filter((r) => r.status === statusFilter);
  }, [reportsMatchingBaseFilters, statusFilter]);

  const globalKpis = useMemo(() => {
    const totalMembers = filteredRecaps.length;
    const totalLogs = filteredReports.length;
    const attended = filteredReports.filter(
      (r) => r.status === 'Hadir' || r.status === 'Terlambat',
    ).length;
    const baseLogs = periodFilteredReports.length;
    const baseAttended = periodFilteredReports.filter(
      (r) => r.status === 'Hadir' || r.status === 'Terlambat',
    ).length;
    const rate =
      statusFilter === 'Semua'
        ? baseLogs > 0
          ? Math.round((baseAttended / baseLogs) * 100)
          : 0
        : totalLogs > 0
          ? Math.round((attended / totalLogs) * 100)
          : 0;
    const totalMinutes = filteredReports.reduce(
      (sum, r) => sum + (r.durationMinutes || 0),
      0,
    );
    return { totalMembers, totalLogs, rate, totalMinutes };
  }, [filteredRecaps, filteredReports, periodFilteredReports, statusFilter]);

  const selectedMember = useMemo(
    () => recaps.find((r) => r.memberCode === selectedMemberCode) ?? null,
    [recaps, selectedMemberCode],
  );

  const handleEmptyAdminAction = () => {
    onNavigate('admin');
  };

  const handleLeaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLeaveFeedback(null);
    const selectedMemberObj = members.find(
      (m) => m.memberCode === leaveMemberCode,
    );
    if (!selectedMemberObj) {
      setLeaveFeedback({
        type: 'error',
        message: 'Pilih nama anggota medis terlebih dahulu.',
      });
      return;
    }
    setIsSubmittingLeave(true);
    try {
      await submitLeaveRequest({
        memberCode: selectedMemberObj.memberCode,
        memberName: selectedMemberObj.fullName,
        division: selectedMemberObj.division,
        date: leaveDate,
        leaveType,
        reason: leaveReason,
      });
      setLeaveFeedback({
        type: 'success',
        message: `Pengajuan ${leaveType} atas nama ${selectedMemberObj.fullName} untuk tanggal ${leaveDate} telah dikirim dan menunggu persetujuan atasan.`,
      });
      setLeaveReason('');
    } catch (error) {
      setLeaveFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal mengirim pengajuan izin/cuti.',
      });
    } finally {
      setIsSubmittingLeave(false);
    }
  };

  const activePeriodLabel =
    periodMode === 'latest'
      ? latestScope.latestPeriodLabel
      : periodMode === '7'
        ? '7 Hari Terakhir'
        : periodMode === '30'
          ? '30 Hari Terakhir'
          : 'Semua Riwayat';

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      {/* Hero & Search Header with EMS Paramedic Architectural Backdrop */}
      <section className="hide-when-slip-prints mb-8">
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B2239] via-[#102E4C] to-[#1A3B5C] border-b-2 border-[#C59B43] p-6 sm:p-8 mb-6 text-white">
          <img
            src="/src/assets/images/ems_futuristic_backdrop_1796061262083.jpg"
            alt="Gedung Pusat Emergency Medical Services Futuristic"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            className="absolute inset-0 w-full h-full object-cover object-center"
            referrerPolicy="no-referrer"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#0B2239]/95 via-[#0B2239]/85 to-[#0B2239]/60"
          />

          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center gap-5">
            <img
              src="/assets/aistudio/logo_medis-removebg-preview_5233b44d.png"
              alt="Logo Emergency Medical Services Futuristic"
              className="w-16 h-16 sm:w-20 sm:h-20 object-contain shrink-0 drop-shadow-md"
              referrerPolicy="no-referrer"
            />
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-[#E8C56E] tracking-wide mb-1.5">
                Emergency Medical Services Futuristic · EMS Paramedic
              </p>
              <h1
                className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight"
                style={{ textWrap: 'balance' }}
              >
                {section === 'rekap'
                  ? 'Rekapitulasi Kehadiran & Gaji Anggota Medis'
                  : section === 'riwayat'
                    ? 'Riwayat Duty & Absensi Harian SAMD'
                    : 'Portal Laporan Absensi Anggota Medis'}
              </h1>
              <p className="text-sm sm:text-base text-slate-200 mt-1.5 leading-relaxed">
                Cari nama, username Discord, kode anggota, atau pangkat untuk
                memeriksa status kehadiran, Req Gaji, rincian gaji, dan catatan
                duty harian.
              </p>
            </div>
          </div>
        </div>

        {/* Filter & Search Toolbar */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1 min-w-0">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama, username, kode (SAMD-001), atau pangkat..."
              className="w-full pl-10 pr-4 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#0B2239]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter Unit Medis"
              value={divisionFilter}
              onChange={(e) => setDivisionFilter(e.target.value)}
              className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#0B2239]"
            >
              {divisions.map((div) => (
                <option key={div} value={div}>
                  {div === 'Semua' ? 'Semua Unit / Pangkat' : div}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter Periode"
              value={periodMode}
              onChange={(e) =>
                setPeriodMode(
                  e.target.value as 'latest' | '7' | '30' | 'all',
                )
              }
              className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#0B2239]"
            >
              <option value="latest">
                CSV Terbaru ({latestScope.latestPeriodLabel})
              </option>
              <option value="7">7 Hari Terakhir</option>
              <option value="30">30 Hari Terakhir</option>
              <option value="all">Semua Riwayat</option>
            </select>

            <div
              role="group"
              aria-label="Filter Status Kehadiran"
              className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
            >
              {(['Semua', 'Hadir', 'Terlambat', 'Izin', 'Alpa'] as const).map(
                (st) => {
                  const count = statusCounts[st];
                  const isActive = statusFilter === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        setStatusFilter(st);
                        setShowAllReports(false);
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-white text-[#0B2239] shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span>{st}</span>
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          isActive ? 'text-[#B91C1C] font-semibold' : 'text-slate-400'
                        }`}
                      >
                        ({count})
                      </span>
                    </button>
                  );
                },
              )}
            </div>

            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(window.location.href);
                  setShareFeedback('link');
                  window.setTimeout(() => setShareFeedback(null), 2600);
                } catch {
                  // Ignore clipboard restrictions
                }
              }}
              title="Salin link tampilan publik ini agar bisa dilihat orang lain"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0B2239] bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {shareFeedback === 'link' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                  <span className="text-emerald-800">Link Tersalin</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Bagikan Link</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowLeavePanel((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showLeavePanel
                  ? 'bg-[#0B2239] text-white'
                  : 'bg-[#B91C1C] text-white hover:bg-[#991B1B]'
              }`}
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>Ajukan Izin / Cuti</span>
            </button>
          </div>
        </div>

        {/* Active Status & Shareable Public View Strip */}
        {(statusFilter !== 'Semua' ||
          divisionFilter !== 'Semua' ||
          searchQuery.trim() !== '') && (
          <div className="mt-3 bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className="font-semibold text-[#0B2239]">
                Filter Aktif:
              </span>
              {statusFilter !== 'Semua' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-[#0B2239] font-medium">
                  Status: {statusFilter}
                </span>
              )}
              {divisionFilter !== 'Semua' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium">
                  Unit: {divisionFilter}
                </span>
              )}
              {searchQuery.trim() && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium">
                  Cari: “{searchQuery.trim()}”
                </span>
              )}
              <span className="font-mono tabular-nums text-slate-700">
                — {filteredRecaps.length} anggota · {filteredReports.length}{' '}
                catatan duty ({activePeriodLabel})
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  const statusLabel =
                    statusFilter === 'Semua' ? 'Semua Status' : statusFilter;
                  const lines = filteredRecaps.slice(0, 60).map((m) => {
                    const count =
                      statusFilter === 'Hadir'
                        ? `${m.hadirCount}x Hadir`
                        : statusFilter === 'Terlambat'
                          ? `${m.terlambatCount}x Terlambat`
                          : statusFilter === 'Izin'
                            ? `${m.izinCount}x Izin`
                            : statusFilter === 'Alpa'
                              ? `${m.alpaCount}x Alpa`
                              : `Hadir ${m.hadirCount} · Izin ${m.izinCount} · Alpa ${m.alpaCount}`;
                    return `• ${m.memberCode} — ${m.fullName} (${m.position}): ${count}`;
                  });
                  const text = [
                    `[Emergency Medical Services Futuristic]`,
                    `Laporan ${statusLabel} · Periode: ${activePeriodLabel}`,
                    `Total: ${filteredRecaps.length} anggota (${filteredReports.length} catatan)`,
                    '',
                    ...lines,
                    '',
                    `Lihat lengkap: ${window.location.href}`,
                  ].join('\n');
                  try {
                    await navigator.clipboard.writeText(text);
                    setShareFeedback('summary');
                    window.setTimeout(() => setShareFeedback(null), 2600);
                  } catch {
                    // Ignore clipboard restrictions
                  }
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#0B2239] bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
              >
                {shareFeedback === 'summary' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                    <span className="text-emerald-800">Ringkasan Tersalin</span>
                  </>
                ) : (
                  <>
                    <ClipboardList className="w-3.5 h-3.5" />
                    <span>Salin Daftar untuk Dibagikan</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setStatusFilter('Semua');
                  setDivisionFilter('Semua');
                  setSearchQuery('');
                  setShowAllReports(false);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-md transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>
          </div>
        )}

        {/* Inline Online Leave Submission & Status Tracker */}
        {showLeavePanel && (
          <div className="mt-4 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <h2 className="font-display text-base font-semibold text-[#0B2239]">
                  Pengajuan Izin / Sakit / Cuti Online Anggota
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Jika disetujui atasan, status kehadiran pada tanggal tersebut
                  otomatis tercatat sebagai Izin.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLeavePanel(false)}
                aria-label="Tutup panel pengajuan izin"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {leaveFeedback && (
              <div
                role="status"
                className={`p-3.5 rounded-lg border text-xs sm:text-sm ${
                  leaveFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                {leaveFeedback.message}
              </div>
            )}

            <form
              onSubmit={handleLeaveSubmit}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 items-end"
            >
              <div className="lg:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Anggota Medis
                </label>
                <select
                  required
                  value={leaveMemberCode}
                  onChange={(e) => setLeaveMemberCode(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#0B2239]"
                >
                  <option value="">-- Pilih nama anggota terdaftar --</option>
                  {members.map((m) => (
                    <option key={m.memberCode} value={m.memberCode}>
                      {m.memberCode} — {m.fullName} ({m.position})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tanggal
                </label>
                <input
                  type="date"
                  required
                  value={leaveDate}
                  onChange={(e) => setLeaveDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#0B2239]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Jenis
                </label>
                <select
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#0B2239]"
                >
                  <option value="Izin">Izin</option>
                  <option value="Sakit">Sakit</option>
                  <option value="Cuti">Cuti</option>
                </select>
              </div>
              <div>
                <button
                  type="submit"
                  disabled={isSubmittingLeave || members.length === 0}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {isSubmittingLeave ? 'Mengirim...' : 'Kirim Pengajuan'}
                  </span>
                </button>
              </div>
              <div className="sm:col-span-2 lg:col-span-5">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Alasan Izin / Cuti
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={300}
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  placeholder="Tuliskan alasan singkat (mis. Urusan keluarga / sakit demam)"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#0B2239]"
                />
              </div>
            </form>

            {leaveRequests.length > 0 && (
              <div className="pt-4 border-t border-slate-200">
                <h3 className="text-xs font-semibold text-slate-700 mb-2.5">
                  Status Pengajuan Izin / Cuti Terbaru
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                        <th className="py-2 pr-4">Tanggal</th>
                        <th className="py-2 pr-4">Anggota</th>
                        <th className="py-2 pr-4">Jenis</th>
                        <th className="py-2 pr-4">Alasan</th>
                        <th className="py-2 pr-4">Status</th>
                        <th className="py-2">Catatan Atasan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {leaveRequests.slice(0, 8).map((lr) => (
                        <tr key={lr.id}>
                          <td className="py-2 pr-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {lr.date}
                          </td>
                          <td className="py-2 pr-4 font-medium text-slate-900 whitespace-nowrap">
                            {lr.memberName} ({lr.memberCode})
                          </td>
                          <td className="py-2 pr-4 text-blue-700 font-medium whitespace-nowrap">
                            {lr.leaveType}
                          </td>
                          <td className="py-2 pr-4 text-slate-600 max-w-xs truncate">
                            {lr.reason}
                          </td>
                          <td className="py-2 pr-4 font-semibold whitespace-nowrap">
                            <span
                              className={
                                lr.status === 'Disetujui'
                                  ? 'text-emerald-700'
                                  : lr.status === 'Ditolak'
                                    ? 'text-red-700'
                                    : 'text-amber-700'
                              }
                            >
                              {lr.status}
                            </span>
                          </td>
                          <td className="py-2 text-slate-500">
                            {lr.reviewNotes || '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 4-Column KPI Strip */}
      <section
        aria-label="Ringkasan Kehadiran"
        className="hide-when-slip-prints grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8"
      >
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {statusFilter === 'Semua'
              ? 'Anggota Medis'
              : `Anggota (${statusFilter})`}
          </p>
          <p className="font-mono text-2xl font-semibold text-[#0B2239] tabular-nums mt-1.5">
            {dataLoading ? '—' : globalKpis.totalMembers}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {statusFilter === 'Semua'
              ? 'Catatan Duty'
              : `Catatan ${statusFilter}`}
          </p>
          <p className="font-mono text-2xl font-semibold text-[#0B2239] tabular-nums mt-1.5">
            {dataLoading ? '—' : globalKpis.totalLogs}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            Tingkat Kehadiran
          </p>
          <p className="font-mono text-2xl font-semibold text-emerald-700 tabular-nums mt-1.5">
            {dataLoading ? '—' : `${globalKpis.rate}%`}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Jam Duty</p>
          <p className="font-mono text-2xl font-semibold text-[#0B2239] tabular-nums mt-1.5">
            {dataLoading ? '—' : formatMinutesToHours(globalKpis.totalMinutes)}
          </p>
        </div>
      </section>

      {/* Selected Member Detail Panel */}
      {selectedMember && (
        <MemberDetailPanel
          member={selectedMember}
          reports={periodFilteredReports}
          periodLabel={activePeriodLabel}
          leaveRequests={leaveRequests}
          onClose={() => setSelectedMemberCode(null)}
        />
      )}

      {/* Loading Skeleton */}
      {dataLoading ? (
        <div className="hide-when-slip-prints bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          {[1, 2, 3, 4, 5].map((n) => (
            <div
              key={n}
              className="h-10 bg-slate-100 rounded-md animate-pulse"
            />
          ))}
        </div>
      ) : members.length === 0 && reports.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Belum Ada Laporan Absensi SAMD yang Diunggah
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto mt-2 mb-6">
            Saat atasan mengunggah file CSV laporan absensi mingguan SAMD
            melalui dashboard admin, data kehadiran dan gaji akan langsung
            tampil di sini secara real-time.
          </p>
          <button
            type="button"
            onClick={handleEmptyAdminAction}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors"
          >
            <span>
              {user ? 'Buka Dashboard Admin' : 'Login Atasan untuk Upload'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="hide-when-slip-prints space-y-8">
          {/* Weekly, Monthly & Division Charts on Rekap Anggota */}
          {section === 'rekap' && (
            <AdminRecapCharts
              reports={reports}
              members={scopedMembers}
              scopeLabel={
                latestScope.batchCount > 1
                  ? `Akumulasi ${latestScope.batchCount} batch mingguan`
                  : latestScope.latestPeriodLabel
              }
            />
          )}

          {(() => {
            const visibleReportLimit = showAllReports
              ? filteredReports.length
              : section === 'laporan'
                ? 50
                : 150;

            const logsSection = (section === 'laporan' ||
              section === 'riwayat') && (
              <section
                key="logs-section"
                className="bg-white border border-slate-200 rounded-xl overflow-hidden"
              >
                <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-base font-semibold text-[#0B2239]">
                      {statusFilter === 'Semua'
                        ? 'Catatan Absensi & Duty Harian'
                        : `Catatan Absensi & Duty Harian — Status ${statusFilter}`}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Daftar kehadiran shift dan status duty medis yang dapat
                      dilihat publik secara real-time.
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-mono text-slate-500 tabular-nums">
                      {filteredReports.length} catatan
                    </span>
                    {filteredReports.length >
                      (section === 'laporan' ? 50 : 150) && (
                      <button
                        type="button"
                        onClick={() => setShowAllReports((prev) => !prev)}
                        className="text-xs font-medium text-[#B91C1C] hover:underline cursor-pointer"
                      >
                        {showAllReports ? 'Ringkas' : 'Tampilkan Semua'}
                      </button>
                    )}
                  </div>
                </div>

                {filteredReports.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    Tidak ada catatan duty berstatus{' '}
                    <span className="font-semibold text-slate-700">
                      {statusFilter}
                    </span>{' '}
                    yang sesuai dengan filter periode atau pencarian saat ini.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                          <th className="py-3 pl-6 pr-4">Tanggal</th>
                          <th className="py-3 pr-4">Anggota</th>
                          <th className="py-3 pr-4">Unit</th>
                          <th className="py-3 pr-4">Shift & Tugas Duty</th>
                          <th className="py-3 pr-4">Masuk / Keluar</th>
                          <th className="py-3 pr-4 text-right">Durasi</th>
                          <th className="py-3 pr-4">Status</th>
                          <th className="py-3 pr-6">Catatan Atasan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {filteredReports.slice(0, visibleReportLimit).map((r) => (
                          <tr key={r.id} className="hover:bg-slate-50">
                            <td className="py-3 pl-6 pr-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                              {r.date}
                            </td>
                            <td className="py-3 pr-4">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedMemberCode(r.memberCode);
                                  window.scrollTo({ top: 0, behavior: 'smooth' });
                                }}
                                className="text-left group cursor-pointer"
                              >
                                <span className="font-medium text-slate-900 group-hover:text-[#B91C1C] group-hover:underline">
                                  {r.memberName}
                                </span>
                                <span className="block font-mono text-xs text-slate-500">
                                  {r.memberCode}
                                </span>
                              </button>
                            </td>
                            <td className="py-3 pr-4 text-slate-600 whitespace-nowrap">
                              {r.division}
                            </td>
                            <td className="py-3 pr-4">
                              <p className="text-slate-900 font-medium">
                                {r.dutyTask}
                              </p>
                              <p className="text-xs text-slate-500">
                                {r.shiftName}
                              </p>
                            </td>
                            <td className="py-3 pr-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                              {r.checkInTime} – {r.checkOutTime}
                            </td>
                            <td className="py-3 pr-4 font-mono text-xs text-slate-700 tabular-nums text-right whitespace-nowrap">
                              {r.durationMinutes > 0
                                ? formatMinutesToHours(r.durationMinutes)
                                : '-'}
                            </td>
                            <td className="py-3 pr-4">
                              <StatusIndicator status={r.status} />
                            </td>
                            <td className="py-3 pr-6 text-xs text-slate-600 max-w-xs">
                              {r.notes || '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            );

            const recapSection = (section === 'laporan' ||
              section === 'rekap') && (
              <section
                key="recap-section"
                className="bg-white border border-slate-200 rounded-xl overflow-hidden"
              >
                <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-base font-semibold text-[#0B2239]">
                      {statusFilter === 'Semua'
                        ? 'Rekapitulasi Absensi & Gaji Anggota Medis'
                        : `Anggota dengan Status ${statusFilter}`}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Klik baris anggota untuk melihat rincian absen per
                      tanggal, potongan, dan status gaji pribadi.
                    </p>
                  </div>
                  <span className="text-xs font-mono text-slate-500 tabular-nums">
                    {filteredRecaps.length} anggota
                  </span>
                </div>

                {filteredRecaps.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    Tidak ada anggota dengan status{' '}
                    <span className="font-semibold text-slate-700">
                      {statusFilter}
                    </span>{' '}
                    yang cocok dengan filter saat ini.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                          <th className="py-3 pl-6 pr-3">Kode</th>
                          <th className="py-3 pr-4">Nama Anggota</th>
                          <th className="py-3 pr-4">Pangkat</th>
                          <th className="py-3 pr-3">Req Gaji</th>
                          <th
                            className={`py-3 pr-3 text-right ${
                              statusFilter === 'Hadir'
                                ? 'text-emerald-800 font-semibold underline'
                                : ''
                            }`}
                          >
                            Hadir
                          </th>
                          <th
                            className={`py-3 pr-3 text-right ${
                              statusFilter === 'Terlambat'
                                ? 'text-amber-800 font-semibold underline'
                                : ''
                            }`}
                          >
                            Telat
                          </th>
                          <th
                            className={`py-3 pr-3 text-right ${
                              statusFilter === 'Izin'
                                ? 'text-blue-800 font-semibold underline'
                                : ''
                            }`}
                          >
                            Izin
                          </th>
                          <th
                            className={`py-3 pr-3 text-right ${
                              statusFilter === 'Alpa'
                                ? 'text-red-800 font-semibold underline'
                                : ''
                            }`}
                          >
                            Alpa
                          </th>
                          <th className="py-3 pr-4 text-right">Kehadiran</th>
                          <th className="py-3 pr-4 text-right">Total Gaji</th>
                          <th className="py-3 pr-6 text-right">Rincian</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {filteredRecaps.map((m) => {
                          const isSelected = selectedMemberCode === m.memberCode;
                          return (
                            <tr
                              key={m.memberCode}
                              onClick={() =>
                                setSelectedMemberCode(
                                  isSelected ? null : m.memberCode,
                                )
                              }
                              className={`cursor-pointer transition-colors ${
                                isSelected
                                  ? 'bg-blue-50/70'
                                  : 'hover:bg-slate-50'
                              }`}
                            >
                              <td className="py-3 pl-6 pr-3 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                                {m.memberCode}
                              </td>
                              <td className="py-3 pr-4">
                                <p className="font-medium text-slate-900">
                                  {m.fullName}
                                </p>
                                {m.username && (
                                  <p className="font-mono text-xs text-slate-500">
                                    ({m.username})
                                  </p>
                                )}
                              </td>
                              <td className="py-3 pr-4 whitespace-nowrap">
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                                  <Stethoscope
                                    className="w-3.5 h-3.5 text-[#991B1B] shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>{m.position}</span>
                                </span>
                              </td>
                              <td className="py-3 pr-3 whitespace-nowrap">
                                {m.reqGaji ? (
                                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>Sudah</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                                    <XCircle className="w-3.5 h-3.5" />
                                    <span>Belum</span>
                                  </span>
                                )}
                              </td>
                              <td
                                className={`py-3 pr-3 font-mono text-xs font-medium tabular-nums text-right ${
                                  statusFilter === 'Hadir'
                                    ? 'text-emerald-800 font-bold bg-emerald-50/50'
                                    : 'text-emerald-700'
                                }`}
                              >
                                {m.hadirCount}
                              </td>
                              <td
                                className={`py-3 pr-3 font-mono text-xs font-medium tabular-nums text-right ${
                                  statusFilter === 'Terlambat'
                                    ? 'text-amber-800 font-bold bg-amber-50/60'
                                    : 'text-amber-700'
                                }`}
                              >
                                {m.terlambatCount}
                              </td>
                              <td
                                className={`py-3 pr-3 font-mono text-xs font-medium tabular-nums text-right ${
                                  statusFilter === 'Izin'
                                    ? 'text-blue-800 font-bold bg-blue-50/60'
                                    : 'text-blue-700'
                                }`}
                              >
                                {m.izinCount}
                              </td>
                              <td
                                className={`py-3 pr-3 font-mono text-xs font-medium tabular-nums text-right ${
                                  statusFilter === 'Alpa'
                                    ? 'text-red-800 font-bold bg-red-50/60'
                                    : 'text-red-700'
                                }`}
                              >
                                {m.alpaCount}
                              </td>
                              <td className="py-3 pr-4 font-mono text-xs font-semibold text-slate-900 tabular-nums text-right">
                                {m.attendanceRate}%
                              </td>
                              <td className="py-3 pr-4 font-mono text-xs font-medium text-[#0B2239] tabular-nums text-right whitespace-nowrap">
                                {m.netSalary > 0 ? formatRupiah(m.netSalary) : '-'}
                              </td>
                              <td className="py-3 pr-6 text-right whitespace-nowrap">
                                <span className="text-xs font-medium text-[#B91C1C] hover:underline">
                                  {isSelected ? 'Tutup' : 'Lihat Detail'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            );

            return statusFilter !== 'Semua' && section === 'laporan'
              ? [logsSection, recapSection]
              : [recapSection, logsSection];
          })()}
        </div>
      )}
    </main>
  );
}
