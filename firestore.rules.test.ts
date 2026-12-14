/**
 * Phase 0 Payload-First Security TDD Spec Runner
 * Documents and verifies all 12 Dirty Dozen adversarial cases against DRAFT_firestore.rules / firestore.rules.
 */

export interface DirtyDozenCase {
  id: string;
  title: string;
  collection: 'users' | 'quotas' | 'usageEntries' | 'monthlyReports';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 'DD-01',
    title: 'Unauthenticated Quota Creation',
    collection: 'quotas',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'user_1', name: 'Fuel', monthlyLimit: 150 },
  },
  {
    id: 'DD-02',
    title: 'Unverified Email Spoof',
    collection: 'quotas',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'user_1', email_verified: false },
  },
  {
    id: 'DD-03',
    title: 'Cross-User Identity Spoofing',
    collection: 'quotas',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'victim_uid', name: 'Spoofed Quota' },
  },
  {
    id: 'DD-04',
    title: 'Shadow Field Injection on Create',
    collection: 'quotas',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'user_1', name: 'Fuel', isAdmin: true },
  },
  {
    id: 'DD-05',
    title: 'Shadow Update Injection',
    collection: 'quotas',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { name: 'Fuel Updated', shadowFlag: 1 },
  },
  {
    id: 'DD-06',
    title: 'Blanket List Query Scraping',
    collection: 'quotas',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    payload: { query: 'missing ownerId filter' },
  },
  {
    id: 'DD-07',
    title: 'Orphaned UsageEntry Creation',
    collection: 'usageEntries',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'user_1', quotaId: 'nonexistent_or_foreign_quota', amount: 25 },
  },
  {
    id: 'DD-08',
    title: 'ID Poisoning',
    collection: 'quotas',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    payload: { docId: 'bad$id_' + 'x'.repeat(200) },
  },
  {
    id: 'DD-09',
    title: 'Resource Exhaustion (Oversized Note)',
    collection: 'usageEntries',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { note: 'A'.repeat(241) },
  },
  {
    id: 'DD-10',
    title: 'Negative or Zero Consumption',
    collection: 'usageEntries',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { amount: -50 },
  },
  {
    id: 'DD-11',
    title: 'Client-Forged Timestamp',
    collection: 'quotas',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 'DD-12',
    title: 'Immutable Report Tampering',
    collection: 'monthlyReports',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { totalUsed: 0, status: 'under_limit' },
  },
];
