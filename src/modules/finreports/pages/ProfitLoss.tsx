// মুনাফা–ক্ষতি সারসংক্ষেপ — আসল ডেটা থেকে উদ্ভূত হিসাব।
// আসল মুনাফার অঙ্ক এখানে বানানো হয় না; তা মুনাফা বণ্টন ক্যালকুলেটরে হিসাব হয়।
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchFinanceData, fmtBDT, type FinanceData } from '../../../services/financeInsightsService';
import { fetchBankAccounts, fetchDisbursements, type DisbursementRow } from '../../../services/basicPagesService';
import { PageShell, Loading, StatCard, StatGrid, CardList, DataGate } from '../../../components/BasicPage';

const ProfitLoss: React.FC = () => {
  const [data, setData] = useState<FinanceData | null>(null);
  const [bankBalance, setBankBalance] = useState(0);
  const [disb, setDisb] = useState<DisbursementRow[]>([]);
  useEffect(() => {
    fetchFinanceData().then(setData);
    fetchBankAccounts().then((r) => setBankBalance(r.rows.reduce((a, x) => a + x.current_balance, 0)));
    fetchDisbursements().then((r) => setDisb(r.rows));
  }, []);
  const s = useMemo(() => {
    if (!data) return null;
    const collected = data.contributions.reduce((a, c) => a + c.amount, 0);
    const deposited = data.deposits.filter((d) => d.status !== 'rejected').reduce((a, d) => a + d.amount, 0);
    const repaid = data.repayments.reduce((a, r) => a + r.amount, 0);
    const disbursed = disb.reduce((a, d) => a + d.amount, 0);
    const outstanding = data.loans.reduce((a, l) => a + l.outstanding_amount, 0);
    const principal = data.loans.reduce((a, l) => a + l.principal_amount, 0);
    const payable = data.loans.reduce((a, l) => a + l.total_payable, 0);
    return { collected, repaid, disbursed, outstanding, holding: collected - deposited,
      // ঋণ থেকে প্রত্যাশিত অতিরিক্ত (মোট পরিশোধযোগ্য − আসল) — এটি মুনাফা নয়, প্রত্যাশিত আয়।
      expectedExtra: payable - principal };
  }, [data, disb]);
  if (!data || !s) return <Loading />;
  return (
    <PageShell title="মুনাফা–ক্ষতি সারসংক্ষেপ" subtitle="আসল ডেটা থেকে উদ্ভূত হিসাব — কোনো বানানো মুনাফা নয়।">
      <DataGate unavailable={data.dataUnavailable} errorMessage={data.errorMessage}>
        <StatGrid>
          <StatCard title="মোট আদায়" value={fmtBDT(s.collected)} />
          <StatCard title="ঋণ ফেরত পেয়েছি" value={fmtBDT(s.repaid)} />
          <StatCard title="ঋণ বিতরণ" value={fmtBDT(s.disbursed)} />
          <StatCard title="ঋণ বকেয়া" value={fmtBDT(s.outstanding)} />
          <StatCard title="ব্যাংক ব্যালেন্স" value={fmtBDT(bankBalance)} />
          <StatCard title="ক্যাশিয়ারের হাতে" value={fmtBDT(s.holding)} />
        </StatGrid>
        <CardList emptyMessage=""
          rows={[
            { key: 'extra', title: 'ঋণ থেকে প্রত্যাশিত অতিরিক্ত',
              sub: 'মোট পরিশোধযোগ্য − আসল (সব ঋণ মিলিয়ে)। এটি প্রত্যাশিত আয়, এখনো হাতে আসা মুনাফা নয়।',
              right: fmtBDT(s.expectedExtra) },
          ]} />
        <div className="rounded-xl border border-gray-100 bg-white p-4 text-sm text-gray-600 shadow-sm">
          সদস্য অনুযায়ী আসল মুনাফা ভাগের হিসাব{' '}
          <Link to="/finance-reports/profit-distribution" className="font-medium text-emerald-700 underline">
            মুনাফা বণ্টন ক্যালকুলেটরে
          </Link>{' '}
          করা হয় — সেখানে জমার অনুপাতে ভাগ হিসাব হয়। এই পেজে আলাদা করে মুনাফার অঙ্ক বানানো হয়নি।
        </div>
      </DataGate>
    </PageShell>
  );
};
export default ProfitLoss;
