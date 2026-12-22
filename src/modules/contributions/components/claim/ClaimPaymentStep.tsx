// src/modules/contributions/components/claim/ClaimPaymentStep.tsx
import React, { useRef, useState } from 'react';
import { AlertTriangle, Upload, X } from 'lucide-react';
import type { ClaimFormValues, ClaimMethod } from '../../types/claims';
import type { ClaimPayInfo } from '../../services/claimService';
import { CLAIM_METHODS, PAY_INFO_MISSING_BN, isMobileWallet, methodLabel, money } from '../../utils/claimHelpers';

interface Props {
  values: ClaimFormValues;
  errors: Record<string, string>;
  total: number;
  /** Settings থেকে আসল pay-to তথ্য; null = এখনো লোড হয়নি */
  payInfo: ClaimPayInfo | null;
  proofFile: File | null;
  onProofFile: (file: File | null) => void;
  onChange: (patch: Partial<ClaimFormValues>) => void;
}

const Field: React.FC<{
  label: string; error?: string; children: React.ReactNode;
}> = ({ label, error, children }) => (
  <label className="flex min-w-0 flex-col gap-1.5">
    <span className="text-sm font-semibold text-gray-800">{label}</span>
    {children}
    {error && <span className="text-xs text-red-600">{error}</span>}
  </label>
);

const inputCls = (err?: string) =>
  `min-h-[46px] w-full rounded-xl border px-3 text-[15px] text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
    err ? 'border-red-400' : 'border-gray-300'
  }`;

const ClaimPaymentStep: React.FC<Props> = ({ values: v, errors, total, payInfo, proofFile, onProofFile, onChange }) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState('');
  const wallet = isMobileWallet(v.method);

  const walletNumber = wallet ? payInfo?.walletAccounts[v.method as 'bikash' | 'nogod' | 'rocket'] : '';
  const somityBank = payInfo?.somityBank ?? null;
  const collectors = payInfo?.collectors ?? [];
  // Pay-to তথ্য বসানো না থাকলে এই পদ্ধতিতে দাবি জমা বন্ধ (ভুয়া নম্বর দেখানো হয় না)
  const payInfoMissing = payInfo !== null && ((wallet && !walletNumber) || (v.method === 'bank' && !somityBank));

  const instruction = wallet
    ? walletNumber
      ? { t: 'আগে টাকা পাঠান, তারপর তথ্য দিন', b: `সমিতির ${methodLabel(v.method)} নম্বর ${walletNumber} এ ${money(total)} সেন্ড মানি করুন। রেফারেন্সে আপনার সদস্য আইডি লিখুন।` }
      : { t: 'টাকা পাঠানোর নম্বর পাওয়া যায়নি', b: PAY_INFO_MISSING_BN }
    : v.method === 'bank'
    ? somityBank
      ? { t: 'ব্যাংকে জমা দিয়ে স্লিপের তথ্য দিন', b: `সমিতির অফিসিয়াল অ্যাকাউন্ট: ${somityBank.bankName} — ${somityBank.accountName} (${somityBank.accountNumber})${somityBank.branchName ? `, ${somityBank.branchName} শাখা` : ''}। জমার পর স্লিপের ছবি তুলে রাখুন।` }
      : { t: 'ব্যাংক অ্যাকাউন্টের তথ্য পাওয়া যায়নি', b: PAY_INFO_MISSING_BN }
    : { t: 'কালেক্টরকে টাকা দেওয়ার তথ্য দিন', b: 'কালেক্টর টাকা নেওয়ার পর রসিদ দিলে সেই নম্বর নোটে লিখুন। কালেক্টর নিজেই এন্ট্রি করলে আলাদা দাবি লাগবে না।' };

  const pickMethod = (method: ClaimMethod) => {
    const patch: Partial<ClaimFormValues> = { method };
    if (method === 'bank' && !v.bankName.trim() && somityBank) patch.bankName = somityBank.bankName;
    onChange(patch);
  };

  return (
    <section className="rounded-2xl border border-gray-100 bg-white p-5 sm:p-6 shadow-sm">
      <h2 className="text-lg font-bold text-gray-900">কীভাবে টাকা দিয়েছেন?</h2>

      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="পেমেন্ট পদ্ধতি">
        {CLAIM_METHODS.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={v.method === m.id}
            onClick={() => pickMethod(m.id)}
            className={`min-h-[46px] rounded-xl border-2 px-4 text-[15px] font-semibold ${
              v.method === m.id ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-gray-300 bg-white text-gray-900 hover:border-emerald-400'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className={`mt-4 rounded-xl border px-4 py-3 ${payInfoMissing ? 'border-amber-300 bg-amber-50' : 'border-gray-200 bg-gray-50'}`}>
        <p className="flex items-center gap-2 text-sm font-semibold text-gray-900">
          {payInfoMissing && <AlertTriangle size={16} className="shrink-0 text-amber-600" />}
          {instruction.t}
        </p>
        <p className="mt-0.5 text-sm text-gray-700">{payInfo === null ? 'তথ্য লোড হচ্ছে…' : instruction.b}</p>
        {payInfoMissing && (
          <p className="mt-1 text-sm font-medium text-amber-800">এই পদ্ধতিতে এখন দাবি জমা দেওয়া যাবে না। অন্য পদ্ধতি বাছাই করুন, অথবা admin নম্বর বসালে আবার চেষ্টা করুন।</p>
        )}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {wallet && (
          <>
            <Field label="ট্রানজেকশন আইডি (TrxID)" error={errors.transactionRef}>
              <input className={inputCls(errors.transactionRef)} value={v.transactionRef} placeholder="যেমন BK7H2M9QX1"
                onChange={(e) => onChange({ transactionRef: e.target.value.toUpperCase() })} />
            </Field>
            <Field label="যে নম্বর থেকে পাঠিয়েছেন" error={errors.senderNumber}>
              <input className={inputCls(errors.senderNumber)} type="tel" inputMode="numeric" value={v.senderNumber} placeholder="01XXXXXXXXX"
                onChange={(e) => onChange({ senderNumber: e.target.value })} />
            </Field>
          </>
        )}
        {v.method === 'bank' && (
          <>
            <Field label="ব্যাংকের নাম" error={errors.bankName}>
              <input className={inputCls(errors.bankName)} value={v.bankName} onChange={(e) => onChange({ bankName: e.target.value })} />
            </Field>
            <Field label="স্লিপ / রেফারেন্স নম্বর" error={errors.transactionRef}>
              <input className={inputCls(errors.transactionRef)} value={v.transactionRef} onChange={(e) => onChange({ transactionRef: e.target.value })} />
            </Field>
          </>
        )}
        {v.method === 'cash' && (
          <Field label="কালেক্টর বাছাই করুন" error={errors.collectorName}>
            <select
              className={inputCls(errors.collectorName)}
              value={v.collectorName}
              onChange={(e) => onChange({ collectorName: e.target.value })}
            >
              <option value="">— কালেক্টর বাছাই করুন —</option>
              {collectors.map((c) => (
                <option key={`${c.memberNumber}-${c.name}`} value={c.name}>
                  {c.name}{c.memberNumber ? ` (${c.memberNumber})` : ''}
                </option>
              ))}
            </select>
            {payInfo !== null && collectors.length === 0 && (
              <span className="text-xs font-medium text-amber-700">Settings-এ কালেক্টর বসানো হয়নি — admin-কে জানান।</span>
            )}
          </Field>
        )}
        <Field label="পেমেন্টের তারিখ" error={errors.paymentDate}>
          <input className={inputCls(errors.paymentDate)} type="date" value={v.paymentDate} max={new Date().toISOString().split('T')[0]}
            onChange={(e) => onChange({ paymentDate: e.target.value })} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="নোট (ঐচ্ছিক)">
            <input className={inputCls()} value={v.note} onChange={(e) => onChange({ note: e.target.value })} />
          </Field>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-dashed border-gray-300 p-4">
        <div className="min-w-0 flex-1">
          <p className="break-all text-sm font-semibold text-gray-900">{proofFile?.name || 'পেমেন্টের স্ক্রিনশট / স্লিপ (ঐচ্ছিক)'}</p>
          <p className="text-xs text-gray-500">JPG বা PNG, সর্বোচ্চ ৫ MB। প্রমাণ দিলে যাচাই দ্রুত হয়। ছবি দাবির সাথেই upload হবে।</p>
          {fileError && <p className="mt-1 text-xs font-medium text-red-600">{fileError}</p>}
        </div>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg" className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            if (f.size > 5 * 1024 * 1024) {
              setFileError('ছবিটি ৫ MB-এর বড়। ছোট ছবি দিন।');
              return;
            }
            setFileError('');
            onProofFile(f);
            onChange({ proofName: f.name });
          }} />
        {proofFile ? (
          <button type="button" onClick={() => { onProofFile(null); onChange({ proofName: '' }); }}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-red-300 bg-white px-4 text-sm font-semibold text-red-700 hover:bg-red-50">
            <X size={16} /> ছবি বাদ দিন
          </button>
        ) : (
          <button type="button" onClick={() => fileRef.current?.click()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-900 hover:bg-gray-50">
            <Upload size={16} /> ছবি যোগ করুন
          </button>
        )}
      </div>
    </section>
  );
};

export default ClaimPaymentStep;
