// ক্যাশিয়ার মাসিক রিপোর্ট — মাসের আদায়/জমা/হাতে থাকা + সদস্য অনুযায়ী আদায়।
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchFinanceData, BN_MONTHS, fmtBDT, type FinanceData } from '../../../services/financeInsightsService';
import { downloadCsv } from '../../../services/basicPagesService';
import { PageShell, Loading, StatCard, StatGrid, CardList, CsvButton, DataGate, inputCls } from '../../../components/BasicPage';

const CashierReport: React.FC = () => {
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [data, setData] = useState<FinanceData | null>(null);
  useEffect(() => { fetchFinanceData().then(setData); }, []);
  const s = useMemo(() => {
    if (!data) return null;
    const inMonth = (iso: string) => { const d = new Date(iso); return d.getMonth() + 1 === month && d.getFullYear() === year; };
    const contribs = data.contributions.filter((c) => c.month === month && c.year === year);
    const collected = contribs.reduce((a, c) => a + c.amount, 0);
    const deposited = data.deposits.filter((d) => inMonth(d.date) && d.status !== 'rejected')
      .reduce((a, d) => a + d.amount, 0);
    const allCollected = data.contributions.reduce((a, c) => a + c.amount, 0);
    const allDeposited = data.deposits.filter((d) => d.status !== 'rejected')
      .reduce((a, d) => a + d.amount, 0);
    const memberMap = new Map(data.members.map((m) => [m.id, m]));
    const perMember = new Map<string, number>();
    for (const c of contribs) perMember.set(c.member_id, (perMember.get(c.member_id) ?? 0) + c.amount);
    const memberRows = [...perMember.entries()]
      .map(([id, amount]) => ({ member: memberMap.get(id), amount }))
      .sort((a, b) => b.amount - a.amount);
    return { collected, deposited, holding: allCollected - allDeposited,
      difference: collected - deposited, memberRows, count: contribs.length };
  }, [data, month, year]);
  if (!data || !s) return <Loading />;
  const exportCsv = () => downloadCsv(`cashier-report-${year}-${month}.csv`,
    ['সদস্য নং', 'নাম', 'এই মাসে আদায়'],
    s.memberRows.map((r) => [r.member?.member_number ?? '', r.member?.name ?? 'অজানা', r.amount]));
  return (
    <PageShell title="ক্যাশিয়ার মাসিক রিপোর্ট" subtitle={`${BN_MONTHS[month - 1]} ${year}`}
      actions={<div className="flex flex-wrap gap-2">
        <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className={inputCls + ' w-auto'}>
          {BN_MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} className={inputCls + ' w-24'} />
        <CsvButton onClick={exportCsv} />
      </div>}>
      <DataGate unavailable={data.dataUnavailable} errorMessage={data.errorMessage}>
        <StatGrid>
          <StatCard title="এই মাসে আদায়" value={fmtBDT(s.collected)} sub={`${s.count}টি`} />
          <StatCard title="এই মাসে ব্যাংক জমা" value={fmtBDT(s.deposited)} />
          <StatCard title="পার্থক্য (আদায় − জমা)" value={fmtBDT(s.difference)} />
          <StatCard title="হাতে আছে (সর্বমোট)" value={fmtBDT(s.holding)} />
        </StatGrid>
        <div className="rounded-xl border border-gray-100 bg-white p-4 text-sm text-gray-600 shadow-sm">
          মাস শেষে হিসাব মেলাতে <Link to="/cashier/monthly-closing" className="font-medium text-emerald-700 underline">মাসিক ক্লোজিং</Link> পেজ দেখুন (বাধ্যতামূলক)।
        </div>
        <h2 className="text-base font-semibold text-gray-800">সদস্য অনুযায়ী এই মাসের আদায়</h2>
        <CardList emptyMessage="এই মাসে কোনো আদায়ের রেকর্ড নেই।"
          rows={s.memberRows.map((r, i) => ({ key: `${r.member?.id ?? i}`,
            title: r.member ? `${r.member.name} (${r.member.member_number ?? '—'})` : 'অজানা সদস্য',
            right: fmtBDT(r.amount) }))} />
      </DataGate>
    </PageShell>
  );
};
export default CashierReport;
