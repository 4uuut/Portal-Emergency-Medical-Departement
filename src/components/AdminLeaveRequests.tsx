import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import { resolveLatestBatchScope } from '../services/attendanceService';
import {
  deleteLeaveRequest,
  reviewLeaveRequest,
} from '../services/leaveService';
import type {
  LeaveRequestRecord,
  LeaveRequestStatus,
} from '../types/attendance';

export function AdminLeaveRequests() {
  const {
    leaveRequests,
    adminProfile,
    user,
    members,
    reports,
  } = useFirebase();

  const [statusFilter, setStatusFilter] = useState<'Semua' | LeaveRequestStatus>(
    'Menunggu',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const latestScope = useMemo(
    () => resolveLatestBatchScope(members, reports),
    [members, reports],
  );

  const counts = useMemo(() => {
    let waiting = 0;
    let approved = 0;
    let rejected = 0;
    for (const r of leaveRequests) {
      if (r.status === 'Menunggu') waiting += 1;
      else if (r.status === 'Disetujui') approved += 1;
      else rejected += 1;
    }
    return { waiting, approved, rejected, total: leaveRequests.length };
  }, [leaveRequests]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return leaveRequests.filter((r) => {
      if (statusFilter !== 'Semua' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.memberName.toLowerCase().includes(q) ||
        r.memberCode.toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q) ||
        r.date.includes(q)
      );
    });
  }, [leaveRequests, statusFilter, searchQuery]);

  const reviewerName =
    adminProfile?.displayName ?? user?.displayName ?? 'Atasan SAMD';

  const handleReview = async (
    req: LeaveRequestRecord,
    decision: 'Disetujui' | 'Ditolak',
  ) => {
    setFeedback(null);
    setProcessingId(req.requestId);
    try {
      await reviewLeaveRequest({
        request: req,
        decision,
        reviewNotes: noteDrafts[req.requestId] ?? '',
        reviewerName,
        reviewerRank: adminProfile?.rank,
        latestBatchId: latestScope.latestBatchId,
      });
      setFeedback({
        type: 'success',
        message:
          decision === 'Disetujui'
            ? `Pengajuan ${req.leaveType} ${req.memberName} (${req.date}) disetujui dan otomatis dicatat sebagai Izin pada laporan kehadiran.`
            : `Pengajuan ${req.leaveType} ${req.memberName} (${req.date}) ditolak.`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal memproses pengajuan izin.',
      });
    } finally {
      setProcessingId(null);
    }
  };

  const handleDelete = async (req: LeaveRequestRecord) => {
    setFeedback(null);
    setProcessingId(req.requestId);
    try {
      await deleteLeaveRequest(req.requestId);
      setConfirmDeleteId(null);
      setFeedback({
        type: 'success',
        message: `Pengajuan izin ${req.memberName} (${req.date}) dihapus.`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal menghapus pengajuan izin.',
      });
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Menunggu Review</p>
          <p className="font-mono text-2xl font-semibold text-amber-700 tabular-nums mt-1.5">
            {counts.waiting}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Disetujui</p>
          <p className="font-mono text-2xl font-semibold text-emerald-700 tabular-nums mt-1.5">
            {counts.approved}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Ditolak</p>
          <p className="font-mono text-2xl font-semibold text-red-700 tabular-nums mt-1.5">
            {counts.rejected}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Pengajuan</p>
          <p className="font-mono text-2xl font-semibold text-[#0B2239] tabular-nums mt-1.5">
            {counts.total}
          </p>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#0B2239]">
              Persetujuan Pengajuan Izin &amp; Cuti Anggota
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Menyetujui pengajuan akan otomatis menulis status Izin di daftar
              kehadiran anggota pada tanggal terkait.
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
                placeholder="Cari anggota / alasan..."
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#0B2239]"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['Menunggu', 'Semua', 'Disetujui', 'Ditolak'] as const).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      statusFilter === st
                        ? 'bg-white text-[#0B2239] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st}
                  </button>
                ),
              )}
            </div>
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className={`mx-6 mt-4 p-3.5 rounded-lg border text-xs sm:text-sm flex items-center justify-between gap-3 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <span>{feedback.message}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-xs font-medium hover:underline cursor-pointer shrink-0"
            >
              Tutup
            </button>
          </div>
        )}

        {filteredRequests.length === 0 ? (
          <div className="p-10 text-center">
            <ClipboardCheck
              className="w-8 h-8 text-slate-300 mx-auto mb-2"
              aria-hidden="true"
            />
            <p className="text-sm text-slate-600">
              {leaveRequests.length === 0
                ? 'Belum ada anggota yang mengajukan izin atau cuti online.'
                : 'Tidak ada pengajuan yang cocok dengan filter status saat ini.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredRequests.map((req) => {
              const isBusy = processingId === req.requestId;
              return (
                <div
                  key={req.requestId}
                  className="p-5 sm:px-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-medium text-[#0B2239]">
                        {req.memberCode}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-slate-700">
                        {req.date}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-blue-700">
                        {req.leaveType}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          req.status === 'Disetujui'
                            ? 'text-emerald-700'
                            : req.status === 'Ditolak'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {req.status === 'Disetujui' && (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        {req.status === 'Ditolak' && (
                          <XCircle className="w-3.5 h-3.5" />
                        )}
                        <span>{req.status}</span>
                      </span>
                    </div>

                    <p className="text-sm font-semibold text-slate-900">
                      {req.memberName}{' '}
                      <span className="font-normal text-xs text-slate-500">
                        ({req.division})
                      </span>
                    </p>
                    <p className="text-sm text-slate-700">{req.reason}</p>

                    {req.status !== 'Menunggu' && (
                      <p className="text-xs text-slate-500">
                        Diproses oleh {req.reviewedByName || 'Atasan'}
                        {req.reviewNotes ? ` · Catatan: ${req.reviewNotes}` : ''}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 shrink-0">
                    {req.status === 'Menunggu' && (
                      <>
                        <input
                          type="text"
                          maxLength={300}
                          value={noteDrafts[req.requestId] ?? ''}
                          onChange={(e) =>
                            setNoteDrafts((prev) => ({
                              ...prev,
                              [req.requestId]: e.target.value,
                            }))
                          }
                          placeholder="Catatan atasan (opsional)"
                          className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#0B2239] sm:w-52"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleReview(req, 'Disetujui')}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Setujui (Otomatis Izin)</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleReview(req, 'Ditolak')}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Tolak</span>
                        </button>
                      </>
                    )}

                    {confirmDeleteId === req.requestId ? (
                      <span className="inline-flex items-center gap-1.5 text-xs">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDelete(req)}
                          className="px-2.5 py-1.5 font-medium text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer disabled:opacity-60"
                        >
                          Ya, Hapus
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1.5 font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                        >
                          Batal
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(req.requestId)}
                        title={`Hapus pengajuan ${req.memberName}`}
                        aria-label={`Hapus pengajuan ${req.memberName}`}
                        className="p-2 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
