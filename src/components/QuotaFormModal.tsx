import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { CATEGORY_LABELS } from '../i18n/translations';
import { createQuota, updateQuota } from '../lib/quotaService';
import {
  QUOTA_CATEGORIES,
  QUOTA_CONSTRAINTS,
  type Quota,
  type QuotaCategory,
  type QuotaStatus,
} from '../types/quota';

interface QuotaFormModalProps {
  open: boolean;
  uid: string;
  editingQuota: Quota | null;
  onClose: () => void;
  onSaved: (message: string, createdId?: string) => void;
}

export function QuotaFormModal({
  open,
  uid,
  editingQuota,
  onClose,
  onSaved,
}: QuotaFormModalProps) {
  const { lang, t } = useLanguage();
  const [name, setName] = useState('');
  const [category, setCategory] = useState<QuotaCategory>('Fuel & Fleet');
  const [unit, setUnit] = useState('lt');
  const [monthlyLimit, setMonthlyLimit] = useState('150');
  const [alertThresholdPct, setAlertThresholdPct] = useState('80');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<QuotaStatus>('active');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingQuota) {
      setName(editingQuota.name);
      setCategory(editingQuota.category);
      setUnit(editingQuota.unit);
      setMonthlyLimit(String(editingQuota.monthlyLimit));
      setAlertThresholdPct(String(editingQuota.alertThresholdPct));
      setNotes(editingQuota.notes);
      setStatus(editingQuota.status);
    } else {
      setName('');
      setCategory('Fuel & Fleet');
      setUnit('lt');
      setMonthlyLimit('150');
      setAlertThresholdPct('80');
      setNotes('');
      setStatus('active');
    }
    setError(null);
  }, [open, editingQuota]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const limitNum = Number(monthlyLimit);
    const thresholdNum = Number(alertThresholdPct);

    if (!name.trim()) {
      setError(t.modals.errQuotaName);
      return;
    }
    if (!unit.trim()) {
      setError(t.modals.errQuotaUnit);
      return;
    }
    if (!Number.isFinite(limitNum) || limitNum <= 0) {
      setError(t.modals.errQuotaLimit);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      if (editingQuota) {
        await updateQuota(editingQuota.id, {
          name: name.trim(),
          category,
          unit: unit.trim(),
          monthlyLimit: limitNum,
          alertThresholdPct: Number.isFinite(thresholdNum) ? thresholdNum : 80,
          notes: notes.trim(),
          status,
        });
        onSaved(t.toasts.updatedQuota(name.trim()));
      } else {
        const createdId = await createQuota(uid, {
          name: name.trim(),
          category,
          unit: unit.trim(),
          monthlyLimit: limitNum,
          alertThresholdPct: Number.isFinite(thresholdNum) ? thresholdNum : 80,
          notes: notes.trim(),
          status: 'active',
        });
        onSaved(t.toasts.createdQuota(name.trim()), createdId);
      }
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
      aria-labelledby="quota-form-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 id="quota-form-title" className="text-lg font-semibold text-slate-900">
            {editingQuota ? t.modals.editQuotaTitle : t.modals.createQuotaTitle}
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
          {!editingQuota && (
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-slate-500">
                {t.modals.quickTemplates}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {t.presets.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setName(preset.name);
                      setCategory(preset.category);
                      setUnit(preset.unit);
                      setMonthlyLimit(String(preset.monthlyLimit));
                      setNotes(preset.notes);
                    }}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="q-name" className="block text-sm font-medium text-slate-700 mb-1.5">
              {t.modals.quotaName}
            </label>
            <input
              id="q-name"
              type="text"
              required
              maxLength={QUOTA_CONSTRAINTS.NAME_MAX}
              placeholder={t.modals.quotaNamePlaceholder}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="q-cat" className="block text-sm font-medium text-slate-700 mb-1.5">
                {t.modals.category}
              </label>
              <select
                id="q-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as QuotaCategory)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                {QUOTA_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[lang][cat]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="q-unit" className="block text-sm font-medium text-slate-700 mb-1.5">
                {t.modals.unit}
              </label>
              <input
                id="q-unit"
                type="text"
                required
                maxLength={QUOTA_CONSTRAINTS.UNIT_MAX}
                placeholder={t.modals.unitPlaceholder}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="q-limit" className="block text-sm font-medium text-slate-700 mb-1.5">
                {t.modals.monthlyLimit}
              </label>
              <input
                id="q-limit"
                type="number"
                step="0.01"
                min="0.01"
                max={QUOTA_CONSTRAINTS.MAX_LIMIT}
                required
                value={monthlyLimit}
                onChange={(e) => setMonthlyLimit(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="q-threshold"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                {t.modals.warningThreshold}
              </label>
              <input
                id="q-threshold"
                type="number"
                min={10}
                max={100}
                required
                value={alertThresholdPct}
                onChange={(e) => setAlertThresholdPct(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>

          {editingQuota && (
            <div>
              <label htmlFor="q-status" className="block text-sm font-medium text-slate-700 mb-1.5">
                {t.modals.status}
              </label>
              <select
                id="q-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as QuotaStatus)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                <option value="active">{t.modals.statusActiveOpt}</option>
                <option value="archived">{t.modals.statusArchivedOpt}</option>
              </select>
            </div>
          )}

          <div>
            <label htmlFor="q-notes" className="block text-sm font-medium text-slate-700 mb-1.5">
              {t.modals.descNotes}
            </label>
            <input
              id="q-notes"
              type="text"
              maxLength={QUOTA_CONSTRAINTS.NOTE_MAX}
              placeholder={t.modals.descNotesPlaceholder}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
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
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {submitting
                ? t.common.saving
                : editingQuota
                  ? t.modals.saveChanges
                  : t.modals.createQuotaBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
