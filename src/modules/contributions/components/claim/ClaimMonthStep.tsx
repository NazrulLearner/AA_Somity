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
  due: { label: 'বকেয়া', cls: 'bg-amber-100 text-amber-800' },
  claimed: { label: 'দাবি জমা আছে', cls: 'bg-blue-100 text-blue-700' },
};

const ClaimMonthStep: React.FC<Props> = ({ months, loading, selected, onToggle }) => (
  <section className="rounded-2xl border border-gray-100 bg-white p-5 sm:p-6 shadow-sm">
    <h2 className="text-lg font-bold text-gray-900">কোন মাসের ফি জমা দিয়েছেন?</h2>
    <p className="mt-1 mb-4 text-sm text-gray-500">
      বকেয়া মাস আগে থেকেই বাছাই করা আছে। শুধু বকেয়া ও চলতি মাসের দাবি করা যাবে — ভবিষ্যতের মাসের ফি এখন দাবি করা যাবে না।
    </p>

    {loading ? (
      <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-green-600" /></div>
    ) : months.length === 0 ? (
      <p className="py-8 text-center text-gray-500">দাবি করার মতো কোনো মাস নেই।</p>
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
                  ? 'cursor-not-allowed border-gray-200 bg-gray-50 opacity-75'
                  : picked
                  ? 'border-green-600 bg-green-50'
                  : 'border-gray-200 bg-white hover:border-green-400'
              }`}
            >
              <span
                className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md border-2 ${
                  picked ? 'border-green-600 bg-green-600 text-white' : 'border-gray-400 bg-white'
                }`}
              >
                {picked && <Check size={16} />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-gray-900">{m.monthBn} {toBn(m.year)}</span>
                <span className="block text-xs text-gray-500">
                  {locked ? `${m.claimId} · যাচাই চলছে` : 'মাসিক ফি'}
                </span>
              </span>
              <span className="font-bold text-gray-900">{money(m.amount)}</span>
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
