// আর্থিক ওভারভিউ — ব্যাংক ব্যালেন্স, হাতে থাকা, আদায়, ঋণ বকেয়া, বিনিয়োগ (আসল ডেটা)।
import React, { useEffect, useMemo, useState } from 'react';
import { fetchFinanceData, fmtBDT, type FinanceData } from '../../../services/financeInsightsService';
import { fetchBankAccounts, fetchBankTransactions, fetchInvestments, fmtDate,
  type BankAccountRow, type BankTxRow, type InvestmentRow } from '../../../services/basicPagesService';
import { PageShell, Loading, StatCard, StatGrid, CardList, LinkCard, DataGate } from '../../../components/BasicPage';

const FinanceOverview: React.FC = () => {
  const [data, setData] = useState<FinanceData | null>(null);
  const [accounts, setAccounts] = useState<BankAccountRow[]>([]);
  const [bankTx, setBankTx] = useState<BankTxRow[]>([]);
  const [investments, setInvestments] = useState<InvestmentRow[]>([]);
  useEffect(() => {
    fetchFinanceData().then(setData);
    fetchBankAccounts().then((r) => setAccounts(r.rows));
    fetchBankTransactions().then((r) => setBankTx(r.rows));
    fetchInvestments().then((r) => setInvestments(r.rows));
  }, []);
  const s = useMemo(() => {
    if (!data) return null;
    const collected = data.contributions.reduce((a, c) => a + c.amount, 0);
    const deposited = data.deposits.filter((d) => d.status !== 'rejected').reduce((a, d) => a + d.amount, 0);
    return {
      collected, holding: collected - deposited,
      bankBalance: accounts.reduce((a, x) => a + x.current_balance, 0),
      outstanding: data.loans.reduce((a, l) => a + l.outstanding_amount, 0),
      funded: investments.reduce((a, i) => a + i.current_funded, 0),
      accMap: new Map(accounts.map((a) => [a.id, a.name])),
      recent: bankTx.slice(0, 10),
    };
  }, [data, accounts, bankTx, investments]);
  if (!data || !s) return <Loading />;
  return (
    <PageShell title="আর্থিক ওভারভিউ" subtitle="সমিতির টাকার বর্তমান অবস্থা — সব আসল ডেটা থেকে।">
      <DataGate unavailable={data.dataUnavailable} errorMessage={data.errorMessage}>
        <StatGrid>
          <StatCard title="ব্যাংক ব্যালেন্স" value={fmtBDT(s.bankBalance)} sub={`${accounts.length}টি হিসাব`} />
          <StatCard title="ক্যাশিয়ারের হাতে" value={fmtBDT(s.holding)} sub="আদায় − ব্যাংক জমা" />
          <StatCard title="মোট আদায়" value={fmtBDT(s.collected)} />
          <StatCard title="ঋণ বকেয়া" value={fmtBDT(s.outstanding)} sub={`${data.loans.length}টি ঋণ`} />
          <StatCard title="বিনিয়োগে অর্থায়ন" value={fmtBDT(s.funded)} sub={`${investments.length}টি বিনিয়োগ`} />
        </StatGrid>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <LinkCard to="/finance-reports/ledger" title="সাধারণ লেজার" hint="সব লেনদেন একসাথে" />
          <LinkCard to="/finance-reports/reconciliation" title="হিসাব মিলানো" hint="ব্যাংক ব্যালেন্স যাচাই" />
          <LinkCard to="/finance-reports/income-expense" title="আয়–ব্যয় প্রবাহ" hint="মাস অনুযায়ী" />
          <LinkCard to="/finance-reports/profit-loss" title="মুনাফা–ক্ষতি সারসংক্ষেপ" hint="উদ্ভূত হিসাব" />
          <LinkCard to="/finance-reports/capital-flow" title="পুঁজি প্রবাহ" hint="টাকা ঢোকা–বেরোনো" />
          <LinkCard to="/finance-reports/wealth-summary" title="সম্পদ সারসংক্ষেপ" hint="মোট সম্পদের চিত্র" />
          <LinkCard to="/finance-reports/profit-distribution" title="মুনাফা বণ্টন" hint="সদস্য অনুযায়ী ভাগের হিসাব" />
        </div>
        <h2 className="text-base font-semibold text-gray-800">সাম্প্রতিক ব্যাংক লেনদেন</h2>
        <CardList emptyMessage="কোনো ব্যাংক লেনদেনের রেকর্ড নেই।"
          rows={s.recent.map((t) => ({ key: t.id,
            title: t.description ?? t.type,
            sub: `${s.accMap.get(t.bank_account_id) ?? 'হিসাব'} · ${fmtDate(t.transaction_date)}`,
            right: fmtBDT(t.amount), badge: t.type }))} />
      </DataGate>
    </PageShell>
  );
};
export default FinanceOverview;
