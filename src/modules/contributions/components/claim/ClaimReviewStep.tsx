// src/modules/contributions/components/claim/ClaimReviewStep.tsx
import React from 'react';
import { Check } from 'lucide-react';
import type { ClaimFormValues } from '../../types/claims';
import { isMobileWallet, methodLabel, money } from '../../utils/claimHelpers';

interface Props {
  values: ClaimFormValues;
  monthsText: string;
  total: number;
  agreed: boolean;
  onAgree: (v: boolean) => void;
}

const ClaimReviewStep: React.FC<Props> = ({ values: v, monthsText, total, agreed, onAgree }) => {
  const refLabel = isMobileWallet(v.method) ? 'TrxID' : v.method === 'bank' ? 'স্লিপ নম্বর' : 'কালেক্টর';
  const refValue = v.method === 'cash' ? v.collectorName : v.transactionRef;
  const rows: [string, string][] = [
    ['মাস', monthsText],
    ['মোট পরিমাণ', money(total)],
    ['পদ্ধতি', methodLabel(v.method)],
    [refLabel, refValue || '—'],
    ['তারিখ', v.paymentDate],
    ['প্রমাণ', v.proofName || 'দেওয়া হয়নি'],
  ];

  return (
    <section className="rounded-2xl border border-somity-border-soft bg-white p-5 sm:p-6 shadow-sm">
      <h2 className="text-lg font-bold text-somity-text">যাচাই করে জমা দিন</h2>
      <dl className="mt-2">
        {rows.map(([k, val]) => (
          <div key={k} className="flex justify-between gap-4 border-b border-somity-border-soft py-3">
            <dt className="w-1/3 text-sm text-somity-muted">{k}</dt>
            <dd className="text-right text-[15px] font-semibold text-somity-text break-words">{val}</dd>
          </div>
        ))}
      </dl>
      <button
        type="button"
        aria-pressed={agreed}
        onClick={() => onAgree(!agreed)}
        className={`mt-4 flex w-full min-h-[56px] items-center gap-3 rounded-xl border-2 px-4 py-2.5 text-left ${
          agreed ? 'border-somity-success bg-somity-success-soft' : 'border-somity-border-strong bg-white'
        }`}
      >
        <span className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md border-2 ${agreed ? 'border-somity-success bg-somity-success text-white' : 'border-somity-faint'}`}>
          {agreed && <Check size={16} />}
        </span>
        <span className="text-sm text-somity-text-soft">আমি নিশ্চিত করছি যে এই তথ্য সঠিক। ভুল তথ্য দিলে দাবি বাতিল হবে।</span>
      </button>
    </section>
  );
};

export default ClaimReviewStep;
