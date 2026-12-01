/**
 * Security Rules Specification & Dirty Dozen Verification Suite
 * Covers: /admins, /members, /attendanceReports, /dutyBatches
 */

export const DIRTY_DOZEN_CASES = [
  {
    id: 1,
    name: 'Unauthenticated create on /attendanceReports',
    path: '/attendanceReports/rep-unauth',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Authenticated non-admin create on /members',
    path: '/members/DIV-999',
    auth: { uid: 'member-1', email: 'anggota@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Non-admin read on /admins/{otherUid} (PII isolation)',
    path: '/admins/admin-1',
    auth: { uid: 'member-1', email: 'anggota@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Unverified email spoofing admin email',
    path: '/attendanceReports/rep-spoof',
    auth: { uid: 'attacker', email: 'hpopporeno84g@gmail.com', email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow/Ghost field injection on /members',
    path: '/members/DIV-001',
    auth: { uid: 'admin-uid', email: 'hpopporeno84g@gmail.com', email_verified: true },
    payloadExtra: { isSuperAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Invalid status enum on /attendanceReports',
    path: '/attendanceReports/rep-bad-status',
    auth: { uid: 'admin-uid', email: 'hpopporeno84g@gmail.com', email_verified: true },
    payloadOverride: { status: 'Bolos' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Invalid date format on /attendanceReports',
    path: '/attendanceReports/rep-bad-date',
    auth: { uid: 'admin-uid', email: 'hpopporeno84g@gmail.com', email_verified: true },
    payloadOverride: { date: '30-11-2026' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Orphaned attendance report referencing nonexistent memberId',
    path: '/attendanceReports/rep-orphan',
    auth: { uid: 'admin-uid', email: 'hpopporeno84g@gmail.com', email_verified: true },
    payloadOverride: { memberId: 'NONEXISTENT-999' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Forged createdAt timestamp instead of request.time',
    path: '/attendanceReports/rep-bad-time',
    auth: { uid: 'admin-uid', email: 'hpopporeno84g@gmail.com', email_verified: true },
    payloadOverride: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Immutable createdAt/createdBy mutation during update',
    path: '/attendanceReports/rep-1',
    auth: { uid: 'admin-uid', email: 'hpopporeno84g@gmail.com', email_verified: true },
    payloadOverride: { createdBy: 'another-uid' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'ID poisoning with invalid characters/oversized doc ID',
    path: `/members/${'X'.repeat(200)}`,
    auth: { uid: 'admin-uid', email: 'hpopporeno84g@gmail.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Unauthenticated list on /dutyBatches or unpublished reports',
    path: '/dutyBatches',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
];
