import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  KeyRound,
  LogIn,
  LogOut,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Upload,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import {
  buildMemberRecaps,
  compareMemberCodesDesc,
  exportRecapCsv,
  formatRupiah,
  resolveLatestBatchScope,
  seedSampleDutyData,
  toggleMemberReqGaji,
} from '../services/attendanceService';
import { claimSupervisorAccountWithCode } from '../services/supervisorService';
import { AdminActivityLogs } from './AdminActivityLogs';
import { AdminLeaveRequests } from './AdminLeaveRequests';
import { AdminManageLogs } from './AdminManageLogs';
import { AdminManageMembers } from './AdminManageMembers';
import { AdminMonthlyReport } from './AdminMonthlyReport';
import { AdminRecapCharts } from './AdminRecapCharts';
import { AdminSupervisors } from './AdminSupervisors';
import { AdminUploadDuty, type UploadSuccessInfo } from './AdminUploadDuty';
import { RankIndicator } from './RankBadge';
import { StatusIndicator } from './StatusIndicator';
import type { ActiveSection } from './TopBar';
import type { AttendanceStatus } from '../types/attendance';

type AdminTab =
  | 'rekap'
  | 'kelola'
  | 'anggota'
  | 'upload'
  | 'bulanan'
  | 'izin'
  | 'atasan'
  | 'audit';

interface AdminDashboardProps {
  onNavigate: (section: ActiveSection) => void;
}

export function AdminDashboard({ onNavigate }: AdminDashboardProps) {
  const {
    user,
    authReady,
    isAdmin,
    adminProfile,
    loginError,
    isLoggingIn,
    loginWithGoogle,
    loginWithGoogleRedirect,
    switchGoogleAccount,
    refreshAdminStatus,
    logout,
    members,
    reports,
    leaveRequests,
    lastSyncedAt,
  } = useFirebase();

  const [activeTab, setActiveTab] = useState<AdminTab>('rekap');
  const [reportScope, setReportScope] = useState<'latest' | 'all'>('latest');
  const [divisionFilter, setDivisionFilter] = useState('Semua');
  const [statusFilter, setStatusFilter] = useState<'Semua' | AttendanceStatus>(
    'Semua',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<
    'code_desc' | 'code_asc' | 'rate_asc' | 'salary_desc'
  >('code_desc');
  const [isSeeding, setIsSeeding] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [togglingReqCode, setTogglingReqCode] = useState<string | null>(null);
  const [reqToggleError, setReqToggleError] = useState<string | null>(null);
  const [claimUsername, setClaimUsername] = useState('');
  const [claimAccessCode, setClaimAccessCode] = useState('');
  const [isClaiming, setIsClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);

  const latestScope = useMemo(
    () => resolveLatestBatchScope(members, reports),
    [members, reports],
  );

  // Auto-reset filters & scope whenever a newer CSV batch is synced in real-time
  const prevBatchIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (
      prevBatchIdRef.current !== null &&
      latestScope.latestBatchId &&
      latestScope.latestBatchId !== prevBatchIdRef.current
    ) {
      setReportScope('latest');
      setDivisionFilter('Semua');
      setSearchQuery('');
      setSortBy('code_desc');
    }
    prevBatchIdRef.current = latestScope.latestBatchId;
  }, [latestScope.latestBatchId]);

  const scopedMembers =
    reportScope === 'latest' && latestScope.latestBatchId
      ? latestScope.latestMembers
      : members;
  const scopedReports =
    reportScope === 'latest' && latestScope.latestBatchId
      ? latestScope.latestReports
      : reports;

  const divisions = useMemo(() => {
    const set = new Set<string>();
    scopedMembers.forEach((m) => set.add(m.division));
    scopedReports.forEach((r) => set.add(r.division));
    return ['Semua', ...Array.from(set).sort((a, b) => a.localeCompare(b, 'id'))];
  }, [scopedMembers, scopedReports]);

  const recaps = useMemo(
    () => buildMemberRecaps(scopedMembers, scopedReports),
    [scopedMembers, scopedReports],
  );

  const adminStatusCounts = useMemo(() => {
    const counts: Record<'Semua' | AttendanceStatus, number> = {
      Semua: scopedReports.length,
      Hadir: 0,
      Terlambat: 0,
      Izin: 0,
      Alpa: 0,
    };
    for (const r of scopedReports) {
      if (divisionFilter !== 'Semua' && r.division !== divisionFilter) continue;
      if (r.status === 'Hadir') counts.Hadir += 1;
      else if (r.status === 'Terlambat') counts.Terlambat += 1;
      else if (r.status === 'Izin') counts.Izin += 1;
      else if (r.status === 'Alpa') counts.Alpa += 1;
    }
    if (divisionFilter !== 'Semua') {
      counts.Semua =
        counts.Hadir + counts.Terlambat + counts.Izin + counts.Alpa;
    }
    return counts;
  }, [scopedReports, divisionFilter]);

  const filteredRecaps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = recaps.filter((m) => {
      if (divisionFilter !== 'Semua' && m.division !== divisionFilter) {
        return false;
      }
      if (statusFilter === 'Hadir' && m.hadirCount === 0) return false;
      if (statusFilter === 'Terlambat' && m.terlambatCount === 0) return false;
      if (statusFilter === 'Izin' && m.izinCount === 0) return false;
      if (statusFilter === 'Alpa' && m.alpaCount === 0) return false;
      if (q) {
        return (
          m.fullName.toLowerCase().includes(q) ||
          m.username.toLowerCase().includes(q) ||
          m.memberCode.toLowerCase().includes(q) ||
          m.position.toLowerCase().includes(q)
        );
      }
      return true;
    });

    if (sortBy === 'code_asc') {
      return [...list].sort((a, b) =>
        compareMemberCodesDesc(b.memberCode, a.memberCode),
      );
    }
    if (sortBy === 'rate_asc') {
      return [...list].sort((a, b) => a.attendanceRate - b.attendanceRate);
    }
    if (sortBy === 'salary_desc') {
      return [...list].sort((a, b) => b.netSalary - a.netSalary);
    }
    return [...list].sort((a, b) =>
      compareMemberCodesDesc(a.memberCode, b.memberCode),
    );
  }, [recaps, divisionFilter, statusFilter, searchQuery, sortBy]);

  const adminKpis = useMemo(() => {
    const activeMembers =
      scopedMembers.filter((m) => m.isActive).length || recaps.length;
    const totalReports = scopedReports.length;
    const attended = scopedReports.filter(
      (r) => r.status === 'Hadir' || r.status === 'Terlambat',
    ).length;
    const attendanceRate =
      totalReports > 0 ? Math.round((attended / totalReports) * 100) : 0;
    const reqGajiMembers = recaps.filter((r) => r.reqGaji);
    const totalSalary = reqGajiMembers.reduce(
      (sum, r) => sum + (r.netSalary || 0),
      0,
    );
    const reqGajiCount = reqGajiMembers.length;
    const attentionCount = scopedReports.filter(
      (r) => r.status === 'Terlambat' || r.status === 'Alpa',
    ).length;

    return {
      activeMembers,
      attendanceRate,
      totalSalary,
      reqGajiCount,
      attentionCount,
      totalReports,
    };
  }, [scopedMembers, recaps, scopedReports]);

  const evaluationList = useMemo(
    () =>
      recaps.filter(
        (m) => m.alpaCount >= 1 || (m.totalEntries > 0 && m.attendanceRate < 75),
      ),
    [recaps],
  );

  const pendingLeaveCount = useMemo(
    () => leaveRequests.filter((l) => l.status === 'Menunggu').length,
    [leaveRequests],
  );

  const handleToggleReqGaji = async (
    memberCode: string,
    fullName: string,
    currentReqGaji: boolean,
  ) => {
    setReqToggleError(null);
    setTogglingReqCode(memberCode);
    try {
      await toggleMemberReqGaji({
        memberCode,
        fullName,
        nextReqGaji: !currentReqGaji,
      });
    } catch (error) {
      setReqToggleError(
        error instanceof Error
          ? error.message
          : 'Gagal memperbarui status Req Gaji.',
      );
    } finally {
      setTogglingReqCode(null);
    }
  };

  const resetReportViewToLatest = (info?: UploadSuccessInfo) => {
    setReportScope('latest');
    setDivisionFilter('Semua');
    setStatusFilter('Semua');
    setSearchQuery('');
    setSortBy('code_desc');
    setActiveTab('rekap');
    if (info) {
      setUploadNotice(
        `Auto-Sync CSV terbaru selesai (${info.periodLabel} · ${info.memberCount} anggota · ${info.reportCount} catatan). Tampilan laporan absensi terbaru telah direset otomatis.`,
      );
    }
  };

  const handleSeedDemo = async () => {
    setIsSeeding(true);
    try {
      const result = await seedSampleDutyData(
        new Set(members.map((m) => m.memberCode)),
        new Set(reports.map((r) => r.id)),
      );
      resetReportViewToLatest(result);
    } finally {
      setIsSeeding(false);
    }
  };

  const handleClaimSupervisor = async (e: React.FormEvent) => {
    e.preventDefault();
    setClaimError(null);
    setIsClaiming(true);
    try {
      await claimSupervisorAccountWithCode({
        username: claimUsername,
        accessCode: claimAccessCode,
      });
      const authorized = await refreshAdminStatus();
      if (!authorized) {
        setClaimError(
          'Aktivasi tercatat, namun sesi izin belum termuat. Silakan muat ulang halaman.',
        );
      }
    } catch (error) {
      setClaimError(
        error instanceof Error
          ? error.message
          : 'Gagal memverifikasi akun atasan.',
      );
    } finally {
      setIsClaiming(false);
    }
  };

  if (!authReady) {
    return (
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-md mx-auto text-center">
          <p className="text-sm text-slate-600">Memeriksa sesi autentikasi...</p>
        </div>
      </main>
    );
  }

  // Gate 1: Not signed in
  if (!user) {
    return (
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="bg-white border border-slate-200 rounded-2xl max-w-lg mx-auto overflow-hidden">
          <div className="relative h-32 bg-gradient-to-br from-[#0B2239] via-[#102E4C] to-[#1A3B5C] border-b-2 border-[#C59B43]">
            <img
              src="/src/assets/images/ems_futuristic_backdrop_1796061262083.jpg"
              alt="Gedung Pusat Emergency Medical Services Futuristic"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
              className="w-full h-full object-cover object-center"
              referrerPolicy="no-referrer"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#0B2239]/90 via-[#0B2239]/55 to-[#0B2239]/25"
            />
            <div className="absolute inset-x-0 bottom-0 p-5 flex items-center gap-3.5 text-white">
              <img
                src="/assets/aistudio/logo_medis-removebg-preview_5233b44d.png"
                alt="Logo Emergency Medical Services Futuristic"
                className="w-12 h-12 object-contain shrink-0 drop-shadow-md"
                referrerPolicy="no-referrer"
              />
              <div>
                <p className="text-xs font-semibold text-[#E8C56E]">
                  Akses Khusus Atasan Emergency Medical Services Futuristic
                </p>
                <h1 className="font-display text-xl font-bold text-white">
                  Masuk ke Dashboard Admin
                </h1>
              </div>
            </div>
          </div>
          <div className="p-8">
            <p className="text-sm text-slate-600 leading-relaxed">
              Masuk dengan akun Google untuk verifikasi identitas atasan. Hanya
              email Google yang terdaftar atau akun yang terverifikasi dengan{' '}
              <strong className="text-slate-900">
                Username &amp; Kode Akses Atasan
              </strong>{' '}
              yang dapat mengakses Dashboard Admin.
            </p>
            {loginError && (
              <div
                role="alert"
                className="mt-4 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg p-3.5 space-y-3"
              >
                <p>{loginError}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isLoggingIn}
                    onClick={loginWithGoogleRedirect}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0B2239] hover:bg-slate-800 rounded-md transition-colors disabled:opacity-60"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Coba Metode Redirect Google</span>
                  </button>
                  <a
                    href={
                      typeof window !== 'undefined' ? window.location.href : '#'
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Buka di Tab Baru</span>
                  </a>
                </div>
              </div>
            )}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={isLoggingIn}
                onClick={loginWithGoogle}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                <LogIn className="w-4 h-4" />
                <span>
                  {isLoggingIn ? 'Menghubungkan...' : 'Masuk dengan Google'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('laporan')}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Kembali ke Portal Anggota</span>
              </button>
            </div>
            <p className="mt-4 text-xs text-slate-500">
              Popup Google diblokir?{' '}
              <button
                type="button"
                disabled={isLoggingIn}
                onClick={loginWithGoogleRedirect}
                className="font-medium text-[#0B2239] hover:underline"
              >
                Gunakan Metode Redirect
              </button>{' '}
              atau{' '}
              <a
                href={typeof window !== 'undefined' ? window.location.href : '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-[#0B2239] hover:underline"
              >
                buka di tab baru
              </a>
              .
            </p>
          </div>
        </div>
      </main>
    );
  }

  // Gate 2: Signed in but not authorized admin — strict block unless activated with valid supervisor account
  if (!isAdmin) {
    return (
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-lg mx-auto space-y-6">
          <div>
            <div className="flex items-center gap-2.5 text-red-700 mb-2">
              <ShieldAlert className="w-5 h-5" />
              <span className="text-xs font-semibold">
                Akses Ditolak — Bukan Akun Atasan Terdaftar
              </span>
            </div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              Akun Google Belum Terhubung ke Akun Atasan
            </h1>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              Anda masuk dengan email{' '}
              <span className="font-medium text-slate-900">{user.email}</span>.
              Akun ini tidak dapat membuka Dashboard Admin kecuali sudah
              ditautkan atau diaktifkan menggunakan akun atasan resmi.
            </p>
          </div>

          {loginError && (
            <div
              role="alert"
              className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg p-3"
            >
              {loginError}
            </div>
          )}

          {/* Self-activation form using Supervisor Username + Access Code */}
          <form
            onSubmit={handleClaimSupervisor}
            className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-start gap-2.5">
              <KeyRound className="w-4 h-4 text-[#0B2239] mt-0.5 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-[#0B2239]">
                  Aktivasi Akun Atasan dengan Kode Akses
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Jika Anda atasan yang belum menautkan Gmail, masukkan Username
                  Atasan (mis. <span className="font-mono">bane.89</span>) dan
                  Kode Akses dari Kepala Rumah Sakit.
                </p>
              </div>
            </div>

            {claimError && (
              <p
                role="alert"
                className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg p-3"
              >
                {claimError}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Username Atasan
                </label>
                <input
                  type="text"
                  required
                  value={claimUsername}
                  onChange={(e) => setClaimUsername(e.target.value)}
                  placeholder="Mis. bane.89"
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kode Akses
                </label>
                <input
                  type="password"
                  required
                  value={claimAccessCode}
                  onChange={(e) => setClaimAccessCode(e.target.value)}
                  placeholder="Mis. EMS-XXXXXX"
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isClaiming}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors disabled:opacity-60"
            >
              <KeyRound className="w-4 h-4" />
              <span>
                {isClaiming
                  ? 'Memverifikasi Akun Atasan...'
                  : 'Aktifkan & Masuk Dashboard'}
              </span>
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={isLoggingIn}
              onClick={switchGoogleAccount}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#0B2239] bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Ganti Akun Google</span>
            </button>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Keluar</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('laporan')}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-[#0B2239] hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap ml-auto"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Kembali ke Portal Anggota</span>
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      {/* Admin Workspace Header */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-slate-200 mb-6">
        <div>
          <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-500 mb-1.5">
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
              <span
                className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse"
                aria-hidden="true"
              />
              <span>Sinkronisasi Real-Time Aktif</span>
            </span>
            {lastSyncedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  Diperbarui{' '}
                  {lastSyncedAt.toLocaleTimeString('id-ID', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <RankIndicator
              rank={adminProfile?.rank ?? 'Kepala Rumah Sakit'}
            />
            <span aria-hidden="true">·</span>
            <span>
              {adminProfile?.displayName ?? user.displayName}
              {adminProfile?.username ? ` (${adminProfile.username})` : ''}
            </span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B2239] tracking-tight">
            Dashboard Rekapitulasi & Upload Duty SAMD
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('upload')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            <span>Upload CSV SAMD</span>
          </button>
          <button
            type="button"
            disabled={recaps.length === 0}
            onClick={() => exportRecapCsv(recaps)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>Export Rekap CSV</span>
          </button>
        </div>
      </div>

      {/* Workspace Sub-Tabs */}
      <div className="no-print flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit mb-8 overflow-x-auto max-w-full">
        {(
          [
            { id: 'rekap', label: 'Rekap Real-Time' },
            { id: 'kelola', label: 'Duty Manual' },
            { id: 'anggota', label: 'Anggota Manual' },
            { id: 'upload', label: 'Upload CSV' },
            { id: 'bulanan', label: 'Laporan Bulanan' },
            {
              id: 'izin',
              label:
                pendingLeaveCount > 0
                  ? `Pengajuan Izin (${pendingLeaveCount})`
                  : 'Pengajuan Izin',
            },
            { id: 'atasan', label: 'Akun Atasan' },
            { id: 'audit', label: 'Log Aktivitas' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === tab.id
                ? 'bg-white text-[#0B2239] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'rekap' && (
        <>
          {uploadNotice && (
            <div
              role="status"
              className="mb-6 p-4 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-900 text-xs sm:text-sm flex items-center justify-between gap-4"
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-700" />
                <span>{uploadNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setUploadNotice(null)}
                className="text-xs font-medium text-emerald-800 hover:underline shrink-0"
              >
                Tutup
              </button>
            </div>
          )}

          {/* Active Scope Toolbar (Latest CSV vs All History) */}
          {(members.length > 0 || reports.length > 0) && (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-600">
                <span>
                  Tampilan tabel:{' '}
                  <strong className="text-[#0B2239]">
                    {reportScope === 'latest'
                      ? `Laporan CSV Terbaru (${latestScope.latestPeriodLabel})`
                      : 'Seluruh Riwayat Tersimpan'}
                  </strong>
                </span>
                {latestScope.batchCount > 1 && (
                  <>
                    <span className="mx-1.5" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono tabular-nums">
                      {latestScope.batchCount} batch mingguan tercatat
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setReportScope('latest')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      reportScope === 'latest'
                        ? 'bg-white text-[#0B2239] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    CSV Terbaru
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportScope('all')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      reportScope === 'all'
                        ? 'bg-white text-[#0B2239] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Semua Riwayat
                  </button>
                </div>
                {(divisionFilter !== 'Semua' ||
                  statusFilter !== 'Semua' ||
                  searchQuery !== '' ||
                  sortBy !== 'code_desc' ||
                  reportScope !== 'latest') && (
                  <button
                    type="button"
                    onClick={() => resetReportViewToLatest()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Terbaru</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 4-Column KPI Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">
                Anggota Medis Aktif
              </p>
              <p className="font-mono text-2xl font-semibold text-[#0B2239] tabular-nums mt-1.5">
                {adminKpis.activeMembers}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {adminKpis.totalReports} catatan absensi periode ini
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">
                Persentase Kehadiran
              </p>
              <p className="font-mono text-2xl font-semibold text-emerald-700 tabular-nums mt-1.5">
                {adminKpis.attendanceRate}%
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Hadir & terlambat terverifikasi
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">
                Total Gaji Mingguan
              </p>
              <p className="font-mono text-xl sm:text-2xl font-semibold text-[#0B2239] tabular-nums mt-1.5 truncate">
                {formatRupiah(adminKpis.totalSalary)}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {adminKpis.reqGajiCount} dari {recaps.length} anggota centang Req
                Gaji
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">
                Perlu Perhatian
              </p>
              <p className="font-mono text-2xl font-semibold text-[#B91C1C] tabular-nums mt-1.5">
                {adminKpis.attentionCount}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Kasus absen / alpa & telat
              </p>
            </div>
          </section>

          {reports.length === 0 && members.length === 0 ? (
            <section className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Database Absensi Masih Kosong
              </h2>
              <p className="text-sm text-slate-600 max-w-md mx-auto mt-2 mb-6">
                Unggah langsung file CSV mingguan atau muat data contoh untuk
                melihat dashboard rekapitulasi secara real-time.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setActiveTab('upload')}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors"
                >
                  <Upload className="w-4 h-4" />
                  <span>Upload CSV SAMD</span>
                </button>
                <button
                  type="button"
                  disabled={isSeeding}
                  onClick={handleSeedDemo}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#991B1B] bg-red-50 hover:bg-red-100 rounded-lg transition-colors disabled:opacity-60"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {isSeeding ? 'Memuat Data...' : 'Muat Data Contoh'}
                  </span>
                </button>
              </div>
            </section>
          ) : (
            <>
              <AdminRecapCharts
                reports={reports}
                members={scopedMembers}
                scopeLabel={
                  latestScope.batchCount > 1
                    ? `Akumulasi ${latestScope.batchCount} batch mingguan`
                    : latestScope.latestPeriodLabel
                }
              />

              {/* Evaluation & Discipline Alert Panel */}
              {evaluationList.length > 0 && (
                <section className="bg-white border border-red-200 rounded-xl p-5 mb-8">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-red-100">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle
                        className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <div>
                        <h2 className="font-display text-sm sm:text-base font-semibold text-[#991B1B]">
                          Daftar Siap Evaluasi &amp; Peringatan Alpa (
                          {evaluationList.length} anggota)
                        </h2>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Menampilkan anggota dengan minimal 1 catatan Alpa atau
                          tingkat kehadiran di bawah 75% pada periode ini.
                        </p>
                      </div>
                    </div>
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="text-xs font-medium text-[#0B2239] hover:underline shrink-0 cursor-pointer"
                      >
                        Reset Filter Pencarian
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 mt-4">
                    {evaluationList.map((m) => (
                      <div
                        key={m.memberCode}
                        className="border border-slate-200 bg-slate-50/70 rounded-lg p-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-sm text-slate-900 truncate">
                            {m.fullName}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            <span className="font-mono">{m.memberCode}</span> ·{' '}
                            {m.position}
                          </p>
                          <p className="font-mono text-xs text-red-700 font-semibold mt-1 tabular-nums">
                            {m.alpaCount} Alpa · Kehadiran {m.attendanceRate}%
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSearchQuery(m.memberCode)}
                          className="px-2.5 py-1.5 text-xs font-medium text-[#0B2239] bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Sorot
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Real-Time Member Recapitulation Table */}
              <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-base font-semibold text-[#0B2239]">
                      Rekapitulasi Kehadiran &amp; Gaji Real-Time
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Klik status Req Gaji pada kolom untuk mencentang atau
                      membatalkan perhitungan Total Gaji Mingguan secara
                      langsung.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setActiveTab('kelola')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0B2239] bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <span>+ Duty Manual</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('anggota')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#991B1B] bg-red-50 hover:bg-red-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>+ Anggota Manual</span>
                    </button>
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari anggota / pangkat..."
                      className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#0B2239]"
                    />
                    <select
                      aria-label="Filter Divisi Admin"
                      value={divisionFilter}
                      onChange={(e) => setDivisionFilter(e.target.value)}
                      className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
                    >
                      {divisions.map((div) => (
                        <option key={div} value={div}>
                          {div === 'Semua' ? 'Semua Unit' : div}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Urutkan Rekap"
                      value={sortBy}
                      onChange={(e) =>
                        setSortBy(
                          e.target.value as
                            | 'code_desc'
                            | 'code_asc'
                            | 'rate_asc'
                            | 'salary_desc',
                        )
                      }
                      className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
                    >
                      <option value="code_desc">Kode Terbaru dulu</option>
                      <option value="code_asc">Kode Terlama (SAMD-001)</option>
                      <option value="rate_asc">Kehadiran Terendah</option>
                      <option value="salary_desc">Gaji Tertinggi</option>
                    </select>
                  </div>
                </div>

                {/* Status Filter Bar in Admin Recap */}
                <div className="px-6 py-3 border-b border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
                  <div
                    role="group"
                    aria-label="Filter Status Kehadiran Admin"
                    className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg"
                  >
                    {(
                      ['Semua', 'Hadir', 'Terlambat', 'Izin', 'Alpa'] as const
                    ).map((st) => {
                      const isActive = statusFilter === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setStatusFilter(st)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            isActive
                              ? 'bg-white text-[#0B2239] shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <span>{st}</span>
                          <span
                            className={`font-mono text-[11px] tabular-nums ${
                              isActive
                                ? 'text-[#B91C1C] font-semibold'
                                : 'text-slate-500'
                            }`}
                          >
                            ({adminStatusCounts[st]})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <span className="text-xs font-mono text-slate-500 tabular-nums">
                    Menampilkan {filteredRecaps.length} anggota
                  </span>
                </div>

                {reqToggleError && (
                  <div
                    role="alert"
                    className="mx-6 mt-4 p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg"
                  >
                    {reqToggleError}
                  </div>
                )}

                {filteredRecaps.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    Tidak ada anggota dengan status{' '}
                    <span className="font-semibold text-slate-700">
                      {statusFilter}
                    </span>{' '}
                    pada filter saat ini.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/60 text-xs font-medium text-slate-500">
                          <th className="py-3 pl-6 pr-3">Kode</th>
                          <th className="py-3 pr-4">Nama Anggota</th>
                          <th className="py-3 pr-4">Pangkat</th>
                          <th className="py-3 pr-3">Req Gaji</th>
                          <th className="py-3 pr-3 text-right">Hadir</th>
                          <th className="py-3 pr-3 text-right">Telat</th>
                          <th className="py-3 pr-3 text-right">Izin</th>
                          <th className="py-3 pr-3 text-right">Alpa</th>
                          <th className="py-3 pr-3 text-right">Rate</th>
                          <th className="py-3 pr-4 text-right">Total Gaji</th>
                          <th className="py-3 pr-6">Status Terakhir</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {filteredRecaps.map((m) => (
                          <tr key={m.memberCode} className="hover:bg-slate-50">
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
                            <td className="py-3 pr-4 text-xs text-slate-700 whitespace-nowrap">
                              {m.position}
                            </td>
                            <td className="py-3 pr-3 text-xs whitespace-nowrap">
                              <button
                                type="button"
                                disabled={togglingReqCode === m.memberCode}
                                onClick={() =>
                                  handleToggleReqGaji(
                                    m.memberCode,
                                    m.fullName,
                                    m.reqGaji,
                                  )
                                }
                                title="Klik untuk mengubah status Req Gaji"
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                                  m.reqGaji
                                    ? 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100'
                                    : 'text-slate-500 bg-slate-100 hover:bg-slate-200'
                                }`}
                              >
                                {m.reqGaji ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                                ) : (
                                  <XCircle className="w-3.5 h-3.5 text-slate-400" />
                                )}
                                <span>
                                  {togglingReqCode === m.memberCode
                                    ? '...'
                                    : m.reqGaji
                                      ? 'Sudah'
                                      : 'Belum'}
                                </span>
                              </button>
                            </td>
                            <td className="py-3 pr-3 font-mono text-xs text-emerald-700 font-medium tabular-nums text-right">
                              {m.hadirCount}
                            </td>
                            <td className="py-3 pr-3 font-mono text-xs text-amber-700 font-medium tabular-nums text-right">
                              {m.terlambatCount}
                            </td>
                            <td className="py-3 pr-3 font-mono text-xs text-blue-700 font-medium tabular-nums text-right">
                              {m.izinCount}
                            </td>
                            <td className="py-3 pr-3 font-mono text-xs text-red-700 font-medium tabular-nums text-right">
                              {m.alpaCount}
                            </td>
                            <td className="py-3 pr-3 font-mono text-xs font-semibold tabular-nums text-right">
                              <span
                                className={
                                  m.attendanceRate < 80
                                    ? 'text-red-700'
                                    : m.attendanceRate < 95
                                      ? 'text-amber-700'
                                      : 'text-emerald-700'
                                }
                              >
                                {m.attendanceRate}%
                              </span>
                            </td>
                            <td
                              title={
                                m.reqGaji
                                  ? 'Masuk perhitungan Total Gaji (Req Gaji tercentang)'
                                  : 'Belum centang Req Gaji (tidak dihitung ke Total Gaji)'
                              }
                              className={`py-3 pr-4 font-mono text-xs font-medium tabular-nums text-right whitespace-nowrap ${
                                m.reqGaji ? 'text-[#0B2239]' : 'text-slate-400'
                              }`}
                            >
                              {m.netSalary > 0 ? formatRupiah(m.netSalary) : '-'}
                            </td>
                            <td className="py-3 pr-6 whitespace-nowrap">
                              {m.lastStatus ? (
                                <div className="flex items-center gap-2">
                                  <StatusIndicator status={m.lastStatus} />
                                  <span className="font-mono text-xs text-slate-400 tabular-nums">
                                    {m.lastDate}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-xs text-slate-400">-</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </>
      )}

      {activeTab === 'bulanan' && <AdminMonthlyReport />}
      {activeTab === 'izin' && <AdminLeaveRequests />}
      {activeTab === 'upload' && (
        <AdminUploadDuty onUploadSuccess={resetReportViewToLatest} />
      )}
      {activeTab === 'kelola' && <AdminManageLogs />}
      {activeTab === 'anggota' && <AdminManageMembers />}
      {activeTab === 'atasan' && <AdminSupervisors />}
      {activeTab === 'audit' && <AdminActivityLogs />}
    </main>
  );
}
