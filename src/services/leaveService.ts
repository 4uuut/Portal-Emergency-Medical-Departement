import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type { LeaveRequestRecord, LeaveType } from '../types/attendance';
import { BLUEPRINT_LIMITS } from '../types/attendance';
import { recordActivityLog } from './activityLogService';

export async function submitLeaveRequest(input: {
  memberCode: string;
  memberName: string;
  division: string;
  date: string;
  leaveType: LeaveType;
  reason: string;
}): Promise<void> {
  const cleanCode = input.memberCode.trim().toUpperCase().slice(0, 32);
  const cleanName = input.memberName.trim().slice(0, BLUEPRINT_LIMITS.fullNameMax);
  const cleanDiv = input.division.trim().slice(0, BLUEPRINT_LIMITS.divisionMax);
  const cleanReason = input.reason.trim().slice(0, BLUEPRINT_LIMITS.notesMax);

  if (
    cleanCode.length < 2 ||
    !BLUEPRINT_LIMITS.idPattern.test(cleanCode) ||
    cleanName.length < 2
  ) {
    throw new Error('Pilih anggota terdaftar yang valid terlebih dahulu.');
  }
  if (!BLUEPRINT_LIMITS.datePattern.test(input.date)) {
    throw new Error('Format tanggal izin wajib valid.');
  }
  if (cleanReason.length < 3) {
    throw new Error('Alasan izin/cuti minimal 3 karakter.');
  }

  const requestId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `leaveRequests/${requestId}`;

  try {
    await setDoc(doc(db, 'leaveRequests', requestId), {
      requestId,
      memberCode: cleanCode,
      memberName: cleanName,
      division: cleanDiv || 'Anggota Medis',
      date: input.date,
      leaveType: input.leaveType,
      reason: cleanReason,
      status: 'Menunggu',
      reviewNotes: '',
      reviewedBy: '',
      reviewedByName: '',
      isPublished: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function reviewLeaveRequest(input: {
  request: LeaveRequestRecord;
  decision: 'Disetujui' | 'Ditolak';
  reviewNotes: string;
  reviewerName: string;
  reviewerRank?: string;
  latestBatchId?: string | null;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Autentikasi atasan diperlukan.');

  const cleanNotes = input.reviewNotes.trim().slice(0, BLUEPRINT_LIMITS.notesMax);
  const cleanReviewer = input.reviewerName
    .trim()
    .slice(0, BLUEPRINT_LIMITS.fullNameMax);

  const reqRef = doc(db, 'leaveRequests', input.request.requestId);
  try {
    await updateDoc(reqRef, {
      status: input.decision,
      reviewNotes: cleanNotes,
      reviewedBy: user.uid,
      reviewedByName: cleanReviewer || 'Atasan SAMD',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `leaveRequests/${input.request.requestId}`,
    );
  }

  if (input.decision === 'Disetujui') {
    const reportId = `${input.request.memberCode}_${input.request.date}`;
    const reportRef = doc(db, 'attendanceReports', reportId);
    const noteText = `${input.request.leaveType} disetujui oleh ${cleanReviewer || 'Atasan'}: ${input.request.reason}${cleanNotes ? ` (${cleanNotes})` : ''}`.slice(
      0,
      BLUEPRINT_LIMITS.notesMax,
    );

    try {
      const existingSnap = await getDoc(reportRef);
      if (existingSnap.exists()) {
        await updateDoc(reportRef, {
          date: input.request.date,
          shiftName: `${input.request.leaveType} Disetujui`,
          dutyTask: `Pengajuan ${input.request.leaveType} Online`,
          checkInTime: '-',
          checkOutTime: '-',
          durationMinutes: 0,
          status: 'Izin',
          notes: noteText,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(reportRef, {
          memberId: input.request.memberCode,
          memberCode: input.request.memberCode,
          memberName: input.request.memberName,
          division: input.request.division,
          date: input.request.date,
          shiftName: `${input.request.leaveType} Disetujui`,
          dutyTask: `Pengajuan ${input.request.leaveType} Online`,
          checkInTime: '-',
          checkOutTime: '-',
          durationMinutes: 0,
          status: 'Izin',
          notes: noteText,
          uploadBatchId: input.latestBatchId ?? '',
          isPublished: true,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `attendanceReports/${reportId}`,
      );
    }
  }

  await recordActivityLog({
    actionType:
      input.decision === 'Disetujui' ? 'APPROVE_LEAVE' : 'REJECT_LEAVE',
    targetLabel: `${input.request.memberName} (${input.request.memberCode})`,
    details: `${input.decision} ${input.request.leaveType} tanggal ${input.request.date}${cleanNotes ? ` — ${cleanNotes}` : ''}`,
    actorName: cleanReviewer,
    actorRank: input.reviewerRank,
  });
}

export async function deleteLeaveRequest(requestId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'leaveRequests', requestId));
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `leaveRequests/${requestId}`,
    );
  }
}
