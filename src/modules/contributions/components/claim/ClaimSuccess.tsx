// src/modules/contributions/components/claim/ClaimSuccess.tsx
import React from 'react';
import { Check } from 'lucide-react';
import type { FeeClaim } from '../../types/claims';
import { money } from '../../utils/claimHelpers';

interface Props {
  claim: FeeClaim;
  monthsText: string;
  onViewClaims: () => void;
  onAnother: () => void;
}

const Dot: React.FC<{ cls: string; children: React.ReactNode }> = ({ cls, children }) => (
  <span className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-sm font-bold ${cls}`}>{children}</span>
);

const ClaimSuccess: React.FC<Props> = ({ claim, monthsText, onViewClaims, onAnother }) => (
  <section className="rounded-2xl border border-somity-border-soft bg-white p-6 sm:p-7 shadow-sm">
    <div className="flex h-14 w-14 items-center justify-center rounded-full bg-somity-success-soft-strong text-somity-success-dark">
      <Check size={28} />
    </div>
    <h2 className="mt-3 text-2xl font-bold text-somity-text">দাবি জমা হয়েছে</h2>
    <p className="mt-1 text-somity-text-secondary">
      দাবি আইডি <span className="font-mono font-bold">{claim.claimId}</span> · {money(claim.totalAmount)} · {monthsText}
    </p>

    <ol className="mt-6 flex flex-col gap-4">
      <li className="flex gap-3">
        <Dot cls="bg-somity-success-dark text-white">১</Dot>
        <div><p className="font-semibold">দাবি জমা হয়েছে</p><p className="text-sm text-somity-muted">এখন</p></div>
      </li>
      <li className="flex gap-3">
        <Dot cls="bg-somity-info text-white">২</Dot>
        <div><p className="font-semibold">অ্যাডমিন যাচাই করছেন</p><p className="text-sm text-somity-muted">সাধারণত ২৪ ঘণ্টার মধ্যে। ফলাফল আপনার প্রোফাইলে দেখাবে।</p></div>
      </li>
      <li className="flex gap-3">
        <Dot cls="border-2 border-somity-faint text-somity-text-tertiary">৩</Dot>
        <div><p className="font-semibold">অনুমোদন ও রসিদ</p><p className="text-sm text-somity-muted">অনুমোদিত হলে ফি পরিশোধিত দেখাবে ও রসিদ ডাউনলোড করতে পারবেন। বাতিল হলে কারণসহ জানানো হবে।</p></div>
      </li>
    </ol>

    <div className="mt-6 flex flex-wrap gap-3">
      <button onClick={onViewClaims} className="min-h-[48px] rounded-xl bg-somity-success px-5 font-semibold text-white hover:bg-somity-success-dark">আমার দাবিগুলো দেখুন</button>
      <button onClick={onAnother} className="min-h-[48px] rounded-xl border border-somity-border-strong bg-white px-5 font-semibold text-somity-text hover:bg-somity-surface">আরেকটি দাবি</button>
    </div>
  </section>
);

export default ClaimSuccess;
