import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Pencil,
  Search,
  Trash2,
  UserPlus,
  Wand2,
  X,
  XCircle,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import {
  compareMemberCodesDesc,
  deleteManualMember,
  formatRupiah,
  resolveLatestBatchScope,
  suggestNextMemberCode,
  toggleMemberReqGaji,
  upsertManualMember,
} from '../services/attendanceService';
import { DIVISIONS, type MemberRecord } from '../types/attendance';

const COMMON_POSITIONS = [
  'Kepala Rumah Sakit',
  'Wakil Kepala Rumah Sakit',
  'Konsultan Medis Utama',
  'Kepala Ruangan',
  'Dokter Spesialis Bedah',
  'Dokter Spesialis Saraf',
  'Dokter Gigi',
  'Dokter Umum',
  'Perawat Senior',
  'Perawat Pemula',
  'Petugas Administrasi',
  'Anggota Medis',
];

export function AdminManageMembers() {
  const { members, reports } = useFirebase();

  const latestScope = useMemo(
    () => resolveLatestBatchScope(members, reports),
    [members, reports],
  );

  const suggestedCode = useMemo(
    () => suggestNextMemberCode(members),
    [members],
  );

  const [memberCode, setMemberCode] = useState('');
  const [hasEditedCode, setHasEditedCode] = useState(false);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [position, setPosition] = useState('Perawat Pemula');
  const [division, setDivision] = useState<string>(DIVISIONS[3]);
  const [baseSalary, setBaseSalary] = useState('3500000');
  const [deduction, setDeduction] = useState('0');
  const [bonus, setBonus] = useState('0');
  const [reqGaji, setReqGaji] = useState(false);
  const [isActive, setIsActive] = useState(true);

  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [divisionFilter, setDivisionFilter] = useState('Semua');
  const [sortBy, setSortBy] = useState<'code_desc' | 'code_asc' | 'name'>(
    'code_desc',
  );

  const [togglingCode, setTogglingCode] = useState<string | null>(null);
  const [confirmDeleteCode, setConfirmDeleteCode] = useState<string | null>(
    null,
  );
  const [deletingCode, setDeletingCode] = useState<string | null>(null);
  const [tableFeedback, setTableFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Edit modal state
  const [editingMember, setEditingMember] = useState<MemberRecord | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editPosition, setEditPosition] = useState('');
  const [editDivision, setEditDivision] = useState('');
  const [editBaseSalary, setEditBaseSalary] = useState('0');
  const [editDeduction, setEditDeduction] = useState('0');
  const [editBonus, setEditBonus] = useState('0');
  const [editReqGaji, setEditReqGaji] = useState(false);
  const [editIsActive, setEditIsActive] = useState(true);
  const [editError, setEditError] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  // Keep default code auto-populated with newest suggested code until admin overrides it
  useEffect(() => {
    if (!hasEditedCode) {
      setMemberCode(suggestedCode);
    }
  }, [suggestedCode, hasEditedCode]);

  const computedNetSalary = useMemo(() => {
    const base = Number(baseSalary) || 0;
    const ded = Number(deduction) || 0;
    const bon = Number(bonus) || 0;
    return Math.max(0, base - ded + bon);
  }, [baseSalary, deduction, bonus]);

  const computedEditNetSalary = useMemo(() => {
    const base = Number(editBaseSalary) || 0;
    const ded = Number(editDeduction) || 0;
    const bon = Number(editBonus) || 0;
    return Math.max(0, base - ded + bon);
  }, [editBaseSalary, editDeduction, editBonus]);

  const divisions = useMemo(() => {
    const set = new Set<string>(DIVISIONS);
    members.forEach((m) => set.add(m.division));
    return ['Semua', ...Array.from(set).sort((a, b) => a.localeCompare(b, 'id'))];
  }, [members]);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = members.filter((m) => {
      if (divisionFilter !== 'Semua' && m.division !== divisionFilter) {
        return false;
      }
      if (!q) return true;
      return (
        m.memberCode.toLowerCase().includes(q) ||
        m.fullName.toLowerCase().includes(q) ||
        (m.username ?? '').toLowerCase().includes(q) ||
        m.position.toLowerCase().includes(q) ||
        m.division.toLowerCase().includes(q)
      );
    });

    if (sortBy === 'code_asc') {
      return [...list].sort((a, b) =>
        compareMemberCodesDesc(b.memberCode, a.memberCode),
      );
    }
    if (sortBy === 'name') {
      return [...list].sort((a, b) => a.fullName.localeCompare(b.fullName, 'id'));
    }
    return [...list].sort((a, b) =>
      compareMemberCodesDesc(a.memberCode, b.memberCode),
    );
  }, [members, divisionFilter, searchQuery, sortBy]);

  const handleCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const existing = members.some(
      (m) => m.memberCode.toUpperCase() === memberCode.trim().toUpperCase(),
    );
    if (existing) {
      setFeedback({
        type: 'error',
        message: `Kode anggota ${memberCode.trim().toUpperCase()} sudah terdaftar. Gunakan tombol Edit pada tabel di bawah atau pakai kode baru.`,
      });
      return;
    }

    setIsSaving(true);
    try {
      const savedCode = await upsertManualMember({
        memberCode,
        fullName,
        username,
        division,
        position,
        reqGaji,
        baseSalary: Number(baseSalary) || 0,
        deduction: Number(deduction) || 0,
        bonus: Number(bonus) || 0,
        netSalary: computedNetSalary,
        isActive,
        isEdit: false,
        lastBatchId: latestScope.latestBatchId ?? '',
        lastPeriodLabel: latestScope.latestPeriodLabel ?? '',
      });
      setFeedback({
        type: 'success',
        message: `Anggota medis ${fullName.trim()} (${savedCode}) berhasil ditambahkan secara manual dan langsung tersinkron ke daftar.`,
      });
      setFullName('');
      setUsername('');
      setHasEditedCode(false);
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Gagal menambah anggota.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const startEdit = (m: MemberRecord) => {
    setEditError(null);
    setTableFeedback(null);
    setConfirmDeleteCode(null);
    setEditingMember(m);
    setEditFullName(m.fullName);
    setEditUsername(m.username ?? '');
    setEditPosition(m.position);
    setEditDivision(m.division);
    setEditBaseSalary(String(m.baseSalary ?? 0));
    setEditDeduction(String(m.deduction ?? 0));
    setEditBonus(String(m.bonus ?? 0));
    setEditReqGaji(Boolean(m.reqGaji));
    setEditIsActive(m.isActive);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    setEditError(null);
    setIsUpdating(true);
    try {
      await upsertManualMember({
        memberCode: editingMember.memberCode,
        fullName: editFullName,
        username: editUsername,
        division: editDivision,
        position: editPosition,
        reqGaji: editReqGaji,
        baseSalary: Number(editBaseSalary) || 0,
        deduction: Number(editDeduction) || 0,
        bonus: Number(editBonus) || 0,
        netSalary: computedEditNetSalary,
        isActive: editIsActive,
        isEdit: true,
      });
      setTableFeedback({
        type: 'success',
        message: `Data anggota ${editFullName.trim()} (${editingMember.memberCode}) berhasil diperbarui.`,
      });
      setEditingMember(null);
    } catch (error) {
      setEditError(
        error instanceof Error
          ? error.message
          : 'Gagal memperbarui data anggota.',
      );
    } finally {
      setIsUpdating(false);
    }
  };

  const handleToggleReqGaji = async (m: MemberRecord) => {
    setTableFeedback(null);
    setTogglingCode(m.memberCode);
    try {
      await toggleMemberReqGaji({
        memberCode: m.memberCode,
        fullName: m.fullName,
        nextReqGaji: !m.reqGaji,
      });
    } catch (error) {
      setTableFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal mengubah status Req Gaji.',
      });
    } finally {
      setTogglingCode(null);
    }
  };

  const handleDeleteMember = async (m: MemberRecord) => {
    setTableFeedback(null);
    setDeletingCode(m.memberCode);
    try {
      const removedReports = await deleteManualMember({
        memberCode: m.memberCode,
        fullName: m.fullName,
        reports,
      });
      setConfirmDeleteCode(null);
      setTableFeedback({
        type: 'success',
        message: `Anggota ${m.fullName} (${m.memberCode}) beserta ${removedReports} catatan duty terkait berhasil dihapus.`,
      });
    } catch (error) {
      setTableFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Gagal menghapus anggota.',
      });
    } finally {
      setDeletingCode(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Add Manual Member Form */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="pb-4 border-b border-slate-200 mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#0B2239]">
              Tambah Anggota Medis Secara Manual
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              Masukkan anggota baru secara langsung tanpa perlu menunggu unggah
              CSV. Kode otomatis disarankan berurutan dari kode terbaru.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setHasEditedCode(false);
              setMemberCode(suggestedCode);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0B2239] bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>Isi Kode Terbaru ({suggestedCode})</span>
          </button>
        </div>

        {feedback && (
          <div
            role="status"
            className={`mb-5 p-3.5 rounded-lg border text-sm ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            {feedback.message}
          </div>
        )}

        <form onSubmit={handleCreateMember} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Kode Anggota
              </label>
              <input
                type="text"
                required
                maxLength={32}
                value={memberCode}
                onChange={(e) => {
                  setHasEditedCode(true);
                  setMemberCode(e.target.value);
                }}
                placeholder={suggestedCode}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Nama Lengkap Anggota
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Mis. Dr. Nadia Pratama"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Username Discord (Opsional)
              </label>
              <input
                type="text"
                maxLength={64}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Mis. nadia.ems"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Pangkat / Jabatan
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                list="samd-position-options"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
              />
              <datalist id="samd-position-options">
                {COMMON_POSITIONS.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Unit / Divisi
              </label>
              <select
                value={division}
                onChange={(e) => setDivision(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
              >
                {DIVISIONS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Gaji Awal (Rp)
              </label>
              <input
                type="number"
                min={0}
                max={1000000000}
                step={50000}
                value={baseSalary}
                onChange={(e) => setBaseSalary(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Potongan (Rp)
              </label>
              <input
                type="number"
                min={0}
                max={1000000000}
                step={50000}
                value={deduction}
                onChange={(e) => setDeduction(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Bonus (Rp)
              </label>
              <input
                type="number"
                min={0}
                max={1000000000}
                step={50000}
                value={bonus}
                onChange={(e) => setBonus(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
              />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500 mb-1">
                Total Gaji Dihitung
              </p>
              <p className="px-3 py-2 text-sm font-mono font-semibold text-[#0B2239] bg-slate-50 border border-slate-200 rounded-lg tabular-nums">
                {formatRupiah(computedNetSalary)}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
            <div className="flex flex-wrap items-center gap-5 text-xs sm:text-sm text-slate-700">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={reqGaji}
                  onChange={(e) => setReqGaji(e.target.checked)}
                  className="w-4 h-4 accent-[#0B2239]"
                />
                <span>Centang Req Gaji (Masuk Total Gaji)</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="w-4 h-4 accent-[#0B2239]"
                />
                <span>Anggota Aktif</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <UserPlus className="w-4 h-4" />
              <span>{isSaving ? 'Menyimpan...' : 'Simpan Anggota Manual'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Member Directory Table (Sorted Newest Code First) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-[#0B2239]">
              Daftar Anggota Medis Terdaftar
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Diurutkan otomatis dari kode terbaru terlebih dahulu. Anda dapat
              mengubah pangkat, gaji, Req Gaji, atau menghapus anggota.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari kode / nama..."
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#0B2239]"
              />
            </div>

            <select
              aria-label="Filter Unit Anggota"
              value={divisionFilter}
              onChange={(e) => setDivisionFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
            >
              {divisions.map((div) => (
                <option key={div} value={div}>
                  {div === 'Semua' ? 'Semua Unit' : div}
                </option>
              ))}
            </select>

            <select
              aria-label="Urutan Kode Anggota"
              value={sortBy}
              onChange={(e) =>
                setSortBy(
                  e.target.value as 'code_desc' | 'code_asc' | 'name',
                )
              }
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
            >
              <option value="code_desc">Kode Terbaru dulu</option>
              <option value="code_asc">Kode Terlama dulu</option>
              <option value="name">Nama (A–Z)</option>
            </select>

            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {filteredMembers.length} anggota
            </span>
          </div>
        </div>

        {tableFeedback && (
          <div
            role="status"
            className={`mx-6 mt-4 p-3.5 rounded-lg border text-xs sm:text-sm flex items-center justify-between gap-3 ${
              tableFeedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <span>{tableFeedback.message}</span>
            <button
              type="button"
              onClick={() => setTableFeedback(null)}
              className="text-xs font-medium hover:underline cursor-pointer shrink-0"
            >
              Tutup
            </button>
          </div>
        )}

        {filteredMembers.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            {members.length === 0
              ? 'Belum ada anggota medis terdaftar.'
              : 'Tidak ada anggota yang cocok dengan filter pencarian.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/60 text-xs font-medium text-slate-500">
                  <th className="py-3 pl-6 pr-3">Kode</th>
                  <th className="py-3 pr-4">Nama &amp; Username</th>
                  <th className="py-3 pr-4">Pangkat &amp; Unit</th>
                  <th className="py-3 pr-3">Req Gaji</th>
                  <th className="py-3 pr-4 text-right">Total Gaji</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 pr-6 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredMembers.map((m) => (
                  <tr key={m.memberCode} className="hover:bg-slate-50">
                    <td className="py-3 pl-6 pr-3 font-mono text-xs font-semibold text-[#0B2239] tabular-nums whitespace-nowrap">
                      {m.memberCode}
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-slate-900">{m.fullName}</p>
                      {m.username && (
                        <p className="font-mono text-xs text-slate-500">
                          ({m.username})
                        </p>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <p className="text-xs font-medium text-slate-800">
                        {m.position}
                      </p>
                      <p className="text-xs text-slate-500">{m.division}</p>
                    </td>
                    <td className="py-3 pr-3 whitespace-nowrap">
                      <button
                        type="button"
                        disabled={togglingCode === m.memberCode}
                        onClick={() => handleToggleReqGaji(m)}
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
                          {togglingCode === m.memberCode
                            ? '...'
                            : m.reqGaji
                              ? 'Sudah'
                              : 'Belum'}
                        </span>
                      </button>
                    </td>
                    <td
                      className={`py-3 pr-4 font-mono text-xs font-medium tabular-nums text-right whitespace-nowrap ${
                        m.reqGaji ? 'text-[#0B2239]' : 'text-slate-400'
                      }`}
                    >
                      {(m.netSalary ?? 0) > 0
                        ? formatRupiah(m.netSalary ?? 0)
                        : '-'}
                    </td>
                    <td className="py-3 pr-4 text-xs whitespace-nowrap">
                      <span
                        className={
                          m.isActive
                            ? 'font-medium text-emerald-700'
                            : 'text-slate-400'
                        }
                      >
                        {m.isActive ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="py-3 pr-6 text-right whitespace-nowrap">
                      {confirmDeleteCode === m.memberCode ? (
                        <span className="inline-flex items-center justify-end gap-1.5 text-xs">
                          <button
                            type="button"
                            disabled={deletingCode === m.memberCode}
                            onClick={() => handleDeleteMember(m)}
                            className="px-2.5 py-1 font-medium text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer disabled:opacity-60"
                          >
                            {deletingCode === m.memberCode
                              ? 'Menghapus...'
                              : 'Ya, Hapus'}
                          </button>
                          <button
                            type="button"
                            disabled={deletingCode === m.memberCode}
                            onClick={() => setConfirmDeleteCode(null)}
                            className="px-2.5 py-1 font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                          >
                            Batal
                          </button>
                        </span>
                      ) : (
                        <span className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEdit(m)}
                            title={`Edit ${m.fullName}`}
                            aria-label={`Edit ${m.fullName}`}
                            className="p-2 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCode(m.memberCode)}
                            title={`Hapus ${m.fullName}`}
                            aria-label={`Hapus ${m.fullName}`}
                            className="p-2 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Edit Member Modal */}
      {editingMember && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-member-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[1px]"
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-xl shadow-xl overflow-hidden">
            <div className="px-6 py-4 bg-[#0B2239] text-white flex items-center justify-between gap-4 border-b-2 border-[#C59B43]">
              <div>
                <p className="text-xs font-medium text-[#E8C56E]">
                  Edit Data Anggota Medis
                </p>
                <h3
                  id="edit-member-title"
                  className="font-display text-base font-semibold"
                >
                  {editingMember.memberCode} — {editingMember.fullName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                aria-label="Tutup dialog edit anggota"
                className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              {editError && (
                <div
                  role="alert"
                  className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg"
                >
                  {editError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nama Lengkap
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={editFullName}
                    onChange={(e) => setEditFullName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Username Discord
                  </label>
                  <input
                    type="text"
                    maxLength={64}
                    value={editUsername}
                    onChange={(e) => setEditUsername(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Pangkat / Jabatan
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={editPosition}
                    onChange={(e) => setEditPosition(e.target.value)}
                    list="samd-position-options"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Unit / Divisi
                  </label>
                  <select
                    value={editDivision}
                    onChange={(e) => setEditDivision(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
                  >
                    {DIVISIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Gaji Awal (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000000000}
                    step={50000}
                    value={editBaseSalary}
                    onChange={(e) => setEditBaseSalary(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Potongan (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000000000}
                    step={50000}
                    value={editDeduction}
                    onChange={(e) => setEditDeduction(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Bonus (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000000000}
                    step={50000}
                    value={editBonus}
                    onChange={(e) => setEditBonus(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5 text-xs">
                <span className="text-slate-600">Total Gaji Baru:</span>
                <span className="font-mono text-sm font-bold text-[#0B2239] tabular-nums">
                  {formatRupiah(computedEditNetSalary)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-5 text-xs sm:text-sm text-slate-700">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editReqGaji}
                    onChange={(e) => setEditReqGaji(e.target.checked)}
                    className="w-4 h-4 accent-[#0B2239]"
                  />
                  <span>Centang Req Gaji</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editIsActive}
                    onChange={(e) => setEditIsActive(e.target.checked)}
                    className="w-4 h-4 accent-[#0B2239]"
                  />
                  <span>Status Aktif</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isUpdating}
                  className="px-4 py-2 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                >
                  {isUpdating ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
