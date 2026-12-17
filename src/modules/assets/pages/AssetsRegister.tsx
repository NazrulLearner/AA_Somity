// সম্পদ রেজিস্টার (derived) — আলাদা assets table নেই; bank_accounts,
// fdr_accounts, investments, investment_projects-এর রেকর্ডই সম্পদের সারি।
import React, { useEffect, useMemo, useState } from 'react';
import { PageShell, Loading, StatCard, StatGrid, SearchBox, CsvButton, CardList } from '../../../components/BasicPage';
import { fetchBankAccounts, fetchInvestments, fetchBusinessProjects, downloadCsv, fmtDate } from '../../../services/basicPagesService';
import { fetchFdrs } from '../../../services/remainingService';
import { fmtBDT } from '../../../services/financeInsightsService';

interface AssetRow { key: string; category: string; title: string; sub: string; value: number; date?: string }

const AssetsRegister: React.FC = () => {
  const [rows, setRows] = useState<AssetRow[] | null>(null);
  const [failed, setFailed] = useState<string[]>([]);
  const [q, setQ] = useState('');

  useEffect(() => {
    Promise.all([fetchBankAccounts(), fetchFdrs(), fetchInvestments(), fetchBusinessProjects()])
      .then(([banks, fdrs, invs, projects]) => {
        const f: string[] = [];
        if (banks.dataUnavailable) f.push('ব্যাংক হিসাব');
        if (fdrs.dataUnavailable) f.push('FDR');
        if (invs.dataUnavailable) f.push('বিনিয়োগ');
        if (projects.dataUnavailable) f.push('ব্যবসা প্রকল্প');
        setFailed(f);
        setRows([
          ...banks.rows.map((b) => ({
            key: `bank-${b.id}`, category: 'ব্যাংক হিসাব',
            title: b.name || b.bank_name,
            sub: `${b.bank_name}${b.account_number ? ` · ${b.account_number}` : ''}${b.is_active ? '' : ' · নিষ্ক্রিয়'}`,
            value: b.current_balance,
          })),
          ...fdrs.rows.map((x) => ({
            key: `fdr-${x.id}`, category: 'FDR',
            title: x.bank_name,
            sub: `${x.account_no ?? ''} · ${x.interest_rate}% · মেয়াদ ${fmtDate(x.maturity_date)} · ${x.status}`,
            value: Number(x.principal_amount ?? 0), date: x.start_date,
          })),
          ...invs.rows.map((i) => ({
            key: `inv-${i.id}`, category: 'বিনিয়োগ',
            title: i.name,
            sub: `${i.type} · ${i.status} · লক্ষ্য ${fmtBDT(i.total_amount)}`,
            value: i.current_funded, date: i.start_date,
          })),
          ...projects.rows.map((p) => ({
            key: `proj-${p.id}`, category: 'ব্যবসা প্রকল্প',
            title: p.name,
            sub: `${p.type} · ${p.status} · বাজেট ${fmtBDT(p.budget)}`,
            value: p.spent, date: p.start_date,
          })),
        ]);
      });
  }, []);

  const filtered = useMemo(() => {
    if (!rows) return [];
    const needle = q.trim().toLowerCase();
    return needle
      ? rows.filter((r) => `${r.title} ${r.sub} ${r.category}`.toLowerCase().includes(needle))
      : rows;
  }, [rows, q]);
  const total = filtered.reduce((a, r) => a + r.value, 0);

  return (
    <PageShell
      title="সম্পদ রেজিস্টার"
      subtitle="ব্যাংক, FDR, বিনিয়োগ ও ব্যবসা প্রকল্পের রেকর্ড থেকে তৈরি"
      actions={rows && (
        <CsvButton onClick={() => downloadCsv('assets-register.csv',
          ['খাত', 'নাম', 'বিবরণ', 'মূল্য (টাকা)', 'তারিখ'],
          filtered.map((r) => [r.category, r.title, r.sub, r.value, r.date ?? '']))} />
      )}
    >
      <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
        আলাদা সম্পদ (assets) table এখনো নেই — তাই স্থায়ী সম্পদ (জমি, আসবাব ইত্যাদি) এখানে যোগ করা যায় না। নিচের তালিকা ব্যাংক/FDR/বিনিয়োগ/ব্যবসা রেকর্ড থেকে স্বয়ংক্রিয়ভাবে তৈরি।
      </p>
      {!rows ? <Loading /> : (
        <>
          {failed.length > 0 && (
            <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              কিছু তথ্য পড়া যায়নি ({failed.join(', ')}) — তালিকা অসম্পূর্ণ হতে পারে।
            </p>
          )}
          <div className="mt-4">
            <StatGrid>
              <StatCard title="মোট মূল্য (দেখানো সারি)" value={fmtBDT(total)} />
              <StatCard title="মোট সারি" value={`${filtered.length}টি`} sub={`সব মিলিয়ে ${rows.length}টি`} />
            </StatGrid>
          </div>
          <div className="mt-4"><SearchBox value={q} onChange={setQ} placeholder="নাম, ব্যাংক বা খাত দিয়ে খুঁজুন…" /></div>
          <div className="mt-3">
            <CardList
              rows={filtered.map((r) => ({
                key: r.key, title: r.title, sub: r.sub, badge: r.category,
                right: fmtBDT(r.value), rightSub: r.date ? fmtDate(r.date) : undefined,
              }))}
              emptyMessage={rows.length === 0 ? 'এখনো কোনো ব্যাংক/FDR/বিনিয়োগ/ব্যবসা রেকর্ড নেই' : 'খোঁজার সাথে মিলে এমন সম্পদ নেই'}
            />
          </div>
        </>
      )}
    </PageShell>
  );
};

export default AssetsRegister;
