# Security Specification — PantauDuty

## 1. Data Invariants
1. **Admin Authority**: Only verified administrators (the bootstrapped owner `hpopporeno84g@gmail.com` with `email_verified == true` or accounts registered in `/admins/{uid}`) may create, update, or delete `/members`, `/attendanceReports`, and `/dutyBatches`.
2. **PII Isolation**: `/admins/{adminId}` contains email addresses and is strictly readable only by the document owner or another admin. `/members` and `/attendanceReports` contain zero PII (no email, phone, or home address).
3. **Referential Integrity**: An `/attendanceReports/{reportId}` document cannot be created unless its `memberId` exists in `/members/{memberId}` (either pre-existing via `exists()` or created in the same atomic batch via `existsAfter()`).
4. **Temporal & Identity Integrity**: All `createdAt` and `updatedAt` timestamps must match `request.time`. On updates, `createdAt` and `createdBy` are immutable. On creates, `createdBy` / `uploadedBy` / `updatedBy` must equal `request.auth.uid`.
5. **Query Security**: Public list/get operations on `/members` and `/attendanceReports` explicitly check `resource.data.isPublished == true` (never a blanket `allow list: if true;`).

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated user attempting to create an attendance report in `/attendanceReports/rep-1`.
2. Authenticated non-admin member attempting to create a member in `/members/DIV-999`.
3. Authenticated non-admin attempting to read `/admins/other-admin-uid` (PII leak test).
4. Unverified-email user spoofing admin email (`email_verified: false`) attempting to write `/attendanceReports/rep-2`.
5. Admin attempting a "Ghost Field" / shadow write on `/members/DIV-001` with extra key `isSuperAdmin: true`.
6. Admin attempting to create an attendance report with an invalid status `"Bolos"` (not in `["Hadir", "Terlambat", "Izin", "Alpa"]`).
7. Admin attempting to create an attendance report with an invalid date format `"30-11-2026"` instead of `YYYY-MM-DD`.
8. Admin attempting to create an attendance report referencing a non-existent `memberId` (`"NONEXISTENT-999"`).
9. Admin attempting to forge a past `createdAt` timestamp instead of `request.time`.
10. Admin attempting to update `createdAt` or `createdBy` on an existing `/attendanceReports/{reportId}`.
11. Attacker attempting ID poisoning with a 200-character invalid document ID containing spaces or `$` characters.
12. Unauthenticated user attempting to list unpublished (`isPublished: false`) attendance reports or read `/dutyBatches`.
