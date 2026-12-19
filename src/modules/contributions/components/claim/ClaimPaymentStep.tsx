// src/modules/contributions/components/claim/ClaimPaymentStep.tsx
import React, { useRef } from 'react';
import { Upload } from 'lucide-react';
import type { ClaimFormValues, ClaimMethod } from '../../types/claims';
import { CLAIM_METHODS, SOMITY_PAY_INFO, isMobileWallet, methodLabel, money } from '../../utils/claimHelpers';

interface Props {
  values: ClaimFormValues;
  errors: Record<string, string>;
  total: number;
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
  `min-h-[46px] w-full rounded-xl border px-3 text-[15px] text-gray-900 focus:outline-none focus:ring-2 focus:ring-green-500 ${
    err ? 'border-red-400' : 'border-gray-300'
  }`;

const ClaimPaymentStep: React.FC<Props> = ({ values: v, errors, total, onChange }) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const wallet = isMobileWallet(v.method);

  const instruction = wallet
    ? { t: 'আগে টাকা পাঠান, তারপর তথ্য দিন', b: `সমিতির ${methodLabel(v.method)} নম্বর ${SOMITY_PAY_INFO[v.method]} এ ${money(total)} সেন্ড মানি করুন। রেফারেন্সে আপনার সদস্য আইডি লিখুন।` }
    : v.method === 'bank'
    ? { t: 'ব্যাংকে জমা দিয়ে স্লিপের তথ্য দিন', b: `সমিতির অ্যাকাউন্ট: ${SOMITY_PAY_INFO.bank}। জমার পর স্লিপের ছবি তুলে রাখুন।` }
    : { t: 'কালেক্টরকে টাকা দেওয়ার তথ্য দিন', b: 'কালেক্টর টাকা নেওয়ার পর রসিদ দিলে সেই নম্বর নোটে লিখুন। কালেক্টর নিজেই এন্ট্রি করলে আলাদা দাবি লাগবে না।' };

  return (
    <section className="rounded-2xl border border-gray-100 bg-white p-5 sm:p-6 shadow-sm">
      <h2 className="text-lg font-bold text-gray-900">কীভাবে টাকা দিয়েছেন?</h2>

      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="পেমেন্ট পদ্ধতি">
        {CLAIM_METHODS.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={v.method === m.id}
            onClick={() => onChange({ method: m.id as ClaimMethod })}
            className={`min-h-[46px] rounded-xl border-2 px-4 text-[15px] font-semibold ${
              v.method === m.id ? 'border-green-600 bg-green-600 text-white' : 'border-gray-300 bg-white text-gray-900 hover:border-green-400'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="mt-4 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
        <p className="text-sm font-semibold text-gray-900">{instruction.t}</p>
        <p className="mt-0.5 text-sm text-gray-700">{instruction.b}</p>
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
          <Field label="কালেক্টরের নাম" error={errors.collectorName}>
            {/* TODO: existing <CollectorSelect /> দিয়ে বদলানো যাবে */}
            <input className={inputCls(errors.collectorName)} value={v.collectorName} onChange={(e) => onChange({ collectorName: e.target.value })} />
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
          <p className="text-sm font-semibold text-gray-900">{v.proofName || 'পেমেন্টের স্ক্রিনশট / স্লিপ (ঐচ্ছিক)'}</p>
          <p className="text-xs text-gray-500">JPG বা PNG, সর্বোচ্চ ৫ MB। প্রমাণ দিলে যাচাই দ্রুত হয়।</p>
        </div>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg" className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f && f.size <= 5 * 1024 * 1024) onChange({ proofName: f.name });
            // TODO: Supabase Storage এ upload করে proofUrl সেভ করুন (members/utils/imageCompression.ts দিয়ে compress করা যাবে)
          }} />
        <button type="button" onClick={() => fileRef.current?.click()}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-900 hover:bg-gray-50">
          <Upload size={16} /> ছবি যোগ করুন
        </button>
      </div>
    </section>
  );
};

export default ClaimPaymentStep;
