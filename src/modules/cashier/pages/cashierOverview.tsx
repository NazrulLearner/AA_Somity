// ক্যাশিয়ার ওভারভিউ — আদায়, ব্যাংক জমা, হাতে থাকা টাকা ও সীমার সতর্কতা।
import React, { useEffect, useMemo, useState } from 'react';
import { fetchFinanceData, BN_MONTHS, fmtBDT, type FinanceData } from '../../../services/financeInsightsService';
import { fmtDate } from '../../../services/basicPagesService';
import { PageShell, Loading, StatCard, StatGrid, CardList, LinkCard, DataGate } from '../../../components/BasicPage';

const CashierOverview: React.FC = () => {
  const [data, setData] = useState<FinanceData | null>(null);
  useEffect(() => { fetchFinanceData().then(setData); }, []);
  const s = useMemo(() => {
    if (!data) return null;
    const now = new Date();
    const collected = data.contributions.reduce((a, c) => a + c.amount, 0);
    const deposited = data.deposits.filter((d) => d.status !== 'rejected').reduce((a, d) => a + d.amount, 0);
    const thisMonth = data.contributions
      .filter((c) => c.month === now.getMonth() + 1 && c.year === now.getFullYear())
      .reduce((a, c) => a + c.amount, 0);
    const expected = data.members.filter((m) => m.status === 'active').length * data.monthlyFee;
    const memberMap = new Map(data.members.map((m) => [m.id, m]));
    const recent = [...data.contributions]
      .sort((a, b) => +new Date(b.date) - +new Date(a.date)).slice(0, 10);
    return { collected, deposited, holding: collected - deposited, thisMonth, expected,
      memberMap, recent, monthLabel: `${BN_MONTHS[now.getMonth()]} ${now.getFullYear()}` };
  }, [data]);
  if (!data || !s) return <Loading />;
  const overLimit = s.holding > 100000;
  const nearLimit = !overLimit && s.holding > 80000;
  return (
    <PageShell title="ক্যাশিয়ার ওভারভিউ" subtitle="আদায়, ব্যাংক জমা ও ক্যাশিয়ারের হাতে থাকা টাকা।">
      <DataGate unavailable={data.dataUnavailable} errorMessage={data.errorMessage}>
        <StatGrid>
          <StatCard title="মোট আদায়" value={fmtBDT(s.collected)} />
          <StatCard title="ব্যাংকে জমা" value={fmtBDT(s.deposited)} />
          <StatCard title="হাতে আছে (holding)" value={fmtBDT(s.holding)} sub="আদায় − ব্যাংক জমা" />
          <StatCard title={`${s.monthLabel} আদায়`} value={fmtBDT(s.thisMonth)}
            sub={`প্রত্যাশিত ${fmtBDT(s.expected)}`} />
        </StatGrid>
        {(overLimit || nearLimit) && (
          <div className={`rounded-xl border p-4 text-sm ${overLimit ? 'border-red-200 bg-red-50 text-red-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
            {overLimit
              ? 'সতর্কতা: হাতে থাকা টাকা প্রায় ১,০০,০০০ টাকার সীমা ছাড়িয়েছে — ব্যাংকে জমা দেওয়ার ব্যবস্থা করুন। (সিস্টেম জমা বন্ধ করবে না, শুধু সতর্ক করছে।)'
              : 'খেয়াল করুন: হাতে থাকা টাকা সীমার ৮০% ছাড়িয়েছে — শীঘ্রই ব্যাংকে জমা দেওয়া ভালো।'}
          </div>
        )}
        <div className="rounded-xl border border-gray-100 bg-white p-4 text-sm text-gray-600 shadow-sm">
          নিয়ম: ক্যাশিয়ার সর্বোচ্চ ১–২ মাসের আদায় (প্রায় ১,০০,০০০ টাকা পর্যন্ত) হাতে রাখতে পারবেন; সীমা ছাড়ালে সিস্টেম শুধু সতর্ক করবে, জমা বন্ধ করবে না।
          মাসিক ক্লোজিং বাধ্যতামূলক, দৈনিক ক্লোজিং ঐচ্ছিক।
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <LinkCard to="/cashier/cash-in" title="ক্যাশ ইন (আদায়)" hint="সব আদায়ের তালিকা" />
          <LinkCard to="/cashier/cash-out" title="ক্যাশ আউট" hint="ঋণ বিতরণ ও ব্যাংক উত্তোলন" />
          <LinkCard to="/cashier/transfer" title="ট্রান্সফার" hint="হিসাবের মধ্যে টাকা সরানো" />
          <LinkCard to="/cashier/ledger" title="ক্যাশিয়ার লেজার" hint="চলমান ব্যালেন্সসহ সব লেনদেন" />
          <LinkCard to="/cashier/report" title="মাসিক রিপোর্ট" hint="মাস অনুযায়ী ক্যাশিয়ার রিপোর্ট" />
          <LinkCard to="/cashier/monthly-closing" title="মাসিক ক্লোজিং" hint="মাস শেষের হিসাব মেলানো (বাধ্যতামূলক)" />
        </div>
        <h2 className="text-base font-semibold text-gray-800">সাম্প্রতিক আদায়</h2>
        <CardList emptyMessage="এখনো কোনো আদায়ের রেকর্ড নেই।"
          rows={s.recent.map((c) => {
            const m = s.memberMap.get(c.member_id);
            return { key: c.id, title: m ? `${m.name} (${m.member_number ?? '—'})` : 'অজানা সদস্য',
              sub: `${BN_MONTHS[c.month - 1]} ${c.year} · ${fmtDate(c.date)}`, right: fmtBDT(c.amount) };
          })} />
      </DataGate>
    </PageShell>
  );
};
export default CashierOverview;
