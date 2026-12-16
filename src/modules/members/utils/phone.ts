// src/modules/members/utils/phone.ts
// Global phone handling (owner decision 2026-12-16): Somity members live in
// different countries, so numbers are stored normalized in E.164 (+8801...,
// +974..., +966...). Existing BD numbers without a code (01...) normalize
// to +880.

export interface PhoneCountry {
  /** ISO-ish short code shown in the selector */
  code: string;
  /** Bangla + English label */
  label: string;
  /** Calling code without '+' */
  callingCode: string;
  /** Loose national-number length range (digits, trunk 0 removed) */
  minNational: number;
  maxNational: number;
  /** Example national number for the placeholder */
  example: string;
}

export const PHONE_COUNTRIES: PhoneCountry[] = [
  { code: 'BD', label: 'বাংলাদেশ (BD)', callingCode: '880', minNational: 10, maxNational: 10, example: '1XXXXXXXXX' },
  { code: 'QA', label: 'কাতার (QA)', callingCode: '974', minNational: 8, maxNational: 8, example: '3XXXXXXX' },
  { code: 'SA', label: 'সৌদি আরব (SA)', callingCode: '966', minNational: 9, maxNational: 9, example: '5XXXXXXXX' },
  { code: 'AE', label: 'আমিরাত (AE)', callingCode: '971', minNational: 9, maxNational: 9, example: '5XXXXXXXX' },
  { code: 'KW', label: 'কুয়েত (KW)', callingCode: '965', minNational: 8, maxNational: 8, example: '5XXXXXXX' },
  { code: 'OM', label: 'ওমান (OM)', callingCode: '968', minNational: 8, maxNational: 8, example: '9XXXXXXX' },
  { code: 'BH', label: 'বাহরাইন (BH)', callingCode: '973', minNational: 8, maxNational: 8, example: '3XXXXXXX' },
  { code: 'MY', label: 'মালয়েশিয়া (MY)', callingCode: '60', minNational: 9, maxNational: 10, example: '1XXXXXXXX' },
  { code: 'SG', label: 'সিঙ্গাপুর (SG)', callingCode: '65', minNational: 8, maxNational: 8, example: '8XXXXXXX' },
  { code: 'IN', label: 'ভারত (IN)', callingCode: '91', minNational: 10, maxNational: 10, example: '9XXXXXXXXX' },
  { code: 'PK', label: 'পাকিস্তান (PK)', callingCode: '92', minNational: 10, maxNational: 10, example: '3XXXXXXXXX' },
  { code: 'GB', label: 'যুক্তরাজ্য (GB)', callingCode: '44', minNational: 10, maxNational: 10, example: '7XXXXXXXXX' },
  { code: 'US', label: 'আমেরিকা (US)', callingCode: '1', minNational: 10, maxNational: 10, example: '2XXXXXXXXX' },
  { code: 'IT', label: 'ইতালি (IT)', callingCode: '39', minNational: 9, maxNational: 10, example: '3XXXXXXXXX' },
  { code: 'KR', label: 'দক্ষিণ কোরিয়া (KR)', callingCode: '82', minNational: 9, maxNational: 10, example: '1XXXXXXXX' },
  { code: 'JP', label: 'জাপান (JP)', callingCode: '81', minNational: 10, maxNational: 10, example: '9XXXXXXXXX' },
  { code: 'AU', label: 'অস্ট্রেলিয়া (AU)', callingCode: '61', minNational: 9, maxNational: 9, example: '4XXXXXXXX' },
];

export const DEFAULT_PHONE_COUNTRY = PHONE_COUNTRIES[0]; // BD +880

export const digitsOnly = (value: string): string => (value || '').replace(/\D/g, '');

/** Strip a leading trunk 0 (e.g. BD 017... -> 17..., QA has none). */
export const stripTrunkZero = (national: string): string =>
  national.startsWith('0') ? national.replace(/^0+/, '') : national;

/**
 * Normalize any stored/typed value to E.164 (+<calling code><national>).
 * - "+974 3xxx xxxx" / "00974..." -> "+9743..."
 * - "8801..." -> "+8801..."
 * - "01..." (existing BD) -> "+8801..."
 * - bare national digits -> default country (BD) unless callingCode given
 * Returns '' for empty input.
 */
export const normalizePhone = (value?: string | null, callingCode = '880'): string => {
  const raw = (value || '').trim();
  if (!raw) return '';
  let digits = digitsOnly(raw);
  if (!digits) return '';
  if (raw.startsWith('+')) return `+${digits}`;
  if (digits.startsWith('00')) return `+${digits.slice(2)}`;
  // Already carries a known calling code (e.g. 8801..., 9743...)
  const known = [...PHONE_COUNTRIES]
    .sort((a, b) => b.callingCode.length - a.callingCode.length)
    .find((c) => digits.startsWith(c.callingCode) &&
      digits.length - c.callingCode.length >= c.minNational &&
      digits.length - c.callingCode.length <= c.maxNational);
  if (known && digits.length > known.maxNational) return `+${digits}`;
  // National number for the selected/default country
  digits = stripTrunkZero(digits);
  return `+${callingCode}${digits}`;
};

/** Split an E.164 (or legacy BD) value into calling code + national part. */
export const parsePhone = (
  value?: string | null,
): { country: PhoneCountry | null; callingCode: string; national: string } => {
  const e164 = normalizePhone(value);
  if (!e164) return { country: DEFAULT_PHONE_COUNTRY, callingCode: '880', national: '' };
  const digits = e164.slice(1);
  const country = [...PHONE_COUNTRIES]
    .sort((a, b) => b.callingCode.length - a.callingCode.length)
    .find((c) => digits.startsWith(c.callingCode)) || null;
  if (country) {
    return { country, callingCode: country.callingCode, national: digits.slice(country.callingCode.length) };
  }
  // Unknown country: assume first 1-3 digits are the calling code, rest national.
  const callingCode = digits.slice(0, Math.max(1, digits.length - 9));
  return { country: null, callingCode, national: digits.slice(callingCode.length) };
};

/**
 * Loose validation: E.164 shape, max 15 digits total, and national length
 * within the selected country's range when the country is known.
 */
export const isValidGlobalPhone = (value?: string | null): boolean => {
  const e164 = normalizePhone(value);
  if (!/^\+[1-9]\d{6,14}$/.test(e164)) return false;
  const { country, national } = parsePhone(e164);
  if (country) {
    return national.length >= country.minNational && national.length <= country.maxNational;
  }
  return national.length >= 4;
};

export const phoneErrorBn = (value?: string | null): string => {
  const { country } = parsePhone(value);
  if (country) {
    const range = country.minNational === country.maxNational
      ? `${country.minNational} ডিজিট`
      : `${country.minNational}–${country.maxNational} ডিজিট`;
    return `সঠিক মোবাইল নম্বর দিন (${country.label} +${country.callingCode}, ${range})`;
  }
  return 'সঠিক মোবাইল নম্বর দিন (দেশের কোডসহ, যেমন +8801XXXXXXXXX)';
};

/** Display grouping: +880 17XX-XXXXXX style, generic groups otherwise. */
export const formatPhoneDisplay = (value?: string | null): string => {
  const e164 = normalizePhone(value);
  if (!e164) return '';
  const { callingCode, national } = parsePhone(e164);
  if (!national) return e164;
  const groups: string[] = [];
  let rest = national;
  // First group 3-4 digits, then chunks of 3-4
  const first = rest.length > 7 ? 4 : 3;
  groups.push(rest.slice(0, first));
  rest = rest.slice(first);
  while (rest.length > 4) {
    groups.push(rest.slice(0, 3));
    rest = rest.slice(3);
  }
  if (rest) groups.push(rest);
  return `+${callingCode} ${groups.join('-')}`;
};
