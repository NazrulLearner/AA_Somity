// src/modules/contributions/components/claim/ClaimSummaryAside.tsx
import React from 'react';
import { money } from '../../utils/claimHelpers';

interface Props {
  memberName: string;
  memberId: string;
  monthsText: string;
  total: number;
}

const ClaimSummaryAside: React.FC<Props> = ({ memberName, memberId, monthsText, total }) => (
  <aside className="flex flex-col gap-4">
    <section className="rounded-2xl border border-somity-border-soft bg-white p-5 shadow-sm">
      <h2 className="mb-2 text-base font-bold text-somity-text">আপনার দাবি</h2>
      <div className="flex justify-between gap-3 border-b border-somity-border-soft py-2 text-sm">
        <span className="text-somity-muted">সদস্য</span>
        <span className="text-right font-semibold">{memberName} · {memberId}</span>
      </div>
      <div className="flex justify-between gap-3 border-b border-somity-border-soft py-2 text-sm">
        <span className="text-somity-muted">মাস</span>
        <span className="text-right font-semibold">{monthsText}</span>
      </div>
      <div className="flex items-baseline justify-between pt-3">
        <span className="text-sm font-semibold">মোট</span>
        <span className="text-2xl font-bold text-somity-text">{money(total)}</span>
      </div>
    </section>
    <section className="rounded-2xl border border-somity-border-soft bg-white p-5 shadow-sm">
      <h2 className="mb-2 text-base font-bold text-somity-text">জেনে রাখুন</h2>
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-somity-text-secondary">
        <li>দাবি জমা দিলেই ফি পরিশোধিত হয় না। অনুমোদনের পর রসিদ তৈরি হয়।</li>
        <li>একই মাসের জন্য দুইবার দাবি করা যায় না।</li>
        <li>বাতিল হলে কারণ দেখে আবার জমা দিতে পারবেন।</li>
      </ul>
    </section>
  </aside>
);

export default ClaimSummaryAside;
