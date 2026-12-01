import React, { useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import {
  deleteSupervisorAccount,
  generateRandomAccessCode,
  seedInitialSupervisors,
  upsertSupervisorAccount,
} from '../services/supervisorService';
import {
  SUPERVISOR_RANKS,
  type SupervisorAccountRecord,
  type SupervisorRank,
} from '../types/attendance';
import { RankIndicator } from './RankBadge';

export function AdminSupervisors() {
  const { supervisorAccounts, isSuperAdmin, adminProfile, user } = useFirebase();

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [rank, setRank] = useState<SupervisorRank>('Kepala Ruangan');
  const [linkedEmail, setLinkedEmail] = useState('');
  const [accessCode, setAccessCode] = useState('');

  // Centered Edit Modal state
  const [editingAccount, setEditingAccount] =
    useState<SupervisorAccountRecord | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editRank, setEditRank] = useState<SupervisorRank>('Kepala Ruangan');
  const [editLinkedEmail, setEditLinkedEmail] = useState('');
  const [editAccessCode, setEditAccessCode] = useState('');
  const [editIsActive, setEditIsActive] = useState(true);
  const [editError, setEditError] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  const [emailDrafts, setEmailDrafts] = useState<Record<string, string>>({});
  const [revealedCodes, setRevealedCodes] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isSyncingRoster, setIsSyncingRoster] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setIsSaving(true);

    try {
      const result = await upsertSupervisorAccount({
        existing: null,
        fullName,
        username,
        rank,
        linkedEmail,
        accessCode,
        isActive: true,
      });
      setFeedback({
        type: 'success',
        message: `Akun atasan ${fullName} (${username}) berhasil dibuat. Kode Akses: ${result.accessCode}`,
      });
      setFullName('');
      setUsername('');
      setRank('Kepala Ruangan');
      setLinkedEmail('');
      setAccessCode('');
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Gagal menyimpan akun atasan.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleStartEdit = (account: SupervisorAccountRecord) => {
    setConfirmDeleteId(null);
    setFeedback(null);
    setEditError(null);
    setEditingAccount(account);
    setEditFullName(account.fullName);
    setEditRank(account.rank);
    setEditLinkedEmail(account.linkedEmail);
    setEditAccessCode(account.accessCode ?? '');
    setEditIsActive(account.isActive);
  };

  const handleSaveEditModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount) return;
    setEditError(null);
    setFeedback(null);
    setIsUpdating(true);

    try {
      const result = await upsertSupervisorAccount({
        existing: editingAccount,
        fullName: editFullName,
        username: editingAccount.username,
        rank: editRank,
        linkedEmail: editLinkedEmail,
        accessCode: editAccessCode,
        isActive: editIsActive,
      });
      setFeedback({
        type: 'success',
        message: `Akun atasan ${editFullName} (${editingAccount.username}) berhasil diperbarui. Kode Akses: ${result.accessCode}`,
      });
      setEditingAccount(null);
    } catch (error) {
      setEditError(
        error instanceof Error
          ? error.message
          : 'Gagal menyimpan perubahan akun atasan.',
      );
    } finally {
      setIsUpdating(false);
    }
  };

  const handleQuickSaveEmail = async (account: SupervisorAccountRecord) => {
    const draft =
      emailDrafts[account.accountId] !== undefined
        ? emailDrafts[account.accountId]
        : account.linkedEmail;
    setFeedback(null);
    setBusyId(account.accountId);
    try {
      await upsertSupervisorAccount({
        existing: account,
        fullName: account.fullName,
        username: account.username,
        rank: account.rank,
        linkedEmail: draft,
        accessCode: account.accessCode,
        isActive: account.isActive,
      });
      setFeedback({
        type: 'success',
        message: draft.trim()
          ? `Email Google (${draft.trim().toLowerCase()}) berhasil ditautkan ke akun ${account.fullName} (${account.username}).`
          : `Tautan email pada akun ${account.fullName} telah dihapus.`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Gagal menautkan email.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRegenerateCode = async (account: SupervisorAccountRecord) => {
    const nextCode = generateRandomAccessCode();
    setFeedback(null);
    setBusyId(account.accountId);
    try {
      await upsertSupervisorAccount({
        existing: account,
        fullName: account.fullName,
        username: account.username,
        rank: account.rank,
        linkedEmail: account.linkedEmail,
        accessCode: nextCode,
        isActive: account.isActive,
      });
      setRevealedCodes((prev) => ({ ...prev, [account.accountId]: true }));
      setFeedback({
        type: 'success',
        message: `Kode akses baru untuk ${account.fullName} (${account.username}): ${nextCode}`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Gagal membuat kode akses baru.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyCredentials = async (account: SupervisorAccountRecord) => {
    if (!account.accessCode) return;
    const text = `Username: ${account.username} | Kode Akses: ${account.accessCode}`;
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied && typeof document !== 'undefined') {
      try {
        const area = document.createElement('textarea');
        area.value = text;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        copied = document.execCommand('copy');
        document.body.removeChild(area);
      } catch {
        copied = false;
      }
    }

    setRevealedCodes((prev) => ({ ...prev, [account.accountId]: true }));
    if (copied) {
      setCopiedId(account.accountId);
      setTimeout(() => {
        setCopiedId((cur) => (cur === account.accountId ? null : cur));
      }, 2000);
      setFeedback({
        type: 'success',
        message: `Kredensial ${account.fullName} disalin ke clipboard (${text}).`,
      });
    } else {
      setFeedback({
        type: 'success',
        message: `Kredensial ${account.fullName}: ${text}`,
      });
    }
  };

  const handleToggleActive = async (account: SupervisorAccountRecord) => {
    setFeedback(null);
    setBusyId(account.accountId);
    try {
      await upsertSupervisorAccount({
        existing: account,
        fullName: account.fullName,
        username: account.username,
        rank: account.rank,
        linkedEmail: account.linkedEmail,
        accessCode: account.accessCode,
        isActive: !account.isActive,
      });
      setFeedback({
        type: 'success',
        message: `Status akun ${account.fullName} (${account.username}) diubah menjadi ${!account.isActive ? 'Aktif' : 'Nonaktif'}.`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Gagal mengubah status akun.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (account: SupervisorAccountRecord) => {
    setFeedback(null);
    setBusyId(account.accountId);
    try {
      await deleteSupervisorAccount(account);
      setConfirmDeleteId(null);
      setFeedback({
        type: 'success',
        message: `Akun atasan ${account.fullName} (${account.username}) telah dihapus.`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal menghapus akun atasan.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleSyncRoster = async () => {
    setIsSyncingRoster(true);
    setFeedback(null);
    try {
      const { added, updatedCodes } =
        await seedInitialSupervisors(supervisorAccounts);
      const parts: string[] = [];
      if (added > 0) parts.push(`${added} akun atasan baru ditambahkan`);
      if (updatedCodes > 0)
        parts.push(`${updatedCodes} akun dilengkapi kode akses`);

      setFeedback({
        type: 'success',
        message:
          parts.length > 0
            ? `${parts.join(' dan ')}.`
            : 'Seluruh 8 akun atasan roster dan kode aksesnya sudah aktif.',
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Gagal menyinkronkan roster.',
      });
    } finally {
      setIsSyncingRoster(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Supervisor Profile Summary & Ranks Legend */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Struktur &amp; Akun Atasan Rumah Sakit
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              Kelola akun atasan berdasarkan pangkat. Tautkan email Google pada
              setiap akun atau bagikan{' '}
              <span className="font-medium text-slate-900">
                Username &amp; Kode Akses
              </span>{' '}
              agar atasan terkait bisa mengaktifkan akunnya saat Login Atasan.
            </p>
          </div>
          {isSuperAdmin && (
            <button
              type="button"
              disabled={isSyncingRoster}
              onClick={handleSyncRoster}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>
                {isSyncingRoster
                  ? 'Menyinkronkan...'
                  : 'Sinkronkan 8 Akun Roster'}
              </span>
            </button>
          )}
        </div>

        {/* Active Session Banner */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 text-sm">
          <div className="flex flex-wrap items-center gap-2.5">
            <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span className="font-medium text-slate-900">
              {adminProfile?.displayName ?? user?.displayName ?? 'Atasan'}
            </span>
            {adminProfile?.username && (
              <span className="font-mono text-xs text-slate-500">
                ({adminProfile.username})
              </span>
            )}
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <RankIndicator
              rank={adminProfile?.rank ?? 'Kepala Rumah Sakit'}
            />
          </div>
          <span className="font-mono text-xs text-slate-500">
            {user?.email}
          </span>
        </div>

        {/* Rank Tiers Overview */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-slate-100">
          <div className="p-3 bg-slate-50/70 border border-slate-200 rounded-lg">
            <RankIndicator rank="Kepala Rumah Sakit" />
            <p className="text-xs text-slate-500 mt-1">
              Otoritas tertinggi &amp; pengelola akun atasan
            </p>
          </div>
          <div className="p-3 bg-slate-50/70 border border-slate-200 rounded-lg">
            <RankIndicator rank="Wakil Kepala Rumah Sakit" />
            <p className="text-xs text-slate-500 mt-1">
              Wakil pimpinan, upload duty &amp; rekap penuh
            </p>
          </div>
          <div className="p-3 bg-slate-50/70 border border-slate-200 rounded-lg">
            <RankIndicator rank="Konsultan Medis Utama" />
            <p className="text-xs text-slate-500 mt-1">
              Pengawasan medis, duty &amp; evaluasi tim
            </p>
          </div>
          <div className="p-3 bg-slate-50/70 border border-slate-200 rounded-lg">
            <RankIndicator rank="Kepala Ruangan" />
            <p className="text-xs text-slate-500 mt-1">
              Pengelolaan absensi &amp; laporan unit ruangan
            </p>
          </div>
        </div>
      </section>

      {feedback && (
        <div
          role="status"
          className={`p-4 rounded-lg border text-sm flex items-center justify-between gap-3 ${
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

      {/* Create New Supervisor Form */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Tambah Akun Atasan Baru
          </h3>
        </div>

        <form
          onSubmit={handleCreateSubmit}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 items-end"
        >
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Nama Lengkap
            </label>
            <input
              type="text"
              required
              maxLength={100}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Mis. Charles Carrington"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Username
            </label>
            <input
              type="text"
              required
              maxLength={64}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Mis. bane.89"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Pangkat
            </label>
            <select
              value={rank}
              onChange={(e) => setRank(e.target.value as SupervisorRank)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
            >
              {SUPERVISOR_RANKS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Email Google (Opsional)
            </label>
            <input
              type="email"
              maxLength={160}
              value={linkedEmail}
              onChange={(e) => setLinkedEmail(e.target.value)}
              placeholder="nama@gmail.com"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Kode Akses Aktivasi
            </label>
            <input
              type="text"
              maxLength={32}
              value={accessCode}
              onChange={(e) => setAccessCode(e.target.value)}
              placeholder="Otomatis jika kosong"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>
          <div>
            <button
              type="submit"
              disabled={isSaving}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>{isSaving ? 'Menyimpan...' : 'Buat Akun'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Supervisor Roster Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Daftar Akun Atasan Terdaftar
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Klik ikon pensil untuk mengubah akun, ikon kunci untuk membuat
              kode akses baru, atau ikon tempat sampah untuk menghapus.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {supervisorAccounts.length} akun
          </span>
        </div>

        {supervisorAccounts.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Belum ada akun atasan terdaftar. Klik &ldquo;Sinkronkan 8 Akun
            Roster&rdquo; di atas untuk memuat daftar atasan rumah sakit.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/60 text-xs font-medium text-slate-500">
                  <th className="py-3 pl-6 pr-3">No</th>
                  <th className="py-3 pr-4">Nama &amp; Username</th>
                  <th className="py-3 pr-4">Pangkat</th>
                  <th className="py-3 pr-4">Kode Akses</th>
                  <th className="py-3 pr-4">Tautan Email Login (Google)</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 pr-6 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {supervisorAccounts.map((acc, index) => {
                  const draftEmail =
                    emailDrafts[acc.accountId] !== undefined
                      ? emailDrafts[acc.accountId]
                      : acc.linkedEmail;
                  const emailChanged =
                    draftEmail.trim().toLowerCase() !==
                    acc.linkedEmail.trim().toLowerCase();
                  const isRevealed = Boolean(revealedCodes[acc.accountId]);
                  const isRowBusy = busyId === acc.accountId;

                  return (
                    <tr key={acc.accountId} className="hover:bg-slate-50">
                      <td className="py-3 pl-6 pr-3 font-mono text-xs text-slate-500 tabular-nums">
                        {index + 1}
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-slate-900">
                          {acc.fullName}
                        </p>
                        <p className="font-mono text-xs text-slate-500">
                          ( {acc.username} )
                        </p>
                      </td>
                      <td className="py-3 pr-4">
                        <RankIndicator rank={acc.rank} />
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        {acc.accessCode ? (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="font-mono text-xs text-slate-700 bg-slate-100 px-2 py-1 rounded">
                              {isRevealed ? acc.accessCode : '••••••••'}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedCodes((prev) => ({
                                  ...prev,
                                  [acc.accountId]: !isRevealed,
                                }))
                              }
                              title={
                                isRevealed
                                  ? 'Sembunyikan kode akses'
                                  : 'Tampilkan kode akses'
                              }
                              aria-label={
                                isRevealed
                                  ? 'Sembunyikan kode akses'
                                  : 'Tampilkan kode akses'
                              }
                              className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded cursor-pointer"
                            >
                              {isRevealed ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopyCredentials(acc)}
                              title={`Salin kredensial ${acc.username}`}
                              aria-label={`Salin kredensial ${acc.username}`}
                              className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                            >
                              {copiedId === acc.accountId ? (
                                <Check className="w-3.5 h-3.5 text-emerald-700" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={isRowBusy}
                              onClick={() => handleRegenerateCode(acc)}
                              aria-label={`Buat ulang kode akses ${acc.username}`}
                              title="Buat Kode Akses Baru"
                              className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded cursor-pointer disabled:opacity-50"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isRowBusy}
                            onClick={() => handleRegenerateCode(acc)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline cursor-pointer disabled:opacity-50"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>Buat Kode</span>
                          </button>
                        )}
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-2 min-w-[230px]">
                          <input
                            type="email"
                            value={draftEmail}
                            onChange={(e) =>
                              setEmailDrafts((prev) => ({
                                ...prev,
                                [acc.accountId]: e.target.value,
                              }))
                            }
                            placeholder="Belum ditautkan (isi email Gmail)"
                            className="flex-1 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-blue-700"
                          />
                          {emailChanged && (
                            <button
                              type="button"
                              disabled={isRowBusy}
                              onClick={() => handleQuickSaveEmail(acc)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap cursor-pointer disabled:opacity-60"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>{isRowBusy ? '...' : 'Simpan'}</span>
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        <button
                          type="button"
                          disabled={isRowBusy}
                          onClick={() => handleToggleActive(acc)}
                          title="Klik untuk mengaktifkan/nonaktifkan akun"
                          className={`text-xs font-medium hover:underline cursor-pointer disabled:opacity-50 ${
                            acc.isActive ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {acc.isActive ? 'Aktif' : 'Nonaktif'}
                        </button>
                      </td>
                      <td className="py-3 pr-6 text-right whitespace-nowrap">
                        {confirmDeleteId === acc.accountId ? (
                          <span className="inline-flex items-center justify-end gap-1.5 text-xs">
                            <button
                              type="button"
                              disabled={isRowBusy}
                              onClick={() => handleDelete(acc)}
                              className="px-2.5 py-1 font-medium text-white bg-red-600 hover:bg-red-700 rounded-md transition-colors cursor-pointer disabled:opacity-60"
                            >
                              {isRowBusy ? 'Menghapus...' : 'Ya, Hapus'}
                            </button>
                            <button
                              type="button"
                              disabled={isRowBusy}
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
                              disabled={isRowBusy}
                              onClick={() => handleStartEdit(acc)}
                              title={`Ubah ${acc.fullName}`}
                              aria-label={`Ubah ${acc.fullName}`}
                              className="p-2 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors cursor-pointer active:scale-95 disabled:opacity-50"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={isRowBusy}
                              onClick={() => setConfirmDeleteId(acc.accountId)}
                              title={`Hapus ${acc.fullName}`}
                              aria-label={`Hapus ${acc.fullName}`}
                              className="p-2 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer active:scale-95 disabled:opacity-50"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </span>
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

      {/* Edit Supervisor Modal */}
      {editingAccount && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-supervisor-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[1px]"
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg shadow-xl overflow-hidden">
            <div className="px-6 py-4 bg-[#0B2239] text-white flex items-center justify-between gap-4 border-b-2 border-[#C59B43]">
              <div>
                <p className="text-xs font-medium text-[#E8C56E]">
                  Ubah Akun Atasan
                </p>
                <h3
                  id="edit-supervisor-modal-title"
                  className="font-display text-base font-semibold"
                >
                  {editingAccount.fullName} ({editingAccount.username})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingAccount(null)}
                aria-label="Tutup dialog ubah akun atasan"
                className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditModal} className="p-6 space-y-4">
              {editError && (
                <div
                  role="alert"
                  className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg"
                >
                  {editError}
                </div>
              )}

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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Username (Tetap)
                  </label>
                  <input
                    type="text"
                    disabled
                    value={editingAccount.username}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-100 border border-slate-200 rounded-lg text-slate-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Pangkat
                  </label>
                  <select
                    value={editRank}
                    onChange={(e) =>
                      setEditRank(e.target.value as SupervisorRank)
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
                  >
                    {SUPERVISOR_RANKS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tautan Email Google (Opsional)
                </label>
                <input
                  type="email"
                  maxLength={160}
                  value={editLinkedEmail}
                  onChange={(e) => setEditLinkedEmail(e.target.value)}
                  placeholder="nama@gmail.com"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kode Akses Aktivasi
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={32}
                    value={editAccessCode}
                    onChange={(e) => setEditAccessCode(e.target.value)}
                    placeholder="Kosongkan untuk dibuat otomatis"
                    className="flex-1 px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2239]"
                  />
                  <button
                    type="button"
                    onClick={() => setEditAccessCode(generateRandomAccessCode())}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0B2239] bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Acak</span>
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={editIsActive}
                  onChange={(e) => setEditIsActive(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-[#B91C1C] focus:ring-[#B91C1C]"
                />
                <span>Akun atasan aktif (diizinkan masuk Dashboard Admin)</span>
              </label>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingAccount(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isUpdating}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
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
