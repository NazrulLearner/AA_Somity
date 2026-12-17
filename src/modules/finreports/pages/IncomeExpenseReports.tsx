// আয়–ব্যয় প্রবাহ — মাস অনুযায়ী ঢোকা (আদায়+ফেরত) বনাম বেরোনো (বিতরণ)।
// সৎ লেবেল: schema-তে expense table নেই; ঋণ বিতরণ ব্যয় নয়, অর্থ বেরোনো (outflow)।
import React, { useEffect, useMemo, useState } from 'react';
import { fetchFinanceData, BN_MONTHS, fmtBDT, type FinanceData } from '../../../services/financeInsightsService';
import { fetchDisbursements, downloadCsv, type DisbursementRow } from '../../../services/basicPagesService';
import { PageShell, Loading, StatCard, StatGrid, CardList, CsvButton, DataGate, inputCls } from '../../../components/BasicPage';

const IncomeExpenseReports: React.FC = () => {
  const [year, setYear] = useState(new Date().getFullYear());
  const [data, setData] = useState<FinanceData | null>(null);
  const [disb, setDisb] = useState<DisbursementRow[]>([]);
  useEffect(() => {
    fetchFinanceData().then(setData);
    fetchDisbursements().then((r) => setDisb(r.rows));
  }, []);
  const months = useMemo(() => {
    if (!data) return [];
    return BN_MONTHS.map((label, i) => {
      const m = i + 1;
      const inYearMonth = (iso: string) => { const d = new Date(iso); return d.getMonth() + 1 === m && d.getFullYear() === year; };
      const collected = data.contributions.filter((c) => c.month === m && c.year === year)
        .reduce((a, c) => a + c.amount, 0);
      const repaid = data.repayments.filter((r) => inYearMonth(r.paid_at))
        .reduce((a, r) => a + r.amount, 0);
      const disbursed = disb.filter((d) => inYearMonth(d.disbursed_at))
        .reduce((a, d) => a + d.amount, 0);
      return { label, collected, repaid, income: collected + repaid, disbursed,
        net: collected + repaid - disbursed };
    });
  }, [data, disb, year]);
  if (!data) return <Loading />;
  const totals = months.reduce((a, m) => ({
    income: a.income + m.income, disbursed: a.disbursed + m.disbursed, net: a.net + m.net,
  }), { income: 0, disbursed: 0, net: 0 });
  const exportCsv = () => downloadCsv(`income-expense-${year}.csv`,
    ['মাস', 'চাঁদা আদায়', 'ঋণ ফেরত', 'মোট ঢুকেছে', 'ঋণ বিতরণ (বেরিয়েছে)', 'নিট'],
    months.map((m) => [m.label, m.collected, m.repaid, m.income, m.disbursed, m.net]));
  return (
    <PageShell title="আয়–ব্যয় প্রবাহ" subtitle={`${year} সাল — মাস অনুযায়ী টাকা ঢোকা ও বেরোনো।`}
      actions={<div className="flex gap-2">
        <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} className={inputCls + ' w-24'} />
        <CsvButton onClick={exportCsv} />
      </div>}>
      <DataGate unavailable={data.dataUnavailable} errorMessage={data.errorMessage}>
        <div className="rounded-xl border border-gray-100 bg-white p-4 text-sm text-gray-600 shadow-sm">
          দ্রষ্টব্য: ডাটাবেসে আলাদা খরচের (expense) table নেই। এখানে "ঢুকেছে" = চাঁদা আদায় + ঋণ ফেরত,
          আর "বেরিয়েছে" = ঋণ বিতরণ (এটি ব্যয় নয়, সদস্যকে দেওয়া ঋণ যা ফেরত আসবে)।
        </div>
        <StatGrid>
          <StatCard title="মোট ঢুকেছে" value={fmtBDT(totals.income)} />
          <StatCard title="মোট বেরিয়েছে (বিতরণ)" value={fmtBDT(totals.disbursed)} />
          <StatCard title="নিট প্রবাহ" value={fmtBDT(totals.net)} />
        </StatGrid>
        <CardList emptyMessage="এই বছরের কোনো ডেটা নেই।"
          rows={months.map((m) => ({ key: m.label, title: m.label,
            sub: `আদায় ${fmtBDT(m.collected)} · ফেরত ${fmtBDT(m.repaid)} · বিতরণ ${fmtBDT(m.disbursed)}`,
            right: fmtBDT(m.net), rightSub: 'নিট' }))} />
      </DataGate>
    </PageShell>
  );
};
export default IncomeExpenseReports;
