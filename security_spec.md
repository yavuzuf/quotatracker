# Security Specification — Quotal Monthly Quota Tracker

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every `users`, `quotas`, `usageEntries`, and `monthlyReports` document is strictly owned by a single verified Firebase Auth user (`ownerId == request.auth.uid`, or `uid == request.auth.uid` for `/users/{userId}`). Unauthenticated users and other authenticated users cannot read, list, create, update, or delete any document they do not own.
2. **Verified Email Requirement**: All writes require `request.auth.token.email_verified == true`.
3. **Referential Integrity**: A `UsageEntry` or `MonthlyReport` cannot be created unless its referenced parent `Quota` (`quotaId`) exists and is owned by `request.auth.uid`.
4. **Immutability**: `ownerId`, `quotaId` (on entries and reports), `createdAt`, and `generatedAt` cannot be modified after creation. `monthlyReports` are immutable archive snapshots (read/create/delete by owner only; updates forbidden).
5. **Temporal Integrity**: `createdAt`, `updatedAt`, `lastResetAt`, and `generatedAt` must equal `request.time` on their respective write operations.
6. **Volumetric & Key Bounds**: All document IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), all strings enforce explicit `.size()` bounds, all numeric quantities enforce finite range bounds, and all writes enforce strict `keys().hasAll(...)` + `keys().hasOnly(...)` / `affectedKeys().hasOnly(...)` to block shadow fields.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Quota Creation**: `POST /quotas/q1` with `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: `POST /quotas/q1` with `request.auth.token.email_verified == false` -> `PERMISSION_DENIED`.
3. **Cross-User Identity Spoofing**: `POST /quotas/q1` with `ownerId: "victim_uid"` while authenticated as `"attacker_uid"` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Create**: `POST /quotas/q1` including extra `"isAdmin": true` ghost field -> `PERMISSION_DENIED`.
5. **Shadow Update Injection**: `PATCH /quotas/q1` updating `name` plus extra `"shadowFlag": 1` -> `PERMISSION_DENIED`.
6. **Blanket List Query Scraping**: `LIST /quotas` without `where('ownerId', '==', auth.uid)` -> `PERMISSION_DENIED`.
7. **Orphaned UsageEntry Creation**: `POST /usageEntries/e1` referencing non-existent or another user's `quotaId` -> `PERMISSION_DENIED`.
8. **ID Poisoning**: `GET /quotas/<1500-char junk ID>` or `POST /quotas/bad$id` -> `PERMISSION_DENIED`.
9. **Resource Exhaustion (1MB String)**: `POST /usageEntries/e1` with `note` > 240 chars -> `PERMISSION_DENIED`.
10. **Negative or Zero Consumption**: `POST /usageEntries/e1` with `amount: -50` or `amount: 0` -> `PERMISSION_DENIED`.
11. **Client-Forged Timestamp**: `POST /quotas/q1` with `createdAt` set to a past client timestamp instead of `request.time` -> `PERMISSION_DENIED`.
12. **Immutable Report Tampering**: `PATCH /monthlyReports/r1` attempting to alter `totalUsed` or `status` -> `PERMISSION_DENIED`.
