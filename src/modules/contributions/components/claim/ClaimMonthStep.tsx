// src/modules/contributions/components/claim/ClaimMonthStep.tsx
import React from 'react';
import { Check, Loader2 } from 'lucide-react';
import type { ClaimableMonth } from '../../types/claims';
import { money, toBn } from '../../utils/claimHelpers';

interface Props {
  months: ClaimableMonth[];
  loading: boolean;
  selected: Set<string>;
  onToggle: (key: string) => void;
}

const TAG: Record<ClaimableMonth['kind'], { label: string; cls: string }> = {
  due: { label: 'বকেয়া', cls: 'bg-somity-warning-soft-strong text-somity-warning-text' },
  claimed: { label: 'দাবি জমা আছে', cls: 'bg-somity-info-soft text-somity-info' },
};

const ClaimMonthStep: React.FC<Props> = ({ months, loading, selected, onToggle }) => (
  <section className="rounded-2xl border border-somity-border border-t-4 border-t-somity-primary bg-white p-5 sm:p-6 shadow-sm">
    <h2 className="text-lg font-bold text-somity-text">কোন মাসের ফি জমা দিয়েছেন?</h2>
    <p className="mt-1 mb-4 text-sm text-somity-muted">
      বকেয়া মাস আগে থেকেই বাছাই করা আছে। শুধু বকেয়া ও চলতি মাসের দাবি করা যাবে — ভবিষ্যতের মাসের ফি এখন দাবি করা যাবে না।
    </p>

    {loading ? (
      <div className="flex flex-col items-center justify-center gap-3 py-10 text-somity-text-tertiary">
        <Loader2 className="h-6 w-6 animate-spin text-somity-primary" />
        <p className="text-sm">মাসের তালিকা লোড হচ্ছে…</p>
      </div>
    ) : months.length === 0 ? (
      <p className="py-8 text-center text-somity-muted">দাবি করার মতো কোনো বকেয়া মাস নেই। আপনার সব মাসের ফি জমা আছে।</p>
    ) : (
      <div className="flex flex-col gap-2.5">
        {months.map((m) => {
          const locked = m.kind === 'claimed';
          const picked = selected.has(m.key);
          return (
            <button
              key={m.key}
              type="button"
              disabled={locked}
              aria-pressed={picked}
              onClick={() => onToggle(m.key)}
              className={`flex w-full min-h-[64px] items-center gap-3 rounded-xl border-2 px-4 py-2.5 text-left transition-colors ${
                locked
                  ? 'cursor-not-allowed border-somity-border bg-somity-surface opacity-75'
                  : picked
                  ? 'border-somity-success bg-somity-success-soft'
                  : 'border-somity-border bg-white hover:border-somity-success-border-hover'
              }`}
            >
              <span
                className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md border-2 ${
                  picked ? 'border-somity-success bg-somity-success text-white' : 'border-somity-faint bg-white'
                }`}
              >
                {picked && <Check size={16} />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-somity-text">{m.monthBn} {toBn(m.year)}</span>
                <span className="block text-xs text-somity-muted">
                  {locked ? `${m.claimId} · যাচাই চলছে` : 'মাসিক ফি'}
                </span>
              </span>
              <span className="font-bold text-somity-text">{money(m.amount)}</span>
              <span className={`hidden sm:inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${TAG[m.kind].cls}`}>
                {TAG[m.kind].label}
              </span>
            </button>
          );
        })}
      </div>
    )}
  </section>
);

export default ClaimMonthStep;
