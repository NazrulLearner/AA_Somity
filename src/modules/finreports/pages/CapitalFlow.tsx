// পুঁজি প্রবাহ — আদায়, ব্যাংক জমা, বিতরণ, ফেরত, ফান্ড ট্রান্সফার মিলিয়ে আসল প্রবাহ।
import React, { useEffect, useMemo, useState } from 'react';
import { fetchFinanceData, fmtBDT, type FinanceData } from '../../../services/financeInsightsService';
import { fetchDisbursements, fetchFundTransactions, downloadCsv, fmtDate,
  type DisbursementRow, type FundTxRow } from '../../../services/basicPagesService';
import { PageShell, Loading, StatCard, StatGrid, CardList, CsvButton, DataGate, inputCls } from '../../../components/BasicPage';

interface Flow { key: string; date: string; kind: string; title: string; amount: number; dir: 'in' | 'out' | 'move' }

const KINDS = ['সব', 'চাঁদা আদায়', 'ব্যাংকে জমা', 'ঋণ বিতরণ', 'ঋণ ফেরত', 'ফান্ড ট্রান্সফার'];

const CapitalFlow: React.FC = () => {
  const [data, setData] = useState<FinanceData | null>(null);
  const [disb, setDisb] = useState<DisbursementRow[]>([]);
  const [fundTx, setFundTx] = useState<FundTxRow[]>([]);
  const [kind, setKind] = useState('সব');
  const [period, setPeriod] = useState('all'); // all | month | year
  useEffect(() => {
    fetchFinanceData().then(setData);
    fetchDisbursements().then((r) => setDisb(r.rows));
    fetchFundTransactions().then((r) => setFundTx(r.rows));
  }, []);
  const view = useMemo(() => {
    if (!data) return null;
    const memberMap = new Map(data.members.map((m) => [m.id, m]));
    const nameOf = (id: string) => {
      const m = memberMap.get(id);
      return m ? `${m.name} (${m.member_number ?? '—'})` : 'অজানা সদস্য';
    };
    const all: Flow[] = [
      ...data.contributions.map((c) => ({ key: `c-${c.id}`, date: c.date, kind: 'চাঁদা আদায়', title: nameOf(c.member_id), amount: c.amount, dir: 'in' as const })),
      ...data.deposits.filter((d) => d.status !== 'rejected')
        .map((d) => ({ key: `d-${d.id}`, date: d.date, kind: 'ব্যাংকে জমা', title: d.bank_account_name ?? 'ব্যাংক জমা', amount: d.amount, dir: 'move' as const })),
      ...disb.map((d) => ({ key: `x-${d.id}`, date: d.disbursed_at, kind: 'ঋণ বিতরণ', title: nameOf(d.member_id), amount: d.amount, dir: 'out' as const })),
      ...data.repayments.map((r) => ({ key: `r-${r.id}`, date: r.paid_at, kind: 'ঋণ ফেরত', title: nameOf(r.member_id), amount: r.amount, dir: 'in' as const })),
      ...fundTx.map((t) => ({ key: `f-${t.id}`, date: t.transaction_date, kind: 'ফান্ড ট্রান্সফার', title: t.description ?? t.type, amount: t.amount, dir: 'move' as const })),
    ].sort((a, b) => +new Date(b.date) - +new Date(a.date));
    const now = new Date();
    const inPeriod = (iso: string) => {
      if (period === 'all') return true;
      const d = new Date(iso);
      if (period === 'year') return d.getFullYear() === now.getFullYear();
      return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    };
    const rows = all.filter((f) => inPeriod(f.date))
      .filter((f) => kind === 'সব' || f.kind === kind);
    const scoped = all.filter((f) => inPeriod(f.date));
    return { rows,
      totalIn: scoped.filter((f) => f.dir === 'in').reduce((a, f) => a + f.amount, 0),
      totalOut: scoped.filter((f) => f.dir === 'out').reduce((a, f) => a + f.amount, 0) };
  }, [data, disb, fundTx, kind, period]);
  if (!data || !view) return <Loading />;
  const exportCsv = () => downloadCsv('capital-flow.csv', ['তারিখ', 'ধরন', 'বিবরণ', 'পরিমাণ', 'দিক'],
    view.rows.map((f) => [fmtDate(f.date), f.kind, f.title, f.amount,
      f.dir === 'in' ? 'ঢুকেছে' : f.dir === 'out' ? 'বেরিয়েছে' : 'সরানো']));
  return (
    <PageShell title="পুঁজি প্রবাহ" subtitle="টাকা কোথা থেকে এলো, কোথায় গেল — আসল লেনদেন থেকে।"
      actions={<CsvButton onClick={exportCsv} />}>
      <DataGate unavailable={data.dataUnavailable} errorMessage={data.errorMessage}>
        <StatGrid>
          <StatCard title="মোট ঢুকেছে" value={fmtBDT(view.totalIn)} sub="আদায় + ঋণ ফেরত" />
          <StatCard title="মোট বেরিয়েছে" value={fmtBDT(view.totalOut)} sub="ঋণ বিতরণ" />
          <StatCard title="নিট" value={fmtBDT(view.totalIn - view.totalOut)} />
        </StatGrid>
        <div className="flex flex-wrap gap-2">
          <select value={kind} onChange={(e) => setKind(e.target.value)} className={inputCls + ' w-auto'}>
            {KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
          <select value={period} onChange={(e) => setPeriod(e.target.value)} className={inputCls + ' w-auto'}>
            <option value="all">সব সময়</option>
            <option value="month">এই মাস</option>
            <option value="year">এই বছর</option>
          </select>
        </div>
        <CardList emptyMessage="এই সময়ে কোনো প্রবাহের রেকর্ড নেই।"
          rows={view.rows.map((f) => ({ key: f.key, title: f.title,
            sub: fmtDate(f.date),
            right: `${f.dir === 'in' ? '+' : f.dir === 'out' ? '−' : ''}${fmtBDT(f.amount)}`,
            badge: f.kind }))} />
      </DataGate>
    </PageShell>
  );
};
export default CapitalFlow;
