// সম্পদ সারসংক্ষেপ — ব্যাংক + হাতে থাকা + ঋণ বকেয়া + বিনিয়োগ + FDR (আসল ডেটা)।
import React, { useEffect, useMemo, useState } from 'react';
import { fetchFinanceData, fmtBDT, type FinanceData } from '../../../services/financeInsightsService';
import { fetchBankAccounts, fetchInvestments, type BankAccountRow, type InvestmentRow } from '../../../services/basicPagesService';
import { fetchFdrs, type FdrRow } from '../../../services/remainingService';
import { PageShell, Loading, StatCard, StatGrid, CardList, DataGate } from '../../../components/BasicPage';

const WealthSummary: React.FC = () => {
  const [data, setData] = useState<FinanceData | null>(null);
  const [accounts, setAccounts] = useState<BankAccountRow[]>([]);
  const [investments, setInvestments] = useState<InvestmentRow[]>([]);
  const [fdrs, setFdrs] = useState<FdrRow[]>([]);
  useEffect(() => {
    fetchFinanceData().then(setData);
    fetchBankAccounts().then((r) => setAccounts(r.rows));
    fetchInvestments().then((r) => setInvestments(r.rows));
    fetchFdrs().then((r) => setFdrs(r.rows));
  }, []);
  const s = useMemo(() => {
    if (!data) return null;
    const collected = data.contributions.reduce((a, c) => a + c.amount, 0);
    const deposited = data.deposits.filter((d) => d.status !== 'rejected').reduce((a, d) => a + d.amount, 0);
    const bank = accounts.reduce((a, x) => a + x.current_balance, 0);
    const holding = collected - deposited;
    const outstanding = data.loans.reduce((a, l) => a + l.outstanding_amount, 0);
    const funded = investments.reduce((a, i) => a + i.current_funded, 0);
    const fdrPrincipal = fdrs.reduce((a, f) => a + Number(f.principal_amount ?? 0), 0);
    return { bank, holding, outstanding, funded, fdrPrincipal,
      total: bank + holding + outstanding + funded + fdrPrincipal };
  }, [data, accounts, investments, fdrs]);
  if (!data || !s) return <Loading />;
  return (
    <PageShell title="সম্পদ সারসংক্ষেপ" subtitle="সমিতির মোট সম্পদের চিত্র — সব আসল ডেটা থেকে।">
      <DataGate unavailable={data.dataUnavailable} errorMessage={data.errorMessage}>
        <StatGrid>
          <StatCard title="মোট সম্পদ (আনুমানিক)" value={fmtBDT(s.total)} />
          <StatCard title="ব্যাংক ব্যালেন্স" value={fmtBDT(s.bank)} sub={`${accounts.length}টি হিসাব`} />
          <StatCard title="ক্যাশিয়ারের হাতে" value={fmtBDT(s.holding)} />
          <StatCard title="ঋণ বকেয়া" value={fmtBDT(s.outstanding)} sub="সদস্যদের কাছে পাওনা" />
          <StatCard title="বিনিয়োগে অর্থায়ন" value={fmtBDT(s.funded)} sub={`${investments.length}টি`} />
          <StatCard title="FDR আসল" value={fmtBDT(s.fdrPrincipal)} sub={`${fdrs.length}টি`} />
        </StatGrid>
        <h2 className="text-base font-semibold text-gray-800">বিস্তারিত</h2>
        <CardList emptyMessage="কোনো সম্পদের রেকর্ড নেই।"
          rows={[
            ...accounts.map((a) => ({ key: `a-${a.id}`, title: a.name,
              sub: `${a.bank_name} · ${a.account_number}`, right: fmtBDT(a.current_balance), badge: 'ব্যাংক' })),
            { key: 'holding', title: 'ক্যাশিয়ারের হাতে নগদ', sub: 'আদায় − ব্যাংক জমা',
              right: fmtBDT(s.holding), badge: 'নগদ' },
            { key: 'loans', title: 'সদস্যদের কাছে ঋণ পাওনা', sub: `${data.loans.length}টি ঋণ`,
              right: fmtBDT(s.outstanding), badge: 'পাওনা' },
            ...investments.map((i) => ({ key: `i-${i.id}`, title: i.name,
              sub: `মোট ${fmtBDT(i.total_amount)} · অর্থায়ন হয়েছে`, right: fmtBDT(i.current_funded), badge: 'বিনিয়োগ' })),
            ...fdrs.map((f) => ({ key: `f-${f.id}`, title: f.bank_name,
              sub: `FDR · ${f.account_no ?? ''} · ${f.status ?? ''}`,
              right: fmtBDT(Number(f.principal_amount ?? 0)), badge: 'FDR' })),
          ]} />
        <p className="text-xs text-gray-400">
          দ্রষ্টব্য: সদস্যদের opening balance (আগের চক্রের রাখা টাকা) এই হিসাবের বাইরে —
          তা প্রতিটি সদস্যের লেজারে (/members/ledger) দেখা যায়।
        </p>
      </DataGate>
    </PageShell>
  );
};
export default WealthSummary;
