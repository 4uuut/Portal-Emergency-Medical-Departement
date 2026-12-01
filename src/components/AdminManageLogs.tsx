import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2, Wand2, X } from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import {
  createSingleAttendanceReport,
  deleteAttendanceReport,
  formatMinutesToHours,
  resolveLatestBatchScope,
  sanitizeCode,
  suggestNextMemberCode,
  updateAttendanceReport,
} from '../services/attendanceService';
import {
  ATTENDANCE_STATUSES,
  type AttendanceReportRecord,
  type AttendanceStatus,
  DIVISIONS,
} from '../types/attendance';
import { StatusIndicator } from './StatusIndicator';

export function AdminManageLogs() {
  const { members, reports } = useFirebase();

  const todayStr = new Date().toISOString().slice(0, 10);
  const [memberCode, setMemberCode] = useState('');
  const [memberName, setMemberName] = useState('');
  const [division, setDivision] = useState<string>(DIVISIONS[0]);
  const [position, setPosition] = useState('Anggota Duty');
  const [date, setDate] = useState(todayStr);
  const [shiftName, setShiftName] = useState('Shift Pagi');
  const [dutyTask, setDutyTask] = useState('');
  const [checkInTime, setCheckInTime] = useState('08:00');
  const [checkOutTime, setCheckOutTime] = useState('16:00');
  const [status, setStatus] = useState<AttendanceStatus>('Hadir');
  const [notes, setNotes] = useState('');

  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [tableFeedback, setTableFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Semua' | AttendanceStatus>('Semua');
  const [showAllRows, setShowAllRows] = useState(false);

  const [editingReport, setEditingReport] =
    useState<AttendanceReportRecord | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editShift, setEditShift] = useState('');
  const [editStatus, setEditStatus] = useState<AttendanceStatus>('Hadir');
  const [editCheckIn, setEditCheckIn] = useState('');
  const [editCheckOut, setEditCheckOut] = useState('');
  const [editTask, setEditTask] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const existingMemberCodes = useMemo(
    () => new Set(members.map((m) => m.memberCode)),
    [members],
  );

  const latestScope = useMemo(
    () => resolveLatestBatchScope(members, reports),
    [members, reports],
  );

  const suggestedCode = useMemo(
    () => suggestNextMemberCode(members),
    [members],
  );

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reports.filter((r) => {
      if (statusFilter !== 'Semua' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.memberName.toLowerCase().includes(q) ||
        r.memberCode.toLowerCase().includes(q) ||
        r.dutyTask.toLowerCase().includes(q) ||
        r.date.includes(q)
      );
    });
  }, [reports, searchQuery, statusFilter]);

  const visibleReports = useMemo(
    () => (showAllRows ? filteredReports : filteredReports.slice(0, 50)),
    [filteredReports, showAllRows],
  );

  const handleSelectExistingMember = (code: string) => {
    setMemberCode(code);
    const found = members.find((m) => m.memberCode === code);
    if (found) {
      setMemberName(found.fullName);
      setDivision(found.division);
      setPosition(found.position);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const cleanCode = sanitizeCode(memberCode);
    if (!cleanCode || !memberName.trim() || !dutyTask.trim()) {
      setFeedback({
        type: 'error',
        message: 'Kode anggota, nama anggota, dan tugas duty wajib diisi.',
      });
      return;
    }

    setIsSaving(true);
    try {
      await createSingleAttendanceReport({
        memberCode: cleanCode,
        memberName,
        division,
        position,
        date,
        shiftName,
        dutyTask,
        checkInTime: status === 'Izin' || status === 'Alpa' ? '-' : checkInTime,
        checkOutTime:
          status === 'Izin' || status === 'Alpa' ? '-' : checkOutTime,
        status,
        notes,
        memberAlreadyExists: existingMemberCodes.has(cleanCode),
        uploadBatchId: latestScope.latestBatchId ?? '',
        periodLabel: latestScope.latestPeriodLabel ?? '',
      });
      setFeedback({
        type: 'success',
        message: `Catatan duty manual untuk ${memberName} (${cleanCode}) berhasil ditambahkan dan disinkronkan ke Rekap Real-Time.`,
      });
      setDutyTask('');
      setNotes('');
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Gagal menyimpan catatan.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const startEdit = (report: AttendanceReportRecord) => {
    setConfirmDeleteId(null);
    setTableFeedback(null);
    setEditError(null);
    setEditingReport(report);
    setEditDate(report.date);
    setEditShift(report.shiftName);
    setEditStatus(report.status);
    setEditCheckIn(report.checkInTime);
    setEditCheckOut(report.checkOutTime);
    setEditTask(report.dutyTask);
    setEditNotes(report.notes);
  };

  const handleEditStatusChange = (nextStatus: AttendanceStatus) => {
    setEditStatus(nextStatus);
    if (nextStatus === 'Izin' || nextStatus === 'Alpa') {
      setEditCheckIn('-');
      setEditCheckOut('-');
    } else {
      if (!editCheckIn || editCheckIn === '-') setEditCheckIn('08:00');
      if (!editCheckOut || editCheckOut === '-') setEditCheckOut('16:00');
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReport) return;
    setEditError(null);
    setTableFeedback(null);
    setIsUpdating(true);
    try {
      await updateAttendanceReport(
        editingReport.id,
        {
          date: editDate || editingReport.date,
          shiftName: editShift || editingReport.shiftName,
          dutyTask: editTask,
          checkInTime:
            editStatus === 'Izin' || editStatus === 'Alpa' ? '-' : editCheckIn,
          checkOutTime:
            editStatus === 'Izin' || editStatus === 'Alpa' ? '-' : editCheckOut,
          status: editStatus,
          notes: editNotes,
        },
        `${editingReport.memberName} (${editingReport.memberCode})`,
      );
      setTableFeedback({
        type: 'success',
        message: `Catatan absensi ${editingReport.memberName} (${editDate}) berhasil diperbarui.`,
      });
      setEditingReport(null);
    } catch (error) {
      setEditError(
        error instanceof Error
          ? error.message
          : 'Gagal memperbarui catatan absensi.',
      );
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDelete = async (report: AttendanceReportRecord) => {
    setTableFeedback(null);
    setDeletingId(report.id);
    try {
      await deleteAttendanceReport(
        report.id,
        `${report.memberName} (${report.memberCode})`,
      );
      setConfirmDeleteId(null);
      setTableFeedback({
        type: 'success',
        message: `Catatan absensi ${report.memberName} (${report.date}) berhasil dihapus.`,
      });
    } catch (error) {
      setTableFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal menghapus catatan absensi.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Quick Manual Duty Entry Form */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="pb-4 border-b border-slate-200 mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#0B2239]">
              Input Duty &amp; Absensi Manual oleh Atasan
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              Pilih anggota terdaftar (urutan kode terbaru) atau isi kode baru
              untuk mencatat duty harian secara langsung.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setMemberCode(suggestedCode);
              setMemberName('');
              setPosition('Anggota Duty');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0B2239] bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>Pakai Kode Baru ({suggestedCode})</span>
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

        <form onSubmit={handleCreateSubmit} className="space-y-4">
          {members.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Pilih Anggota Terdaftar (Urutan Kode Terbaru)
              </label>
              <select
                value={existingMemberCodes.has(memberCode) ? memberCode : ''}
                onChange={(e) => handleSelectExistingMember(e.target.value)}
                className="w-full sm:max-w-md px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
              >
                <option value="">-- Input anggota baru / pilih dari daftar --</option>
                {members.map((m) => (
                  <option key={m.memberCode} value={m.memberCode}>
                    {m.memberCode} — {m.fullName} ({m.position})
                  </option>
                ))}
              </select>
            </div>
          )}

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
                onChange={(e) => setMemberCode(e.target.value)}
                placeholder={suggestedCode}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Nama Lengkap
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={memberName}
                onChange={(e) => setMemberName(e.target.value)}
                placeholder="Nama anggota"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Divisi
              </label>
              <input
                type="text"
                required
                maxLength={60}
                value={division}
                onChange={(e) => setDivision(e.target.value)}
                list="division-options"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
              />
              <datalist id="division-options">
                {DIVISIONS.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Tanggal Duty
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Shift
              </label>
              <input
                type="text"
                required
                maxLength={60}
                value={shiftName}
                onChange={(e) => setShiftName(e.target.value)}
                placeholder="Shift Pagi"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>
            <div className="lg:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Tugas Duty
              </label>
              <input
                type="text"
                required
                maxLength={160}
                value={dutyTask}
                onChange={(e) => setDutyTask(e.target.value)}
                placeholder="Mis. Piket Pos Utama & Laporan Operasional"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Jam Masuk
              </label>
              <input
                type="time"
                value={checkInTime}
                disabled={status === 'Izin' || status === 'Alpa'}
                onChange={(e) => setCheckInTime(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700 disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Jam Keluar
              </label>
              <input
                type="time"
                value={checkOutTime}
                disabled={status === 'Izin' || status === 'Alpa'}
                onChange={(e) => setCheckOutTime(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700 disabled:bg-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Status Kehadiran
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as AttendanceStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
              >
                {ATTENDANCE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Catatan Atasan
              </label>
              <input
                type="text"
                maxLength={300}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Opsional, mis. Tugas selesai lengkap"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>
            <div>
              <button
                type="submit"
                disabled={isSaving}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                <span>{isSaving ? 'Menyimpan...' : 'Simpan Catatan Duty'}</span>
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Manage Recent Records Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Kelola Catatan Kehadiran Terbaru
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Klik ikon pensil untuk mengubah catatan atau ikon tempat sampah
              untuk menghapus secara real-time.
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
                placeholder="Cari anggota / tanggal..."
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#0B2239]"
              />
            </div>
            <select
              aria-label="Filter Status Catatan"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'Semua' | AttendanceStatus)
              }
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
            >
              <option value="Semua">Semua Status</option>
              {ATTENDANCE_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {filteredReports.length} catatan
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

        {filteredReports.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            {reports.length === 0
              ? 'Belum ada catatan duty di database.'
              : 'Tidak ada catatan yang cocok dengan filter pencarian.'}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/60 text-xs font-medium text-slate-500">
                    <th className="py-3 pl-6 pr-4">Tanggal</th>
                    <th className="py-3 pr-4">Anggota</th>
                    <th className="py-3 pr-4">Tugas Duty</th>
                    <th className="py-3 pr-4">Jam</th>
                    <th className="py-3 pr-4">Status</th>
                    <th className="py-3 pr-6 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {visibleReports.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pl-6 pr-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {r.date}
                      </td>
                      <td className="py-2.5 pr-4">
                        <span className="font-medium text-slate-900">
                          {r.memberName}
                        </span>
                        <span className="block font-mono text-xs text-slate-500">
                          {r.memberCode} · {r.division}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4">
                        <p className="text-slate-900">{r.dutyTask}</p>
                        <p className="text-xs text-slate-500">{r.shiftName}</p>
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {r.checkInTime}–{r.checkOutTime} (
                        {r.durationMinutes > 0
                          ? formatMinutesToHours(r.durationMinutes)
                          : '-'}
                        )
                      </td>
                      <td className="py-2.5 pr-4">
                        <StatusIndicator status={r.status} />
                      </td>
                      <td className="py-2.5 pr-6 text-right whitespace-nowrap">
                        {confirmDeleteId === r.id ? (
                          <span className="inline-flex items-center justify-end gap-1.5 text-xs">
                            <button
                              type="button"
                              disabled={deletingId === r.id}
                              onClick={() => handleDelete(r)}
                              className="px-2.5 py-1 font-medium text-white bg-red-600 hover:bg-red-700 rounded-md transition-colors cursor-pointer disabled:opacity-60"
                            >
                              {deletingId === r.id
                                ? 'Menghapus...'
                                : 'Ya, Hapus'}
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === r.id}
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1 font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                            >
                              Batal
                            </button>
                          </span>
                        ) : (
                          <span className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => startEdit(r)}
                              title={`Ubah catatan ${r.memberName}`}
                              aria-label={`Ubah catatan ${r.memberName}`}
                              className="p-2 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors cursor-pointer active:scale-95"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(r.id)}
                              title={`Hapus catatan ${r.memberName}`}
                              aria-label={`Hapus catatan ${r.memberName}`}
                              className="p-2 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer active:scale-95"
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

            {filteredReports.length > 50 && (
              <div className="px-6 py-3 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between text-xs text-slate-600">
                <span>
                  Menampilkan {visibleReports.length} dari{' '}
                  {filteredReports.length} catatan
                </span>
                <button
                  type="button"
                  onClick={() => setShowAllRows((prev) => !prev)}
                  className="font-medium text-[#0B2239] hover:underline cursor-pointer"
                >
                  {showAllRows ? 'Ringkas 50 Terbaru' : 'Tampilkan Semua'}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* Edit Attendance Modal */}
      {editingReport && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-report-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[1px]"
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-xl shadow-xl overflow-hidden">
            <div className="px-6 py-4 bg-[#0B2239] text-white flex items-center justify-between gap-4 border-b-2 border-[#C59B43]">
              <div>
                <p className="text-xs font-medium text-[#E8C56E]">
                  Edit Catatan Kehadiran
                </p>
                <h3
                  id="edit-report-modal-title"
                  className="font-display text-base font-semibold"
                >
                  {editingReport.memberName} ({editingReport.memberCode})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingReport(null)}
                aria-label="Tutup dialog ubah catatan"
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
                    Tanggal Duty
                  </label>
                  <input
                    type="date"
                    required
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Shift
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={editShift}
                    onChange={(e) => setEditShift(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tugas Duty
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={editTask}
                  onChange={(e) => setEditTask(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Status Kehadiran
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) =>
                      handleEditStatusChange(e.target.value as AttendanceStatus)
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
                  >
                    {ATTENDANCE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Jam Masuk
                  </label>
                  <input
                    type="text"
                    maxLength={10}
                    disabled={editStatus === 'Izin' || editStatus === 'Alpa'}
                    value={editCheckIn}
                    onChange={(e) => setEditCheckIn(e.target.value)}
                    placeholder="08:00"
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239] disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Jam Keluar
                  </label>
                  <input
                    type="text"
                    maxLength={10}
                    disabled={editStatus === 'Izin' || editStatus === 'Alpa'}
                    value={editCheckOut}
                    onChange={(e) => setEditCheckOut(e.target.value)}
                    placeholder="16:00"
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239] disabled:bg-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Catatan Atasan
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingReport(null)}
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
