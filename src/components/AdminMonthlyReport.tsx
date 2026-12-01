import { useEffect, useMemo, useState } from 'react';
import { CalendarRange, Download, Printer, Search } from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import {
  buildMonthlyReportSummary,
  exportMonthlyRecapCsv,
  formatMinutesToHours,
  formatRupiah,
  listAvailableMonths,
} from '../services/attendanceService';

export function AdminMonthlyReport() {
  const { members, reports } = useFirebase();

  const availableMonths = useMemo(
    () => listAvailableMonths(reports),
    [reports],
  );

  const [selectedMonth, setSelectedMonth] = useState<string>(
    availableMonths[0]?.key ?? new Date().toISOString().slice(0, 7),
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [divisionFilter, setDivisionFilter] = useState('Semua');

  useEffect(() => {
    if (
      availableMonths.length > 0 &&
      !availableMonths.some((m) => m.key === selectedMonth)
    ) {
      setSelectedMonth(availableMonths[0].key);
    }
  }, [availableMonths, selectedMonth]);

  const monthlyRows = useMemo(
    () => buildMonthlyReportSummary(members, reports, selectedMonth),
    [members, reports, selectedMonth],
  );

  const divisions = useMemo(() => {
    const set = new Set<string>();
    monthlyRows.forEach((r) => set.add(r.division));
    return ['Semua', ...Array.from(set).sort((a, b) => a.localeCompare(b, 'id'))];
  }, [monthlyRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return monthlyRows.filter((row) => {
      if (divisionFilter !== 'Semua' && row.division !== divisionFilter) {
        return false;
      }
      if (!q) return true;
      return (
        row.fullName.toLowerCase().includes(q) ||
        row.username.toLowerCase().includes(q) ||
        row.memberCode.toLowerCase().includes(q) ||
        row.position.toLowerCase().includes(q)
      );
    });
  }, [monthlyRows, divisionFilter, searchQuery]);

  const monthlyKpis = useMemo(() => {
    const totalMembers = monthlyRows.length;
    const totalDutyEntries = monthlyRows.reduce(
      (sum, r) => sum + r.totalEntries,
      0,
    );
    const totalAttended = monthlyRows.reduce(
      (sum, r) => sum + r.hadirCount + r.terlambatCount,
      0,
    );
    const avgRate =
      totalDutyEntries > 0
        ? Math.round((totalAttended / totalDutyEntries) * 100)
        : 0;
    const totalMinutes = monthlyRows.reduce(
      (sum, r) => sum + r.totalMinutes,
      0,
    );
    const reqSalaryTotal = monthlyRows
      .filter((r) => r.reqGaji)
      .reduce((sum, r) => sum + (r.netSalary || 0), 0);

    return {
      totalMembers,
      totalDutyEntries,
      avgRate,
      totalMinutes,
      reqSalaryTotal,
    };
  }, [monthlyRows]);

  const activeMonthLabel =
    availableMonths.find((m) => m.key === selectedMonth)?.label ?? selectedMonth;

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <section className="no-print bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold text-[#0B2239]">
            Rekap &amp; Ekspor Laporan Bulanan Otomatis
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Menggabungkan seluruh catatan duty mingguan pada bulan terpilih ke
            dalam satu laporan ringkasan bulanan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg">
            <CalendarRange
              className="w-4 h-4 text-[#0B2239]"
              aria-hidden="true"
            />
            <select
              aria-label="Pilih Bulan Laporan"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="text-xs font-medium text-slate-800 bg-transparent focus:outline-none"
            >
              {availableMonths.length === 0 ? (
                <option value={selectedMonth}>{selectedMonth}</option>
              ) : (
                availableMonths.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label} ({m.reportCount} catatan)
                  </option>
                ))
              )}
            </select>
          </div>

          <button
            type="button"
            disabled={filteredRows.length === 0}
            onClick={() => exportMonthlyRecapCsv(selectedMonth, filteredRows)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV Bulanan</span>
          </button>

          <button
            type="button"
            disabled={filteredRows.length === 0}
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak Laporan</span>
          </button>
        </div>
      </section>

      {/* Print Heading */}
      <div className="hidden print:flex items-center gap-3 pb-4 border-b border-slate-300">
        <img
          src="/assets/aistudio/logo_medis-removebg-preview_5233b44d.png"
          alt="Logo Emergency Medical Services Futuristic"
          className="w-12 h-12 object-contain"
        />
        <div>
          <h1 className="font-display text-lg font-bold text-[#0B2239]">
            Emergency Medical Services Futuristic
          </h1>
          <p className="text-xs text-slate-600">
            Laporan Rekapitulasi Kehadiran Bulanan · Periode {activeMonthLabel}
          </p>
        </div>
      </div>

      {/* Monthly KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            Anggota Tercatat ({activeMonthLabel})
          </p>
          <p className="font-mono text-2xl font-semibold text-[#0B2239] tabular-nums mt-1.5">
            {monthlyKpis.totalMembers}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            Total Catatan Duty
          </p>
          <p className="font-mono text-2xl font-semibold text-[#0B2239] tabular-nums mt-1.5">
            {monthlyKpis.totalDutyEntries}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            Rata-Rata Kehadiran
          </p>
          <p className="font-mono text-2xl font-semibold text-emerald-700 tabular-nums mt-1.5">
            {monthlyKpis.avgRate}%
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            Total Jam Duty Bulan Ini
          </p>
          <p className="font-mono text-2xl font-semibold text-[#0B2239] tabular-nums mt-1.5">
            {formatMinutesToHours(monthlyKpis.totalMinutes)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Gaji Req Gaji: {formatRupiah(monthlyKpis.reqSalaryTotal)}
          </p>
        </div>
      </section>

      {/* Monthly Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-[#0B2239]">
              Ringkasan Kehadiran Anggota — {activeMonthLabel}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Akumulasi hadir, izin, alpa, dan total jam duty sepanjang bulan
              ini.
            </p>
          </div>
          <div className="no-print flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari anggota..."
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#0B2239]"
              />
            </div>
            <select
              aria-label="Filter Divisi Bulanan"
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
          </div>
        </div>

        {filteredRows.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Belum ada catatan duty untuk bulan {activeMonthLabel}.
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
                  <th className="py-3 pr-3 text-right">Hadir</th>
                  <th className="py-3 pr-3 text-right">Telat</th>
                  <th className="py-3 pr-3 text-right">Izin</th>
                  <th className="py-3 pr-3 text-right">Alpa</th>
                  <th className="py-3 pr-3 text-right">Total Jam</th>
                  <th className="py-3 pr-3 text-right">Rate</th>
                  <th className="py-3 pr-6 text-right">Gaji Terakhir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredRows.map((row) => (
                  <tr key={row.memberCode} className="hover:bg-slate-50">
                    <td className="py-3 pl-6 pr-3 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {row.memberCode}
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-slate-900">
                        {row.fullName}
                      </p>
                      {row.username && (
                        <p className="font-mono text-xs text-slate-500">
                          ({row.username})
                        </p>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-700 whitespace-nowrap">
                      {row.position}
                    </td>
                    <td className="py-3 pr-3 text-xs whitespace-nowrap">
                      {row.reqGaji ? (
                        <span className="font-medium text-emerald-700">
                          Sudah
                        </span>
                      ) : (
                        <span className="text-slate-400">Belum</span>
                      )}
                    </td>
                    <td className="py-3 pr-3 font-mono text-xs text-emerald-700 font-medium tabular-nums text-right">
                      {row.hadirCount}
                    </td>
                    <td className="py-3 pr-3 font-mono text-xs text-amber-700 font-medium tabular-nums text-right">
                      {row.terlambatCount}
                    </td>
                    <td className="py-3 pr-3 font-mono text-xs text-blue-700 font-medium tabular-nums text-right">
                      {row.izinCount}
                    </td>
                    <td className="py-3 pr-3 font-mono text-xs text-red-700 font-medium tabular-nums text-right">
                      {row.alpaCount}
                    </td>
                    <td className="py-3 pr-3 font-mono text-xs text-slate-700 tabular-nums text-right whitespace-nowrap">
                      {formatMinutesToHours(row.totalMinutes)}
                    </td>
                    <td className="py-3 pr-3 font-mono text-xs font-semibold tabular-nums text-right">
                      <span
                        className={
                          row.attendanceRate < 75
                            ? 'text-red-700'
                            : row.attendanceRate < 90
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }
                      >
                        {row.attendanceRate}%
                      </span>
                    </td>
                    <td
                      className={`py-3 pr-6 font-mono text-xs font-medium tabular-nums text-right whitespace-nowrap ${
                        row.reqGaji ? 'text-[#0B2239]' : 'text-slate-400'
                      }`}
                    >
                      {row.netSalary > 0 ? formatRupiah(row.netSalary) : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
