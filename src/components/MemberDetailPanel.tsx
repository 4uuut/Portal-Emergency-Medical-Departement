import { useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  Printer,
  Stethoscope,
  X,
  XCircle,
} from 'lucide-react';
import { formatMinutesToHours, formatRupiah } from '../services/attendanceService';
import type {
  AttendanceReportRecord,
  LeaveRequestRecord,
  MemberRecapSummary,
} from '../types/attendance';
import { StatusIndicator } from './StatusIndicator';

interface MemberDetailPanelProps {
  member: MemberRecapSummary;
  reports: AttendanceReportRecord[];
  periodLabel?: string;
  leaveRequests?: LeaveRequestRecord[];
  onClose: () => void;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function MemberDetailPanel({
  member,
  reports,
  periodLabel = 'Periode Aktif',
  leaveRequests = [],
  onClose,
}: MemberDetailPanelProps) {
  const [showSlipModal, setShowSlipModal] = useState(false);

  const memberReports = reports
    .filter((r) => r.memberCode === member.memberCode)
    .sort((a, b) => b.date.localeCompare(a.date));

  const memberLeaves = leaveRequests
    .filter((l) => l.memberCode === member.memberCode)
    .slice(0, 10);

  let verdictText = 'Belum ada catatan duty medis yang dipublikasikan.';
  let verdictTone = 'text-slate-600';
  if (member.totalEntries > 0) {
    if (member.alpaCount === 0 && member.terlambatCount === 0) {
      verdictText =
        'Kehadiran sangat baik. Seluruh jadwal duty medis terlaksana tanpa absen atau keterlambatan.';
      verdictTone = 'text-emerald-700';
    } else if (member.alpaCount === 0 && member.attendanceRate >= 85) {
      verdictText = `Kehadiran baik (${member.attendanceRate}%). Tercatat ${member.izinCount} izin dan ${member.terlambatCount} keterlambatan pada periode ini.`;
      verdictTone = 'text-slate-700';
    } else {
      verdictText = `Perlu perhatian: tercatat ${member.alpaCount} kali absen/alpa dan ${member.terlambatCount} kali terlambat dari total ${member.totalEntries} catatan duty.`;
      verdictTone = 'text-red-700';
    }
  }

  const todayDisplay = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const handleDownloadHtmlSlip = () => {
    const safeName = escapeHtml(member.fullName);
    const safeCode = escapeHtml(member.memberCode);
    const safeUsername = escapeHtml(member.username || '-');
    const safePosition = escapeHtml(member.position);
    const safeDivision = escapeHtml(member.division);
    const safePeriod = escapeHtml(periodLabel);
    const safePrinted = escapeHtml(todayDisplay);
    const reqStatus = member.reqGaji ? 'Sudah Req Gaji' : 'Belum Req Gaji';

    const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Slip Gaji - ${safeName} (${safeCode})</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 32px; }
    .card { max-width: 680px; margin: 0 auto; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 12px; overflow: hidden; }
    .head { background: #0B2239; color: #ffffff; padding: 20px 24px; border-bottom: 3px solid #C59B43; }
    .head small { color: #E8C56E; font-weight: 600; display: block; margin-bottom: 4px; }
    .head h1 { margin: 0; font-size: 20px; }
    .body { padding: 24px; }
    .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-bottom: 20px; font-size: 13px; }
    .label { color: #64748b; font-size: 11px; margin-bottom: 2px; }
    .val { font-weight: 600; color: #0f172a; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
    th, td { padding: 10px 8px; border-bottom: 1px solid #e2e8f0; text-align: left; }
    td.num { text-align: right; font-family: ui-monospace, monospace; }
    .total-row td { font-weight: 700; font-size: 15px; border-top: 2px solid #0B2239; border-bottom: none; color: #0B2239; }
    .foot { margin-top: 20px; padding-top: 14px; border-top: 1px dashed #cbd5e1; font-size: 12px; color: #475569; }
  </style>
</head>
<body>
  <div class="card">
    <div class="head">
      <small>Emergency Medical Services Futuristic · EMS Paramedic</small>
      <h1>Slip Gaji &amp; Rekapitulasi Duty Medis</h1>
    </div>
    <div class="body">
      <div class="grid">
        <div><div class="label">Nama Anggota</div><div class="val">${safeName} (${safeUsername})</div></div>
        <div><div class="label">Kode Anggota</div><div class="val">${safeCode}</div></div>
        <div><div class="label">Pangkat / Unit</div><div class="val">${safePosition} · ${safeDivision}</div></div>
        <div><div class="label">Periode Laporan</div><div class="val">${safePeriod}</div></div>
        <div><div class="label">Status Req Gaji</div><div class="val">${reqStatus}</div></div>
        <div><div class="label">Tanggal Cetak</div><div class="val">${safePrinted}</div></div>
      </div>

      <table>
        <thead>
          <tr><th>Komponen Kehadiran &amp; Kompensasi</th><th style="text-align:right;">Nilai</th></tr>
        </thead>
        <tbody>
          <tr><td>Total Hadir / Izin / Alpa</td><td class="num">${member.hadirCount} Hadir · ${member.izinCount} Izin · ${member.alpaCount} Alpa (${member.attendanceRate}%)</td></tr>
          <tr><td>Total Jam Duty</td><td class="num">${escapeHtml(formatMinutesToHours(member.totalMinutes))}</td></tr>
          <tr><td>Gaji Awal</td><td class="num">${escapeHtml(formatRupiah(member.baseSalary))}</td></tr>
          <tr><td>Potongan Absen</td><td class="num">${member.deduction > 0 ? `-${escapeHtml(formatRupiah(member.deduction))}` : 'Rp0'}</td></tr>
          <tr><td>Bonus Duty</td><td class="num">${escapeHtml(formatRupiah(member.bonus))}</td></tr>
          <tr class="total-row"><td>Total Gaji Diterima</td><td class="num">${escapeHtml(formatRupiah(member.netSalary))}</td></tr>
        </tbody>
      </table>

      <div class="foot">
        Dokumen ini diterbitkan secara digital dari sistem absensi resmi Emergency Medical Services Futuristic.
      </div>
    </div>
  </div>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute(
      'download',
      `slip-gaji-${member.memberCode.toLowerCase()}.html`,
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <section
        aria-label={`Detail absensi ${member.fullName}`}
        className="hide-when-slip-prints bg-white border border-slate-200 rounded-xl p-6 mb-8"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1.5">
              <span className="font-mono font-medium text-[#0B2239]">
                {member.memberCode}
              </span>
              {member.username && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-slate-600">
                    ({member.username})
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-medium text-[#991B1B]">
                <Stethoscope className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{member.position}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>{member.division}</span>
            </div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              {member.fullName}
            </h2>
            <p className={`text-sm mt-1.5 ${verdictTone}`}>{verdictText}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowSlipModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0B2239] hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Slip Gaji Mingguan</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup rincian anggota"
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Personal summary strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 py-5 border-b border-slate-200">
          <div>
            <p className="text-xs text-slate-500">Kehadiran</p>
            <p className="font-mono text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
              {member.attendanceRate}%
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Hadir</p>
            <p className="font-mono text-xl font-semibold text-emerald-700 tabular-nums mt-0.5">
              {member.hadirCount}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Izin</p>
            <p className="font-mono text-xl font-semibold text-blue-700 tabular-nums mt-0.5">
              {member.izinCount}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Alpa / Absen</p>
            <p className="font-mono text-xl font-semibold text-red-700 tabular-nums mt-0.5">
              {member.alpaCount}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Req Gaji</p>
            <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium">
              {member.reqGaji ? (
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Sudah</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <XCircle className="w-4 h-4" />
                  <span>Belum</span>
                </span>
              )}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Total Jam Duty</p>
            <p className="font-mono text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
              {formatMinutesToHours(member.totalMinutes)}
            </p>
          </div>
        </div>

        {/* Salary Breakdown if populated */}
        {(member.baseSalary > 0 || member.netSalary > 0) && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-b border-slate-200 bg-slate-50/70 -mx-6 px-6">
            <div>
              <p className="text-xs text-slate-500">Gaji Awal</p>
              <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums mt-0.5">
                {formatRupiah(member.baseSalary)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Potongan Absen</p>
              <p className="font-mono text-sm font-semibold text-red-700 tabular-nums mt-0.5">
                {member.deduction > 0
                  ? `-${formatRupiah(member.deduction)}`
                  : 'Rp0'}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Bonus Duty</p>
              <p className="font-mono text-sm font-semibold text-emerald-700 tabular-nums mt-0.5">
                {formatRupiah(member.bonus)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Total Gaji Diterima</p>
              <p
                className={`font-mono text-base font-bold tabular-nums mt-0.5 ${
                  member.reqGaji ? 'text-[#0B2239]' : 'text-slate-400'
                }`}
              >
                {formatRupiah(member.netSalary)}
              </p>
              {!member.reqGaji && (
                <p className="text-[11px] text-amber-700 mt-0.5">
                  Belum Req Gaji (tidak masuk total mingguan)
                </p>
              )}
            </div>
          </div>
        )}

        {/* Chronological duty history for selected member */}
        <div className="pt-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">
            Riwayat Kehadiran &amp; Duty Harian ({memberReports.length} catatan)
          </h3>
          {memberReports.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">
              Belum ada riwayat duty harian yang tercatat untuk anggota ini.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-2.5 pr-4">Tanggal</th>
                    <th className="py-2.5 pr-4">Shift &amp; Tugas Duty</th>
                    <th className="py-2.5 pr-4">Jam Masuk / Keluar</th>
                    <th className="py-2.5 pr-4 text-right">Durasi</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5">Catatan Atasan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {memberReports.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/80">
                      <td className="py-2.5 pr-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {item.date}
                      </td>
                      <td className="py-2.5 pr-4">
                        <p className="text-slate-900 font-medium">
                          {item.dutyTask}
                        </p>
                        <p className="text-xs text-slate-500">
                          {item.shiftName}
                        </p>
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {item.checkInTime} – {item.checkOutTime}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-xs text-slate-700 tabular-nums text-right whitespace-nowrap">
                        {item.durationMinutes > 0
                          ? formatMinutesToHours(item.durationMinutes)
                          : '-'}
                      </td>
                      <td className="py-2.5 pr-4">
                        <StatusIndicator status={item.status} />
                      </td>
                      <td className="py-2.5 text-xs text-slate-600 max-w-xs">
                        {item.notes || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Member Leave Requests Status */}
        {memberLeaves.length > 0 && (
          <div className="pt-5 mt-5 border-t border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900 mb-3">
              Riwayat Pengajuan Izin / Cuti Online ({memberLeaves.length})
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-2 pr-4">Tanggal</th>
                    <th className="py-2 pr-4">Jenis</th>
                    <th className="py-2 pr-4">Alasan</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2">Catatan Atasan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {memberLeaves.map((leave) => (
                    <tr key={leave.id}>
                      <td className="py-2 pr-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {leave.date}
                      </td>
                      <td className="py-2 pr-4 font-medium text-blue-700 whitespace-nowrap">
                        {leave.leaveType}
                      </td>
                      <td className="py-2 pr-4 text-slate-700">
                        {leave.reason}
                      </td>
                      <td className="py-2 pr-4 font-semibold whitespace-nowrap">
                        <span
                          className={
                            leave.status === 'Disetujui'
                              ? 'text-emerald-700'
                              : leave.status === 'Ditolak'
                                ? 'text-red-700'
                                : 'text-amber-700'
                          }
                        >
                          {leave.status}
                        </span>
                      </td>
                      <td className="py-2 text-slate-600">
                        {leave.reviewNotes ||
                          (leave.reviewedByName
                            ? `Diproses oleh ${leave.reviewedByName}`
                            : '-')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Slip Gaji Mingguan Modal */}
      {showSlipModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="slip-gaji-title"
          className="print-slip-modal fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-[1px]"
        >
          <div className="print-only-area bg-white border border-slate-200 rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden">
            {/* Official EMS Header */}
            <div className="px-6 py-5 bg-[#0B2239] text-white border-b-2 border-[#C59B43] flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <img
                  src="/assets/aistudio/logo_medis-removebg-preview_5233b44d.png"
                  alt="Logo Emergency Medical Services Futuristic"
                  className="w-12 h-12 object-contain shrink-0"
                  referrerPolicy="no-referrer"
                />
                <div>
                  <p className="text-xs font-semibold text-[#E8C56E]">
                    Emergency Medical Services Futuristic
                  </p>
                  <h3
                    id="slip-gaji-title"
                    className="font-display text-lg font-bold text-white"
                  >
                    Slip Gaji &amp; Rekap Duty Mingguan
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSlipModal(false)}
                aria-label="Tutup slip gaji"
                className="no-print p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* Identity Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pb-4 border-b border-slate-200 text-xs">
                <div>
                  <p className="text-slate-500">Nama Anggota</p>
                  <p className="font-semibold text-slate-900 text-sm mt-0.5">
                    {member.fullName}
                  </p>
                  {member.username && (
                    <p className="font-mono text-slate-500">
                      ({member.username})
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-slate-500">Kode &amp; Pangkat</p>
                  <p className="font-mono font-semibold text-[#0B2239] mt-0.5">
                    {member.memberCode}
                  </p>
                  <p className="text-slate-700">{member.position}</p>
                </div>
                <div>
                  <p className="text-slate-500">Periode &amp; Status Req Gaji</p>
                  <p className="font-medium text-slate-900 mt-0.5">
                    {periodLabel}
                  </p>
                  <p
                    className={`font-semibold ${
                      member.reqGaji ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {member.reqGaji ? 'Sudah Req Gaji' : 'Belum Req Gaji'}
                  </p>
                </div>
              </div>

              {/* Attendance Summary */}
              <div className="grid grid-cols-5 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-center">
                <div>
                  <p className="text-[11px] text-slate-500">Hadir</p>
                  <p className="font-mono text-base font-semibold text-emerald-700 tabular-nums">
                    {member.hadirCount}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Izin</p>
                  <p className="font-mono text-base font-semibold text-blue-700 tabular-nums">
                    {member.izinCount}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Alpa</p>
                  <p className="font-mono text-base font-semibold text-red-700 tabular-nums">
                    {member.alpaCount}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Kehadiran</p>
                  <p className="font-mono text-base font-semibold text-slate-900 tabular-nums">
                    {member.attendanceRate}%
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Jam Duty</p>
                  <p className="font-mono text-base font-semibold text-slate-900 tabular-nums">
                    {formatMinutesToHours(member.totalMinutes)}
                  </p>
                </div>
              </div>

              {/* Salary Breakdown */}
              <div className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-600">Gaji Awal</span>
                  <span className="font-mono font-medium text-slate-900 tabular-nums">
                    {formatRupiah(member.baseSalary)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-600">Potongan Absen</span>
                  <span className="font-mono font-medium text-red-700 tabular-nums">
                    {member.deduction > 0
                      ? `-${formatRupiah(member.deduction)}`
                      : 'Rp0'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-600">Bonus Duty</span>
                  <span className="font-mono font-medium text-emerald-700 tabular-nums">
                    {formatRupiah(member.bonus)}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2.5 border-t-2 border-[#0B2239]">
                  <span className="font-semibold text-[#0B2239]">
                    Total Gaji Diterima
                  </span>
                  <span className="font-mono text-lg font-bold text-[#0B2239] tabular-nums">
                    {formatRupiah(member.netSalary)}
                  </span>
                </div>
              </div>

              {!member.reqGaji && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                  Anggota belum mencentang Req Gaji sehingga nilai gaji ini
                  belum dihitung ke dalam Total Gaji Mingguan.
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 text-xs text-slate-500">
                <span>Diterbitkan: {todayDisplay}</span>
                <div className="no-print flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadHtmlSlip}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh Slip (.html)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Cetak / Simpan PDF</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
