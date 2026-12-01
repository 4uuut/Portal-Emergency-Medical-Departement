import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import {
  downloadDutyTemplateCsv,
  formatMinutesToHours,
  formatRupiah,
  inferPeriodLabelFromFilename,
  inferStartDateFromFilename,
  parseDutyCsv,
  rollbackDutyBatch,
  seedSampleDutyData,
  uploadDutyBatch,
} from '../services/attendanceService';
import type { DutyBatchRecord, ParsedCsvResult } from '../types/attendance';
import { StatusIndicator } from './StatusIndicator';

export interface UploadSuccessInfo {
  batchId: string;
  periodLabel: string;
  memberCount: number;
  reportCount: number;
}

interface AdminUploadDutyProps {
  onUploadSuccess?: (info: UploadSuccessInfo) => void;
}

export function AdminUploadDuty({ onUploadSuccess }: AdminUploadDutyProps) {
  const { members, reports, dutyBatches } = useFirebase();
  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState('Apsensi_SAMD_Mingguan.csv');
  const [startDateIso, setStartDateIso] = useState('2026-11-29');
  const [periodLabel, setPeriodLabel] = useState('29 Nov - 05 Des');
  const [parsedResult, setParsedResult] = useState<ParsedCsvResult>({
    format: 'standard',
    dayDates: [],
    samdMembers: [],
    rows: [],
  });
  const [isUploading, setIsUploading] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [autoSyncOnFile, setAutoSyncOnFile] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [confirmRollbackId, setConfirmRollbackId] = useState<string | null>(
    null,
  );
  const [rollingBackId, setRollingBackId] = useState<string | null>(null);
  const [batchFeedback, setBatchFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const existingMemberCodes = useMemo(
    () => new Set(members.map((m) => m.memberCode)),
    [members],
  );

  const existingReportIds = useMemo(
    () => new Set(reports.map((r) => r.id)),
    [reports],
  );

  const validRows = useMemo(
    () => parsedResult.rows.filter((r) => r.errors.length === 0),
    [parsedResult.rows],
  );
  const invalidRows = useMemo(
    () => parsedResult.rows.filter((r) => r.errors.length > 0),
    [parsedResult.rows],
  );

  const reparse = (text: string, nextStartDate: string) => {
    if (!text.trim()) {
      setParsedResult({
        format: 'standard',
        dayDates: [],
        samdMembers: [],
        rows: [],
      });
      return;
    }
    setParsedResult(parseDutyCsv(text, nextStartDate));
  };

  const performSyncUpload = async (params: {
    parsed: ParsedCsvResult;
    targetFileName: string;
    targetPeriodLabel: string;
    isAuto: boolean;
  }) => {
    const valid = params.parsed.rows.filter((r) => r.errors.length === 0);
    if (valid.length === 0 && params.parsed.samdMembers.length === 0) {
      if (params.isAuto) {
        setFeedback({
          type: 'error',
          message:
            'File CSV tidak memiliki baris data yang valid untuk disinkronkan.',
        });
      }
      return;
    }

    setIsUploading(true);
    setFeedback(null);
    try {
      const result = await uploadDutyBatch({
        rows: valid,
        samdMembers: params.parsed.samdMembers,
        fileName: params.targetFileName,
        periodLabel: params.targetPeriodLabel,
        existingMemberCodes,
        existingReportIds,
      });
      setFeedback({
        type: 'success',
        message:
          params.parsed.format === 'samd_matrix'
            ? `${params.isAuto ? 'Auto-Sync CSV berhasil! ' : ''}${params.parsed.samdMembers.length} anggota dan ${valid.length} catatan kehadiran langsung disinkronkan secara real-time.`
            : `${params.isAuto ? 'Auto-Sync CSV berhasil! ' : ''}${valid.length} catatan duty berhasil diunggah dan disinkronkan secara real-time.`,
      });
      setRawText('');
      setParsedResult({
        format: 'standard',
        dayDates: [],
        samdMembers: [],
        rows: [],
      });
      onUploadSuccess?.(result);
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal menyinkronkan laporan duty.',
      });
    } finally {
      setIsUploading(false);
    }
  };

  const processCsvFile = async (file: File) => {
    setFeedback(null);
    setFileName(file.name);
    const inferredDate = inferStartDateFromFilename(file.name);
    const inferredPeriod = inferPeriodLabelFromFilename(file.name);
    setStartDateIso(inferredDate);
    setPeriodLabel(inferredPeriod);
    const text = await file.text();
    setRawText(text);
    const parsed = parseDutyCsv(text, inferredDate);
    setParsedResult(parsed);

    if (autoSyncOnFile && !isUploading) {
      await performSyncUpload({
        parsed,
        targetFileName: file.name,
        targetPeriodLabel: inferredPeriod,
        isAuto: true,
      });
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processCsvFile(file);
  };

  const handleDrop = async (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    await processCsvFile(file);
  };

  const handleParseText = (text: string) => {
    setRawText(text);
    setFeedback(null);
    reparse(text, startDateIso);
  };

  const handlePasteText = async (
    e: React.ClipboardEvent<HTMLTextAreaElement>,
  ) => {
    const pasted = e.clipboardData.getData('text');
    if (!pasted.trim()) return;
    if (!autoSyncOnFile || isUploading) return;

    const parsed = parseDutyCsv(pasted, startDateIso);
    const validCount = parsed.rows.filter((r) => r.errors.length === 0).length;
    if (validCount > 0 || parsed.samdMembers.length > 0) {
      e.preventDefault();
      setRawText(pasted);
      setParsedResult(parsed);
      await performSyncUpload({
        parsed,
        targetFileName: fileName,
        targetPeriodLabel: periodLabel,
        isAuto: true,
      });
    }
  };

  const handleStartDateChange = (nextDate: string) => {
    setStartDateIso(nextDate);
    if (rawText.trim()) {
      reparse(rawText, nextDate);
    }
  };

  const handleUploadSubmit = async () => {
    await performSyncUpload({
      parsed: parsedResult,
      targetFileName: fileName,
      targetPeriodLabel: periodLabel,
      isAuto: false,
    });
  };

  const handleSeedDemo = async () => {
    setIsSeeding(true);
    setFeedback(null);
    try {
      const result = await seedSampleDutyData(
        existingMemberCodes,
        existingReportIds,
      );
      setFeedback({
        type: 'success',
        message:
          'Data contoh absensi Emergency Medical Services Futuristic berhasil dimuat ke database real-time.',
      });
      onUploadSuccess?.(result);
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Gagal memuat data contoh.',
      });
    } finally {
      setIsSeeding(false);
    }
  };

  const handleRollbackBatch = async (batch: DutyBatchRecord) => {
    setBatchFeedback(null);
    setRollingBackId(batch.id);
    try {
      const res = await rollbackDutyBatch({
        batch,
        reports,
        members,
      });
      setConfirmRollbackId(null);
      setBatchFeedback({
        type: 'success',
        message: `Batch "${batch.periodLabel}" berhasil di-rollback (${res.deletedReports} catatan kehadiran dihapus). Tampilan otomatis menyesuaikan batch sebelumnya.`,
      });
    } catch (error) {
      setBatchFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal melakukan rollback batch CSV.',
      });
    } finally {
      setRollingBackId(null);
    }
  };

  const hasPreview =
    parsedResult.samdMembers.length > 0 || parsedResult.rows.length > 0;

  return (
    <div className="space-y-8">
      {/* Upload Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#0B2239]">
              Upload Laporan Absensi & Duty SAMD (CSV)
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              Mendukung langsung file ekspor Google Sheets SAMD (
              <span className="font-mono text-xs">
                NO, NAMA, REQ GAJI, PANGKAT, TANGGAL, TOTAL, SALARY
              </span>
              ) dengan ikon <span className="font-mono">✅ 📝 ❌</span> maupun
              CSV datar.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={downloadDutyTemplateCsv}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>Unduh Template SAMD</span>
            </button>
            <button
              type="button"
              disabled={isSeeding}
              onClick={handleSeedDemo}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#991B1B] bg-red-50 hover:bg-red-100 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4" />
              <span>{isSeeding ? 'Memuat...' : 'Muat Data Contoh'}</span>
            </button>
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className={`mt-5 p-4 rounded-lg border text-sm flex items-start gap-2.5 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{feedback.message}</span>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
          <label className="inline-flex items-center gap-2.5 text-xs sm:text-sm font-medium text-[#0B2239] cursor-pointer">
            <input
              type="checkbox"
              checked={autoSyncOnFile}
              onChange={(e) => setAutoSyncOnFile(e.target.checked)}
              className="w-4 h-4 accent-[#B91C1C]"
            />
            <span>
              Auto-Sync Otomatis Saat Pilih, Drop, atau Tempel CSV
            </span>
          </label>
          <span className="text-xs text-slate-500">
            {isUploading
              ? 'Sedang menyinkronkan otomatis ke Firestore...'
              : autoSyncOnFile
                ? 'Aktif — CSV langsung tersinkron & mereset tampilan terbaru'
                : 'Manual — Pratinjau dulu sebelum menekan tombol unggah'}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-5">
          {/* File Dropzone & Metadata */}
          <div className="space-y-4">
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`block border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
                isDragging
                  ? 'border-[#B91C1C] bg-red-50/70'
                  : 'border-slate-300 hover:border-[#B91C1C] bg-slate-50/60'
              }`}
            >
              <FileSpreadsheet className="w-8 h-8 text-[#0B2239]/60 mx-auto mb-2.5" />
              <span className="block text-sm font-medium text-slate-900">
                {isUploading
                  ? 'Menyinkronkan CSV secara otomatis...'
                  : 'Pilih atau Tarik & Lepas File CSV SAMD di sini'}
              </span>
              <span className="block text-xs text-slate-500 mt-1">
                {autoSyncOnFile
                  ? 'Langsung membaca & menyinkronkan otomatis ke seluruh dashboard dan portal anggota'
                  : 'Otomatis membaca kolom NO, NAMA, REQ GAJI, PANGKAT, 7 Tanggal Duty, Total, & Salary'}
              </span>
              <input
                type="file"
                accept=".csv,.tsv,.txt"
                disabled={isUploading}
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Nama File
                </label>
                <input
                  type="text"
                  value={fileName}
                  maxLength={120}
                  onChange={(e) => setFileName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Tanggal Mulai Sheet
                </label>
                <input
                  type="date"
                  value={startDateIso}
                  onChange={(e) => handleStartDateChange(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Label Periode
                </label>
                <input
                  type="text"
                  value={periodLabel}
                  maxLength={80}
                  onChange={(e) => setPeriodLabel(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
                />
              </div>
            </div>
          </div>

          {/* Paste CSV text */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Atau Tempel Isi File CSV SAMD Langsung
            </label>
            <textarea
              rows={7}
              value={rawText}
              disabled={isUploading}
              onPaste={handlePasteText}
              onChange={(e) => handleParseText(e.target.value)}
              placeholder={`NO,NAMA,REQ GAJI,PANGKAT,TANGGAL,,,,,,,TOTAL,,,SALARY,,,,\n,,,,29,30,1,2,3,4,5,DUTY,CUTI,ABSEN,GAJI AWAL,POTONGAN,BONUS,TOTAL\n1,Charles Carrington ( bane.89 ),✅,🩺〢Wakil Kepala Rumah Sakit,✅,✅,,,,,,0,0,0,"Rp.10,000,000",Rp.0,Rp.0,"Rp.10,000,000"`}
              className="w-full px-3.5 py-2.5 font-mono text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-[#0B2239] disabled:opacity-60"
            />
          </div>
        </div>

        {/* Preview Section */}
        {hasPreview && (
          <div className="mt-6 pt-6 border-t border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
              <div>
                <h3 className="text-sm font-semibold text-[#0B2239]">
                  {parsedResult.format === 'samd_matrix'
                    ? `Pratinjau Format SAMD (${parsedResult.samdMembers.length} anggota · ${validRows.length} absensi harian)`
                    : `Pratinjau Data (${parsedResult.rows.length} baris)`}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {parsedResult.format === 'samd_matrix'
                    ? (() => {
                        const reqChecked = parsedResult.samdMembers.filter(
                          (m) => m.reqGaji,
                        );
                        const reqTotalSalary = reqChecked.reduce(
                          (sum, m) => sum + m.netSalary,
                          0,
                        );
                        return `Rentang: ${parsedResult.dayDates.map((d) => `${d.dayLabel} (${d.date})`).join(' · ')} · Req Gaji tercentang: ${reqChecked.length}/${parsedResult.samdMembers.length} · Total Gaji: ${formatRupiah(reqTotalSalary)}`;
                      })()
                    : `${validRows.length} baris valid · ${invalidRows.length} baris memiliki catatan error`}
                </p>
              </div>
              <button
                type="button"
                disabled={
                  isUploading ||
                  (validRows.length === 0 &&
                    parsedResult.samdMembers.length === 0)
                }
                onClick={handleUploadSubmit}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors disabled:opacity-50"
              >
                <Upload className="w-4 h-4" />
                <span>
                  {isUploading
                    ? 'Mengunggah ke Firestore...'
                    : parsedResult.format === 'samd_matrix'
                      ? `Unggah ${parsedResult.samdMembers.length} Anggota & ${validRows.length} Absensi`
                      : `Unggah ${validRows.length} Data Valid`}
                </span>
              </button>
            </div>

            {parsedResult.format === 'samd_matrix' ? (
              <div className="overflow-x-auto border border-slate-200 rounded-lg max-h-96">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="py-2.5 pl-4 pr-3">NO</th>
                      <th className="py-2.5 pr-3">Nama & Username</th>
                      <th className="py-2.5 pr-3">Req Gaji</th>
                      <th className="py-2.5 pr-3">Pangkat</th>
                      {parsedResult.dayDates.map((d) => (
                        <th
                          key={d.date}
                          className="py-2.5 px-2 text-center font-mono"
                          title={d.date}
                        >
                          {d.dayLabel}
                        </th>
                      ))}
                      <th className="py-2.5 pr-4 text-right">Total Gaji</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {parsedResult.samdMembers.map((m) => (
                      <tr key={m.memberCode} className="hover:bg-slate-50">
                        <td className="py-2 pl-4 pr-3 font-mono text-slate-500 tabular-nums">
                          {m.no}
                        </td>
                        <td className="py-2 pr-3">
                          <span className="font-medium text-slate-900">
                            {m.fullName}
                          </span>
                          {m.username && (
                            <span className="text-slate-500 font-mono ml-1.5">
                              ({m.username})
                            </span>
                          )}
                        </td>
                        <td className="py-2 pr-3 whitespace-nowrap">
                          {m.reqGaji ? (
                            <span className="text-emerald-700 font-medium">
                              Sudah
                            </span>
                          ) : (
                            <span className="text-slate-400">Belum</span>
                          )}
                        </td>
                        <td className="py-2 pr-3 text-slate-700 whitespace-nowrap">
                          {m.position}
                        </td>
                        {m.dailyStatuses.map((ds) => (
                          <td
                            key={ds.date}
                            className="py-2 px-2 text-center whitespace-nowrap"
                          >
                            {ds.status === 'Hadir' ? (
                              <span className="text-emerald-700 font-semibold">
                                Hadir
                              </span>
                            ) : ds.status === 'Izin' ? (
                              <span className="text-blue-700 font-semibold">
                                Izin
                              </span>
                            ) : ds.status === 'Alpa' ? (
                              <span className="text-red-700 font-semibold">
                                Alpa
                              </span>
                            ) : (
                              <span className="text-slate-300">-</span>
                            )}
                          </td>
                        ))}
                        <td className="py-2 pr-4 font-mono text-slate-900 tabular-nums text-right whitespace-nowrap">
                          {formatRupiah(m.netSalary)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-lg max-h-80">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="py-2.5 pl-4 pr-3">#</th>
                      <th className="py-2.5 pr-3">Kode</th>
                      <th className="py-2.5 pr-3">Nama</th>
                      <th className="py-2.5 pr-3">Tanggal</th>
                      <th className="py-2.5 pr-3">Tugas Duty</th>
                      <th className="py-2.5 pr-3">Jam</th>
                      <th className="py-2.5 pr-3">Status</th>
                      <th className="py-2.5 pr-4">Validasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {parsedResult.rows.map((row) => (
                      <tr
                        key={row.rowIndex}
                        className={
                          row.errors.length > 0 ? 'bg-red-50/70' : 'bg-white'
                        }
                      >
                        <td className="py-2 pl-4 pr-3 font-mono text-slate-500 tabular-nums">
                          {row.rowIndex}
                        </td>
                        <td className="py-2 pr-3 font-mono text-slate-800">
                          {row.memberCode || '-'}
                        </td>
                        <td className="py-2 pr-3 font-medium text-slate-900">
                          {row.memberName || '-'}
                        </td>
                        <td className="py-2 pr-3 font-mono text-slate-700 tabular-nums">
                          {row.date || '-'}
                        </td>
                        <td className="py-2 pr-3 text-slate-700">
                          {row.dutyTask}
                        </td>
                        <td className="py-2 pr-3 font-mono text-slate-600 tabular-nums">
                          {row.checkInTime}–{row.checkOutTime} (
                          {formatMinutesToHours(row.durationMinutes)})
                        </td>
                        <td className="py-2 pr-3">
                          <StatusIndicator status={row.status} />
                        </td>
                        <td className="py-2 pr-4">
                          {row.errors.length === 0 ? (
                            <span className="text-emerald-700 font-medium">
                              Siap unggah
                            </span>
                          ) : (
                            <span className="text-red-700 font-medium">
                              {row.errors.join('; ')}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Batch Audit History */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-[#0B2239]">
              Riwayat Unggahan Laporan Duty
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Jejak batch laporan yang telah diunggah oleh atasan. Gunakan tombol
              Rollback untuk membatalkan batch jika salah upload CSV.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {dutyBatches.length} batch
          </span>
        </div>

        {batchFeedback && (
          <div
            role="status"
            className={`mx-6 mt-4 p-3.5 rounded-lg border text-xs sm:text-sm flex items-center justify-between gap-3 ${
              batchFeedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <span>{batchFeedback.message}</span>
            <button
              type="button"
              onClick={() => setBatchFeedback(null)}
              className="text-xs font-medium hover:underline cursor-pointer shrink-0"
            >
              Tutup
            </button>
          </div>
        )}

        {dutyBatches.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Belum ada riwayat batch upload laporan duty.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/60 text-xs font-medium text-slate-500">
                  <th className="py-3 pl-6 pr-4">Nama File / Sumber</th>
                  <th className="py-3 pr-4">Periode</th>
                  <th className="py-3 pr-4 text-right">Jumlah Data</th>
                  <th className="py-3 pr-4">Diunggah Oleh</th>
                  <th className="py-3 pr-6 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {dutyBatches.map((batch) => {
                  const isBusy = rollingBackId === batch.id;
                  return (
                    <tr key={batch.id} className="hover:bg-slate-50">
                      <td className="py-3 pl-6 pr-4 font-medium text-slate-900">
                        {batch.fileName}
                      </td>
                      <td className="py-3 pr-4 text-slate-600">
                        {batch.periodLabel}
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-slate-800 tabular-nums text-right">
                        {batch.recordCount} baris
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-600">
                        {batch.uploadedByName}
                      </td>
                      <td className="py-3 pr-6 text-right whitespace-nowrap">
                        {confirmRollbackId === batch.id ? (
                          <span className="inline-flex items-center justify-end gap-1.5 text-xs">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleRollbackBatch(batch)}
                              className="px-2.5 py-1 font-medium text-white bg-red-600 hover:bg-red-700 rounded-md transition-colors cursor-pointer disabled:opacity-60"
                            >
                              {isBusy ? 'Menghapus...' : 'Ya, Rollback'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmRollbackId(null)}
                              className="px-2.5 py-1 font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                            >
                              Batal
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRollbackId(batch.id)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-md transition-colors cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Rollback</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
