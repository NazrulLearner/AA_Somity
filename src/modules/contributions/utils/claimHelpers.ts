// src/modules/contributions/utils/claimHelpers.ts
import type { ClaimFormValues, ClaimMethod, ClaimStatus } from '../types/claims';
import { formatAmountSettings } from '../../../utils/formatters/formatService';

export const toBn = (value: number | string): string =>
  String(value).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);

/** Amount সবসময় Settings format-এ (FORMAT.md; default `1,500.00 ৳`) */
export const money = (amount: number): string => formatAmountSettings(amount);

export const monthKey = (year: number, monthIndex: number): string =>
  `${year}-${String(monthIndex + 1).padStart(2, '0')}`;

/** Shift (year, monthIndex) by n months. */
export const shiftMonth = (year: number, monthIndex: number, n: number) => {
  const total = year * 12 + monthIndex + n;
  return { year: Math.floor(total / 12), monthIndex: ((total % 12) + 12) % 12 };
};

export const CLAIM_METHODS: { id: ClaimMethod; label: string }[] = [
  { id: 'bikash', label: 'বিকাশ (bKash)' },
  { id: 'nogod', label: 'নগদ অ্যাপ (Nagad)' },
  { id: 'rocket', label: 'রকেট (Rocket)' },
  { id: 'bank', label: 'ব্যাংক জমা (Bank)' },
  { id: 'cash', label: 'কালেক্টরকে নগদ (Cash)' },
];

export const isMobileWallet = (m: ClaimMethod) => m === 'bikash' || m === 'nogod' || m === 'rocket';

export const methodLabel = (m: ClaimMethod) => CLAIM_METHODS.find((x) => x.id === m)?.label ?? m;

export const CLAIM_STATUS_UI: Record<ClaimStatus, { label: string; cls: string }> = {
  pending: { label: 'যাচাই চলছে', cls: 'bg-somity-info-soft text-somity-info' },
  approved: { label: 'অনুমোদিত', cls: 'bg-somity-primary-soft-strong text-somity-primary' },
  rejected: { label: 'প্রত্যাখ্যাত', cls: 'bg-somity-due-soft-strong text-somity-due-dark' },
  cancelled: { label: 'প্রত্যাহার করা', cls: 'bg-somity-surface-muted text-somity-text-tertiary' },
};

/** Settings-এ pay-to তথ্য বসানো না থাকলে member-কে দেখানোর বার্তা */
export const PAY_INFO_MISSING_BN = 'Settings-এ নম্বর বসানো হয়নি — admin-কে জানান';

/** Returns { fieldName: errorMessage } — empty object means valid. */
export const validateClaimPayment = (v: ClaimFormValues): Record<string, string> => {
  const e: Record<string, string> = {};
  const today = new Date().toISOString().split('T')[0];

  if (!v.paymentDate) e.paymentDate = 'পেমেন্টের তারিখ দিন';
  else if (v.paymentDate > today) e.paymentDate = 'ভবিষ্যতের তারিখ দেওয়া যাবে না';

  if (isMobileWallet(v.method)) {
    if (v.transactionRef.trim().length < 6) e.transactionRef = 'সঠিক ট্রানজেকশন আইডি (TrxID) দিন';
    if (!/^01[3-9]\d{8}$/.test(v.senderNumber.replace(/\D/g, ''))) e.senderNumber = 'সঠিক মোবাইল নম্বর দিন';
  } else if (v.method === 'bank') {
    if (!v.bankName.trim()) e.bankName = 'ব্যাংকের নাম দিন';
    if (!v.transactionRef.trim()) e.transactionRef = 'স্লিপ / রেফারেন্স নম্বর দিন';
  } else if (!v.collectorName.trim()) {
    e.collectorName = 'কালেক্টর বাছাই করুন';
  }
  return e;
};
