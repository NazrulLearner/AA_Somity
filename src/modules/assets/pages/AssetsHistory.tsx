// সম্পদ ইতিহাস (derived) — bank_transactions + fund_transactions +
// investments-এর শুরুর তারিখ মিলিয়ে ধারাবাহিক তালিকা। আলাদা assets
// table/history নেই বলে এটাই সবচেয়ে কাছের আসল ইতিহাস।
import React, { useEffect, useMemo, useState } from 'react';
import { PageShell, Loading, SearchBox, CsvButton, CardList, inputCls } from '../../../components/BasicPage';
import {
  fetchBankTransactions, fetchFundTransactions, fetchInvestments, fetchBankAccounts,
  downloadCsv, fmtDate,
} from '../../../services/basicPagesService';
import { fmtBDT } from '../../../services/financeInsightsService';

interface HistoryRow { key: string; date: string; source: string; title: string; sub: string; amount: number }

const SOURCES = ['সব', 'ব্যাংক লেনদেন', 'ফান্ড লেনদেন', 'বিনিয়োগ শুরু'] as const;

const AssetsHistory: React.FC = () => {
  const [rows, setRows] = useState<HistoryRow[] | null>(null);
  const [failed, setFailed] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [source, setSource] = useState<(typeof SOURCES)[number]>('সব');

  useEffect(() => {
    Promise.all([fetchBankTransactions(), fetchFundTransactions(), fetchInvestments(), fetchBankAccounts()])
      .then(([bankTx, fundTx, invs, banks]) => {
        const f: string[] = [];
        if (bankTx.dataUnavailable) f.push('ব্যাংক লেনদেন');
        if (fundTx.dataUnavailable) f.push('ফান্ড লেনদেন');
        if (invs.dataUnavailable) f.push('বিনিয়োগ');
        setFailed(f);
        const bankName = new Map(banks.rows.map((b) => [b.id, b.name || b.bank_name]));
        const merged: HistoryRow[] = [
          ...bankTx.rows.map((t) => ({
            key: `bt-${t.id}`, date: t.transaction_date, source: 'ব্যাংক লেনদেন',
            title: `${bankName.get(t.bank_account_id) ?? 'ব্যাংক হিসাব'} — ${t.type}`,
            sub: [t.description, t.status, t.is_reconciled ? 'মিলানো হয়েছে' : 'মিলানো বাকি'].filter(Boolean).join(' · '),
            amount: t.amount,
          })),
          ...fundTx.rows.map((t) => ({
            key: `ft-${t.id}`, date: t.transaction_date, source: 'ফান্ড লেনদেন',
            title: `ফান্ড ${t.type}`,
            sub: [t.description, t.reference_number, t.status].filter(Boolean).join(' · '),
            amount: t.amount,
          })),
          ...invs.rows.map((i) => ({
            key: `inv-${i.id}`, date: i.start_date || i.created_at, source: 'বিনিয়োগ শুরু',
            title: i.name,
            sub: `${i.type} · ${i.status} · লক্ষ্য ${fmtBDT(i.total_amount)}`,
            amount: i.current_funded,
          })),
        ];
        merged.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        setRows(merged);
      });
  }, []);

  const filtered = useMemo(() => {
    if (!rows) return [];
    const needle = q.trim().toLowerCase();
    return rows.filter((r) =>
      (source === 'সব' || r.source === source) &&
      (!needle || `${r.title} ${r.sub} ${r.source}`.toLowerCase().includes(needle)));
  }, [rows, q, source]);

  return (
    <PageShell
      title="সম্পদ ইতিহাস"
      subtitle="ব্যাংক ও ফান্ড লেনদেন এবং বিনিয়োগ শুরুর ধারাবাহিক তালিকা"
      actions={rows && (
        <CsvButton onClick={() => downloadCsv('assets-history.csv',
          ['তারিখ', 'উৎস', 'শিরোনাম', 'বিবরণ', 'টাকা'],
          filtered.map((r) => [r.date, r.source, r.title, r.sub, r.amount]))} />
      )}
    >
      <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
        আলাদা সম্পদ (assets) table এখনো নেই — এই ইতিহাস ব্যাংক লেনদেন, ফান্ড লেনদেন ও বিনিয়োগের রেকর্ড থেকে তৈরি।
      </p>
      {!rows ? <Loading /> : (
        <>
          {failed.length > 0 && (
            <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              কিছু তথ্য পড়া যায়নি ({failed.join(', ')}) — ইতিহাস অসম্পূর্ণ হতে পারে।
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-3">
            <SearchBox value={q} onChange={setQ} placeholder="বিবরণ দিয়ে খুঁজুন…" />
            <select
              value={source}
              onChange={(e) => setSource(e.target.value as (typeof SOURCES)[number])}
              className={`${inputCls} max-w-[180px]`}
              aria-label="উৎস অনুযায়ী ছাঁকুন"
            >
              {SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <p className="mt-3 text-sm text-gray-500">{filtered.length}টি রেকর্ড</p>
          <div className="mt-2">
            <CardList
              rows={filtered.map((r) => ({
                key: r.key, title: r.title, sub: r.sub, badge: r.source,
                right: fmtBDT(r.amount), rightSub: fmtDate(r.date),
              }))}
              emptyMessage={rows.length === 0 ? 'এখনো কোনো ব্যাংক/ফান্ড লেনদেন বা বিনিয়োগ recorded হয়নি' : 'ছাঁকনির সাথে মিলে এমন রেকর্ড নেই'}
            />
          </div>
        </>
      )}
    </PageShell>
  );
};

export default AssetsHistory;
