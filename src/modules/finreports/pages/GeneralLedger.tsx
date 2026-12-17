// সাধারণ লেজার — ব্যাংক লেনদেন + ফান্ড ট্রান্সফার + আদায় + ঋণ ফেরত একসাথে।
import React, { useEffect, useMemo, useState } from 'react';
import { fetchFinanceData, fmtBDT, type FinanceData } from '../../../services/financeInsightsService';
import { fetchBankTransactions, fetchFundTransactions, fetchBankAccounts, downloadCsv, fmtDate,
  type BankTxRow, type FundTxRow } from '../../../services/basicPagesService';
import { PageShell, Loading, CardList, CsvButton, SearchBox, DataGate, inputCls } from '../../../components/BasicPage';

interface Entry { key: string; date: string; kind: string; title: string; amount: number }

const KINDS = ['সব', 'ব্যাংক লেনদেন', 'ফান্ড ট্রান্সফার', 'চাঁদা আদায়', 'ঋণ ফেরত'];

const GeneralLedger: React.FC = () => {
  const [data, setData] = useState<FinanceData | null>(null);
  const [bankTx, setBankTx] = useState<BankTxRow[]>([]);
  const [fundTx, setFundTx] = useState<FundTxRow[]>([]);
  const [accNames, setAccNames] = useState<Map<string, string>>(new Map());
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('সব');
  useEffect(() => {
    fetchFinanceData().then(setData);
    fetchBankTransactions().then((r) => setBankTx(r.rows));
    fetchFundTransactions().then((r) => setFundTx(r.rows));
    fetchBankAccounts().then((r) => setAccNames(new Map(r.rows.map((a) => [a.id, a.name]))));
  }, []);
  const rows = useMemo(() => {
    if (!data) return [];
    const memberMap = new Map(data.members.map((m) => [m.id, m]));
    const nameOf = (id: string) => {
      const m = memberMap.get(id);
      return m ? `${m.name} (${m.member_number ?? '—'})` : 'অজানা সদস্য';
    };
    const all: Entry[] = [
      ...bankTx.map((t) => ({ key: `b-${t.id}`, date: t.transaction_date, kind: 'ব্যাংক লেনদেন',
        title: `${accNames.get(t.bank_account_id) ?? 'ব্যাংক'} · ${t.description ?? t.type}`, amount: t.amount })),
      ...fundTx.map((t) => ({ key: `f-${t.id}`, date: t.transaction_date, kind: 'ফান্ড ট্রান্সফার',
        title: `${t.from_account_id ? accNames.get(t.from_account_id) ?? 'হিসাব' : '—'} → ${t.to_account_id ? accNames.get(t.to_account_id) ?? 'হিসাব' : '—'}${t.description ? ` · ${t.description}` : ''}`,
        amount: t.amount })),
      ...data.contributions.map((c) => ({ key: `c-${c.id}`, date: c.date, kind: 'চাঁদা আদায়',
        title: nameOf(c.member_id), amount: c.amount })),
      ...data.repayments.map((r) => ({ key: `r-${r.id}`, date: r.paid_at, kind: 'ঋণ ফেরত',
        title: nameOf(r.member_id), amount: r.amount })),
    ].sort((a, b) => +new Date(b.date) - +new Date(a.date));
    const needle = q.trim().toLowerCase();
    return all.filter((e) => kind === 'সব' || e.kind === kind)
      .filter((e) => !needle || e.title.toLowerCase().includes(needle) || e.kind.includes(needle));
  }, [data, bankTx, fundTx, accNames, q, kind]);
  if (!data) return <Loading />;
  const exportCsv = () => downloadCsv('general-ledger.csv', ['তারিখ', 'ধরন', 'বিবরণ', 'পরিমাণ'],
    rows.map((e) => [fmtDate(e.date), e.kind, e.title, e.amount]));
  return (
    <PageShell title="সাধারণ লেজার" subtitle="ব্যাংক, ফান্ড, আদায় ও ঋণ ফেরত — সব লেনদেন এক তালিকায়।"
      actions={<CsvButton onClick={exportCsv} />}>
      <DataGate unavailable={data.dataUnavailable} errorMessage={data.errorMessage}>
        <div className="flex flex-wrap gap-2">
          <SearchBox value={q} onChange={setQ} placeholder="নাম বা বিবরণ দিয়ে খুঁজুন…" />
          <select value={kind} onChange={(e) => setKind(e.target.value)} className={inputCls + ' w-auto'}>
            {KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        </div>
        <p className="text-sm text-gray-500">{rows.length}টি লেনদেন</p>
        <CardList emptyMessage="কোনো লেনদেন পাওয়া যায়নি।"
          rows={rows.map((e) => ({ key: e.key, title: e.title,
            sub: fmtDate(e.date), right: fmtBDT(e.amount), badge: e.kind }))} />
      </DataGate>
    </PageShell>
  );
};
export default GeneralLedger;
