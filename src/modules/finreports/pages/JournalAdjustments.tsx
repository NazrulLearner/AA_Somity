// জার্নাল সমন্বয় — schema-তে journal table নেই, তাই শুধু দেখা:
// fund_transactions-এর adjustment ধরনের রেকর্ড। নতুন এন্ট্রি পোস্ট করা যায় না।
import React, { useEffect, useMemo, useState } from 'react';
import { fetchFundTransactions, fetchBankAccounts, downloadCsv, fmtDate,
  type FundTxRow } from '../../../services/basicPagesService';
import { fmtBDT } from '../../../services/financeInsightsService';
import { PageShell, Loading, CardList, CsvButton, SearchBox, DataGate } from '../../../components/BasicPage';

const JournalAdjustments: React.FC = () => {
  const [txs, setTxs] = useState<FundTxRow[] | null>(null);
  const [accNames, setAccNames] = useState<Map<string, string>>(new Map());
  const [unavailable, setUnavailable] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | undefined>();
  const [q, setQ] = useState('');
  useEffect(() => {
    fetchFundTransactions().then((r) => {
      setTxs(r.rows.filter((t) => t.type.toLowerCase().includes('adjustment')));
      setUnavailable(r.dataUnavailable);
      setErrorMessage(r.errorMessage);
    });
    fetchBankAccounts().then((r) => setAccNames(new Map(r.rows.map((a) => [a.id, a.name]))));
  }, []);
  const rows = useMemo(() => {
    if (!txs) return [];
    const needle = q.trim().toLowerCase();
    return txs.filter((t) => !needle ||
      (t.description ?? '').toLowerCase().includes(needle) ||
      t.type.toLowerCase().includes(needle));
  }, [txs, q]);
  if (!txs) return <Loading />;
  const nameOf = (id: string | null) => (id ? accNames.get(id) ?? 'হিসাব' : '—');
  const exportCsv = () => downloadCsv('journal-adjustments.csv',
    ['ধরন', 'থেকে', 'তে', 'পরিমাণ', 'তারিখ', 'অবস্থা', 'বিবরণ'],
    rows.map((t) => [t.type, nameOf(t.from_account_id), nameOf(t.to_account_id),
      t.amount, fmtDate(t.transaction_date), t.status ?? '', t.description ?? '']));
  return (
    <PageShell title="জার্নাল সমন্বয়" subtitle="সমন্বয় (adjustment) রেকর্ড — শুধু দেখার জন্য।"
      actions={<CsvButton onClick={exportCsv} />}>
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        দ্রষ্টব্য: ডাটাবেসে এখনো আলাদা journal table নেই, তাই এখান থেকে নতুন জার্নাল এন্ট্রি পোস্ট করা যায় না।
        নিচে শুধু fund_transactions-এ থাকা adjustment ধরনের পুরনো রেকর্ড দেখানো হচ্ছে।
        ভবিষ্যতে journal table যোগ হলে এখান থেকে এন্ট্রি দেওয়া যাবে।
      </div>
      <DataGate unavailable={unavailable} errorMessage={errorMessage}>
        <SearchBox value={q} onChange={setQ} placeholder="বিবরণ দিয়ে খুঁজুন…" />
        <CardList emptyMessage="কোনো adjustment রেকর্ড পাওয়া যায়নি।"
          rows={rows.map((t) => ({ key: t.id,
            title: t.description ?? t.type,
            sub: `${nameOf(t.from_account_id)} → ${nameOf(t.to_account_id)} · ${fmtDate(t.transaction_date)}`,
            right: fmtBDT(t.amount), badge: t.status ?? t.type }))} />
      </DataGate>
    </PageShell>
  );
};
export default JournalAdjustments;
