import React, { useMemo, useRef, useState } from 'react';
import {
  Archive,
  CalendarClock,
  Check,
  Download,
  FileBarChart2,
  FolderKanban,
  Gauge,
  ListOrdered,
  LogOut,
  Menu,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useQuotaContext } from '../context/QuotaContext';
import { CATEGORY_LABELS } from '../i18n/translations';
import {
  formatAmount,
  formatDateShort,
  formatPeriodLabel,
  getCurrentPeriod,
  getDaysRemainingInMonth,
  getNextPeriod,
  getTodayDateStr,
  round2,
} from '../lib/period';
import {
  closeCycleAndResetNow,
  deleteQuotaCascade,
  deleteUsageEntry,
  logUsageEntry,
  seedCompanyCarExample,
  updateQuota,
} from '../lib/quotaService';
import { QUOTA_CONSTRAINTS, type Quota, type UsageEntry } from '../types/quota';
import { LanguageSwitch } from './LanguageSwitch';
import { LogUsageModal } from './LogUsageModal';
import { QuotaChart } from './QuotaChart';
import { QuotaFormModal } from './QuotaFormModal';
import { ReportsView } from './ReportsView';

type NavTab = 'overview' | 'ledger' | 'reports' | 'quotas';

export function DashboardWorkspace() {
  const { lang, t } = useLanguage();
  const {
    user,
    profile,
    dataLoading,
    quotas,
    entries,
    reports,
    rolloverNotice,
    dismissRolloverNotice,
    signOutUser,
  } = useQuotaContext();

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [selectedQuotaId, setSelectedQuotaId] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Modals & confirmations
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [quotaModalOpen, setQuotaModalOpen] = useState(false);
  const [editingQuota, setEditingQuota] = useState<Quota | null>(null);
  const [confirmResetQuota, setConfirmResetQuota] = useState<Quota | null>(null);
  const [confirmDeleteQuota, setConfirmDeleteQuota] = useState<Quota | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  // Toast feedback
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  // Ledger filters
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerQuotaFilter, setLedgerQuotaFilter] = useState('all');
  const [ledgerPeriodFilter, setLedgerPeriodFilter] = useState('all');

  // Inline Quick Log state
  const [quickAmount, setQuickAmount] = useState('');
  const [quickNote, setQuickNote] = useState('');
  const [quickDate, setQuickDate] = useState(getTodayDateStr());
  const [quickSubmitting, setQuickSubmitting] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const quickAmountInputRef = useRef<HTMLInputElement | null>(null);

  const navItems: Array<{ id: NavTab; label: string; icon: typeof Gauge }> = [
    { id: 'overview', label: t.nav.overview, icon: Gauge },
    { id: 'ledger', label: t.nav.ledger, icon: ListOrdered },
    { id: 'reports', label: t.nav.reports, icon: FileBarChart2 },
    { id: 'quotas', label: t.nav.quotas, icon: FolderKanban },
  ];

  const uid = user?.uid ?? '';
  const activeQuotas = useMemo(
    () => quotas.filter((q) => q.status === 'active'),
    [quotas]
  );

  const focusedQuota = useMemo(() => {
    if (quotas.length === 0) return null;
    return (
      quotas.find((q) => q.id === selectedQuotaId) ??
      activeQuotas[0] ??
      quotas[0]
    );
  }, [quotas, activeQuotas, selectedQuotaId]);

  const focusedQuotaCycleEntries = useMemo(() => {
    if (!focusedQuota) return [];
    return entries.filter(
      (e) =>
        e.quotaId === focusedQuota.id &&
        e.period === focusedQuota.activePeriod &&
        e.cycleSeq === focusedQuota.cycleSeq
    );
  }, [entries, focusedQuota]);

  const availablePeriods = useMemo(() => {
    const set = new Set<string>();
    for (const e of entries) set.add(e.period);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [entries]);

  const filteredLedgerEntries = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return entries.filter((entry) => {
      if (ledgerQuotaFilter !== 'all' && entry.quotaId !== ledgerQuotaFilter) {
        return false;
      }
      if (ledgerPeriodFilter !== 'all' && entry.period !== ledgerPeriodFilter) {
        return false;
      }
      if (
        q &&
        !entry.vendorOrSource.toLowerCase().includes(q) &&
        !entry.note.toLowerCase().includes(q) &&
        !entry.quotaName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [entries, ledgerQuotaFilter, ledgerPeriodFilter, ledgerSearch]);

  const showToast = (msg: string) => {
    setFeedbackMessage(msg);
    window.setTimeout(() => {
      setFeedbackMessage((curr) => (curr === msg ? null : curr));
    }, 4500);
  };

  const handleQuickLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !focusedQuota) return;
    if (focusedQuota.status !== 'active') {
      setQuickError(t.overview.errReactivate);
      return;
    }
    const parsed = Number(quickAmount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setQuickError(t.overview.errPositiveAmount);
      quickAmountInputRef.current?.focus();
      return;
    }

    setQuickSubmitting(true);
    setQuickError(null);
    try {
      await logUsageEntry(uid, focusedQuota, {
        quotaId: focusedQuota.id,
        amount: parsed,
        occurredAt: quickDate || getTodayDateStr(),
        vendorOrSource: '',
        note: quickNote.trim(),
      });
      setQuickAmount('');
      setQuickNote('');
      showToast(
        t.toasts.subtracted(
          formatAmount(parsed, lang),
          focusedQuota.unit,
          focusedQuota.name
        )
      );
      quickAmountInputRef.current?.focus();
    } catch (err) {
      setQuickError(err instanceof Error ? err.message : t.common.unexpectedError);
    } finally {
      setQuickSubmitting(false);
    }
  };

  const handleSeedDemo = async () => {
    if (!uid) return;
    setBusyAction(true);
    try {
      await seedCompanyCarExample(uid);
      showToast(t.toasts.seeded);
    } finally {
      setBusyAction(false);
    }
  };

  const handleCloseCycleNow = async () => {
    if (!uid || !confirmResetQuota) return;
    setBusyAction(true);
    try {
      const cycleEntries = entries.filter(
        (e) =>
          e.quotaId === confirmResetQuota.id &&
          e.period === confirmResetQuota.activePeriod &&
          e.cycleSeq === confirmResetQuota.cycleSeq
      );
      await closeCycleAndResetNow(uid, confirmResetQuota, cycleEntries);
      showToast(t.toasts.closedCycle(confirmResetQuota.name, confirmResetQuota.unit));
      setConfirmResetQuota(null);
      setActiveTab('reports');
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteQuota = async () => {
    if (!uid || !confirmDeleteQuota) return;
    setBusyAction(true);
    try {
      await deleteQuotaCascade(uid, confirmDeleteQuota.id);
      if (selectedQuotaId === confirmDeleteQuota.id) {
        setSelectedQuotaId(null);
      }
      showToast(t.toasts.deletedQuota(confirmDeleteQuota.name));
      setConfirmDeleteQuota(null);
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteEntry = async (entry: UsageEntry) => {
    const parent = quotas.find((q) => q.id === entry.quotaId);
    await deleteUsageEntry(entry, parent);
    showToast(t.toasts.removedEntry(formatAmount(entry.amount, lang), entry.unit));
  };

  const handleToggleArchiveQuota = async (quota: Quota) => {
    const nextStatus = quota.status === 'active' ? 'archived' : 'active';
    await updateQuota(quota.id, {
      name: quota.name,
      category: quota.category,
      unit: quota.unit,
      monthlyLimit: quota.monthlyLimit,
      alertThresholdPct: quota.alertThresholdPct,
      notes: quota.notes,
      status: nextStatus,
    });
    showToast(
      nextStatus === 'archived'
        ? t.toasts.archivedQuota(quota.name)
        : t.toasts.activatedQuota(quota.name)
    );
  };

  const handleExportLedgerCsv = () => {
    const rows = [
      [
        t.ledger.colDate,
        t.ledger.colQuota,
        t.overview.colDetails,
        t.ledger.colAmount,
        t.modals.unit,
      ].join(','),
      ...filteredLedgerEntries.map((e) => {
        const detail = [e.vendorOrSource, e.note]
          .filter((part) => part && part.trim().length > 0)
          .join(' · ');
        return [
          e.occurredAt,
          `"${e.quotaName.replace(/"/g, '""')}"`,
          `"${(detail || t.common.usageEntryFallback).replace(/"/g, '""')}"`,
          e.amount,
          e.unit,
        ].join(',');
      }),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `quotal-ledger-${getCurrentPeriod()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const currentTabTitle =
    navItems.find((i) => i.id === activeTab)?.label ?? t.nav.overview;

  const daysLeft = getDaysRemainingInMonth();
  const nextMonthLabel = formatPeriodLabel(getNextPeriod(getCurrentPeriod()), true, lang);

  const focusedRemaining = focusedQuota
    ? round2(focusedQuota.monthlyLimit - focusedQuota.usedInActivePeriod)
    : 0;
  const focusedPct =
    focusedQuota && focusedQuota.monthlyLimit > 0
      ? round2((focusedQuota.usedInActivePeriod / focusedQuota.monthlyLimit) * 100)
      : 0;
  const focusedStatus = !focusedQuota
    ? 'nominal'
    : focusedRemaining < 0
      ? 'exceeded'
      : focusedPct >= focusedQuota.alertThresholdPct
        ? 'warning'
        : 'nominal';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Left Sidebar (256px) */}
      <aside
        className={`no-print fixed lg:sticky top-0 left-0 z-40 h-screen w-64 bg-white border-r border-slate-200 flex flex-col justify-between transition-transform duration-150 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex flex-col min-h-0 flex-1">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xl font-bold tracking-tight text-slate-900 font-display whitespace-nowrap">
              {t.common.brand}
            </span>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label={t.common.close}
              className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.id === 'reports' && reports.length > 0 && (
                    <span
                      className={`text-xs font-mono tabular-nums ${
                        isActive ? 'text-slate-300' : 'text-slate-400'
                      }`}
                    >
                      {reports.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Active Quotas Quick Switcher */}
          <div className="px-4 pt-4 pb-2 border-t border-slate-100 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              {t.nav.activeQuotas}
            </span>
            <button
              type="button"
              onClick={() => {
                setEditingQuota(null);
                setQuotaModalOpen(true);
              }}
              aria-label={t.nav.newQuota}
              className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="px-3 pb-4 overflow-y-auto flex-1 space-y-1">
            {activeQuotas.length === 0 ? (
              <p className="px-2 py-2 text-xs text-slate-400">
                {t.nav.noActiveQuotas}
              </p>
            ) : (
              activeQuotas.map((q) => {
                const rem = round2(q.monthlyLimit - q.usedInActivePeriod);
                const selected = focusedQuota?.id === q.id && activeTab === 'overview';
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => {
                      setSelectedQuotaId(q.id);
                      setActiveTab('overview');
                      setMobileNavOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg transition-colors ${
                      selected
                        ? 'bg-slate-100 text-slate-900'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium truncate">{q.name}</span>
                      <span
                        className={`text-xs font-mono tabular-nums shrink-0 ${
                          rem < 0 ? 'text-red-700 font-semibold' : 'text-slate-500'
                        }`}
                      >
                        {formatAmount(rem, lang)} {q.unit}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Account & Language Footer */}
        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-500">{t.common.language}</span>
            <LanguageSwitch />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900 truncate">
              {profile?.displayName || user?.displayName || t.nav.workspaceUser}
            </p>
            <p className="text-xs text-slate-500 truncate">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            {t.nav.signOut}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, 1 primary CTA on right */}
        <header className="no-print sticky top-0 z-30 bg-white border-b border-slate-200 px-5 lg:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-500">{t.nav.workspaceBreadcrumb}</span>
              <span className="text-slate-300">/</span>
              <span className="font-semibold text-slate-900 truncate">
                {activeTab === 'overview' && focusedQuota
                  ? focusedQuota.name
                  : currentTabTitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="lg:hidden">
              <LanguageSwitch />
            </div>
            <button
              type="button"
              onClick={() => {
                if (activeQuotas.length === 0) {
                  setEditingQuota(null);
                  setQuotaModalOpen(true);
                } else if (activeTab === 'overview') {
                  quickAmountInputRef.current?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'center',
                  });
                  quickAmountInputRef.current?.focus();
                } else {
                  setLogModalOpen(true);
                }
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              {activeQuotas.length === 0 ? t.nav.newQuota : t.nav.logUsage}
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
          {/* Auto-Rollover Notice Banner */}
          {rolloverNotice.length > 0 && (
            <div className="no-print bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 text-sm">
                <CalendarClock className="w-4 h-4 text-emerald-700 shrink-0" />
                <p className="text-slate-700">
                  {t.overview.rolloverBannerPrefix}{' '}
                  <span className="font-medium text-slate-900">
                    {rolloverNotice.join(', ')}
                  </span>
                  .
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('reports');
                    dismissRolloverNotice();
                  }}
                  className="text-xs font-medium text-slate-900 underline underline-offset-2 whitespace-nowrap"
                >
                  {t.overview.viewReports}
                </button>
                <button
                  type="button"
                  onClick={dismissRolloverNotice}
                  aria-label={t.common.close}
                  className="p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Action Toast */}
          {feedbackMessage && (
            <div className="no-print bg-slate-900 text-white rounded-xl px-4 py-3 text-sm flex items-center justify-between gap-4">
              <span className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{feedbackMessage}</span>
              </span>
              <button
                type="button"
                onClick={() => setFeedbackMessage(null)}
                aria-label={t.common.close}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Loading State */}
          {dataLoading ? (
            <div className="space-y-6" aria-busy="true">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-24 bg-white border border-slate-200 rounded-xl p-5 animate-pulse"
                  />
                ))}
              </div>
              <div className="h-72 bg-white border border-slate-200 rounded-xl p-6 animate-pulse" />
            </div>
          ) : quotas.length === 0 ? (
            /* Empty State */
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-5 max-w-2xl mx-auto mt-6">
              <div className="space-y-2">
                <h1 className="text-2xl font-bold text-slate-900 font-display">
                  {t.overview.emptyTitle}
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed max-w-lg mx-auto">
                  {t.overview.emptyDesc}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingQuota(null);
                    setQuotaModalOpen(true);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  {t.overview.createCustomQuota}
                </button>
                {!profile?.hasSeededDemo && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleSeedDemo()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    {busyAction ? t.overview.loadingExample : t.overview.loadSample}
                  </button>
                )}
              </div>
            </div>
          ) : activeTab === 'overview' && focusedQuota ? (
            /* OVERVIEW TAB */
            <div className="space-y-6">
              {/* Quota Switcher + Cycle Actions */}
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  {quotas.map((q) => {
                    const isFocused = q.id === focusedQuota.id;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => setSelectedQuotaId(q.id)}
                        className={`px-3.5 py-2 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap ${
                          isFocused
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {q.name}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingQuota(null);
                      setQuotaModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-600 bg-white border border-dashed border-slate-300 rounded-lg hover:text-slate-900 hover:border-slate-400 transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {t.nav.newQuota}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingQuota(focusedQuota);
                      setQuotaModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    {t.overview.editQuota}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetQuota(focusedQuota)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {t.overview.closePeriodReset}
                  </button>
                </div>
              </div>

              {/* Open Quick Log Entrance */}
              {(() => {
                const parsedQuick = Number(quickAmount);
                const hasQuickAmount = Number.isFinite(parsedQuick) && parsedQuick > 0;
                const isActiveCycleDate = quickDate.slice(0, 7) === focusedQuota.activePeriod;
                const afterUsed = round2(
                  focusedQuota.usedInActivePeriod +
                    (hasQuickAmount && isActiveCycleDate ? parsedQuick : 0)
                );
                const afterRemaining = round2(focusedQuota.monthlyLimit - afterUsed);
                const afterPct =
                  focusedQuota.monthlyLimit > 0
                    ? round2((afterUsed / focusedQuota.monthlyLimit) * 100)
                    : 0;
                const quickPresets = [0.1, 0.2, 0.3]
                  .map((ratio) => round2(focusedQuota.monthlyLimit * ratio))
                  .filter((val, idx, arr) => val > 0 && arr.indexOf(val) === idx);

                return (
                  <section
                    aria-label={t.overview.quickLogPrefix}
                    className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm font-semibold text-slate-900">
                          {t.overview.quickLogPrefix} · {focusedQuota.name}
                        </h2>
                        {focusedQuota.status === 'archived' && (
                          <span className="text-xs text-amber-700 font-medium">
                            {t.common.archived}
                          </span>
                        )}
                      </div>

                      <div className="text-xs font-mono tabular-nums">
                        {hasQuickAmount && isActiveCycleDate ? (
                          <span
                            className={
                              afterRemaining < 0
                                ? 'text-red-700 font-semibold'
                                : afterPct >= focusedQuota.alertThresholdPct
                                  ? 'text-amber-700 font-semibold'
                                  : 'text-emerald-700 font-semibold'
                            }
                          >
                            {t.overview.afterEntry} {afterRemaining < 0 ? '-' : ''}
                            {formatAmount(Math.abs(afterRemaining), lang)} {focusedQuota.unit}{' '}
                            {t.common.left} ({afterPct.toFixed(1)}% {t.common.used})
                          </span>
                        ) : (
                          <span className="text-slate-500">
                            {t.overview.available} {focusedRemaining < 0 ? '-' : ''}
                            {formatAmount(Math.abs(focusedRemaining), lang)} {focusedQuota.unit}
                          </span>
                        )}
                      </div>
                    </div>

                    {quickError && (
                      <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                        {quickError}
                      </p>
                    )}

                    <form
                      onSubmit={(e) => void handleQuickLog(e)}
                      className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5"
                    >
                      <div className="relative md:w-44 shrink-0">
                        <input
                          ref={quickAmountInputRef}
                          type="number"
                          step="0.01"
                          min="0.01"
                          max={QUOTA_CONSTRAINTS.MAX_AMOUNT}
                          placeholder="0.00"
                          aria-label={`${t.modals.amountLabel} (${focusedQuota.unit})`}
                          value={quickAmount}
                          onChange={(e) => {
                            setQuickAmount(e.target.value);
                            if (quickError) setQuickError(null);
                          }}
                          disabled={focusedQuota.status !== 'active' || quickSubmitting}
                          className="w-full pl-3.5 pr-12 py-2.5 text-base font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 disabled:bg-slate-50"
                        />
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-500">
                          {focusedQuota.unit}
                        </span>
                      </div>

                      <input
                        type="text"
                        maxLength={QUOTA_CONSTRAINTS.NOTE_MAX}
                        placeholder={t.overview.optionalNotePlaceholder}
                        aria-label={t.modals.noteOptional}
                        value={quickNote}
                        onChange={(e) => setQuickNote(e.target.value)}
                        disabled={focusedQuota.status !== 'active' || quickSubmitting}
                        className="flex-1 min-w-0 px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 disabled:bg-slate-50"
                      />

                      <input
                        type="date"
                        aria-label={t.modals.dateLabel}
                        value={quickDate}
                        onChange={(e) => setQuickDate(e.target.value)}
                        disabled={focusedQuota.status !== 'active' || quickSubmitting}
                        className="md:w-40 shrink-0 px-3 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 disabled:bg-slate-50"
                      />

                      <button
                        type="submit"
                        disabled={focusedQuota.status !== 'active' || quickSubmitting}
                        aria-label={`${t.overview.subtractUsageTitle} — ${focusedQuota.name}`}
                        title={t.overview.subtractUsageTitle}
                        className="inline-flex items-center justify-center min-h-[44px] md:w-12 px-4 md:px-0 bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors shrink-0 cursor-pointer"
                      >
                        <Plus className="w-5 h-5" />
                        <span className="ml-1.5 text-sm font-medium md:hidden">
                          {quickSubmitting ? t.common.saving : t.overview.subtractMobileBtn}
                        </span>
                      </button>
                    </form>

                    {quickPresets.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
                        <span className="text-slate-500">{t.overview.quickAmounts}</span>
                        {quickPresets.map((presetVal) => (
                          <button
                            key={presetVal}
                            type="button"
                            disabled={focusedQuota.status !== 'active'}
                            onClick={() => {
                              setQuickAmount(String(presetVal));
                              setQuickError(null);
                              quickAmountInputRef.current?.focus();
                            }}
                            className="px-2.5 py-1 font-mono tabular-nums text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap"
                          >
                            {formatAmount(presetVal, lang)} {focusedQuota.unit}
                          </button>
                        ))}
                      </div>
                    )}
                  </section>
                );
              })()}

              {/* 4-Column KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">{t.overview.remainingBalance}</p>
                  <p
                    className={`text-2xl font-mono tabular-nums font-semibold mt-1.5 ${
                      focusedStatus === 'exceeded'
                        ? 'text-red-700'
                        : focusedStatus === 'warning'
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                    }`}
                  >
                    {focusedRemaining < 0 ? '-' : ''}
                    {formatAmount(Math.abs(focusedRemaining), lang)} {focusedQuota.unit}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {focusedStatus === 'exceeded'
                      ? t.overview.overMonthlyLimit
                      : focusedStatus === 'warning'
                        ? `${t.overview.nearLimit} (≥ ${focusedQuota.alertThresholdPct}%)`
                        : t.overview.withinAllowance}
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">{t.overview.usedThisCycle}</p>
                  <p className="text-2xl font-mono tabular-nums font-semibold text-slate-900 mt-1.5">
                    {formatAmount(focusedQuota.usedInActivePeriod, lang)} {focusedQuota.unit}
                  </p>
                  <p className="text-xs font-mono tabular-nums text-slate-500 mt-1">
                    {focusedPct.toFixed(1)}% {t.overview.ofLimit} · {focusedQuotaCycleEntries.length}{' '}
                    {t.common.entries}
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">{t.overview.monthlyAllowance}</p>
                  <p className="text-2xl font-mono tabular-nums font-semibold text-slate-900 mt-1.5">
                    {formatAmount(focusedQuota.monthlyLimit, lang)} {focusedQuota.unit}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {CATEGORY_LABELS[lang][focusedQuota.category]} · {t.overview.warnAt}{' '}
                    {focusedQuota.alertThresholdPct}%
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">{t.overview.activeCycle}</p>
                  <p className="text-2xl font-mono tabular-nums font-semibold text-slate-900 mt-1.5">
                    {daysLeft}{' '}
                    {daysLeft === 1 ? t.common.daysSingular : t.common.daysPlural}{' '}
                    {t.common.left}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {formatPeriodLabel(focusedQuota.activePeriod, true, lang)} ·{' '}
                    {t.overview.autoResets} {nextMonthLabel.split(' ')[0]} 1
                  </p>
                </div>
              </div>

              {/* Allowance Gauge + Daily Consumption Chart */}
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">
                        {focusedQuota.name} —{' '}
                        {formatPeriodLabel(focusedQuota.activePeriod, false, lang)}
                        {focusedQuota.cycleSeq > 1
                          ? ` (${t.common.cycleLabel} #${focusedQuota.cycleSeq})`
                          : ''}
                      </h2>
                      {focusedQuota.notes && (
                        <p className="text-xs text-slate-500 mt-0.5">{focusedQuota.notes}</p>
                      )}
                    </div>
                    <span className="text-xs font-mono tabular-nums text-slate-600">
                      {formatAmount(focusedQuota.usedInActivePeriod, lang)} /{' '}
                      {formatAmount(focusedQuota.monthlyLimit, lang)} {focusedQuota.unit}
                    </span>
                  </div>

                  {/* Progress Track with Threshold Marker */}
                  <div className="relative w-full h-3 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-200 ${
                        focusedStatus === 'exceeded'
                          ? 'bg-red-600'
                          : focusedStatus === 'warning'
                            ? 'bg-amber-600'
                            : 'bg-emerald-600'
                      }`}
                      style={{ width: `${Math.min(100, focusedPct)}%` }}
                    />
                    <div
                      className="absolute top-0 bottom-0 w-0.5 bg-slate-900/40"
                      style={{ left: `${Math.min(99, focusedQuota.alertThresholdPct)}%` }}
                      title={`${t.overview.warnAt} ${focusedQuota.alertThresholdPct}%`}
                    />
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-5">
                  <QuotaChart quota={focusedQuota} entries={entries} />
                </div>
              </div>

              {/* Recent Entries for Selected Quota */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      {t.overview.currentCycleEntries}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {t.overview.currentCycleSub} {focusedQuota.name}.
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {focusedQuotaCycleEntries.length}{' '}
                    {focusedQuotaCycleEntries.length === 1
                      ? t.common.entry
                      : t.common.entries}
                  </span>
                </div>

                {focusedQuotaCycleEntries.length === 0 ? (
                  <div className="p-8 text-center space-y-2">
                    <p className="text-sm text-slate-600">
                      {t.overview.noCycleEntries}
                    </p>
                    <p className="text-xs text-slate-500">
                      {t.overview.noCycleEntriesHintPrefix}{' '}
                      <span className="font-mono font-semibold text-slate-900">+</span>{' '}
                      {t.overview.noCycleEntriesHintSuffix}
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left border-collapse">
                      <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-6 font-medium">{t.overview.colDate}</th>
                          <th className="py-2.5 px-4 font-medium">{t.overview.colDetails}</th>
                          <th className="py-2.5 px-4 font-medium text-right">
                            {t.overview.colSubtracted}
                          </th>
                          <th className="py-2.5 px-6 font-medium text-right">
                            {t.overview.colAction}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {focusedQuotaCycleEntries.map((entry) => {
                          const detail = [entry.vendorOrSource, entry.note]
                            .filter((part) => part && part.trim().length > 0)
                            .join(' · ');
                          return (
                            <tr key={entry.id} className="hover:bg-slate-50/70">
                              <td className="py-3 px-6 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                                {formatDateShort(entry.occurredAt, lang)}
                              </td>
                              <td className="py-3 px-4 text-slate-700 max-w-md truncate">
                                {detail || t.common.usageEntryFallback}
                              </td>
                              <td className="py-3 px-4 font-mono tabular-nums font-semibold text-slate-900 text-right whitespace-nowrap">
                                -{formatAmount(entry.amount, lang)} {entry.unit}
                              </td>
                              <td className="py-3 px-6 text-right">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteEntry(entry)}
                                  aria-label={`${t.common.delete} ${formatAmount(entry.amount, lang)} ${entry.unit}`}
                                  className="p-1.5 text-slate-400 hover:text-red-700 rounded-md hover:bg-red-50 transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ) : activeTab === 'ledger' ? (
            /* USAGE LEDGER TAB */
            <div className="space-y-5">
              <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[240px]">
                  <div className="relative flex-1 min-w-[200px] max-w-xs">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder={t.ledger.searchPlaceholder}
                      value={ledgerSearch}
                      onChange={(e) => setLedgerSearch(e.target.value)}
                      className="w-full pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>

                  <select
                    aria-label={t.ledger.allQuotas}
                    value={ledgerQuotaFilter}
                    onChange={(e) => setLedgerQuotaFilter(e.target.value)}
                    className="px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  >
                    <option value="all">{t.ledger.allQuotas}</option>
                    {quotas.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.name}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label={t.ledger.allMonths}
                    value={ledgerPeriodFilter}
                    onChange={(e) => setLedgerPeriodFilter(e.target.value)}
                    className="px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  >
                    <option value="all">{t.ledger.allMonths}</option>
                    {availablePeriods.map((p) => (
                      <option key={p} value={p}>
                        {formatPeriodLabel(p, false, lang)}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleExportLedgerCsv}
                  disabled={filteredLedgerEntries.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t.common.exportCsv}
                </button>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                {filteredLedgerEntries.length === 0 ? (
                  <div className="p-10 text-center space-y-2">
                    <p className="text-sm font-medium text-slate-900">
                      {t.ledger.emptyTitle}
                    </p>
                    <p className="text-xs text-slate-500">
                      {t.ledger.emptyDesc}
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left border-collapse">
                      <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="py-3 px-5 font-medium">{t.ledger.colDate}</th>
                          <th className="py-3 px-4 font-medium">{t.ledger.colQuota}</th>
                          <th className="py-3 px-4 font-medium">{t.ledger.colDetails}</th>
                          <th className="py-3 px-4 font-medium text-right">
                            {t.ledger.colAmount}
                          </th>
                          <th className="py-3 px-5 font-medium text-right">
                            {t.ledger.colAction}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredLedgerEntries.map((entry) => {
                          const detail = [entry.vendorOrSource, entry.note]
                            .filter((part) => part && part.trim().length > 0)
                            .join(' · ');
                          return (
                            <tr key={entry.id} className="hover:bg-slate-50/70">
                              <td className="py-3 px-5 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                                {formatDateShort(entry.occurredAt, lang)}
                              </td>
                              <td className="py-3 px-4 text-slate-700 font-medium whitespace-nowrap">
                                {entry.quotaName}
                              </td>
                              <td className="py-3 px-4 text-slate-600 max-w-xs truncate">
                                {detail || t.common.usageEntryFallback}
                              </td>
                              <td className="py-3 px-4 font-mono tabular-nums font-semibold text-slate-900 text-right whitespace-nowrap">
                                -{formatAmount(entry.amount, lang)} {entry.unit}
                              </td>
                              <td className="py-3 px-5 text-right">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteEntry(entry)}
                                  aria-label={`${t.common.delete} ${formatAmount(entry.amount, lang)} ${entry.unit}`}
                                  className="p-1.5 text-slate-400 hover:text-red-700 rounded-md hover:bg-red-50 transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ) : activeTab === 'reports' ? (
            /* MONTHLY REPORTS TAB */
            <ReportsView
              reports={reports}
              quotas={quotas}
              entries={entries}
            />
          ) : (
            /* MANAGE QUOTAS TAB */
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h1 className="text-lg font-semibold text-slate-900">
                    {t.manageQuotas.title}
                  </h1>
                  <p className="text-xs text-slate-500">
                    {t.manageQuotas.subtitle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingQuota(null);
                    setQuotaModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {t.nav.newQuota}
                </button>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left border-collapse">
                    <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-3 px-5 font-medium">{t.manageQuotas.colQuota}</th>
                        <th className="py-3 px-4 font-medium">{t.manageQuotas.colCategory}</th>
                        <th className="py-3 px-4 font-medium">
                          {t.manageQuotas.colActiveMonth}
                        </th>
                        <th className="py-3 px-4 font-medium text-right">
                          {t.manageQuotas.colUsedLimit}
                        </th>
                        <th className="py-3 px-4 font-medium text-right">
                          {t.manageQuotas.colRemaining}
                        </th>
                        <th className="py-3 px-5 font-medium text-right">
                          {t.manageQuotas.colActions}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {quotas.map((q) => {
                        const rem = round2(q.monthlyLimit - q.usedInActivePeriod);
                        return (
                          <tr key={q.id} className="hover:bg-slate-50/70">
                            <td className="py-3.5 px-5">
                              <p className="font-medium text-slate-900">{q.name}</p>
                              <p className="text-xs text-slate-500">
                                {q.status === 'archived'
                                  ? t.common.archived
                                  : t.common.active}
                                {q.notes ? ` · ${q.notes}` : ''}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                              {CATEGORY_LABELS[lang][q.category]}
                            </td>
                            <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                              {formatPeriodLabel(q.activePeriod, true, lang)}
                              {q.cycleSeq > 1 ? ` #${q.cycleSeq}` : ''}
                            </td>
                            <td className="py-3.5 px-4 font-mono tabular-nums text-right text-slate-700 whitespace-nowrap">
                              {formatAmount(q.usedInActivePeriod, lang)} /{' '}
                              {formatAmount(q.monthlyLimit, lang)} {q.unit}
                            </td>
                            <td
                              className={`py-3.5 px-4 font-mono tabular-nums font-semibold text-right whitespace-nowrap ${
                                rem < 0 ? 'text-red-700' : 'text-emerald-700'
                              }`}
                            >
                              {formatAmount(rem, lang)} {q.unit}
                            </td>
                            <td className="py-3.5 px-5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingQuota(q);
                                    setQuotaModalOpen(true);
                                  }}
                                  aria-label={`${t.common.edit} ${q.name}`}
                                  className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 transition-colors"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleToggleArchiveQuota(q)}
                                  aria-label={q.name}
                                  className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 transition-colors"
                                >
                                  <Archive className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteQuota(q)}
                                  aria-label={`${t.common.delete} ${q.name}`}
                                  className="p-1.5 text-slate-500 hover:text-red-700 rounded-md hover:bg-red-50 transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Modals */}
      <LogUsageModal
        open={logModalOpen}
        uid={uid}
        quotas={quotas}
        defaultQuotaId={focusedQuota?.id ?? null}
        onClose={() => setLogModalOpen(false)}
        onSuccess={(msg) => showToast(msg)}
      />

      <QuotaFormModal
        open={quotaModalOpen}
        uid={uid}
        editingQuota={editingQuota}
        onClose={() => setQuotaModalOpen(false)}
        onSaved={(msg, createdId) => {
          if (createdId) {
            setSelectedQuotaId(createdId);
            setActiveTab('overview');
          }
          showToast(msg);
        }}
      />

      {/* Confirm Manual Period Close & Reset Modal */}
      {confirmResetQuota && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <h2 className="text-lg font-semibold text-slate-900">
              {t.modals.closeConfirmTitle}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {t.modals.closeConfirmBody1}{' '}
              <span className="font-semibold text-slate-900">{confirmResetQuota.name}</span> (
              {formatAmount(confirmResetQuota.usedInActivePeriod, lang)} {confirmResetQuota.unit}{' '}
              {t.modals.closeConfirmBody2}{' '}
              {formatAmount(confirmResetQuota.monthlyLimit, lang)} {confirmResetQuota.unit}.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmResetQuota(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleCloseCycleNow()}
                className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
              >
                {busyAction ? t.modals.closingBtn : t.modals.closeConfirmBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Quota Modal */}
      {confirmDeleteQuota && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <h2 className="text-lg font-semibold text-slate-900">
              {t.modals.deleteConfirmTitlePrefix} &ldquo;{confirmDeleteQuota.name}&rdquo;?
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {t.modals.deleteConfirmBody}
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteQuota(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleDeleteQuota()}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50"
              >
                {busyAction ? t.common.deleting : t.modals.deleteQuotaBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
