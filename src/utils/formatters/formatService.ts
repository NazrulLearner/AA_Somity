// src/utils/formatters/formatService.ts
// একটাই central format service — Settings > Financial >
// "Currency & Number Format Settings" থেকে মান আসে।
// Settings না থাকলে Nazrul-এর default: amount `1,234,567.00 ৳`,
// date `01-Apr-2026` (DD-MMM-YYYY)। বিস্তারিত: FORMAT.md
import { formatCurrency } from './currencyFormatter';
import { formatDate, type DateFormatType } from './dateFormatter';

export interface FinancialFormatSettings {
  currencySymbol?: string;
  currencyCode?: string;
  currencyPosition?: 'before' | 'after';
  decimalPlaces?: number;
  thousandSeparator?: string;
  decimalSeparator?: string;
  dateFormat?: DateFormatType | string;
}

export interface ResolvedFormatSettings {
  currencySymbol: string;
  currencyCode: string;
  currencyPosition: 'before' | 'after';
  decimalPlaces: number;
  thousandSeparator: string;
  decimalSeparator: string;
  dateFormat: string;
}

export const DEFAULT_FORMAT_SETTINGS: ResolvedFormatSettings = {
  currencySymbol: '৳',
  currencyCode: 'BDT',
  currencyPosition: 'after',
  decimalPlaces: 2,
  thousandSeparator: ',',
  decimalSeparator: '.',
  dateFormat: 'DD-MMM-YYYY',
};

const DATE_FORMATS = ['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD', 'DD-MMM-YYYY'];

/** Settings-এর financial অংশ থেকে নিরাপদ মান বের করে; অনুপস্থিত/ভুল হলে default।
 *  খেয়াল: decimalPlaces 0 আর thousandSeparator '' বৈধ মান — `||` দিয়ে ফেলা যাবে না। */
export function resolveFormatSettings(
  financial?: FinancialFormatSettings | null,
): ResolvedFormatSettings {
  const f = financial ?? {};
  return {
    currencySymbol: f.currencySymbol?.trim() ? f.currencySymbol : DEFAULT_FORMAT_SETTINGS.currencySymbol,
    currencyCode: f.currencyCode?.trim() ? f.currencyCode : DEFAULT_FORMAT_SETTINGS.currencyCode,
    currencyPosition: f.currencyPosition === 'before' ? 'before' : 'after',
    decimalPlaces:
      typeof f.decimalPlaces === 'number' && Number.isFinite(f.decimalPlaces)
        ? Math.min(3, Math.max(0, Math.round(f.decimalPlaces)))
        : DEFAULT_FORMAT_SETTINGS.decimalPlaces,
    thousandSeparator:
      typeof f.thousandSeparator === 'string' ? f.thousandSeparator : DEFAULT_FORMAT_SETTINGS.thousandSeparator,
    decimalSeparator:
      typeof f.decimalSeparator === 'string' && f.decimalSeparator
        ? f.decimalSeparator
        : DEFAULT_FORMAT_SETTINGS.decimalSeparator,
    dateFormat:
      typeof f.dateFormat === 'string' && DATE_FORMATS.includes(f.dateFormat)
        ? f.dateFormat
        : DEFAULT_FORMAT_SETTINGS.dateFormat,
  };
}

// ---- cache: SomitySettingsProvider settings লোড/realtime update-এ এটা বসায়,
// যাতে React-এর বাইরের helper (fmtBDT, export) একই format পায়।
let cached: ResolvedFormatSettings = DEFAULT_FORMAT_SETTINGS;

export function setFormatSettings(financial?: FinancialFormatSettings | null): ResolvedFormatSettings {
  cached = resolveFormatSettings(financial);
  return cached;
}

export function getFormatSettings(): ResolvedFormatSettings {
  return cached;
}

/** Amount — settings অনুযায়ী; financial না দিলে cached/default। */
export function formatAmountSettings(
  amount: number | string | null | undefined,
  financial?: FinancialFormatSettings | null,
): string {
  const s = financial === undefined ? cached : resolveFormatSettings(financial);
  return formatCurrency(amount ?? 0, {
    currencySymbol: s.currencySymbol,
    position: s.currencyPosition,
    decimalPlaces: s.decimalPlaces,
    thousandSeparator: s.thousandSeparator,
    decimalSeparator: s.decimalSeparator,
  });
}

/** Date — settings অনুযায়ী; খালি/ভুল তারিখে '—'। */
export function formatDateSettings(
  date: unknown,
  financial?: FinancialFormatSettings | null,
): string {
  if (!date) return '—';
  const s = financial === undefined ? cached : resolveFormatSettings(financial);
  const out = formatDate(date, s.dateFormat);
  return out === 'N/A' ? '—' : out;
}

const BN_MONTHS = [
  'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
  'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
];

/** Fee month 'YYYY-MM' → 'অক্টোবর 2026' (মাসের নাম বাংলায়, settings-নিরপেক্ষ)। */
export function formatMonthBn(ym: string | null | undefined): string {
  if (!ym) return '—';
  const [y, m] = ym.split('-').map(Number);
  return m >= 1 && m <= 12 && y ? `${BN_MONTHS[m - 1]} ${y}` : ym;
}
