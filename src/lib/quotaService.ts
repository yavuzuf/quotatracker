import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  enumerateElapsedPeriods,
  getCurrentPeriod,
  getPreviousPeriod,
  getTodayDateStr,
  round2,
} from './period';
import {
  QUOTA_CONSTRAINTS,
  type MonthlyReport,
  type Quota,
  type QuotaInput,
  type ReportStatus,
  type ResetType,
  type UsageEntry,
  type UsageEntryInput,
  type UserProfile,
} from '../types/quota';

function createClientDocId(prefix: string): string {
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return `${prefix}_${rand}`;
}

function sanitizeText(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function computeReportMetrics(
  quota: Quota,
  period: string,
  cycleSeq: number,
  entries: UsageEntry[],
  resetType: ResetType,
  fallbackUsed?: number
) {
  const matching = entries.filter(
    (e) => e.quotaId === quota.id && e.period === period && e.cycleSeq === cycleSeq
  );

  const computedSum = round2(matching.reduce((sum, item) => sum + item.amount, 0));
  const totalUsed =
    matching.length > 0 ? computedSum : round2(fallbackUsed ?? 0);
  const remaining = round2(quota.monthlyLimit - totalUsed);
  const utilizationPct =
    quota.monthlyLimit > 0 ? round2((totalUsed / quota.monthlyLimit) * 100) : 0;
  const entryCount = matching.length;
  const avgEntryAmount = entryCount > 0 ? round2(totalUsed / entryCount) : 0;
  const peakEntryAmount =
    entryCount > 0 ? round2(Math.max(...matching.map((e) => e.amount))) : 0;

  let topVendor = 'Direct entries';
  if (matching.length > 0) {
    const byVendor = new Map<string, number>();
    for (const item of matching) {
      const label = item.vendorOrSource.trim() || item.note.trim() || 'Direct entries';
      byVendor.set(label, (byVendor.get(label) ?? 0) + item.amount);
    }
    let bestName = 'Direct entries';
    let bestVal = -1;
    for (const [name, total] of byVendor.entries()) {
      if (total > bestVal) {
        bestVal = total;
        bestName = name;
      }
    }
    topVendor = sanitizeText(bestName, QUOTA_CONSTRAINTS.VENDOR_MAX);
  }

  let status: ReportStatus = 'under_limit';
  if (totalUsed > quota.monthlyLimit) {
    status = 'exceeded';
  } else if (utilizationPct >= quota.alertThresholdPct) {
    status = 'near_limit';
  }

  return {
    totalUsed,
    remaining,
    utilizationPct,
    entryCount,
    avgEntryAmount,
    peakEntryAmount,
    topVendor,
    status,
    resetType,
  };
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const displayName = sanitizeText(
      user.displayName || user.email?.split('@')[0] || 'Workspace Member',
      QUOTA_CONSTRAINTS.NAME_MAX
    );
    const payload = {
      uid: user.uid,
      displayName,
      hasSeededDemo: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    const createdSnap = await getDoc(ref);
    return createdSnap.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createQuota(uid: string, input: QuotaInput): Promise<string> {
  const quotaId = createClientDocId('q');
  const path = `quotas/${quotaId}`;
  const name = sanitizeText(input.name, QUOTA_CONSTRAINTS.NAME_MAX);
  const unit = sanitizeText(input.unit, QUOTA_CONSTRAINTS.UNIT_MAX);
  const notes = sanitizeText(input.notes, QUOTA_CONSTRAINTS.NOTE_MAX);
  const monthlyLimit = round2(Number(input.monthlyLimit));
  const alertThresholdPct = Math.min(100, Math.max(10, Math.round(input.alertThresholdPct)));

  if (!name || !unit || !(monthlyLimit > 0 && monthlyLimit <= QUOTA_CONSTRAINTS.MAX_LIMIT)) {
    throw new Error('Please enter a valid quota name, unit, and positive monthly limit.');
  }

  try {
    await setDoc(doc(db, 'quotas', quotaId), {
      ownerId: uid,
      name,
      category: input.category,
      unit,
      monthlyLimit,
      usedInActivePeriod: 0,
      activePeriod: getCurrentPeriod(),
      cycleSeq: 1,
      alertThresholdPct,
      notes,
      status: input.status ?? 'active',
      lastResetAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return quotaId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateQuota(
  quotaId: string,
  input: QuotaInput
): Promise<void> {
  const path = `quotas/${quotaId}`;
  const name = sanitizeText(input.name, QUOTA_CONSTRAINTS.NAME_MAX);
  const unit = sanitizeText(input.unit, QUOTA_CONSTRAINTS.UNIT_MAX);
  const notes = sanitizeText(input.notes, QUOTA_CONSTRAINTS.NOTE_MAX);
  const monthlyLimit = round2(Number(input.monthlyLimit));
  const alertThresholdPct = Math.min(100, Math.max(10, Math.round(input.alertThresholdPct)));

  if (!name || !unit || !(monthlyLimit > 0 && monthlyLimit <= QUOTA_CONSTRAINTS.MAX_LIMIT)) {
    throw new Error('Please enter a valid quota name, unit, and positive monthly limit.');
  }

  try {
    await updateDoc(doc(db, 'quotas', quotaId), {
      name,
      category: input.category,
      unit,
      monthlyLimit,
      alertThresholdPct,
      notes,
      status: input.status ?? 'active',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteQuotaCascade(uid: string, quotaId: string): Promise<void> {
  const path = `quotas/${quotaId}`;
  try {
    const entriesQuery = query(
      collection(db, 'usageEntries'),
      where('ownerId', '==', uid),
      where('quotaId', '==', quotaId)
    );
    const reportsQuery = query(
      collection(db, 'monthlyReports'),
      where('ownerId', '==', uid),
      where('quotaId', '==', quotaId)
    );

    const [entriesSnap, reportsSnap] = await Promise.all([
      getDocs(entriesQuery),
      getDocs(reportsQuery),
    ]);

    const refs = [
      ...entriesSnap.docs.map((d) => d.ref),
      ...reportsSnap.docs.map((d) => d.ref),
      doc(db, 'quotas', quotaId),
    ];

    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      for (const ref of refs.slice(i, i + 400)) {
        batch.delete(ref);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function logUsageEntry(
  uid: string,
  quota: Quota,
  input: UsageEntryInput
): Promise<string> {
  const entryId = createClientDocId('e');
  const path = `usageEntries/${entryId}`;
  const amount = round2(Number(input.amount));
  const vendorOrSource = sanitizeText(input.vendorOrSource, QUOTA_CONSTRAINTS.VENDOR_MAX);
  const note = sanitizeText(input.note, QUOTA_CONSTRAINTS.NOTE_MAX);
  const occurredAt = input.occurredAt;

  if (!QUOTA_CONSTRAINTS.DATE_REGEX.test(occurredAt)) {
    throw new Error('Please choose a valid entry date.');
  }
  if (!(amount > 0 && amount <= QUOTA_CONSTRAINTS.MAX_AMOUNT)) {
    throw new Error('Consumption amount must be greater than zero.');
  }

  const entryPeriod = occurredAt.slice(0, 7);
  const isCurrentCycle = entryPeriod === quota.activePeriod;
  const cycleSeq = isCurrentCycle ? quota.cycleSeq : 1;

  try {
    await runTransaction(db, async (tx) => {
      const quotaRef = doc(db, 'quotas', quota.id);
      const quotaSnap = await tx.get(quotaRef);
      if (!quotaSnap.exists()) {
        throw new Error('Target quota no longer exists.');
      }
      const liveQuota = quotaSnap.data() as Quota;
      const entryRef = doc(db, 'usageEntries', entryId);

      tx.set(entryRef, {
        ownerId: uid,
        quotaId: quota.id,
        quotaName: sanitizeText(liveQuota.name, QUOTA_CONSTRAINTS.NAME_MAX),
        unit: sanitizeText(liveQuota.unit, QUOTA_CONSTRAINTS.UNIT_MAX),
        amount,
        period: entryPeriod,
        cycleSeq: entryPeriod === liveQuota.activePeriod ? liveQuota.cycleSeq : cycleSeq,
        occurredAt,
        vendorOrSource,
        note,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (entryPeriod === liveQuota.activePeriod) {
        const nextUsed = round2(liveQuota.usedInActivePeriod + amount);
        tx.update(quotaRef, {
          usedInActivePeriod: nextUsed,
          updatedAt: serverTimestamp(),
        });
      }
    });
    return entryId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteUsageEntry(
  entry: UsageEntry,
  quota: Quota | undefined
): Promise<void> {
  const path = `usageEntries/${entry.id}`;
  try {
    await runTransaction(db, async (tx) => {
      const entryRef = doc(db, 'usageEntries', entry.id);
      let quotaSnapData: Quota | null = null;
      const quotaRef = quota ? doc(db, 'quotas', quota.id) : null;

      if (quotaRef) {
        const qSnap = await tx.get(quotaRef);
        if (qSnap.exists()) {
          quotaSnapData = qSnap.data() as Quota;
        }
      }

      tx.delete(entryRef);

      if (
        quotaRef &&
        quotaSnapData &&
        entry.period === quotaSnapData.activePeriod &&
        entry.cycleSeq === quotaSnapData.cycleSeq
      ) {
        const nextUsed = Math.max(0, round2(quotaSnapData.usedInActivePeriod - entry.amount));
        tx.update(quotaRef, {
          usedInActivePeriod: nextUsed,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function closeCycleAndResetNow(
  uid: string,
  quota: Quota,
  entries: UsageEntry[]
): Promise<string> {
  const reportId = `${quota.id}_${quota.activePeriod}_c${quota.cycleSeq}`;
  const path = `monthlyReports/${reportId}`;

  const metrics = computeReportMetrics(
    quota,
    quota.activePeriod,
    quota.cycleSeq,
    entries,
    'manual_close',
    quota.usedInActivePeriod
  );

  try {
    const batch = writeBatch(db);
    const reportRef = doc(db, 'monthlyReports', reportId);
    const quotaRef = doc(db, 'quotas', quota.id);

    batch.set(reportRef, {
      ownerId: uid,
      quotaId: quota.id,
      quotaName: sanitizeText(quota.name, QUOTA_CONSTRAINTS.NAME_MAX),
      category: quota.category,
      unit: sanitizeText(quota.unit, QUOTA_CONSTRAINTS.UNIT_MAX),
      period: quota.activePeriod,
      cycleSeq: quota.cycleSeq,
      resetType: 'manual_close',
      monthlyLimit: quota.monthlyLimit,
      totalUsed: metrics.totalUsed,
      remaining: metrics.remaining,
      utilizationPct: metrics.utilizationPct,
      entryCount: metrics.entryCount,
      avgEntryAmount: metrics.avgEntryAmount,
      peakEntryAmount: metrics.peakEntryAmount,
      topVendor: metrics.topVendor,
      status: metrics.status,
      generatedAt: serverTimestamp(),
    });

    batch.update(quotaRef, {
      activePeriod: getCurrentPeriod(),
      cycleSeq: quota.cycleSeq + 1,
      usedInActivePeriod: 0,
      lastResetAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return reportId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function rolloverExpiredQuotas(
  uid: string,
  quotas: Quota[],
  entries: UsageEntry[],
  existingReports: MonthlyReport[]
): Promise<string[]> {
  const currentPeriod = getCurrentPeriod();
  const expired = quotas.filter(
    (q) => q.status === 'active' && q.activePeriod < currentPeriod
  );
  if (expired.length === 0) return [];

  const existingReportIds = new Set(existingReports.map((r) => r.id));
  const generatedLabels: string[] = [];

  try {
    const batch = writeBatch(db);
    let opCount = 0;

    for (const quota of expired) {
      const elapsed = enumerateElapsedPeriods(quota.activePeriod, currentPeriod, 12);
      for (const period of elapsed) {
        const seq = period === quota.activePeriod ? quota.cycleSeq : 1;
        const reportId = `${quota.id}_${period}_c${seq}`;
        if (!existingReportIds.has(reportId) && opCount < 450) {
          const fallbackUsed = period === quota.activePeriod ? quota.usedInActivePeriod : 0;
          const metrics = computeReportMetrics(
            quota,
            period,
            seq,
            entries,
            'auto',
            fallbackUsed
          );
          batch.set(doc(db, 'monthlyReports', reportId), {
            ownerId: uid,
            quotaId: quota.id,
            quotaName: sanitizeText(quota.name, QUOTA_CONSTRAINTS.NAME_MAX),
            category: quota.category,
            unit: sanitizeText(quota.unit, QUOTA_CONSTRAINTS.UNIT_MAX),
            period,
            cycleSeq: seq,
            resetType: 'auto',
            monthlyLimit: quota.monthlyLimit,
            totalUsed: metrics.totalUsed,
            remaining: metrics.remaining,
            utilizationPct: metrics.utilizationPct,
            entryCount: metrics.entryCount,
            avgEntryAmount: metrics.avgEntryAmount,
            peakEntryAmount: metrics.peakEntryAmount,
            topVendor: metrics.topVendor,
            status: metrics.status,
            generatedAt: serverTimestamp(),
          });
          opCount += 1;
          generatedLabels.push(`${quota.name} (${period})`);
        }
      }

      const currentCycleSum = round2(
        entries
          .filter(
            (e) =>
              e.quotaId === quota.id &&
              e.period === currentPeriod &&
              e.cycleSeq === 1
          )
          .reduce((acc, item) => acc + item.amount, 0)
      );

      if (opCount < 450) {
        batch.update(doc(db, 'quotas', quota.id), {
          activePeriod: currentPeriod,
          cycleSeq: 1,
          usedInActivePeriod: currentCycleSum,
          lastResetAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        opCount += 1;
      }
    }

    if (opCount > 0) {
      await batch.commit();
    }
    return generatedLabels;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'monthlyReports');
  }
}

export async function seedCompanyCarExample(uid: string): Promise<void> {
  const currentPeriod = getCurrentPeriod();
  const prevPeriod = getPreviousPeriod(currentPeriod);
  const todayStr = getTodayDateStr();
  const currentDay = Number(todayStr.slice(8, 10));
  const d1 = `${currentPeriod}-${String(Math.max(1, Math.min(currentDay, 3))).padStart(2, '0')}`;
  const d2 = `${currentPeriod}-${String(Math.max(1, Math.min(currentDay, 9))).padStart(2, '0')}`;

  const quotaId = createClientDocId('q_car');
  const reportId = `${quotaId}_${prevPeriod}_c1`;

  try {
    const batch = writeBatch(db);

    batch.set(doc(db, 'quotas', quotaId), {
      ownerId: uid,
      name: 'Company Car Fuel',
      category: 'Fuel & Fleet',
      unit: 'lt',
      monthlyLimit: 150,
      usedInActivePeriod: 68.5,
      activePeriod: currentPeriod,
      cycleSeq: 1,
      alertThresholdPct: 80,
      notes: 'Fleet Sedan · Plate 34-QT-150 · Unleaded 95',
      status: 'active',
      lastResetAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const sampleEntries = [
      {
        id: createClientDocId('e'),
        amount: 44.0,
        period: prevPeriod,
        occurredAt: `${prevPeriod}-04`,
        vendorOrSource: 'Shell Station #14',
        note: 'Initial monthly fill-up',
      },
      {
        id: createClientDocId('e'),
        amount: 48.5,
        period: prevPeriod,
        occurredAt: `${prevPeriod}-15`,
        vendorOrSource: 'BP Highway North',
        note: 'Regional client visit route',
      },
      {
        id: createClientDocId('e'),
        amount: 42.0,
        period: prevPeriod,
        occurredAt: `${prevPeriod}-26`,
        vendorOrSource: 'TotalEnergies City',
        note: 'Month-end top-off',
      },
      {
        id: createClientDocId('e'),
        amount: 36.5,
        period: currentPeriod,
        occurredAt: d1,
        vendorOrSource: 'Shell Station #14',
        note: 'Full tank commute cycle',
      },
      {
        id: createClientDocId('e'),
        amount: 32.0,
        period: currentPeriod,
        occurredAt: d2,
        vendorOrSource: 'Opet Express',
        note: 'Mid-month refill',
      },
    ];

    for (const item of sampleEntries) {
      batch.set(doc(db, 'usageEntries', item.id), {
        ownerId: uid,
        quotaId,
        quotaName: 'Company Car Fuel',
        unit: 'lt',
        amount: item.amount,
        period: item.period,
        cycleSeq: 1,
        occurredAt: item.occurredAt,
        vendorOrSource: item.vendorOrSource,
        note: item.note,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'monthlyReports', reportId), {
      ownerId: uid,
      quotaId,
      quotaName: 'Company Car Fuel',
      category: 'Fuel & Fleet',
      unit: 'lt',
      period: prevPeriod,
      cycleSeq: 1,
      resetType: 'auto',
      monthlyLimit: 150,
      totalUsed: 134.5,
      remaining: 15.5,
      utilizationPct: 89.67,
      entryCount: 3,
      avgEntryAmount: 44.83,
      peakEntryAmount: 48.5,
      topVendor: 'BP Highway North',
      status: 'near_limit',
      generatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'users', uid), {
      hasSeededDemo: true,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'quotas');
  }
}
