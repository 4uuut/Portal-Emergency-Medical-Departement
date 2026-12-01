import { useMemo, useState } from 'react';
import { History, Search } from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import type { ActivityActionType } from '../types/attendance';

const ACTION_LABELS: Record<
  ActivityActionType,
  { label: string; toneClass: string }
> = {
  UPLOAD_CSV: {
    label: 'Upload CSV',
    toneClass: 'text-emerald-700',
  },
  ROLLBACK_BATCH: {
    label: 'Rollback Batch',
    toneClass: 'text-red-700',
  },
  CREATE_REPORT: {
    label: 'Input Absensi',
    toneClass: 'text-blue-700',
  },
  UPDATE_REPORT: {
    label: 'Ubah Catatan',
    toneClass: 'text-amber-700',
  },
  DELETE_REPORT: {
    label: 'Hapus Catatan',
    toneClass: 'text-red-700',
  },
  TOGGLE_REQ_GAJI: {
    label: 'Ubah Req Gaji',
    toneClass: 'text-[#0B2239]',
  },
  UPSERT_MEMBER: {
    label: 'Anggota Manual',
    toneClass: 'text-emerald-700',
  },
  DELETE_MEMBER: {
    label: 'Hapus Anggota',
    toneClass: 'text-red-700',
  },
  APPROVE_LEAVE: {
    label: 'Setujui Izin',
    toneClass: 'text-emerald-700',
  },
  REJECT_LEAVE: {
    label: 'Tolak Izin',
    toneClass: 'text-red-700',
  },
  UPSERT_SUPERVISOR: {
    label: 'Kelola Atasan',
    toneClass: 'text-[#0B2239]',
  },
  DELETE_SUPERVISOR: {
    label: 'Hapus Atasan',
    toneClass: 'text-red-700',
  },
};

export function AdminActivityLogs() {
  const { activityLogs, isSuperAdmin } = useFirebase();
  const [actionFilter, setActionFilter] = useState<'Semua' | ActivityActionType>(
    'Semua',
  );
  const [searchQuery, setSearchQuery] = useState('');

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activityLogs.filter((log) => {
      if (actionFilter !== 'Semua' && log.actionType !== actionFilter) {
        return false;
      }
      if (!q) return true;
      return (
        log.actorName.toLowerCase().includes(q) ||
        log.targetLabel.toLowerCase().includes(q) ||
        log.details.toLowerCase().includes(q)
      );
    });
  }, [activityLogs, actionFilter, searchQuery]);

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold text-[#0B2239]">
            Log Aktivitas Atasan (Jejak Audit)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isSuperAdmin
              ? 'Catatan permanen seluruh perubahan data absensi, gaji, pengajuan izin, dan akun atasan.'
              : 'Menampilkan riwayat aktivitas administratif yang Anda lakukan.'}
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
              placeholder="Cari pelaku / target..."
              className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#0B2239]"
            />
          </div>

          <select
            aria-label="Filter Jenis Aktivitas"
            value={actionFilter}
            onChange={(e) =>
              setActionFilter(e.target.value as 'Semua' | ActivityActionType)
            }
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
          >
            <option value="Semua">Semua Aktivitas</option>
            {Object.entries(ACTION_LABELS).map(([key, meta]) => (
              <option key={key} value={key}>
                {meta.label}
              </option>
            ))}
          </select>

          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {filteredLogs.length} log
          </span>
        </div>
      </div>

      {filteredLogs.length === 0 ? (
        <div className="p-10 text-center">
          <History
            className="w-8 h-8 text-slate-300 mx-auto mb-2"
            aria-hidden="true"
          />
          <p className="text-sm text-slate-600">
            Belum ada catatan aktivitas administratif yang terekam.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-3 pl-6 pr-4">Waktu</th>
                <th className="py-3 pr-4">Pelaku Atasan</th>
                <th className="py-3 pr-4">Aksi</th>
                <th className="py-3 pr-4">Target</th>
                <th className="py-3 pr-6">Rincian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredLogs.slice(0, 120).map((log) => {
                const actionMeta = ACTION_LABELS[log.actionType] ?? {
                  label: log.actionType,
                  toneClass: 'text-slate-700',
                };
                const dateObj = log.createdAt?.seconds
                  ? new Date(log.createdAt.seconds * 1000)
                  : null;
                const timeText = dateObj
                  ? dateObj.toLocaleString('id-ID', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : 'Baru saja';

                return (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="py-3 pl-6 pr-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {timeText}
                    </td>
                    <td className="py-3 pr-4 whitespace-nowrap">
                      <p className="font-medium text-slate-900 text-xs">
                        {log.actorName}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {log.actorRank}
                      </p>
                    </td>
                    <td
                      className={`py-3 pr-4 text-xs font-semibold whitespace-nowrap ${actionMeta.toneClass}`}
                    >
                      {actionMeta.label}
                    </td>
                    <td className="py-3 pr-4 text-xs font-medium text-slate-800 whitespace-nowrap">
                      {log.targetLabel}
                    </td>
                    <td className="py-3 pr-6 text-xs text-slate-600 max-w-md">
                      {log.details}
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
}
