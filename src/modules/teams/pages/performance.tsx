// কার্যক্রমের চিত্র (derived) — teams table নেই বলে ভুয়া দল-স্কোর নয়;
// আসল আদায়/জমা/ফি দাবি থেকে সমিতির সামগ্রিক কার্যক্রম দেখানো হচ্ছে।
import React, { useEffect, useMemo, useState } from 'react';
import { PageShell, Loading, StatCard, StatGrid, DataGate } from '../../../components/BasicPage';
import { fetchFinanceData, fmtBDT, BN_MONTHS, type FinanceData } from '../../../services/financeInsightsService';
import { fetchFeeClaims, type FeeClaimRow } from '../../../services/basicPagesService';

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

const TeamPerformance: React.FC = () => {
  const [fin, setFin] = useState<FinanceData | null>(null);
  const [claims, setClaims] = useState<FeeClaimRow[] | null>(null);
  useEffect(() => {
    fetchFinanceData().then(setFin);
    fetchFeeClaims().then((r) => setClaims(r.dataUnavailable ? [] : r.rows));
  }, []);

  const s = useMemo(() => {
    if (!fin) return null;
    const now = new Date();
    const month = now.getMonth() + 1;
    const year = now.getFullYear();
    const expected = fin.members.filter((m) => m.status === 'active').length * fin.monthlyFee;
    const collectedMonth = fin.contributions
      .filter((c) => c.month === month && c.year === year)
      .reduce((a, c) => a + c.amount, 0);
    const paidMembers = new Set(
      fin.contributions.filter((c) => c.month === month && c.year === year).map((c) => c.member_id),
    ).size;
    const activeMembers = fin.members.filter((m) => m.status === 'active').length;

    // শেষ ৬ মাসের আদায় (চলতি মাসসহ)
    const months: { label: string; total: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(year, month - 1 - i, 1);
      const m = d.getMonth() + 1;
      const y = d.getFullYear();
      months.push({
        label: `${BN_MONTHS[m - 1]} ${y}`,
        total: fin.contributions.filter((c) => c.month === m && c.year === y).reduce((a, c) => a + c.amount, 0),
      });
    }
    const verified = fin.deposits.filter((d) => d.status === 'verified' || d.status === 'completed').length;
    const rejected = fin.deposits.filter((d) => d.status === 'rejected').length;
    return { expected, collectedMonth, paidMembers, activeMembers, months, verified, rejected, depositCount: fin.deposits.length };
  }, [fin]);

  const claimStats = useMemo(() => {
    const rows = claims ?? [];
    return {
      total: rows.length,
      approved: rows.filter((c) => c.status === 'approved').length,
      pending: rows.filter((c) => c.status === 'pending').length,
    };
  }, [claims]);

  const maxMonth = Math.max(...(s?.months.map((m) => m.total) ?? [0]), 1);

  return (
    <PageShell title="কার্যক্রমের চিত্র" subtitle="আদায়, ব্যাংক জমা ও ফি দাবির আসল হিসাব থেকে">
      <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
        আলাদা দল (teams) table এখনো নেই, তাই দলভিত্তিক স্কোর দেখানো হচ্ছে না — নিচের হিসাব পুরো সমিতির আসল আদায় ও জমা থেকে তৈরি।
      </p>
      {!fin || !s ? <Loading /> : (
        <DataGate unavailable={fin.dataUnavailable} errorMessage={fin.errorMessage}>
          <div className="mt-4">
            <StatGrid>
              <StatCard
                title="এই মাসে আদায়ের হার"
                value={`${pct(s.collectedMonth, s.expected)}%`}
                sub={`${fmtBDT(s.collectedMonth)} / প্রত্যাশিত ${fmtBDT(s.expected)}`}
              />
              <StatCard
                title="এই মাসে জমা দিয়েছেন"
                value={`${s.paidMembers} / ${s.activeMembers} জন`}
                sub="সক্রিয় সদস্যদের মধ্যে"
              />
              <StatCard
                title="ব্যাংক জমা যাচাই"
                value={`${s.verified} / ${s.depositCount}টি`}
                sub={s.rejected > 0 ? `${s.rejected}টি বাতিল` : 'বাতিল হয়নি কোনোটিই'}
              />
              <StatCard
                title="ফি দাবি"
                value={`${claimStats.approved} অনুমোদিত`}
                sub={`${claimStats.pending}টি যাচাই বাকি · মোট ${claimStats.total}টি`}
              />
            </StatGrid>
          </div>

          <h2 className="mt-6 font-semibold text-gray-800">শেষ ৬ মাসের চাঁদা আদায়</h2>
          <div className="mt-3 space-y-3 rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
            {s.months.map((m) => (
              <div key={m.label}>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-gray-600">{m.label}</span>
                  <span className="font-semibold text-gray-800">{fmtBDT(m.total)}</span>
                </div>
                <div className="mt-1 h-3 overflow-hidden rounded-full bg-gray-100">
                  <div
                    className="h-full rounded-full bg-emerald-500"
                    style={{ width: `${Math.round((m.total / maxMonth) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
            {s.months.every((m) => m.total === 0) && (
              <p className="text-center text-sm text-gray-400">শেষ ৬ মাসে কোনো চাঁদা আদায় recorded হয়নি</p>
            )}
          </div>
        </DataGate>
      )}
    </PageShell>
  );
};

export default TeamPerformance;
