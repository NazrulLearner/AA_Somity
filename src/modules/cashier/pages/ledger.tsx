// ক্যাশিয়ার লেজার — আদায়(+), ব্যাংক জমা(−), বিতরণ(−), ফেরত(+) মিলিয়ে
// চলমান হাতে-থাকা ব্যালেন্সসহ কালানুক্রমিক তালিকা।
import React, { useEffect, useMemo, useState } from 'react';
import { fetchFinanceData, fmtBDT, type FinanceData } from '../../../services/financeInsightsService';
import { fetchDisbursements, downloadCsv, fmtDate, type DisbursementRow } from '../../../services/basicPagesService';
import { PageShell, Loading, StatCard, StatGrid, CardList, CsvButton, SearchBox, DataGate, inputCls } from '../../../components/BasicPage';

interface Entry { key: string; date: string; kind: string; title: string; delta: number; balance: number }

const KINDS = ['সব', 'চাঁদা আদায়', 'ব্যাংকে জমা', 'ঋণ বিতরণ', 'ঋণ ফেরত'];

const CashierLedger: React.FC = () => {
  const [data, setData] = useState<FinanceData | null>(null);
  const [disb, setDisb] = useState<DisbursementRow[]>([]);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('সব');
  useEffect(() => {
    fetchFinanceData().then(setData);
    fetchDisbursements().then((r) => setDisb(r.rows));
  }, []);
  const view = useMemo(() => {
    if (!data) return null;
    const memberMap = new Map(data.members.map((m) => [m.id, m]));
    const nameOf = (id: string) => {
      const m = memberMap.get(id);
      return m ? `${m.name} (${m.member_number ?? '—'})` : 'অজানা সদস্য';
    };
    const raw: Omit<Entry, 'balance'>[] = [
      ...data.contributions.map((c) => ({ key: `c-${c.id}`, date: c.date, kind: 'চাঁদা আদায়', title: nameOf(c.member_id), delta: c.amount })),
      ...data.deposits.filter((d) => d.status !== 'rejected')
        .map((d) => ({ key: `d-${d.id}`, date: d.date, kind: 'ব্যাংকে জমা', title: d.bank_account_name ?? 'ব্যাংক জমা', delta: -d.amount })),
      ...disb.map((d) => ({ key: `x-${d.id}`, date: d.disbursed_at, kind: 'ঋণ বিতরণ', title: nameOf(d.member_id), delta: -d.amount })),
      ...data.repayments.map((r) => ({ key: `r-${r.id}`, date: r.paid_at, kind: 'ঋণ ফেরত', title: nameOf(r.member_id), delta: r.amount })),
    ].sort((a, b) => +new Date(a.date) - +new Date(b.date));
    let balance = 0;
    const entries: Entry[] = raw.map((e) => { balance += e.delta; return { ...e, balance }; });
    const needle = q.trim().toLowerCase();
    const rows = entries
      .filter((e) => kind === 'সব' || e.kind === kind)
      .filter((e) => !needle || e.title.toLowerCase().includes(needle))
      .reverse(); // নতুন আগে
    return { rows, holding: balance,
      totalIn: entries.filter((e) => e.delta > 0).reduce((a, e) => a + e.delta, 0),
      totalOut: -entries.filter((e) => e.delta < 0).reduce((a, e) => a + e.delta, 0) };
  }, [data, disb, q, kind]);
  if (!data || !view) return <Loading />;
  const exportCsv = () => downloadCsv('cashier-ledger.csv',
    ['তারিখ', 'ধরন', 'বিবরণ', 'পরিমাণ (+/−)', 'হাতে থাকা ব্যালেন্স'],
    [...view.rows].reverse().map((e) => [fmtDate(e.date), e.kind, e.title, e.delta, e.balance]));
  return (
    <PageShell title="ক্যাশিয়ার লেজার" subtitle="সব লেনদেন কালানুক্রমে, চলমান হাতে-থাকা ব্যালেন্সসহ।"
      actions={<CsvButton onClick={exportCsv} />}>
      <DataGate unavailable={data.dataUnavailable} errorMessage={data.errorMessage}>
        <StatGrid>
          <StatCard title="মোট ঢুকেছে" value={fmtBDT(view.totalIn)} sub="আদায় + ঋণ ফেরত" />
          <StatCard title="মোট বেরিয়েছে" value={fmtBDT(view.totalOut)} sub="ব্যাংক জমা + বিতরণ" />
          <StatCard title="হাতে আছে" value={fmtBDT(view.holding)} />
        </StatGrid>
        <div className="flex flex-wrap gap-2">
          <SearchBox value={q} onChange={setQ} placeholder="নাম দিয়ে খুঁজুন…" />
          <select value={kind} onChange={(e) => setKind(e.target.value)} className={inputCls + ' w-auto'}>
            {KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        </div>
        <CardList emptyMessage="কোনো লেনদেন পাওয়া যায়নি।"
          rows={view.rows.map((e) => ({ key: e.key, title: e.title,
            sub: `${e.kind} · ${fmtDate(e.date)} · ব্যালেন্স ${fmtBDT(e.balance)}`,
            right: `${e.delta >= 0 ? '+' : '−'}${fmtBDT(Math.abs(e.delta))}` }))} />
      </DataGate>
    </PageShell>
  );
};
export default CashierLedger;
