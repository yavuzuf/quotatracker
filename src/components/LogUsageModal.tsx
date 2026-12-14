import React, { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { formatAmount, getTodayDateStr, round2 } from '../lib/period';
import { logUsageEntry } from '../lib/quotaService';
import { QUOTA_CONSTRAINTS, type Quota } from '../types/quota';

interface LogUsageModalProps {
  open: boolean;
  uid: string;
  quotas: Quota[];
  defaultQuotaId: string | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function LogUsageModal({
  open,
  uid,
  quotas,
  defaultQuotaId,
  onClose,
  onSuccess,
}: LogUsageModalProps) {
  const { lang, t } = useLanguage();
  const activeQuotas = quotas.filter((q) => q.status === 'active');

  const [quotaId, setQuotaId] = useState('');
  const [amount, setAmount] = useState('');
  const [occurredAt, setOccurredAt] = useState(getTodayDateStr());
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const preferred =
      activeQuotas.find((q) => q.id === defaultQuotaId)?.id ??
      activeQuotas[0]?.id ??
      '';
    setQuotaId(preferred);
    setAmount('');
    setOccurredAt(getTodayDateStr());
    setNote('');
    setError(null);
  }, [open, defaultQuotaId]);

  if (!open) return null;

  const selectedQuota = activeQuotas.find((q) => q.id === quotaId) ?? activeQuotas[0];
  const parsedAmount = Number(amount);
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount > 0;
  const isCurrentPeriodEntry =
    selectedQuota && occurredAt.slice(0, 7) === selectedQuota.activePeriod;

  const projectedUsed = selectedQuota
    ? round2(
        selectedQuota.usedInActivePeriod +
          (validAmount && isCurrentPeriodEntry ? parsedAmount : 0)
      )
    : 0;
  const projectedRemaining = selectedQuota
    ? round2(selectedQuota.monthlyLimit - projectedUsed)
    : 0;
  const projectedPct =
    selectedQuota && selectedQuota.monthlyLimit > 0
      ? round2((projectedUsed / selectedQuota.monthlyLimit) * 100)
      : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedQuota) {
      setError(t.modals.errCreateActiveFirst);
      return;
    }
    if (!validAmount) {
      setError(t.modals.errPositiveUsage);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await logUsageEntry(uid, selectedQuota, {
        quotaId: selectedQuota.id,
        amount: parsedAmount,
        occurredAt,
        vendorOrSource: '',
        note: note.trim(),
      });
      onSuccess(
        t.toasts.subtracted(
          formatAmount(parsedAmount, lang),
          selectedQuota.unit,
          selectedQuota.name
        )
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.unexpectedError);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="log-usage-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 id="log-usage-title" className="text-lg font-semibold text-slate-900">
            {t.modals.logTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="log-quota" className="block text-sm font-medium text-slate-700 mb-1.5">
              {t.modals.quotaLabel}
            </label>
            <select
              id="log-quota"
              value={quotaId}
              onChange={(e) => setQuotaId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              {activeQuotas.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.name} ({formatAmount(round2(q.monthlyLimit - q.usedInActivePeriod), lang)}{' '}
                  {q.unit} {t.common.left})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="log-amount" className="block text-sm font-medium text-slate-700 mb-1.5">
                {t.modals.amountLabel} ({selectedQuota?.unit ?? ''})
              </label>
              <input
                id="log-amount"
                type="number"
                step="0.01"
                min="0.01"
                max={QUOTA_CONSTRAINTS.MAX_AMOUNT}
                required
                autoFocus
                placeholder="42.5"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label htmlFor="log-date" className="block text-sm font-medium text-slate-700 mb-1.5">
                {t.modals.dateLabel}
              </label>
              <input
                id="log-date"
                type="date"
                required
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>

          {selectedQuota && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 text-xs space-y-1">
              {isCurrentPeriodEntry ? (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">
                      {t.modals.remainingAfter} ({selectedQuota.activePeriod})
                    </span>
                    <span
                      className={`font-mono tabular-nums font-semibold ${
                        projectedRemaining < 0
                          ? 'text-red-700'
                          : projectedPct >= selectedQuota.alertThresholdPct
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                      }`}
                    >
                      {formatAmount(projectedRemaining, lang)} {selectedQuota.unit} (
                      {projectedPct}% {t.common.used})
                    </span>
                  </div>
                  {projectedRemaining < 0 && (
                    <p className="text-red-700 font-medium">
                      {t.modals.exceedsPrefix}{' '}
                      {formatAmount(selectedQuota.monthlyLimit, lang)} {selectedQuota.unit}{' '}
                      {t.modals.exceedsMid}{' '}
                      {formatAmount(Math.abs(projectedRemaining), lang)} {selectedQuota.unit}.
                    </p>
                  )}
                </>
              ) : (
                <p className="text-slate-600">
                  {t.modals.historicalPrefix} ({occurredAt.slice(0, 7)}) —{' '}
                  {t.modals.historicalSuffix}
                </p>
              )}
            </div>
          )}

          <div>
            <label htmlFor="log-note" className="block text-sm font-medium text-slate-700 mb-1.5">
              {t.modals.noteOptional}
            </label>
            <input
              id="log-note"
              type="text"
              maxLength={QUOTA_CONSTRAINTS.NOTE_MAX}
              placeholder={t.modals.notePlaceholder}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting || activeQuotas.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              {submitting ? t.common.saving : t.modals.subtractBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
