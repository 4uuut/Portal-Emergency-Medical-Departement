import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, db } from '../firebase';
import type { ActivityActionType } from '../types/attendance';

export async function recordActivityLog(input: {
  actionType: ActivityActionType;
  targetLabel: string;
  details: string;
  actorName?: string;
  actorRank?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  const isBootstrapped =
    user.email?.trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const actorName = (
    input.actorName ||
    user.displayName ||
    user.email?.split('@')[0] ||
    'Atasan'
  )
    .trim()
    .slice(0, 100);
  const actorRank = (
    input.actorRank || (isBootstrapped ? 'Kepala Rumah Sakit' : 'Atasan SAMD')
  )
    .trim()
    .slice(0, 60);

  try {
    await setDoc(doc(db, 'activityLogs', logId), {
      logId,
      actorUid: user.uid,
      actorName,
      actorRank,
      actionType: input.actionType,
      targetLabel: input.targetLabel.trim().slice(0, 120) || '-',
      details: input.details.trim().slice(0, 300) || '-',
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit log so primary admin workflow is never interrupted
  }
}
