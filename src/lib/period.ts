import {
  MONTH_NAMES_BY_LANG,
  SHORT_MONTH_NAMES_BY_LANG,
  type Language,
} from '../i18n/translations';

export function getCurrentPeriod(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function getTodayDateStr(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getPreviousPeriod(period: string): string {
  const [yStr, mStr] = period.split('-');
  let year = Number(yStr);
  let month = Number(mStr) - 1;
  if (month < 1) {
    month = 12;
    year -= 1;
  }
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function getNextPeriod(period: string): string {
  const [yStr, mStr] = period.split('-');
  let year = Number(yStr);
  let month = Number(mStr) + 1;
  if (month > 12) {
    month = 1;
    year += 1;
  }
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function enumerateElapsedPeriods(
  startPeriod: string,
  currentPeriod: string,
  maxMonths = 12
): string[] {
  const periods: string[] = [];
  let cursor = startPeriod;
  let guard = 0;
  while (cursor < currentPeriod && guard < maxMonths) {
    periods.push(cursor);
    cursor = getNextPeriod(cursor);
    guard += 1;
  }
  return periods;
}

export function formatPeriodLabel(
  period: string,
  short = false,
  lang: Language = 'en'
): string {
  const [yStr, mStr] = period.split('-');
  const monthIndex = Number(mStr) - 1;
  const list = short ? SHORT_MONTH_NAMES_BY_LANG[lang] : MONTH_NAMES_BY_LANG[lang];
  const monthLabel = list[monthIndex] ?? mStr;
  return `${monthLabel} ${yStr}`;
}

export function getDaysInPeriod(period: string): number {
  const [yStr, mStr] = period.split('-');
  return new Date(Number(yStr), Number(mStr), 0).getDate();
}

export function getDaysRemainingInMonth(date: Date = new Date()): number {
  const totalDays = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  return Math.max(0, totalDays - date.getDate());
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatAmount(value: number, lang: Language = 'en'): string {
  const rounded = round2(value);
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
  return Number.isInteger(rounded)
    ? rounded.toLocaleString(locale)
    : rounded.toLocaleString(locale, {
        minimumFractionDigits: 1,
        maximumFractionDigits: 2,
      });
}

export function formatDateShort(dateStr: string, lang: Language = 'en'): string {
  const [yStr, mStr, dStr] = dateStr.split('-');
  const monthIndex = Number(mStr) - 1;
  const month = SHORT_MONTH_NAMES_BY_LANG[lang][monthIndex] ?? mStr;
  if (lang === 'tr') {
    return `${Number(dStr)} ${month} ${yStr}`;
  }
  return `${month} ${Number(dStr)}, ${yStr}`;
}
