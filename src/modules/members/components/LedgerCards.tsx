// সদস্য লেজার — শেয়ার রিপোর্টের format (ছবি/PDF-এ এই রূপেই যায়)।
// সবার রিপোর্ট: সবুজ header, সারাংশ, border দেওয়া table, সর্বমোট।
// একজনের রিপোর্ট: মোবাইলে পড়ার মতো সরু, মাসভিত্তিক table।
// কোনো রিপোর্টেই ফোন নম্বর নেই। PDF পৃষ্ঠা ভাগের জন্য সারিতে
// data-pdf-row চিহ্ন দেওয়া আছে (ledgerExport সারি কাটে না)।
import React, { forwardRef } from 'react';
import { fmtBDT } from '../../../services/financeInsightsService';
import type { CycleWealth } from '../../contributions/services/feeCycleService';
import { bnMonthYear, bnToday, periodLabel } from './ledgerExport';

const ReportHeader: React.FC<{
  somityName: string;
  title: string;
  lines: string[];
}> = ({ somityName, title, lines }) => (
  <div data-pdf-block className="bg-somity-primary px-5 py-4 text-white">
    <p className="text-center text-base font-bold">{somityName}</p>
    <h3 className="mt-1 text-center text-xl font-extrabold">{title}</h3>
    {lines.map((l) => (
      <p key={l} className="mt-0.5 text-center text-xs text-somity-primary-soft-strong">{l}</p>
    ))}
  </div>
);

// ---------------------------------------------------------------------------
// একজনের রিপোর্ট (সরু — মোবাইলে পড়ার মতো)
// ---------------------------------------------------------------------------

export const NoticeCard = forwardRef<HTMLDivElement, {
  somityName: string;
  memberName: string;
  memberNumber: string | null;
  wealth: CycleWealth;
  elapsedMonths: string[];
}>(({ somityName, memberName, memberNumber, wealth, elapsedMonths }, ref) => {
  const paidSet = new Set(wealth.paidMonths);
  const hasDue = wealth.dueMonths.length > 0;

  return (
    <div
      ref={ref}
      className="mx-auto w-full max-w-[420px] overflow-hidden rounded-xl border border-somity-border-strong bg-white shadow-sm"
    >
      <ReportHeader
        somityName={somityName}
        title="বকেয়া চাঁদার নোটিশ"
        lines={[
          `তারিখ: ${bnToday()}`,
          `Cycle ${wealth.cycle.cycleNumber} • ${periodLabel(wealth, elapsedMonths)} (চলতি মাসসহ)`,
        ]}
      />

      <div className="px-5 py-4">
        <div data-pdf-block>
          <p className="text-lg font-bold text-somity-text">{memberName}</p>
          <p className="text-sm text-somity-text-tertiary">সদস্য নম্বর: {memberNumber ?? '—'}</p>
        </div>

        <table className="mt-4 w-full border-collapse text-sm">
          <thead>
            <tr className="bg-somity-primary text-white">
              <th className="border border-somity-primary-dark px-3 py-2 text-left font-semibold">মাস</th>
              <th className="border border-somity-primary-dark px-3 py-2 text-center font-semibold">অবস্থা</th>
              <th className="border border-somity-primary-dark px-3 py-2 text-right font-semibold">টাকা</th>
            </tr>
          </thead>
          <tbody>
            {elapsedMonths.map((key) => {
              const paid = paidSet.has(key);
              return (
                <tr key={key} data-pdf-row className={paid ? 'bg-white' : 'bg-somity-due-soft'}>
                  <td className="border border-somity-border-strong px-3 py-2 text-somity-text">{bnMonthYear(key)}</td>
                  <td className={`border border-somity-border-strong px-3 py-2 text-center font-semibold ${paid ? 'text-somity-primary' : 'text-somity-due-dark'}`}>
                    {paid ? 'জমা ✓' : 'বকেয়া'}
                  </td>
                  <td className={`border border-somity-border-strong px-3 py-2 text-right font-semibold ${paid ? 'text-somity-text' : 'text-somity-due-dark'}`}>
                    {fmtBDT(wealth.monthlyFee)}
                  </td>
                </tr>
              );
            })}
            {elapsedMonths.length === 0 && (
              <tr data-pdf-row>
                <td colSpan={3} className="border border-somity-border-strong px-3 py-3 text-center text-somity-text-tertiary">
                  Cycle এখনো শুরু হয়নি।
                </td>
              </tr>
            )}
          </tbody>
        </table>

        <div data-pdf-block className="mt-4 space-y-1.5 text-sm">
          <p className="flex items-baseline justify-between border-t-2 border-somity-text-soft pt-2">
            <span className="font-bold text-somity-text">মোট বকেয়া</span>
            <span className={`text-xl font-extrabold ${hasDue ? 'text-somity-due-dark' : 'text-somity-primary'}`}>
              {hasDue ? fmtBDT(wealth.dueAmount) : 'বকেয়া নেই ✓'}
            </span>
          </p>
          <p className="flex justify-between">
            <span className="text-somity-text-tertiary">পূর্বের জমা (opening)</span>
            <span className="font-semibold text-somity-text">{fmtBDT(wealth.openingBalance)}</span>
          </p>
          <p className="flex justify-between">
            <span className="text-somity-text-tertiary">এই Cycle-এর সঞ্চয়</span>
            <span className="font-semibold text-somity-text">{fmtBDT(wealth.cycleSavings)}</span>
          </p>
          <p className="flex justify-between border-t border-somity-border-strong pt-1.5">
            <span className="font-bold text-somity-text">মোট সম্পদ</span>
            <span className="font-extrabold text-somity-primary">{fmtBDT(wealth.totalWealth)}</span>
          </p>
        </div>

        <p data-pdf-block className="mt-4 text-center text-sm leading-relaxed text-somity-text-secondary">
          {hasDue
            ? 'অনুগ্রহ করে সুবিধামতো সময়ে বকেয়া চাঁদা জমা দিন। কোনো মাসের হিসাব নিয়ে প্রশ্ন থাকলে জানাবেন, আমরা মিলিয়ে দেখব। ধন্যবাদ।'
            : 'নিয়মিত চাঁদা জমা দেওয়ার জন্য ধন্যবাদ।'}
        </p>
      </div>
    </div>
  );
});
NoticeCard.displayName = 'NoticeCard';

// ---------------------------------------------------------------------------
// সবার রিপোর্ট (সব সদস্য — search/filter যাই হোক, রিপোর্টে সবাই থাকে)
// ---------------------------------------------------------------------------

export const AllDueCard = forwardRef<HTMLDivElement, {
  somityName: string;
  rows: CycleWealth[]; // সব সদস্য, বকেয়া অনুযায়ী সাজানো
  elapsedMonths: string[];
}>(({ somityName, rows, elapsedMonths }, ref) => {
  const first = rows[0];
  const totalDue = rows.reduce((a, r) => a + r.dueAmount, 0);
  const totalCollected = rows.reduce((a, r) => a + r.cycleSavings, 0);
  const withDue = rows.filter((r) => r.dueMonths.length > 0).length;

  return (
    <div
      ref={ref}
      className="mx-auto w-full max-w-2xl overflow-hidden rounded-xl border border-somity-border-strong bg-white shadow-sm"
    >
      <ReportHeader
        somityName={somityName}
        title="সবার বকেয়া রিপোর্ট"
        lines={[
          `তারিখ: ${bnToday()}`,
          first
            ? `Cycle ${first.cycle.cycleNumber} • ${periodLabel(first, elapsedMonths)} (চলতি মাসসহ, মোট ${elapsedMonths.length} মাস)`
            : '',
        ].filter(Boolean)}
      />

      <div className="px-4 py-4 sm:px-5">
        <div data-pdf-block className="grid grid-cols-3 gap-3 text-center">
          <div className="rounded-lg bg-somity-surface-muted px-2 py-3">
            <p className="text-xs font-medium text-somity-text-tertiary">মোট সদস্য</p>
            <p className="mt-0.5 text-lg font-extrabold text-somity-text">{rows.length} জন</p>
          </div>
          <div className="rounded-lg bg-somity-primary-soft px-2 py-3">
            <p className="text-xs font-medium text-somity-primary-dark">আদায় (এই Cycle)</p>
            <p className="mt-0.5 text-lg font-extrabold text-somity-primary">{fmtBDT(totalCollected)}</p>
          </div>
          <div className="rounded-lg bg-somity-due-soft px-2 py-3">
            <p className="text-xs font-medium text-somity-due-dark">বকেয়া ({withDue} জন)</p>
            <p className="mt-0.5 text-lg font-extrabold text-somity-due-dark">{fmtBDT(totalDue)}</p>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-somity-primary text-white">
                <th className="border border-somity-primary-dark px-3 py-2 text-left font-semibold">ID</th>
                <th className="border border-somity-primary-dark px-3 py-2 text-left font-semibold">নাম</th>
                <th className="border border-somity-primary-dark px-3 py-2 text-center font-semibold">জমা মাস</th>
                <th className="border border-somity-primary-dark px-3 py-2 text-center font-semibold">বকেয়া মাস</th>
                <th className="border border-somity-primary-dark px-3 py-2 text-right font-semibold">বকেয়া টাকা</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const paidCount = elapsedMonths.filter((m) => r.paidMonths.includes(m)).length;
                const hasDue = r.dueMonths.length > 0;
                return (
                  <tr key={r.memberId} data-pdf-row className={hasDue ? 'bg-white' : 'bg-somity-primary-soft/60'}>
                    <td className="border border-somity-border-strong px-3 py-2 font-medium text-somity-text-secondary">
                      {r.memberNumber ?? '—'}
                    </td>
                    <td className="border border-somity-border-strong px-3 py-2 font-semibold text-somity-text">
                      {r.memberName ?? '—'}
                    </td>
                    <td className="border border-somity-border-strong px-3 py-2 text-center font-semibold text-somity-primary">
                      {paidCount}
                    </td>
                    <td className={`border border-somity-border-strong px-3 py-2 text-center font-bold ${hasDue ? 'text-somity-due-dark' : 'text-somity-primary'}`}>
                      {r.dueMonths.length}
                    </td>
                    <td className={`border border-somity-border-strong px-3 py-2 text-right font-bold ${hasDue ? 'text-somity-due-dark' : 'text-somity-muted'}`}>
                      {hasDue ? fmtBDT(r.dueAmount) : '—'}
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr data-pdf-row>
                  <td colSpan={5} className="border border-somity-border-strong px-3 py-4 text-center text-somity-text-tertiary">
                    কোনো সক্রিয় সদস্য পাওয়া যায়নি।
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div data-pdf-block className="mt-4 space-y-1 text-sm">
          <p className="flex items-baseline justify-between border-t-2 border-somity-text-soft pt-2">
            <span className="font-bold text-somity-text">সর্বমোট বকেয়া</span>
            <span className="text-xl font-extrabold text-somity-due-dark">{fmtBDT(totalDue)}</span>
          </p>
          {first && (
            <p className="flex justify-between text-somity-text-secondary">
              <span>মাসিক চাঁদা (প্রতি সদস্য)</span>
              <span className="font-semibold">{fmtBDT(first.monthlyFee)}</span>
            </p>
          )}
          <p className="pt-2 text-center text-xs leading-relaxed text-somity-text-tertiary">
            সবার অবগতির জন্য প্রকাশ করা হলো। কারো হিসাব মিলিয়ে দেখার থাকলে জানাবেন।
          </p>
        </div>
      </div>
    </div>
  );
});
AllDueCard.displayName = 'AllDueCard';
