import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import { seedInitialSupervisors } from '../services/supervisorService';
import type {
  ActivityLogRecord,
  AdminUserRecord,
  AttendanceReportRecord,
  DutyBatchRecord,
  LeaveRequestRecord,
  MemberRecord,
  SupervisorAccountRecord,
  SupervisorRank,
} from '../types/attendance';
import { SUPERVISOR_RANKS } from '../types/attendance';

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  adminProfile: AdminUserRecord | null;
  loginError: string | null;
  authErrorCode: string | null;
  isLoggingIn: boolean;
  loginWithGoogle: () => Promise<void>;
  loginWithGoogleRedirect: () => Promise<void>;
  switchGoogleAccount: () => Promise<void>;
  refreshAdminStatus: () => Promise<boolean>;
  logout: () => Promise<void>;
  members: MemberRecord[];
  reports: AttendanceReportRecord[];
  leaveRequests: LeaveRequestRecord[];
  dutyBatches: DutyBatchRecord[];
  supervisorAccounts: SupervisorAccountRecord[];
  activityLogs: ActivityLogRecord[];
  dataLoading: boolean;
  lastSyncedAt: Date | null;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

function extractFirebaseAuthCode(error: unknown): string | null {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
  ) {
    return (error as { code: string }).code;
  }
  return null;
}

function formatGoogleAuthError(error: unknown): {
  code: string | null;
  message: string | null;
} {
  const code = extractFirebaseAuthCode(error);

  switch (code) {
    case 'auth/popup-closed-by-user':
      return {
        code,
        message:
          'Jendela login Google ditutup sebelum selesai. Klik "Masuk dengan Google" lagi atau gunakan metode Redirect di bawah.',
      };
    case 'auth/cancelled-popup-request':
      return {
        code,
        message: null,
      };
    case 'auth/popup-blocked':
      return {
        code,
        message:
          'Popup login Google diblokir oleh browser atau iframe preview. Gunakan tombol "Coba Metode Redirect" atau "Buka di Tab Baru".',
      };
    case 'auth/unauthorized-domain':
      return {
        code,
        message:
          'Domain pratinjau ini belum diotorisasi untuk popup Google Auth, atau coba buka aplikasi di Tab Baru browser.',
      };
    case 'auth/operation-not-allowed':
      return {
        code,
        message:
          'Login Google belum diaktifkan di konfigurasi Firebase Authentication.',
      };
    case 'auth/network-request-failed':
      return {
        code,
        message:
          'Koneksi jaringan bermasalah saat menghubungi Google. Periksa internet Anda lalu coba lagi.',
      };
    default: {
      const rawMsg =
        error instanceof Error ? error.message : 'Gagal masuk dengan Google.';
      return {
        code,
        message: code
          ? `Login Google gagal (${code}). Coba metode Redirect atau buka di Tab Baru.`
          : rawMsg,
      };
    }
  }
}

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [adminProfile, setAdminProfile] = useState<AdminUserRecord | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [reports, setReports] = useState<AttendanceReportRecord[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequestRecord[]>([]);
  const [dutyBatches, setDutyBatches] = useState<DutyBatchRecord[]>([]);
  const [supervisorAccounts, setSupervisorAccounts] = useState<
    SupervisorAccountRecord[]
  >([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLogRecord[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const hasAutoSeededSupervisors = useRef(false);

  const resolveAdminForUser = useCallback(
    async (currentUser: User | null): Promise<boolean> => {
      if (!currentUser) {
        setIsAdmin(false);
        setIsSuperAdmin(false);
        setAdminProfile(null);
        return false;
      }

      const normalizedEmail = currentUser.email?.trim().toLowerCase() ?? '';
      const isBootstrapped =
        currentUser.emailVerified &&
        normalizedEmail === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

      if (isBootstrapped) {
        setIsAdmin(true);
        setIsSuperAdmin(true);
        setAdminProfile({
          uid: currentUser.uid,
          email: currentUser.email ?? BOOTSTRAPPED_ADMIN_EMAIL,
          displayName: currentUser.displayName ?? 'Kepala Rumah Sakit',
          role: 'super_admin',
          rank: 'Kepala Rumah Sakit',
          createdBy: currentUser.uid,
        });
        return true;
      }

      setIsSuperAdmin(false);

      // Check /adminEmailAllowlist/{email} first, then /admins/{uid}
      try {
        if (currentUser.emailVerified && normalizedEmail) {
          const allowSnap = await getDoc(
            doc(db, 'adminEmailAllowlist', normalizedEmail),
          );
          if (allowSnap.exists()) {
            const data = allowSnap.data() as {
              fullName?: string;
              username?: string;
              rank?: SupervisorRank;
              createdBy?: string;
            };
            setIsAdmin(true);
            setAdminProfile({
              uid: currentUser.uid,
              email: normalizedEmail,
              displayName: data.fullName ?? currentUser.displayName ?? 'Atasan',
              username: data.username,
              rank: data.rank ?? 'Kepala Ruangan',
              role: 'atasan',
              createdBy: data.createdBy ?? currentUser.uid,
            });
            return true;
          }
        }

        const snap = await getDoc(doc(db, 'admins', currentUser.uid));
        if (snap.exists()) {
          setIsAdmin(true);
          setAdminProfile(snap.data() as AdminUserRecord);
          return true;
        }

        setIsAdmin(false);
        setAdminProfile(null);
        return false;
      } catch {
        setIsAdmin(false);
        setAdminProfile(null);
        return false;
      }
    },
    [],
  );

  // Handle Google redirect sign-in result if returning from redirect flow
  useEffect(() => {
    getRedirectResult(auth).catch((error) => {
      const formatted = formatGoogleAuthError(error);
      if (formatted.message) {
        setAuthErrorCode(formatted.code);
        setLoginError(formatted.message);
      }
    });
  }, []);

  // Auth listener & Admin resolution
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setLoginError(null);
      setAuthErrorCode(null);

      await resolveAdminForUser(currentUser);
      setAuthReady(true);
    });

    return () => unsub();
  }, [resolveAdminForUser]);

  const refreshAdminStatus = useCallback(async () => {
    return resolveAdminForUser(auth.currentUser);
  }, [resolveAdminForUser]);

  // Real-time public attendance & member streams (non-PII, filtered by isPublished == true)
  useEffect(() => {
    if (!authReady) return;

    let membersLoaded = false;
    let reportsLoaded = false;

    const markLoaded = () => {
      if (membersLoaded && reportsLoaded) {
        setDataLoading(false);
      }
    };

    const membersQuery = query(
      collection(db, 'members'),
      where('isPublished', '==', true),
    );
    const unsubMembers = onSnapshot(
      membersQuery,
      (snapshot) => {
        const list: MemberRecord[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MemberRecord, 'id'>),
        }));
        list.sort((a, b) =>
          b.memberCode.localeCompare(a.memberCode, 'id', { numeric: true }),
        );
        setMembers(list);
        setLastSyncedAt(new Date());
        membersLoaded = true;
        markLoaded();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'members');
      },
    );

    const reportsQuery = query(
      collection(db, 'attendanceReports'),
      where('isPublished', '==', true),
    );
    const unsubReports = onSnapshot(
      reportsQuery,
      (snapshot) => {
        const list: AttendanceReportRecord[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AttendanceReportRecord, 'id'>),
        }));
        list.sort((a, b) => {
          const dateCmp = b.date.localeCompare(a.date);
          if (dateCmp !== 0) return dateCmp;
          return a.memberName.localeCompare(b.memberName, 'id');
        });
        setReports(list);
        setLastSyncedAt(new Date());
        reportsLoaded = true;
        markLoaded();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'attendanceReports');
      },
    );

    const leaveQuery = query(
      collection(db, 'leaveRequests'),
      where('isPublished', '==', true),
    );
    const unsubLeaveRequests = onSnapshot(
      leaveQuery,
      (snapshot) => {
        const list: LeaveRequestRecord[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<LeaveRequestRecord, 'id'>),
        }));
        list.sort((a, b) => {
          const secA = a.createdAt?.seconds ?? 0;
          const secB = b.createdAt?.seconds ?? 0;
          if (secB !== secA) return secB - secA;
          return b.date.localeCompare(a.date);
        });
        setLeaveRequests(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'leaveRequests');
      },
    );

    return () => {
      unsubMembers();
      unsubReports();
      unsubLeaveRequests();
    };
  }, [authReady]);

  // Real-time admin dutyBatches, supervisorAccounts & activityLogs streams (only attached when Admin)
  useEffect(() => {
    if (!authReady || !user || !isAdmin) {
      setDutyBatches([]);
      setSupervisorAccounts([]);
      setActivityLogs([]);
      return;
    }

    const batchesQuery = isSuperAdmin
      ? query(collection(db, 'dutyBatches'), orderBy('createdAt', 'desc'))
      : query(
          collection(db, 'dutyBatches'),
          where('uploadedBy', '==', user.uid),
        );

    const unsubBatches = onSnapshot(
      batchesQuery,
      (snapshot) => {
        const list: DutyBatchRecord[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DutyBatchRecord, 'id'>),
        }));
        setDutyBatches(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'dutyBatches');
      },
    );

    const normalizedEmail = user.email?.trim().toLowerCase() ?? '';
    const supervisorsQuery = isSuperAdmin
      ? collection(db, 'supervisorAccounts')
      : query(
          collection(db, 'supervisorAccounts'),
          where('linkedEmail', '==', normalizedEmail),
        );

    const unsubSupervisors = onSnapshot(
      supervisorsQuery,
      (snapshot) => {
        const list: SupervisorAccountRecord[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SupervisorAccountRecord, 'id'>),
        }));
        list.sort((a, b) => {
          const rankDiff =
            SUPERVISOR_RANKS.indexOf(a.rank) - SUPERVISOR_RANKS.indexOf(b.rank);
          if (rankDiff !== 0) return rankDiff;
          return a.fullName.localeCompare(b.fullName, 'id');
        });
        setSupervisorAccounts(list);

        if (
          isSuperAdmin &&
          !hasAutoSeededSupervisors.current &&
          (list.length === 0 || list.some((acc) => !acc.accessCode))
        ) {
          hasAutoSeededSupervisors.current = true;
          void seedInitialSupervisors(list);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'supervisorAccounts');
      },
    );

    const logsQuery = isSuperAdmin
      ? query(collection(db, 'activityLogs'), orderBy('createdAt', 'desc'))
      : query(
          collection(db, 'activityLogs'),
          where('actorUid', '==', user.uid),
        );

    const unsubLogs = onSnapshot(
      logsQuery,
      (snapshot) => {
        const list: ActivityLogRecord[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ActivityLogRecord, 'id'>),
        }));
        list.sort((a, b) => {
          const secA = a.createdAt?.seconds ?? 0;
          const secB = b.createdAt?.seconds ?? 0;
          return secB - secA;
        });
        setActivityLogs(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'activityLogs');
      },
    );

    return () => {
      unsubBatches();
      unsubSupervisors();
      unsubLogs();
    };
  }, [authReady, user, isAdmin, isSuperAdmin]);

  const loginWithGoogle = async () => {
    setIsLoggingIn(true);
    setLoginError(null);
    setAuthErrorCode(null);
    googleProvider.setCustomParameters({ prompt: 'select_account' });
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const formatted = formatGoogleAuthError(error);
      if (formatted.message) {
        setAuthErrorCode(formatted.code);
        setLoginError(formatted.message);
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const loginWithGoogleRedirect = async () => {
    setIsLoggingIn(true);
    setLoginError(null);
    setAuthErrorCode(null);
    googleProvider.setCustomParameters({ prompt: 'select_account' });
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (error) {
      const formatted = formatGoogleAuthError(error);
      if (formatted.message) {
        setAuthErrorCode(formatted.code);
        setLoginError(formatted.message);
      }
      setIsLoggingIn(false);
    }
  };

  const switchGoogleAccount = async () => {
    setIsLoggingIn(true);
    setLoginError(null);
    setAuthErrorCode(null);
    googleProvider.setCustomParameters({ prompt: 'select_account' });
    try {
      await signOut(auth);
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const formatted = formatGoogleAuthError(error);
      if (formatted.message) {
        setAuthErrorCode(formatted.code);
        setLoginError(formatted.message);
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const logout = async () => {
    await signOut(auth);
  };

  return (
    <FirebaseContext.Provider
      value={{
        user,
        authReady,
        isAdmin,
        isSuperAdmin,
        adminProfile,
        loginError,
        authErrorCode,
        isLoggingIn,
        loginWithGoogle,
        loginWithGoogleRedirect,
        switchGoogleAccount,
        refreshAdminStatus,
        logout,
        members,
        reports,
        leaveRequests,
        dutyBatches,
        supervisorAccounts,
        activityLogs,
        dataLoading,
        lastSyncedAt,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase() {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used inside FirebaseProvider');
  }
  return ctx;
}
