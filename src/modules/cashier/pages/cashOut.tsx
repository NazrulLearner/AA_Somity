// ক্যাশ আউট — ঋণ বিতরণ ও ব্যাংক উত্তোলনের তালিকা (শুধু দেখা)।
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchFinanceData, fmtBDT, type FinanceData } from '../../../services/financeInsightsService';
import { fetchDisbursements, fetchBankTransactions, downloadCsv, fmtDate,
  type DisbursementRow, type BankTxRow } from '../../../services/basicPagesService';
import { PageShell, Loading, StatCard, StatGrid, CardList, CsvButton, SearchBox, DataGate } from '../../../components/BasicPage';

interface OutRow { key: string; title: string; sub: string; amount: number; date: string; kind: string }

const CashOut: React.FC = () => {
  const [data, setData] = useState<FinanceData | null>(null);
  const [disb, setDisb] = useState<DisbursementRow[]>([]);
  const [bankTx, setBankTx] = useState<BankTxRow[]>([]);
  const [q, setQ] = useState('');
  useEffect(() => {
    fetchFinanceData().then(setData);
    fetchDisbursements().then((r) => setDisb(r.rows));
    fetchBankTransactions().then((r) => setBankTx(
      r.rows.filter((t) => ['withdrawal', 'transfer_out'].includes(t.type))));
  }, []);
  const view = useMemo(() => {
    if (!data) return null;
    const memberMap = new Map(data.members.map((m) => [m.id, m]));
    const all: OutRow[] = [
      ...disb.map((d) => {
        const m = memberMap.get(d.member_id);
        return { key: `d-${d.id}`, kind: 'ঋণ বিতরণ',
          title: m ? `${m.name} (${m.member_number ?? '—'})` : 'অজানা সদস্য',
          sub: `ঋণ বিতরণ · ${d.method} · ${fmtDate(d.disbursed_at)}`,
          amount: d.amount, date: d.disbursed_at };
      }),
      ...bankTx.map((t) => ({ key: `b-${t.id}`, kind: 'ব্যাংক উত্তোলন',
        title: t.description ?? 'ব্যাংক উত্তোলন',
        sub: `${t.type === 'withdrawal' ? 'উত্তোলন' : 'ট্রান্সফার আউট'} · ${fmtDate(t.transaction_date)}`,
        amount: t.amount, date: t.transaction_date })),
    ].sort((a, b) => +new Date(b.date) - +new Date(a.date));
    const needle = q.trim().toLowerCase();
    const rows = all.filter((r) => !needle || r.title.toLowerCase().includes(needle) ||
      r.kind.includes(needle));
    return { rows, total: rows.reduce((a, r) => a + r.amount, 0),
      disbTotal: disb.reduce((a, d) => a + d.amount, 0),
      bankTotal: bankTx.reduce((a, t) => a + t.amount, 0) };
  }, [data, disb, bankTx, q]);
  if (!data || !view) return <Loading />;
  const exportCsv = () => downloadCsv('cash-out.csv', ['ধরন', 'বিবরণ', 'তারিখ', 'পরিমাণ'],
    view.rows.map((r) => [r.kind, r.title, fmtDate(r.date), r.amount]));
  return (
    <PageShell title="ক্যাশ আউট" subtitle="ঋণ বিতরণ ও ব্যাংক উত্তোলন — শুধু দেখার জন্য।"
      actions={<CsvButton onClick={exportCsv} />}>
      <DataGate unavailable={data.dataUnavailable} errorMessage={data.errorMessage}>
        <StatGrid>
          <StatCard title="মোট ক্যাশ আউট" value={fmtBDT(view.total)} sub={`${view.rows.length}টি`} />
          <StatCard title="ঋণ বিতরণ" value={fmtBDT(view.disbTotal)} sub={`${disb.length}টি`} />
          <StatCard title="ব্যাংক উত্তোলন" value={fmtBDT(view.bankTotal)} sub={`${bankTx.length}টি`} />
        </StatGrid>
        <div className="rounded-xl border border-gray-100 bg-white p-4 text-sm text-gray-600 shadow-sm">
          নতুন ঋণ বিতরণ এখান থেকে হয় না — ফাইন্যান্সিং মডিউল থেকে ঋণ অনুমোদন ও বিতরণ করুন:{' '}
          <Link to="/financing/list" className="font-medium text-emerald-700 underline">ফাইন্যান্সিং তালিকা</Link>
        </div>
        <SearchBox value={q} onChange={setQ} placeholder="নাম বা ধরন দিয়ে খুঁজুন…" />
        <CardList emptyMessage="কোনো ক্যাশ আউটের রেকর্ড নেই।"
          rows={view.rows.map((r) => ({ key: r.key, title: r.title, sub: r.sub,
            right: fmtBDT(r.amount), badge: r.kind }))} />
      </DataGate>
    </PageShell>
  );
};
export default CashOut;
