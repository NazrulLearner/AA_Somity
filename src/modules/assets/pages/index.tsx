// সম্পদ সারসংক্ষেপ (derived view) — schema-তে আলাদা assets table নেই, তাই
// bank_accounts + fdr_accounts + investments + investment_projects থেকে হিসাব।
// নোট: এই পেজটি এখনো কোনো route-এ যুক্ত নয় (assets/routes.tsx-এ শুধু
// register/categories/history আছে) — route যোগ করা আলাদা সিদ্ধান্ত।
import React, { useEffect, useState } from 'react';
import { PageShell, Loading, StatCard, StatGrid, LinkCard } from '../../../components/BasicPage';
import { fetchBankAccounts, fetchInvestments, fetchBusinessProjects } from '../../../services/basicPagesService';
import { fetchFdrs } from '../../../services/remainingService';
import { fetchFinanceData, fmtBDT } from '../../../services/financeInsightsService';

interface Totals { bank: number; fdr: number; invested: number; budget: number; spent: number; holding: number; failed: string[] }

const AssetsDashboard: React.FC = () => {
  const [t, setT] = useState<Totals | null>(null);

  useEffect(() => {
    Promise.all([fetchBankAccounts(), fetchFdrs(), fetchInvestments(), fetchBusinessProjects(), fetchFinanceData()])
      .then(([banks, fdrs, invs, projects, fin]) => {
        const failed: string[] = [];
        if (banks.dataUnavailable) failed.push('ব্যাংক হিসাব');
        if (fdrs.dataUnavailable) failed.push('FDR');
        if (invs.dataUnavailable) failed.push('বিনিয়োগ');
        if (projects.dataUnavailable) failed.push('ব্যবসা প্রকল্প');
        if (fin.dataUnavailable) failed.push('চাঁদা/জমা');
        const collected = fin.contributions.reduce((a, c) => a + c.amount, 0);
        const deposited = fin.deposits.filter((d) => d.status !== 'rejected').reduce((a, d) => a + d.amount, 0);
        setT({
          bank: banks.rows.filter((b) => b.is_active).reduce((a, b) => a + b.current_balance, 0),
          fdr: fdrs.rows.reduce((a, f) => a + Number(f.principal_amount ?? 0), 0),
          invested: invs.rows.reduce((a, i) => a + i.current_funded, 0),
          budget: projects.rows.reduce((a, p) => a + p.budget, 0),
          spent: projects.rows.reduce((a, p) => a + p.spent, 0),
          holding: collected - deposited,
          failed,
        });
      });
  }, []);

  const total = t ? t.bank + t.fdr + t.invested + t.spent + Math.max(t.holding, 0) : 0;

  return (
    <PageShell title="সম্পদ সারসংক্ষেপ" subtitle="ব্যাংক, FDR, বিনিয়োগ ও ব্যবসা প্রকল্প থেকে তৈরি হিসাব">
      <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
        সমিতির আলাদা সম্পদ (assets) table এখনো তৈরি হয়নি — এই পেজে ব্যাংক হিসাব, FDR, বিনিয়োগ ও ব্যবসা প্রকল্পের আসল রেকর্ড থেকে সম্পদের হিসাব দেখানো হচ্ছে। জমি/আসবাবের মতো স্থায়ী সম্পদ এখানে ধরা নেই।
      </p>
      {!t ? <Loading /> : (
        <>
          {t.failed.length > 0 && (
            <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              কিছু তথ্য পড়া যায়নি ({t.failed.join(', ')}) — মোট হিসাব অসম্পূর্ণ হতে পারে।
            </p>
          )}
          <div className="mt-4">
            <StatGrid>
              <StatCard title="মোট সম্পদ (আনুমানিক)" value={fmtBDT(total)} sub="নিচের সব খাতের যোগফল" />
              <StatCard title="ব্যাংক ব্যালেন্স" value={fmtBDT(t.bank)} />
              <StatCard title="FDR আসল" value={fmtBDT(t.fdr)} />
              <StatCard title="বিনিয়োগে জমা" value={fmtBDT(t.invested)} />
              <StatCard title="ব্যবসা প্রকল্পে খরচ" value={fmtBDT(t.spent)} sub={`বাজেট ${fmtBDT(t.budget)}`} />
              <StatCard title="ক্যাশিয়ারের হাতে নগদ" value={fmtBDT(t.holding)} sub="মোট আদায় − ব্যাংকে জমা" />
            </StatGrid>
          </div>
        </>
      )}
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <LinkCard to="/assets/register" title="সম্পদ রেজিস্টার" hint="সব সম্পদের তালিকা" />
        <LinkCard to="/assets/categories" title="খাত অনুযায়ী" hint="ব্যাংক / FDR / বিনিয়োগ / ব্যবসা" />
        <LinkCard to="/assets/history" title="সম্পদ ইতিহাস" hint="লেনদেনের ধারাবাহিক তালিকা" />
      </div>
    </PageShell>
  );
};

export default AssetsDashboard;
