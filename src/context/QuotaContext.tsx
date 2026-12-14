import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import { ensureUserProfile, rolloverExpiredQuotas } from '../lib/quotaService';
import type { MonthlyReport, Quota, UsageEntry, UserProfile } from '../types/quota';

interface QuotaContextValue {
  authReady: boolean;
  user: User | null;
  profile: UserProfile | null;
  dataLoading: boolean;
  quotas: Quota[];
  entries: UsageEntry[];
  reports: MonthlyReport[];
  rolloverNotice: string[];
  dismissRolloverNotice: () => void;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
}

const QuotaContext = createContext<QuotaContextValue | undefined>(undefined);

export function QuotaProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [quotas, setQuotas] = useState<Quota[]>([]);
  const [entries, setEntries] = useState<UsageEntry[]>([]);
  const [reports, setReports] = useState<MonthlyReport[]>([]);

  const [quotasLoaded, setQuotasLoaded] = useState(false);
  const [entriesLoaded, setEntriesLoaded] = useState(false);
  const [reportsLoaded, setReportsLoaded] = useState(false);
  const [rolloverNotice, setRolloverNotice] = useState<string[]>([]);
  const rolloverCheckedRef = useRef<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setProfile(null);
        setQuotas([]);
        setEntries([]);
        setReports([]);
        setQuotasLoaded(false);
        setEntriesLoaded(false);
        setReportsLoaded(false);
        rolloverCheckedRef.current = null;
      }
    });
    return unsub;
  }, []);

  const uid = user?.uid ?? null;

  useEffect(() => {
    if (!authReady || !user || !uid) return;
    let active = true;
    void ensureUserProfile(user).then((p) => {
      if (active) setProfile(p);
    });
    return () => {
      active = false;
    };
  }, [authReady, user, uid]);

  useEffect(() => {
    if (!authReady || !uid) return;

    const quotasQuery = query(
      collection(db, 'quotas'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const unsubQuotas = onSnapshot(
      quotasQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Quota);
        list.sort((a, b) => a.name.localeCompare(b.name));
        setQuotas(list);
        setQuotasLoaded(true);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'quotas');
      }
    );

    const entriesQuery = query(
      collection(db, 'usageEntries'),
      where('ownerId', '==', uid),
      limit(300)
    );
    const unsubEntries = onSnapshot(
      entriesQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as UsageEntry);
        list.sort((a, b) => {
          if (b.occurredAt !== a.occurredAt) {
            return b.occurredAt.localeCompare(a.occurredAt);
          }
          const bMs = b.createdAt?.toMillis() ?? 0;
          const aMs = a.createdAt?.toMillis() ?? 0;
          return bMs - aMs;
        });
        setEntries(list);
        setEntriesLoaded(true);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'usageEntries');
      }
    );

    const reportsQuery = query(
      collection(db, 'monthlyReports'),
      where('ownerId', '==', uid),
      limit(120)
    );
    const unsubReports = onSnapshot(
      reportsQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as MonthlyReport);
        list.sort((a, b) => {
          if (b.period !== a.period) return b.period.localeCompare(a.period);
          return b.cycleSeq - a.cycleSeq;
        });
        setReports(list);
        setReportsLoaded(true);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'monthlyReports');
      }
    );

    return () => {
      unsubQuotas();
      unsubEntries();
      unsubReports();
    };
  }, [authReady, uid]);

  const dataLoading = Boolean(
    uid && (!quotasLoaded || !entriesLoaded || !reportsLoaded)
  );

  useEffect(() => {
    if (!uid || dataLoading || quotas.length === 0) return;
    const rolloverKey = `${uid}:${quotas.map((q) => `${q.id}@${q.activePeriod}`).join(',')}`;
    if (rolloverCheckedRef.current === rolloverKey) return;
    rolloverCheckedRef.current = rolloverKey;

    void rolloverExpiredQuotas(uid, quotas, entries, reports).then((generated) => {
      if (generated.length > 0) {
        setRolloverNotice(generated);
      }
    });
  }, [uid, dataLoading, quotas, entries, reports]);

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    }
  };

  const signOutUser = async () => {
    await signOut(auth);
  };

  const value = useMemo<QuotaContextValue>(
    () => ({
      authReady,
      user,
      profile,
      dataLoading,
      quotas,
      entries,
      reports,
      rolloverNotice,
      dismissRolloverNotice: () => setRolloverNotice([]),
      authError,
      signInWithGoogle,
      signOutUser,
    }),
    [
      authReady,
      user,
      profile,
      dataLoading,
      quotas,
      entries,
      reports,
      rolloverNotice,
      authError,
    ]
  );

  return <QuotaContext.Provider value={value}>{children}</QuotaContext.Provider>;
}

export function useQuotaContext(): QuotaContextValue {
  const ctx = useContext(QuotaContext);
  if (!ctx) {
    throw new Error('useQuotaContext must be used inside QuotaProvider');
  }
  return ctx;
}
