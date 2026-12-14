import { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { CATEGORY_LABELS, REPORT_STATUS_LABELS } from '../i18n/translations';
import { formatAmount, formatDateShort, formatPeriodLabel } from '../lib/period';
import type { MonthlyReport, Quota, ReportStatus, UsageEntry } from '../types/quota';

interface ReportsViewProps {
  reports: MonthlyReport[];
  quotas: Quota[];
  entries: UsageEntry[];
  initialQuotaFilter?: string;
}

const STATUS_TEXT_CLASS: Record<ReportStatus, string> = {
  under_limit: 'text-emerald-700',
  near_limit: 'text-amber-700',
  exceeded: 'text-red-700',
};

function escapeCsvCell(val: string | number): string {
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function ReportsView({
  reports,
  quotas,
  entries,
  initialQuotaFilter = 'all',
}: ReportsViewProps) {
  const { lang, t } = useLanguage();
  const [quotaFilter, setQuotaFilter] = useState<string>(initialQuotaFilter);
  const [statusFilter, setStatusFilter] = useState<'all' | ReportStatus>('all');
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);

  const statusLabels = REPORT_STATUS_LABELS[lang];
  const categoryLabels = CATEGORY_LABELS[lang];

  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      if (quotaFilter !== 'all' && r.quotaId !== quotaFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      return true;
    });
  }, [reports, quotaFilter, statusFilter]);

  const activeReport = useMemo(() => {
    if (filteredReports.length === 0) return null;
    return (
      filteredReports.find((r) => r.id === selectedReportId) ?? filteredReports[0]
    );
  }, [filteredReports, selectedReportId]);

  const reportEntries = useMemo(() => {
    if (!activeReport) return [];
    return entries.filter(
      (e) =>
        e.quotaId === activeReport.quotaId &&
        e.period === activeReport.period &&
        e.cycleSeq === activeReport.cycleSeq
    );
  }, [activeReport, entries]);

  const handleExportCsv = (report: MonthlyReport, rows: UsageEntry[]) => {
    const lines: string[] = [
      [report.quotaName, formatPeriodLabel(report.period, false, lang)]
        .map(escapeCsvCell)
        .join(','),
      [
        t.modals.category,
        categoryLabels[report.category],
        t.modals.unit,
        report.unit,
      ]
        .map(escapeCsvCell)
        .join(','),
      [
        t.reports.monthlyLimit,
        report.monthlyLimit,
        t.reports.totalConsumed,
        report.totalUsed,
        t.reports.remaining,
        report.remaining,
      ]
        .map(escapeCsvCell)
        .join(','),
      [
        t.reports.utilization,
        `${report.utilizationPct}%`,
        t.modals.status,
        statusLabels[report.status],
        report.resetType === 'auto' ? t.reports.autoResetType : t.reports.manualCloseType,
      ]
        .map(escapeCsvCell)
        .join(','),
      '',
      [
        t.overview.colDate,
        t.overview.colDetails,
        `${t.modals.amountLabel} (${report.unit})`,
      ]
        .map(escapeCsvCell)
        .join(','),
      ...rows.map((row) => {
        const detail = [row.vendorOrSource, row.note]
          .filter((part) => part && part.trim().length > 0)
          .join(' · ');
        return [row.occurredAt, detail || t.common.usageEntryFallback, row.amount]
          .map(escapeCsvCell)
          .join(',');
      }),
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${report.quotaName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${report.period}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (reports.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
        <h2 className="text-lg font-semibold text-slate-900">
          {t.reports.emptyTitle}
        </h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          {t.reports.emptyDesc}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Filter Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="report-quota-filter" className="text-xs font-medium text-slate-500">
            {t.reports.quotaLabel}
          </label>
          <select
            id="report-quota-filter"
            value={quotaFilter}
            onChange={(e) => setQuotaFilter(e.target.value)}
            className="px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
          >
            <option value="all">
              {t.reports.allQuotas} ({reports.length})
            </option>
            {quotas.map((q) => (
              <option key={q.id} value={q.id}>
                {q.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(['all', 'under_limit', 'near_limit', 'exceeded'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === st
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st === 'all' ? t.reports.allStatuses : statusLabels[st]}
            </button>
          ))}
        </div>
      </div>

      {filteredReports.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
          {t.reports.noMatching}
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left List of Monthly Reports */}
          <div className="no-print lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
            {filteredReports.map((report) => {
              const isSelected = activeReport?.id === report.id;
              return (
                <button
                  key={report.id}
                  type="button"
                  onClick={() => setSelectedReportId(report.id)}
                  className={`w-full text-left px-5 py-4 transition-colors flex items-start justify-between gap-3 ${
                    isSelected ? 'bg-slate-50' : 'hover:bg-slate-50/70'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {formatPeriodLabel(report.period, false, lang)}
                      {report.cycleSeq > 1
                        ? ` · ${t.common.cycleLabel} #${report.cycleSeq}`
                        : ''}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {report.quotaName} · {report.entryCount} {t.common.entries}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-mono tabular-nums font-semibold text-slate-900">
                      {formatAmount(report.totalUsed, lang)} {report.unit}
                    </p>
                    <p className={`text-xs font-medium ${STATUS_TEXT_CLASS[report.status]}`}>
                      {statusLabels[report.status]}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Detailed Printable Report Sheet */}
          {activeReport && (
            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 lg:p-8 space-y-6 print-only-surface">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
                <div className="space-y-1">
                  <p className="text-xs text-slate-500">
                    {categoryLabels[activeReport.category]} ·{' '}
                    {activeReport.resetType === 'auto'
                      ? t.reports.autoResetType
                      : t.reports.manualCloseType}
                  </p>
                  <h2 className="text-2xl font-bold text-slate-900 font-display">
                    {activeReport.quotaName} — {formatPeriodLabel(activeReport.period, false, lang)}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {t.reports.statusLabel}{' '}
                    <span className={`font-semibold ${STATUS_TEXT_CLASS[activeReport.status]}`}>
                      {statusLabels[activeReport.status]}
                    </span>
                    {activeReport.cycleSeq > 1
                      ? ` · ${t.common.cycleLabel} #${activeReport.cycleSeq}`
                      : ''}
                  </p>
                </div>

                <div className="no-print flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleExportCsv(activeReport, reportEntries)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {t.common.exportCsv}
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    {t.common.printReport}
                  </button>
                </div>
              </div>

              {/* 4-Column Summary Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-6">
                <div>
                  <p className="text-xs text-slate-500">{t.reports.monthlyLimit}</p>
                  <p className="text-lg font-mono tabular-nums font-semibold text-slate-900 mt-1">
                    {formatAmount(activeReport.monthlyLimit, lang)} {activeReport.unit}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">{t.reports.totalConsumed}</p>
                  <p className="text-lg font-mono tabular-nums font-semibold text-slate-900 mt-1">
                    {formatAmount(activeReport.totalUsed, lang)} {activeReport.unit}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">
                    {activeReport.remaining < 0 ? t.reports.overLimit : t.reports.remaining}
                  </p>
                  <p
                    className={`text-lg font-mono tabular-nums font-semibold mt-1 ${
                      activeReport.remaining < 0 ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {activeReport.remaining < 0 ? '-' : ''}
                    {formatAmount(Math.abs(activeReport.remaining), lang)} {activeReport.unit}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">{t.reports.utilization}</p>
                  <p className="text-lg font-mono tabular-nums font-semibold text-slate-900 mt-1">
                    {activeReport.utilizationPct.toFixed(1)}%
                  </p>
                </div>
              </div>

              {/* Secondary Statistics Row */}
              <div className="border-t border-slate-100 pt-5 grid grid-cols-2 sm:grid-cols-4 gap-6 text-sm">
                <div>
                  <p className="text-xs text-slate-500">{t.reports.entriesLogged}</p>
                  <p className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                    {activeReport.entryCount}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">{t.reports.avgEntry}</p>
                  <p className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                    {formatAmount(activeReport.avgEntryAmount, lang)} {activeReport.unit}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">{t.reports.largestEntry}</p>
                  <p className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                    {formatAmount(activeReport.peakEntryAmount, lang)} {activeReport.unit}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">{t.reports.topSource}</p>
                  <p className="font-medium text-slate-900 mt-0.5 truncate">
                    {activeReport.topVendor}
                  </p>
                </div>
              </div>

              {/* Itemized Period Entries */}
              <div className="border-t border-slate-100 pt-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  {t.reports.itemizedLedger}
                </h3>

                {reportEntries.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3">
                    {t.reports.noPeriodEntries}
                  </p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-sm text-left border-collapse">
                      <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3.5 font-medium">{t.overview.colDate}</th>
                          <th className="py-2.5 px-3.5 font-medium">{t.overview.colDetails}</th>
                          <th className="py-2.5 px-3.5 font-medium text-right">
                            {t.ledger.colAmount}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {reportEntries.map((entry) => {
                          const detail = [entry.vendorOrSource, entry.note]
                            .filter((part) => part && part.trim().length > 0)
                            .join(' · ');
                          return (
                            <tr key={entry.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-3.5 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                                {formatDateShort(entry.occurredAt, lang)}
                              </td>
                              <td className="py-2.5 px-3.5 text-slate-700 max-w-[300px] truncate">
                                {detail || t.common.usageEntryFallback}
                              </td>
                              <td className="py-2.5 px-3.5 font-mono tabular-nums font-medium text-slate-900 text-right whitespace-nowrap">
                                -{formatAmount(entry.amount, lang)} {entry.unit}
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
          )}
        </div>
      )}
    </div>
  );
}
