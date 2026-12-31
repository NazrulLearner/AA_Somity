// src/modules/contributions/components/claim/ClaimStepper.tsx
import React from 'react';
import { Check } from 'lucide-react';
import { toBn } from '../../utils/claimHelpers';

const STEPS = ['মাস বাছাই', 'পেমেন্টের তথ্য', 'যাচাই ও জমা'];

const ClaimStepper: React.FC<{ step: number }> = ({ step }) => (
  <ol className="grid grid-cols-3 gap-2 sm:gap-3">
    {STEPS.map((label, i) => {
      const n = i + 1;
      const done = step > n;
      const active = step === n;
      return (
        <li
          key={label}
          aria-current={active ? 'step' : undefined}
          className={`flex items-center gap-2 rounded-xl border bg-white px-3 py-2 min-h-[52px] ${
            active ? 'border-somity-success' : 'border-somity-border'
          }`}
        >
          <span
            className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-sm font-bold ${
              done ? 'bg-somity-success-dark text-white' : active ? 'bg-somity-success text-white' : 'bg-somity-surface-muted text-somity-text-tertiary'
            }`}
          >
            {done ? <Check size={16} /> : toBn(n)}
          </span>
          <span className="text-xs sm:text-sm font-semibold text-somity-text-soft leading-tight">{label}</span>
        </li>
      );
    })}
  </ol>
);

export default ClaimStepper;
