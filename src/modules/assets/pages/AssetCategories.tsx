// সম্পদের খাত (derived, read-only) — আলাদা assets table নেই, তাই খাতগুলো
// আসল রেকর্ডের ধরন অনুযায়ী: ব্যাংক / FDR / বিনিয়োগ / ব্যবসা / নগদ holding।
// এখানে কোনো edit/delete নেই — খাত বদলাতে হলে মূল রেকর্ড বদলাতে হবে।
import React, { useEffect, useState } from 'react';
import { PageShell, Loading, CardList } from '../../../components/BasicPage';
import { fetchBankAccounts, fetchInvestments, fetchBusinessProjects } from '../../../services/basicPagesService';
import { fetchFdrs } from '../../../services/remainingService';
import { fetchFinanceData, fmtBDT } from '../../../services/financeInsightsService';

interface Category { key: string; title: string; sub: string; count: number; total: number; to: string }

const AssetCategories: React.FC = () => {
  const [cats, setCats] = useState<Category[] | null>(null);
  const [failed, setFailed] = useState<string[]>([]);

  useEffect(() => {
    Promise.all([fetchBankAccounts(), fetchFdrs(), fetchInvestments(), fetchBusinessProjects(), fetchFinanceData()])
      .then(([banks, fdrs, invs, projects, fin]) => {
        const f: string[] = [];
        if (banks.dataUnavailable) f.push('ব্যাংক হিসাব');
        if (fdrs.dataUnavailable) f.push('FDR');
        if (invs.dataUnavailable) f.push('বিনিয়োগ');
        if (projects.dataUnavailable) f.push('ব্যবসা প্রকল্প');
        if (fin.dataUnavailable) f.push('চাঁদা/জমা');
        setFailed(f);
        const collected = fin.contributions.reduce((a, c) => a + c.amount, 0);
        const deposited = fin.deposits.filter((d) => d.status !== 'rejected').reduce((a, d) => a + d.amount, 0);
        setCats([
          {
            key: 'bank', title: 'ব্যাংক হিসাব', to: '/treasury/bank-accounts',
            sub: 'সক্রিয় হিসাবগুলোর বর্তমান ব্যালেন্স',
            count: banks.rows.filter((b) => b.is_active).length,
            total: banks.rows.filter((b) => b.is_active).reduce((a, b) => a + b.current_balance, 0),
          },
          {
            key: 'fdr', title: 'FDR', to: '/treasury/fdr',
            sub: 'মেয়াদি আমানতের আসল টাকা',
            count: fdrs.rows.length,
            total: fdrs.rows.reduce((a, x) => a + Number(x.principal_amount ?? 0), 0),
          },
          {
            key: 'investment', title: 'বিনিয়োগ', to: '/investments',
            sub: 'বিনিয়োগে জমা হওয়া টাকা (current funded)',
            count: invs.rows.length,
            total: invs.rows.reduce((a, i) => a + i.current_funded, 0),
          },
          {
            key: 'business', title: 'ব্যবসা প্রকল্প', to: '/business/list',
            sub: 'প্রকল্পে খরচ হওয়া টাকা (spent)',
            count: projects.rows.length,
            total: projects.rows.reduce((a, p) => a + p.spent, 0),
          },
          {
            key: 'cash', title: 'নগদ (ক্যাশিয়ারের হাতে)', to: '/cashier/monthly-closing',
            sub: 'মোট আদায় − ব্যাংকে জমা',
            count: 1,
            total: collected - deposited,
          },
        ]);
      });
  }, []);

  const grand = (cats ?? []).reduce((a, c) => a + c.total, 0);

  return (
    <PageShell title="সম্পদের খাত" subtitle="খাত অনুযায়ী সংখ্যা ও মোট মূল্য (শুধু দেখার জন্য)">
      <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
        আলাদা সম্পদ (assets) table এখনো নেই — খাতগুলো ব্যাংক/FDR/বিনিয়োগ/ব্যবসা/নগদ রেকর্ড থেকে তৈরি, তাই এখানে খাত যোগ/বদল/মুছে ফেলা যায় না। কোনো খাতে চাপ দিলে মূল পেজ খুলবে।
      </p>
      {!cats ? <Loading /> : (
        <>
          {failed.length > 0 && (
            <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              কিছু তথ্য পড়া যায়নি ({failed.join(', ')}) — হিসাব অসম্পূর্ণ হতে পারে।
            </p>
          )}
          <p className="mt-4 text-sm text-gray-500">সব খাত মিলিয়ে মোট: <span className="font-bold text-gray-800">{fmtBDT(grand)}</span></p>
          <div className="mt-3">
            <CardList
              rows={cats.map((c) => ({
                key: c.key, title: c.title, sub: c.sub, to: c.to,
                right: fmtBDT(c.total), rightSub: `${c.count}টি রেকর্ড`,
              }))}
              emptyMessage="কোনো খাতের তথ্য পাওয়া যায়নি"
            />
          </div>
        </>
      )}
    </PageShell>
  );
};

export default AssetCategories;
