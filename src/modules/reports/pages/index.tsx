// রিপোর্ট কেন্দ্র — আসল ডেটার সারসংক্ষেপ + সব রিপোর্ট পেজের লিংক।
import React, { useEffect, useState } from 'react';
import { fetchFinanceData, fmtBDT, type FinanceData } from '../../../services/financeInsightsService';
import { PageShell, Loading, StatCard, StatGrid, LinkCard, DataGate } from '../../../components/BasicPage';

const ReportsHub: React.FC = () => {
  const [data, setData] = useState<FinanceData | null>(null);
  useEffect(() => { fetchFinanceData().then(setData); }, []);
  if (!data) return <Loading />;
  const collected = data.contributions.reduce((a, c) => a + c.amount, 0);
  const deposited = data.deposits.filter((d) => d.status !== 'rejected').reduce((a, d) => a + d.amount, 0);
  const outstanding = data.loans.reduce((a, l) => a + l.outstanding_amount, 0);
  const active = data.members.filter((m) => m.status === 'active').length;
  return (
    <PageShell title="রিপোর্ট কেন্দ্র" subtitle="সমিতির সব রিপোর্ট এক জায়গায় — আসল ডেটা থেকে হিসাব।">
      <DataGate unavailable={data.dataUnavailable} errorMessage={data.errorMessage}>
        <StatGrid>
          <StatCard title="সদস্য" value={String(data.members.length)} sub={`সক্রিয় ${active} জন`} />
          <StatCard title="মোট আদায়" value={fmtBDT(collected)} sub={`${data.contributions.length}টি জমা`} />
          <StatCard title="ব্যাংকে জমা" value={fmtBDT(deposited)} sub={`${data.deposits.length}টি ডিপোজিট`} />
          <StatCard title="ঋণ বকেয়া" value={fmtBDT(outstanding)} sub={`${data.loans.length}টি ঋণ`} />
        </StatGrid>
      </DataGate>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <LinkCard to="/reports/finance" title="মাসিক আর্থিক রিপোর্ট" hint="মাস অনুযায়ী আদায়, ব্যাংক জমা, ফেরত ও বিতরণ" />
        <LinkCard to="/reports/loans" title="ঋণ রিপোর্ট" hint="সব ঋণের অবস্থা ও বকেয়া" />
        <LinkCard to="/reports/members" title="সদস্য রিপোর্ট" hint="সদস্য অনুযায়ী জমা ও ঋণ" />
        <LinkCard to="/reports/export" title="ডেটা এক্সপোর্ট (CSV)" hint="Excel-এ খোলার মতো ফাইল ডাউনলোড" />
        <LinkCard to="/finance-reports" title="আর্থিক রিপোর্ট (Finance)" hint="ব্যাংক, লেজার, সম্পদ ও মুনাফা ভাগ" />
        <LinkCard to="/contributions/reports" title="চাঁদা রিপোর্ট" hint="মাসিক চাঁদার বিস্তারিত" />
        <LinkCard to="/contributions/due-list" title="বকেয়া তালিকা" hint="কে কোন মাসের চাঁদা বাকি" />
        <LinkCard to="/financing/reports" title="ফাইন্যান্সিং রিপোর্ট" hint="ঋণ মডিউলের রিপোর্ট" />
        <LinkCard to="/cashier/monthly-closing" title="মাসিক ক্লোজিং" hint="মাস শেষের হিসাব মেলানো" />
      </div>
    </PageShell>
  );
};
export default ReportsHub;
