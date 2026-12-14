import type { Timestamp } from 'firebase/firestore';

export type QuotaCategory =
  | 'Fuel & Fleet'
  | 'Utilities'
  | 'Budget & Expense'
  | 'Cloud & API'
  | 'Supplies'
  | 'Custom';

export const QUOTA_CATEGORIES: QuotaCategory[] = [
  'Fuel & Fleet',
  'Utilities',
  'Budget & Expense',
  'Cloud & API',
  'Supplies',
  'Custom',
];

export type QuotaStatus = 'active' | 'archived';
export type ReportStatus = 'under_limit' | 'near_limit' | 'exceeded';
export type ResetType = 'auto' | 'manual_close';

export const QUOTA_CONSTRAINTS = {
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  PERIOD_REGEX: /^[0-9]{4}-(0[1-9]|1[0-2])$/,
  DATE_REGEX: /^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/,
  NAME_MAX: 80,
  UNIT_MAX: 16,
  VENDOR_MAX: 80,
  NOTE_MAX: 240,
  MAX_LIMIT: 1_000_000_000,
  MAX_AMOUNT: 100_000_000,
} as const;

export interface UserProfile {
  uid: string;
  displayName: string;
  hasSeededDemo: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Quota {
  id: string;
  ownerId: string;
  name: string;
  category: QuotaCategory;
  unit: string;
  monthlyLimit: number;
  usedInActivePeriod: number;
  activePeriod: string;
  cycleSeq: number;
  alertThresholdPct: number;
  notes: string;
  status: QuotaStatus;
  lastResetAt: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface UsageEntry {
  id: string;
  ownerId: string;
  quotaId: string;
  quotaName: string;
  unit: string;
  amount: number;
  period: string;
  cycleSeq: number;
  occurredAt: string;
  vendorOrSource: string;
  note: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface MonthlyReport {
  id: string;
  ownerId: string;
  quotaId: string;
  quotaName: string;
  category: QuotaCategory;
  unit: string;
  period: string;
  cycleSeq: number;
  resetType: ResetType;
  monthlyLimit: number;
  totalUsed: number;
  remaining: number;
  utilizationPct: number;
  entryCount: number;
  avgEntryAmount: number;
  peakEntryAmount: number;
  topVendor: string;
  status: ReportStatus;
  generatedAt: Timestamp | null;
}

export interface QuotaInput {
  name: string;
  category: QuotaCategory;
  unit: string;
  monthlyLimit: number;
  alertThresholdPct: number;
  notes: string;
  status?: QuotaStatus;
}

export interface UsageEntryInput {
  quotaId: string;
  amount: number;
  occurredAt: string;
  vendorOrSource: string;
  note: string;
}
