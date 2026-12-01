import { useMemo, useState } from 'react';
import {
  buildDailyChartSeries,
  buildMemberRecaps,
  buildMonthlyChartSeries,
  buildWeeklyChartSeries,
  formatMinutesToHours,
  formatRupiah,
} from '../services/attendanceService';
import type {
  AttendanceReportRecord,
  MemberRecord,
  PeriodChartPoint,
} from '../types/attendance';

type ChartGranularity = 'harian' | 'mingguan' | 'bulanan';

interface AdminRecapChartsProps {
  reports: AttendanceReportRecord[];
  members?: MemberRecord[];
  scopeLabel?: string;
}

export function AdminRecapCharts({
  reports,
  members = [],
  scopeLabel,
}: AdminRecapChartsProps) {
  const [granularity, setGranularity] = useState<ChartGranularity>('mingguan');
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const statusTotals = useMemo(() => {
    const counts = { Hadir: 0, Terlambat: 0, Izin: 0, Alpa: 0 };
    for (const r of reports) {
      counts[r.status] += 1;
    }
    const total = reports.length || 1;
    const attended = counts.Hadir + counts.Terlambat;
    return {
      ...counts,
      total: reports.length,
      attendanceRate: reports.length > 0 ? Math.round((attended / total) * 100) : 0,
      pctHadir: Math.round((counts.Hadir / total) * 100),
      pctTerlambat: Math.round((counts.Terlambat / total) * 100),
      pctIzin: Math.round((counts.Izin / total) * 100),
      pctAlpa: Math.round((counts.Alpa / total) * 100),
    };
  }, [reports]);

  const dailySeries = useMemo(() => buildDailyChartSeries(reports, 14), [reports]);
  const weeklySeries = useMemo(() => buildWeeklyChartSeries(reports, 10), [reports]);
  const monthlySeries = useMemo(() => buildMonthlyChartSeries(reports, 12), [reports]);

  const activeSeries: PeriodChartPoint[] = useMemo(() => {
    if (granularity === 'harian') return dailySeries;
    if (granularity === 'bulanan') return monthlySeries;
    return weeklySeries;
  }, [granularity, dailySeries, weeklySeries, monthlySeries]);

  const maxSeriesTotal = Math.max(1, ...activeSeries.map((d) => d.total));
  const activePoint =
    activeSeries.find((d) => d.key === hoveredKey) ??
    activeSeries[activeSeries.length - 1] ??
    null;

  const divisionStats = useMemo(() => {
    const map = new Map<
      string,
      {
        division: string;
        attended: number;
        absent: number;
        total: number;
        minutes: number;
        memberSet: Set<string>;
      }
    >();
    for (const r of reports) {
      const entry = map.get(r.division) ?? {
        division: r.division,
        attended: 0,
        absent: 0,
        total: 0,
        minutes: 0,
        memberSet: new Set<string>(),
      };
      if (r.status === 'Hadir' || r.status === 'Terlambat') {
        entry.attended += 1;
      } else {
        entry.absent += 1;
      }
      entry.total += 1;
      entry.minutes += r.durationMinutes || 0;
      entry.memberSet.add(r.memberCode);
      map.set(r.division, entry);
    }
    return Array.from(map.values())
      .map((d) => ({
        division: d.division,
        attended: d.attended,
        absent: d.absent,
        total: d.total,
        minutes: d.minutes,
        memberCount: d.memberSet.size,
        rate: d.total > 0 ? Math.round((d.attended / d.total) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total);
  }, [reports]);

  const salaryStats = useMemo(() => {
    let baseTotal = 0;
    let deductionTotal = 0;
    let bonusTotal = 0;
    let netTotal = 0;
    let reqSudah = 0;
    let reqBelum = 0;

    const byDivision = new Map<string, { division: string; netSalary: number; count: number }>();

    for (const m of members) {
      if (m.reqGaji) {
        reqSudah += 1;
        baseTotal += m.baseSalary ?? 0;
        deductionTotal += m.deduction ?? 0;
        bonusTotal += m.bonus ?? 0;
        netTotal += m.netSalary ?? 0;

        const cur = byDivision.get(m.division) ?? {
          division: m.division,
          netSalary: 0,
          count: 0,
        };
        cur.netSalary += m.netSalary ?? 0;
        cur.count += 1;
        byDivision.set(m.division, cur);
      } else {
        reqBelum += 1;
      }
    }

    const totalMembers = members.length || 1;
    const divisionSalaries = Array.from(byDivision.values()).sort(
      (a, b) => b.netSalary - a.netSalary,
    );
    const maxDivSalary = Math.max(1, ...divisionSalaries.map((d) => d.netSalary));

    return {
      baseTotal,
      deductionTotal,
      bonusTotal,
      netTotal,
      reqSudah,
      reqBelum,
      reqRate: members.length > 0 ? Math.round((reqSudah / totalMembers) * 100) : 0,
      divisionSalaries,
      maxDivSalary,
    };
  }, [members]);

  const memberHighlights = useMemo(() => {
    const recaps = buildMemberRecaps(members, reports);
    const topDuty = [...recaps]
      .filter((m) => m.hadirCount + m.terlambatCount > 0)
      .sort(
        (a, b) =>
          b.hadirCount + b.terlambatCount - (a.hadirCount + a.terlambatCount) ||
          b.attendanceRate - a.attendanceRate,
      )
      .slice(0, 5);
    const needsAttention = [...recaps]
      .filter((m) => m.alpaCount > 0 || m.izinCount > 0)
      .sort(
        (a, b) =>
          b.alpaCount - a.alpaCount ||
          b.izinCount - a.izinCount ||
          a.attendanceRate - b.attendanceRate,
      )
      .slice(0, 5);
    return { topDuty, needsAttention };
  }, [members, reports]);

  if (reports.length === 0 && members.length === 0) {
    return null;
  }

  // Donut SVG geometry
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const totalCount = Math.max(1, statusTotals.total);
  const segHadir = (statusTotals.Hadir / totalCount) * circumference;
  const segTelat = (statusTotals.Terlambat / totalCount) * circumference;
  const segIzin = (statusTotals.Izin / totalCount) * circumference;
  const segAlpa = (statusTotals.Alpa / totalCount) * circumference;

  return (
    <div className="space-y-6 mb-8">
      {/* Row 1: Interactive Weekly / Monthly / Daily Trend + Donut Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
              <div>
                <h2 className="font-display text-base font-semibold text-[#0B2239]">
                  Grafik Rekapitulasi Kehadiran{' '}
                  {granularity === 'mingguan'
                    ? 'Mingguan'
                    : granularity === 'bulanan'
                      ? 'Bulanan'
                      : 'Harian'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {scopeLabel
                    ? `${scopeLabel} · `
                    : ''}
                  Pantau tren Hadir, Terlambat, Izin, dan Alpa per periode.
                </p>
              </div>

              <div
                role="tablist"
                aria-label="Granularitas Grafik Kehadiran"
                className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
              >
                {(
                  [
                    { id: 'harian', label: 'Harian' },
                    { id: 'mingguan', label: 'Mingguan' },
                    { id: 'bulanan', label: 'Bulanan' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    role="tab"
                    aria-selected={granularity === tab.id}
                    type="button"
                    onClick={() => {
                      setGranularity(tab.id);
                      setHoveredKey(null);
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      granularity === tab.id
                        ? 'bg-white text-[#0B2239] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {activePoint && (
              <div className="mb-4 pb-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#0B2239]">
                  {activePoint.label}
                </span>
                <span className="font-mono text-slate-600 tabular-nums">
                  Hadir {activePoint.hadir} · Telat {activePoint.terlambat} ·
                  Izin {activePoint.izin} · Alpa {activePoint.alpa} · Rate{' '}
                  <strong className="text-emerald-700">
                    {activePoint.rate}%
                  </strong>{' '}
                  · {formatMinutesToHours(activePoint.minutes)}
                </span>
              </div>
            )}

            {/* Stacked Vertical Bar Chart */}
            {activeSeries.length === 0 ? (
              <div className="h-44 flex items-center justify-center text-xs text-slate-400">
                Belum ada catatan bertanggal untuk grafik periode ini.
              </div>
            ) : (
              <div className="w-full">
                <div className="h-44 flex items-end gap-2 sm:gap-3 border-b border-slate-200 pb-2">
                  {activeSeries.map((point) => {
                    const hHadir = (point.hadir / maxSeriesTotal) * 100;
                    const hTelat = (point.terlambat / maxSeriesTotal) * 100;
                    const hIzin = (point.izin / maxSeriesTotal) * 100;
                    const hAlpa = (point.alpa / maxSeriesTotal) * 100;
                    const isActive = activePoint?.key === point.key;

                    return (
                      <button
                        key={point.key}
                        type="button"
                        onMouseEnter={() => setHoveredKey(point.key)}
                        onFocus={() => setHoveredKey(point.key)}
                        onClick={() => setHoveredKey(point.key)}
                        className={`flex-1 h-full flex flex-col justify-end items-center focus:outline-none rounded-t transition-opacity ${
                          hoveredKey && !isActive ? 'opacity-60' : 'opacity-100'
                        }`}
                      >
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums mb-1">
                          {point.total}
                        </span>
                        <div className="w-full max-w-[44px] flex flex-col-reverse rounded-t overflow-hidden bg-slate-100 h-full justify-start">
                          {point.hadir > 0 && (
                            <div
                              style={{ height: `${hHadir}%` }}
                              className="w-full bg-emerald-600 transition-all duration-150"
                            />
                          )}
                          {point.terlambat > 0 && (
                            <div
                              style={{ height: `${hTelat}%` }}
                              className="w-full bg-amber-500 transition-all duration-150"
                            />
                          )}
                          {point.izin > 0 && (
                            <div
                              style={{ height: `${hIzin}%` }}
                              className="w-full bg-blue-600 transition-all duration-150"
                            />
                          )}
                          {point.alpa > 0 && (
                            <div
                              style={{ height: `${hAlpa}%` }}
                              className="w-full bg-red-600 transition-all duration-150"
                            />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2 sm:gap-3 pt-2">
                  {activeSeries.map((point) => (
                    <div
                      key={point.key}
                      className="flex-1 text-center font-mono text-[11px] text-slate-600 tabular-nums truncate"
                      title={point.label}
                    >
                      {point.shortLabel}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Weekly / Monthly Tabular Breakdown Strip */}
          {granularity !== 'harian' && activeSeries.length > 0 && (
            <div className="mt-5 pt-4 border-t border-slate-100 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="text-slate-500 border-b border-slate-100">
                    <th className="py-1.5 pr-3 font-medium">
                      {granularity === 'mingguan' ? 'Periode Mingguan' : 'Bulan'}
                    </th>
                    <th className="py-1.5 px-2 text-right font-medium">Anggota</th>
                    <th className="py-1.5 px-2 text-right font-medium">Hadir</th>
                    <th className="py-1.5 px-2 text-right font-medium">Izin</th>
                    <th className="py-1.5 px-2 text-right font-medium">Alpa</th>
                    <th className="py-1.5 px-2 text-right font-medium">Jam Duty</th>
                    <th className="py-1.5 pl-2 text-right font-medium">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {[...activeSeries].reverse().slice(0, 5).map((pt) => (
                    <tr
                      key={pt.key}
                      onMouseEnter={() => setHoveredKey(pt.key)}
                      className="hover:bg-slate-50"
                    >
                      <td className="py-1.5 pr-3 font-sans font-medium text-slate-800">
                        {pt.label}
                      </td>
                      <td className="py-1.5 px-2 text-right text-slate-600">
                        {pt.uniqueMembers}
                      </td>
                      <td className="py-1.5 px-2 text-right text-emerald-700">
                        {pt.hadir + pt.terlambat}
                      </td>
                      <td className="py-1.5 px-2 text-right text-blue-700">
                        {pt.izin}
                      </td>
                      <td className="py-1.5 px-2 text-right text-red-700">
                        {pt.alpa}
                      </td>
                      <td className="py-1.5 px-2 text-right text-slate-600">
                        {formatMinutesToHours(pt.minutes)}
                      </td>
                      <td className="py-1.5 pl-2 text-right font-semibold text-[#0B2239]">
                        {pt.rate}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Legend */}
          <div className="flex flex-wrap items-center gap-5 pt-4 mt-4 border-t border-slate-100 text-xs text-slate-600">
            <span className="inline-flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
              <span>Hadir ({statusTotals.Hadir})</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
              <span>Terlambat ({statusTotals.Terlambat})</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
              <span>Izin ({statusTotals.Izin})</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-xs bg-red-600 inline-block" />
              <span>Alpa ({statusTotals.Alpa})</span>
            </span>
          </div>
        </section>

        {/* Right Column: SVG Donut Chart + Exact Status Mix */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-6">
          <div>
            <h2 className="font-display text-base font-semibold text-[#0B2239]">
              Distribusi Status Kehadiran
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Akumulasi seluruh sesi duty yang tercatat.
            </p>

            {/* SVG Donut Ring */}
            <div className="flex items-center justify-center my-6">
              <div className="relative w-36 h-36">
                <svg
                  viewBox="0 0 128 128"
                  className="w-full h-full -rotate-90"
                  role="img"
                  aria-label={`Tingkat kehadiran ${statusTotals.attendanceRate}%`}
                >
                  <circle
                    cx="64"
                    cy="64"
                    r={radius}
                    fill="none"
                    stroke="#F1F5F9"
                    strokeWidth="14"
                  />
                  {statusTotals.Hadir > 0 && (
                    <circle
                      cx="64"
                      cy="64"
                      r={radius}
                      fill="none"
                      stroke="#059669"
                      strokeWidth="14"
                      strokeDasharray={`${segHadir} ${circumference}`}
                      strokeDashoffset={0}
                    />
                  )}
                  {statusTotals.Terlambat > 0 && (
                    <circle
                      cx="64"
                      cy="64"
                      r={radius}
                      fill="none"
                      stroke="#D97706"
                      strokeWidth="14"
                      strokeDasharray={`${segTelat} ${circumference}`}
                      strokeDashoffset={-segHadir}
                    />
                  )}
                  {statusTotals.Izin > 0 && (
                    <circle
                      cx="64"
                      cy="64"
                      r={radius}
                      fill="none"
                      stroke="#2563EB"
                      strokeWidth="14"
                      strokeDasharray={`${segIzin} ${circumference}`}
                      strokeDashoffset={-(segHadir + segTelat)}
                    />
                  )}
                  {statusTotals.Alpa > 0 && (
                    <circle
                      cx="64"
                      cy="64"
                      r={radius}
                      fill="none"
                      stroke="#DC2626"
                      strokeWidth="14"
                      strokeDasharray={`${segAlpa} ${circumference}`}
                      strokeDashoffset={-(segHadir + segTelat + segIzin)}
                    />
                  )}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="font-mono text-2xl font-bold text-[#0B2239] tabular-nums">
                    {statusTotals.attendanceRate}%
                  </span>
                  <span className="text-[11px] text-slate-500">Hadir</span>
                </div>
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="inline-flex items-center gap-2 text-slate-700">
                  <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600" />
                  <span>Hadir</span>
                </span>
                <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                  {statusTotals.Hadir} ({statusTotals.pctHadir}%)
                </span>
              </div>
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="inline-flex items-center gap-2 text-slate-700">
                  <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" />
                  <span>Terlambat</span>
                </span>
                <span className="font-mono font-semibold text-amber-700 tabular-nums">
                  {statusTotals.Terlambat} ({statusTotals.pctTerlambat}%)
                </span>
              </div>
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="inline-flex items-center gap-2 text-slate-700">
                  <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" />
                  <span>Izin / Cuti</span>
                </span>
                <span className="font-mono font-semibold text-blue-700 tabular-nums">
                  {statusTotals.Izin} ({statusTotals.pctIzin}%)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-slate-700">
                  <span className="w-2.5 h-2.5 rounded-xs bg-red-600" />
                  <span>Alpa / Absen</span>
                </span>
                <span className="font-mono font-semibold text-red-700 tabular-nums">
                  {statusTotals.Alpa} ({statusTotals.pctAlpa}%)
                </span>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>Total Catatan Sesi</span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {statusTotals.total} sesi
            </span>
          </div>
        </section>
      </div>

      {/* Row 2: Division Attendance Performance + Salary & Req Gaji Recap Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Division Bar Chart */}
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0B2239]">
                Grafik Kehadiran Per Divisi / Unit Medis
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Persentase kehadiran, total anggota, dan jam duty per unit.
              </p>
            </div>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {divisionStats.length} unit
            </span>
          </div>

          {divisionStats.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">
              Belum ada data unit medis.
            </p>
          ) : (
            <div className="space-y-4">
              {divisionStats.map((div) => (
                <div key={div.division}>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-medium text-slate-800">
                      {div.division}{' '}
                      <span className="text-slate-400 font-normal">
                        · {div.memberCount} anggota
                      </span>
                    </span>
                    <span className="font-mono text-slate-700 tabular-nums">
                      {div.rate}% · {formatMinutesToHours(div.minutes)}
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden flex">
                    <div
                      style={{ width: `${div.rate}%` }}
                      className="h-full bg-[#0B2239]"
                      title={`Hadir: ${div.attended}`}
                    />
                    {div.absent > 0 && (
                      <div
                        style={{ width: `${100 - div.rate}%` }}
                        className="h-full bg-red-300"
                        title={`Izin/Alpa: ${div.absent}`}
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Payroll & Req Gaji Analytics */}
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0B2239]">
                Rekapitulasi Gaji & Status Req Gaji
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Hanya menghitung {salaryStats.reqSudah} anggota yang mencentang
                Req Gaji.
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-[#0B2239] tabular-nums">
              {formatRupiah(salaryStats.netTotal)}
            </span>
          </div>

          {/* Summary Totals Grid */}
          <div className="grid grid-cols-3 gap-3 pb-4 mb-4 border-b border-slate-100 text-xs">
            <div>
              <p className="text-slate-500">Gaji Awal</p>
              <p className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5 truncate">
                {formatRupiah(salaryStats.baseTotal)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Potongan</p>
              <p className="font-mono font-semibold text-red-700 tabular-nums mt-0.5 truncate">
                -{formatRupiah(salaryStats.deductionTotal)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Bonus</p>
              <p className="font-mono font-semibold text-emerald-700 tabular-nums mt-0.5 truncate">
                +{formatRupiah(salaryStats.bonusTotal)}
              </p>
            </div>
          </div>

          {/* Req Gaji Progress */}
          <div className="mb-5">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-medium text-slate-700">
                Pengajuan Req Gaji
              </span>
              <span className="font-mono text-slate-600 tabular-nums">
                Sudah {salaryStats.reqSudah} · Belum {salaryStats.reqBelum} (
                {salaryStats.reqRate}%)
              </span>
            </div>
            <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden flex">
              <div
                style={{ width: `${salaryStats.reqRate}%` }}
                className="h-full bg-emerald-600"
              />
            </div>
          </div>

          {/* Salary by Division Horizontal Bars */}
          <div className="space-y-3">
            {salaryStats.divisionSalaries.slice(0, 5).map((item) => {
              const pct = Math.round(
                (item.netSalary / salaryStats.maxDivSalary) * 100,
              );
              return (
                <div key={item.division}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-slate-700 font-medium">
                      {item.division}
                    </span>
                    <span className="font-mono text-slate-800 tabular-nums">
                      {formatRupiah(item.netSalary)}
                    </span>
                  </div>
                  <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      style={{ width: `${pct}%` }}
                      className="h-full bg-[#C59B43] rounded-full"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Row 3: Top Duty & Attention Snapshot */}
      {(memberHighlights.topDuty.length > 0 ||
        memberHighlights.needsAttention.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="font-display text-sm font-semibold text-[#0B2239] mb-3">
              Anggota Paling Aktif Duty
            </h3>
            {memberHighlights.topDuty.length === 0 ? (
              <p className="text-xs text-slate-400">Belum ada catatan hadir.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {memberHighlights.topDuty.map((m, idx) => (
                  <div
                    key={m.memberCode}
                    className="py-2 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">
                        {idx + 1}. {m.fullName}
                      </p>
                      <p className="text-slate-500 truncate">{m.position}</p>
                    </div>
                    <span className="font-mono font-semibold text-emerald-700 tabular-nums whitespace-nowrap shrink-0">
                      {m.hadirCount + m.terlambatCount} duty · {m.attendanceRate}%
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="font-display text-sm font-semibold text-[#0B2239] mb-3">
              Catatan Alpa & Izin Tertinggi
            </h3>
            {memberHighlights.needsAttention.length === 0 ? (
              <p className="text-xs text-emerald-700">
                Tidak ada anggota dengan catatan Alpa atau Izin pada periode ini.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {memberHighlights.needsAttention.map((m) => (
                  <div
                    key={m.memberCode}
                    className="py-2 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">
                        {m.fullName}
                      </p>
                      <p className="text-slate-500 truncate">{m.position}</p>
                    </div>
                    <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
                      <span className="text-red-700 font-semibold">
                        Alpa {m.alpaCount}
                      </span>{' '}
                      · <span className="text-blue-700">Izin {m.izinCount}</span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
