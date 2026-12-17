// ট্রান্সফার — fund_transactions তালিকা ও ব্যাংক ব্যালেন্স (শুধু দেখা)।
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchBankAccounts, fetchFundTransactions, downloadCsv, fmtDate,
  type BankAccountRow, type FundTxRow } from '../../../services/basicPagesService';
import { fmtBDT } from '../../../services/financeInsightsService';
import { PageShell, Loading, StatCard, StatGrid, CardList, CsvButton, SearchBox, DataGate } from '../../../components/BasicPage';

const Transfer: React.FC = () => {
  const [accounts, setAccounts] = useState<BankAccountRow[] | null>(null);
  const [txs, setTxs] = useState<FundTxRow[]>([]);
  const [unavailable, setUnavailable] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | undefined>();
  const [q, setQ] = useState('');
  useEffect(() => {
    Promise.all([fetchBankAccounts(), fetchFundTransactions()]).then(([a, t]) => {
      setAccounts(a.rows); setTxs(t.rows);
      setUnavailable(a.dataUnavailable || t.dataUnavailable);
      setErrorMessage(a.errorMessage ?? t.errorMessage);
    });
  }, []);
  const view = useMemo(() => {
    if (!accounts) return null;
    const accMap = new Map(accounts.map((a) => [a.id, a]));
    const nameOf = (id: string | null) => (id ? accMap.get(id)?.name ?? 'অজানা হিসাব' : '—');
    const needle = q.trim().toLowerCase();
    const rows = txs.filter((t) => !needle ||
      t.type.toLowerCase().includes(needle) ||
      nameOf(t.from_account_id).toLowerCase().includes(needle) ||
      nameOf(t.to_account_id).toLowerCase().includes(needle) ||
      (t.description ?? '').toLowerCase().includes(needle));
    return { nameOf, rows, total: rows.reduce((a, t) => a + t.amount, 0),
      balance: accounts.reduce((a, x) => a + x.current_balance, 0) };
  }, [accounts, txs, q]);
  if (!accounts || !view) return <Loading />;
  const exportCsv = () => downloadCsv('fund-transfers.csv',
    ['ধরন', 'থেকে', 'তে', 'পরিমাণ', 'তারিখ', 'অবস্থা', 'বিবরণ'],
    view.rows.map((t) => [t.type, view.nameOf(t.from_account_id), view.nameOf(t.to_account_id),
      t.amount, fmtDate(t.transaction_date), t.status ?? '', t.description ?? '']));
  return (
    <PageShell title="ট্রান্সফার" subtitle="হিসাবের মধ্যে টাকা সরানোর রেকর্ড — শুধু দেখার জন্য।"
      actions={<CsvButton onClick={exportCsv} />}>
      <DataGate unavailable={unavailable} errorMessage={errorMessage}>
        <StatGrid>
          <StatCard title="ব্যাংক ব্যালেন্স (মোট)" value={fmtBDT(view.balance)} sub={`${accounts.length}টি হিসাব`} />
          <StatCard title="ট্রান্সফার মোট" value={fmtBDT(view.total)} sub={`${view.rows.length}টি`} />
        </StatGrid>
        <h2 className="text-base font-semibold text-gray-800">ব্যাংক হিসাবসমূহ</h2>
        <CardList emptyMessage="কোনো ব্যাংক হিসাব পাওয়া যায়নি।"
          rows={accounts.map((a) => ({ key: a.id, title: a.name,
            sub: `${a.bank_name} · ${a.account_number}${a.is_default ? ' · প্রধান হিসাব' : ''}`,
            right: fmtBDT(a.current_balance), badge: a.is_active ? 'সক্রিয়' : 'নিষ্ক্রিয়' }))} />
        <div className="rounded-xl border border-gray-100 bg-white p-4 text-sm text-gray-600 shadow-sm">
          নতুন ট্রান্সফার এখান থেকে পোস্ট করা যায় না — ট্রেজারি মডিউল ব্যবহার করুন:{' '}
          <Link to="/treasury/fund-transfer" className="font-medium text-emerald-700 underline">ফান্ড ট্রান্সফার</Link>
        </div>
        <SearchBox value={q} onChange={setQ} placeholder="ধরন বা হিসাবের নাম দিয়ে খুঁজুন…" />
        <CardList emptyMessage="কোনো ট্রান্সফারের রেকর্ড নেই।"
          rows={view.rows.map((t) => ({ key: t.id,
            title: `${view.nameOf(t.from_account_id)} → ${view.nameOf(t.to_account_id)}`,
            sub: `${t.type} · ${fmtDate(t.transaction_date)}${t.description ? ` · ${t.description}` : ''}`,
            right: fmtBDT(t.amount), badge: t.status ?? undefined }))} />
      </DataGate>
    </PageShell>
  );
};
export default Transfer;
