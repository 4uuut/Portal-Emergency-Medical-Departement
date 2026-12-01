import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  BLUEPRINT_LIMITS,
  INITIAL_SUPERVISOR_ROSTER,
  type SupervisorAccountRecord,
  type SupervisorRank,
} from '../types/attendance';
import { recordActivityLog } from './activityLogService';

export function sanitizeAccountId(username: string): string {
  const cleaned = username
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned.slice(0, BLUEPRINT_LIMITS.accountIdMax);
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase().slice(0, BLUEPRINT_LIMITS.emailMax);
}

export function generateRandomAccessCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const suffix = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
  return `EMS-${suffix}`;
}

export async function computeClaimHash(
  username: string,
  accessCode: string,
): Promise<string> {
  const normalizedInput = `${username.trim().toLowerCase()}:${accessCode.trim()}`;
  const encoded = new TextEncoder().encode(normalizedInput);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function seedInitialSupervisors(
  existingAccounts: SupervisorAccountRecord[],
): Promise<{ added: number; updatedCodes: number }> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Autentikasi atasan diperlukan.');
  }

  const existingById = new Map(existingAccounts.map((acc) => [acc.accountId, acc]));
  const batch = writeBatch(db);
  let added = 0;
  let updatedCodes = 0;

  for (const item of INITIAL_SUPERVISOR_ROSTER) {
    const accountId = sanitizeAccountId(item.username);
    const existing = existingById.get(accountId);

    if (!existing) {
      const accessCode = generateRandomAccessCode();
      const claimHash = await computeClaimHash(item.username, accessCode);

      batch.set(doc(db, 'supervisorAccounts', accountId), {
        accountId,
        fullName: item.fullName.slice(0, BLUEPRINT_LIMITS.fullNameMax),
        username: item.username.slice(0, BLUEPRINT_LIMITS.usernameMax),
        rank: item.rank,
        linkedEmail: '',
        accessCode,
        isActive: true,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'supervisorClaims', claimHash), {
        claimHash,
        accountId,
        fullName: item.fullName.slice(0, BLUEPRINT_LIMITS.fullNameMax),
        username: item.username.slice(0, BLUEPRINT_LIMITS.usernameMax),
        rank: item.rank,
        isActive: true,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      added += 1;
    } else if (!existing.accessCode || existing.accessCode.trim().length < 4) {
      const accessCode = generateRandomAccessCode();
      const claimHash = await computeClaimHash(existing.username, accessCode);

      batch.update(doc(db, 'supervisorAccounts', accountId), {
        accessCode,
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'supervisorClaims', claimHash), {
        claimHash,
        accountId,
        fullName: existing.fullName,
        username: existing.username,
        rank: existing.rank,
        isActive: existing.isActive,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      updatedCodes += 1;
    }
  }

  if (added === 0 && updatedCodes === 0) {
    return { added: 0, updatedCodes: 0 };
  }

  try {
    await batch.commit();
    return { added, updatedCodes };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'supervisorAccounts');
  }
}

export async function upsertSupervisorAccount(input: {
  existing?: SupervisorAccountRecord | null;
  fullName: string;
  username: string;
  rank: SupervisorRank;
  linkedEmail: string;
  accessCode?: string;
  isActive: boolean;
}): Promise<{ accessCode: string }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Autentikasi diperlukan.');

  const cleanUsername = input.username.trim().slice(0, BLUEPRINT_LIMITS.usernameMax);
  const cleanName = input.fullName.trim().slice(0, BLUEPRINT_LIMITS.fullNameMax);
  const accountId = input.existing
    ? input.existing.accountId
    : sanitizeAccountId(cleanUsername);

  if (
    accountId.length < BLUEPRINT_LIMITS.accountIdMin ||
    !BLUEPRINT_LIMITS.idPattern.test(accountId)
  ) {
    throw new Error(
      'Username harus minimal 2 karakter (huruf, angka, titik, atau garis bawah).',
    );
  }
  if (cleanName.length < BLUEPRINT_LIMITS.fullNameMin) {
    throw new Error('Nama lengkap wajib diisi (minimal 2 karakter).');
  }

  const nextEmail = normalizeEmail(input.linkedEmail);
  if (nextEmail && !BLUEPRINT_LIMITS.emailPattern.test(nextEmail)) {
    throw new Error('Format email Google tidak valid.');
  }

  const rawCode =
    input.accessCode !== undefined
      ? input.accessCode.trim().slice(0, 32)
      : input.existing?.accessCode?.trim() || generateRandomAccessCode();

  if (rawCode.length > 0 && rawCode.length < 4) {
    throw new Error('Kode akses minimal 4 karakter (atau kosongkan untuk dibuat otomatis).');
  }

  const nextAccessCode = rawCode || generateRandomAccessCode();
  const prevEmail = input.existing
    ? normalizeEmail(input.existing.linkedEmail)
    : '';
  const prevAccessCode = input.existing?.accessCode?.trim() ?? '';

  const prevClaimHash =
    input.existing && prevAccessCode.length >= 4
      ? await computeClaimHash(input.existing.username, prevAccessCode)
      : null;
  const nextClaimHash = await computeClaimHash(cleanUsername, nextAccessCode);

  const [existingAllowSnap, existingNextClaimSnap] = await Promise.all([
    nextEmail ? getDoc(doc(db, 'adminEmailAllowlist', nextEmail)) : Promise.resolve(null),
    getDoc(doc(db, 'supervisorClaims', nextClaimHash)),
  ]);

  const batch = writeBatch(db);
  const accountRef = doc(db, 'supervisorAccounts', accountId);

  if (input.existing) {
    batch.update(accountRef, {
      fullName: cleanName,
      username: cleanUsername,
      rank: input.rank,
      linkedEmail: nextEmail,
      accessCode: nextAccessCode,
      isActive: input.isActive,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(accountRef, {
      accountId,
      fullName: cleanName,
      username: cleanUsername,
      rank: input.rank,
      linkedEmail: nextEmail,
      accessCode: nextAccessCode,
      isActive: input.isActive,
      createdBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // Sync hashed claim doc
  if (prevClaimHash && prevClaimHash !== nextClaimHash) {
    batch.delete(doc(db, 'supervisorClaims', prevClaimHash));
  }

  if (existingNextClaimSnap.exists()) {
    batch.update(doc(db, 'supervisorClaims', nextClaimHash), {
      accountId,
      fullName: cleanName,
      username: cleanUsername,
      rank: input.rank,
      isActive: input.isActive,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(doc(db, 'supervisorClaims', nextClaimHash), {
      claimHash: nextClaimHash,
      accountId,
      fullName: cleanName,
      username: cleanUsername,
      rank: input.rank,
      isActive: input.isActive,
      createdBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // Sync allowlist entry
  if (prevEmail && (prevEmail !== nextEmail || !input.isActive)) {
    batch.delete(doc(db, 'adminEmailAllowlist', prevEmail));
  }

  if (nextEmail && input.isActive) {
    if (existingAllowSnap?.exists()) {
      batch.update(doc(db, 'adminEmailAllowlist', nextEmail), {
        accountId,
        fullName: cleanName,
        username: cleanUsername,
        rank: input.rank,
      });
    } else {
      batch.set(doc(db, 'adminEmailAllowlist', nextEmail), {
        email: nextEmail,
        accountId,
        fullName: cleanName,
        username: cleanUsername,
        rank: input.rank,
        claimHash: nextClaimHash,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
    await recordActivityLog({
      actionType: 'UPSERT_SUPERVISOR',
      targetLabel: `${cleanName} (${cleanUsername})`,
      details: input.existing
        ? `Memperbarui akun atasan ${input.rank} · Status ${input.isActive ? 'Aktif' : 'Nonaktif'}`
        : `Menambahkan akun atasan baru ${input.rank}`,
    });
    return { accessCode: nextAccessCode };
  } catch (error) {
    handleFirestoreError(
      error,
      input.existing ? OperationType.UPDATE : OperationType.CREATE,
      `supervisorAccounts/${accountId}`,
    );
  }
}

export async function claimSupervisorAccountWithCode(input: {
  username: string;
  accessCode: string;
}): Promise<{ fullName: string; rank: SupervisorRank }> {
  const user = auth.currentUser;
  if (!user || !user.email || !user.emailVerified) {
    throw new Error(
      'Silakan masuk terlebih dahulu menggunakan akun Google yang terverifikasi.',
    );
  }

  const cleanUsername = input.username.trim();
  const cleanCode = input.accessCode.trim();
  if (cleanUsername.length < 2 || cleanCode.length < 4) {
    throw new Error('Masukkan Username Atasan dan Kode Akses yang valid.');
  }

  const normalizedEmail = normalizeEmail(user.email);
  if (!BLUEPRINT_LIMITS.emailPattern.test(normalizedEmail)) {
    throw new Error('Format email Google pada akun Anda tidak valid.');
  }

  const claimHash = await computeClaimHash(cleanUsername, cleanCode);
  const claimSnap = await getDoc(doc(db, 'supervisorClaims', claimHash));

  if (!claimSnap.exists()) {
    throw new Error(
      'Username atau Kode Akses Atasan tidak ditemukan. Periksa kembali atau hubungi Kepala Rumah Sakit.',
    );
  }

  const claimData = claimSnap.data() as {
    accountId: string;
    fullName: string;
    username: string;
    rank: SupervisorRank;
    isActive: boolean;
  };

  if (!claimData.isActive) {
    throw new Error(
      'Akun atasan ini sedang dinonaktifkan. Hubungi Kepala Rumah Sakit.',
    );
  }

  const allowRef = doc(db, 'adminEmailAllowlist', normalizedEmail);
  await setDoc(allowRef, {
    email: normalizedEmail,
    accountId: claimData.accountId,
    fullName: claimData.fullName,
    username: claimData.username,
    rank: claimData.rank,
    claimHash,
    createdBy: user.uid,
    createdAt: serverTimestamp(),
  });

  // Verify account link isn't already taken by a different email, and link current email
  try {
    const accountRef = doc(db, 'supervisorAccounts', claimData.accountId);
    const accountSnap = await getDoc(accountRef);
    if (accountSnap.exists()) {
      const existingLinked = normalizeEmail(
        String(accountSnap.data().linkedEmail ?? ''),
      );
      if (existingLinked && existingLinked !== normalizedEmail) {
        await deleteDoc(allowRef);
        throw new Error(
          'Akun atasan ini sudah tertaut dengan email Google lain. Hubungi Kepala Rumah Sakit untuk memperbarui tautan.',
        );
      }
      await updateDoc(accountRef, {
        linkedEmail: normalizedEmail,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    if (
      err instanceof Error &&
      err.message.includes('sudah tertaut dengan email Google lain')
    ) {
      throw err;
    }
    // Non-fatal if allowlist succeeded; supervisor is already authorized
  }

  return {
    fullName: claimData.fullName,
    rank: claimData.rank,
  };
}

export async function deleteSupervisorAccount(
  account: SupervisorAccountRecord,
): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'supervisorAccounts', account.accountId));
  const cleanEmail = normalizeEmail(account.linkedEmail);
  if (cleanEmail && BLUEPRINT_LIMITS.emailPattern.test(cleanEmail)) {
    batch.delete(doc(db, 'adminEmailAllowlist', cleanEmail));
  }
  if (account.accessCode && account.accessCode.trim().length >= 4) {
    const claimHash = await computeClaimHash(account.username, account.accessCode);
    batch.delete(doc(db, 'supervisorClaims', claimHash));
  }

  try {
    await batch.commit();
    await recordActivityLog({
      actionType: 'DELETE_SUPERVISOR',
      targetLabel: `${account.fullName} (${account.username})`,
      details: `Menghapus akun atasan pangkat ${account.rank}`,
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `supervisorAccounts/${account.accountId}`,
    );
  }
}
