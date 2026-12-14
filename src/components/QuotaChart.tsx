import { useMemo, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { formatAmount, formatPeriodLabel, getDaysInPeriod, round2 } from '../lib/period';
import type { Quota, UsageEntry } from '../types/quota';

interface QuotaChartProps {
  quota: Quota;
  entries: UsageEntry[];
}

export function QuotaChart({ quota, entries }: QuotaChartProps) {
  const { lang, t } = useLanguage();
  const [hoveredDay, setHoveredDay] = useState<number | null>(null);

  const daysInMonth = getDaysInPeriod(quota.activePeriod);

  const dailyData = useMemo(() => {
    const dayTotals = new Array<number>(daysInMonth).fill(0);
    for (const entry of entries) {
      if (
        entry.quotaId === quota.id &&
        entry.period === quota.activePeriod &&
        entry.cycleSeq === quota.cycleSeq
      ) {
        const day = Number(entry.occurredAt.slice(8, 10));
        if (day >= 1 && day <= daysInMonth) {
          dayTotals[day - 1] = round2(dayTotals[day - 1] + entry.amount);
        }
      }
    }

    let cumulative = 0;
    return dayTotals.map((amount, idx) => {
      cumulative = round2(cumulative + amount);
      return {
        day: idx + 1,
        amount,
        cumulative,
      };
    });
  }, [daysInMonth, entries, quota.activePeriod, quota.cycleSeq, quota.id]);

  const maxDaily = Math.max(
    ...dailyData.map((d) => d.amount),
    quota.monthlyLimit * 0.25,
    1
  );

  const activeEntryCount = useMemo(
    () =>
      entries.filter(
        (e) =>
          e.quotaId === quota.id &&
          e.period === quota.activePeriod &&
          e.cycleSeq === quota.cycleSeq
      ).length,
    [entries, quota.activePeriod, quota.cycleSeq, quota.id]
  );

  const hoveredItem = hoveredDay !== null ? dailyData[hoveredDay - 1] : null;

  if (activeEntryCount === 0) {
    return (
      <div className="h-52 flex flex-col items-center justify-center border border-dashed border-slate-200 rounded-lg bg-slate-50/50 px-6 text-center">
        <p className="text-sm font-medium text-slate-700">
          {t.chart.noUsageYetPrefix} {formatPeriodLabel(quota.activePeriod, false, lang)}{' '}
          {t.chart.noUsageYetSuffix}
        </p>
        <p className="text-xs text-slate-500 mt-1">
          {t.chart.noUsageDescPrefix} {formatAmount(quota.monthlyLimit, lang)} {quota.unit}{' '}
          {t.chart.noUsageDescSuffix}
        </p>
      </div>
    );
  }

  const svgWidth = 680;
  const svgHeight = 190;
  const padLeft = 36;
  const padRight = 12;
  const padTop = 16;
  const padBottom = 26;
  const plotWidth = svgWidth - padLeft - padRight;
  const plotHeight = svgHeight - padTop - padBottom;
  const barSlot = plotWidth / daysInMonth;
  const barWidth = Math.max(6, Math.min(16, barSlot * 0.62));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 min-h-[20px]">
        <span>
          {t.chart.dailyConsumption} ({quota.unit})
        </span>
        {hoveredItem ? (
          <span className="font-mono tabular-nums text-slate-900 font-medium">
            {t.chart.day} {String(hoveredItem.day).padStart(2, '0')}:{' '}
            {formatAmount(hoveredItem.amount, lang)} {quota.unit} · {t.chart.cumulative}{' '}
            {formatAmount(hoveredItem.cumulative, lang)} {quota.unit}
          </span>
        ) : (
          <span className="font-mono tabular-nums">{t.chart.hoverHint}</span>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-48 min-w-[460px] select-none"
          role="img"
          aria-label={`${t.chart.dailyConsumption} — ${quota.name}`}
        >
          {[0, 0.5, 1].map((ratio) => {
            const y = padTop + plotHeight * (1 - ratio);
            const labelVal = round2(maxDaily * ratio);
            return (
              <g key={ratio}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={svgWidth - padRight}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px] font-mono"
                >
                  {formatAmount(labelVal, lang)}
                </text>
              </g>
            );
          })}

          {dailyData.map((d) => {
            const barHeight = d.amount > 0 ? Math.max(3, (d.amount / maxDaily) * plotHeight) : 0;
            const x = padLeft + (d.day - 1) * barSlot + (barSlot - barWidth) / 2;
            const y = padTop + plotHeight - barHeight;
            const isHovered = hoveredDay === d.day;

            return (
              <g
                key={d.day}
                onMouseEnter={() => setHoveredDay(d.day)}
                onMouseLeave={() => setHoveredDay(null)}
                className="cursor-pointer"
              >
                <rect
                  x={padLeft + (d.day - 1) * barSlot}
                  y={padTop}
                  width={barSlot}
                  height={plotHeight}
                  fill="transparent"
                />
                {barHeight > 0 ? (
                  <rect
                    x={x}
                    y={y}
                    width={barWidth}
                    height={barHeight}
                    rx={2}
                    fill={isHovered ? '#0f172a' : '#334155'}
                  />
                ) : (
                  <rect
                    x={x}
                    y={padTop + plotHeight - 1.5}
                    width={barWidth}
                    height={1.5}
                    rx={1}
                    fill="#e2e8f0"
                  />
                )}

                {(d.day === 1 || d.day % 5 === 0 || d.day === daysInMonth) && (
                  <text
                    x={padLeft + (d.day - 1) * barSlot + barSlot / 2}
                    y={svgHeight - 8}
                    textAnchor="middle"
                    className="fill-slate-400 text-[10px] font-mono"
                  >
                    {d.day}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
