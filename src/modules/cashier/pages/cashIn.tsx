// ক্যাশ ইন — আদায়কৃত চাঁদা ও অনুমোদিত ফি দাবির তালিকা (শুধু দেখা)।
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchFinanceData, BN_MONTHS, fmtBDT, type FinanceData } from '../../../services/financeInsightsService';
import { fetchFeeClaims, downloadCsv, fmtDate, type FeeClaimRow } from '../../../services/basicPagesService';
import { PageShell, Loading, StatCard, StatGrid, CardList, CsvButton, SearchBox, DataGate, inputCls } from '../../../components/BasicPage';

const CashIn: React.FC = () => {
  const [data, setData] = useState<FinanceData | null>(null);
  const [claims, setClaims] = useState<FeeClaimRow[]>([]);
  const [q, setQ] = useState('');
  const [monthFilter, setMonthFilter] = useState(0); // 0 = সব মাস
  useEffect(() => {
    fetchFinanceData().then(setData);
    fetchFeeClaims().then((r) => setClaims(r.rows.filter((c) => c.status === 'approved')));
  }, []);
  const view = useMemo(() => {
    if (!data) return null;
    const memberMap = new Map(data.members.map((m) => [m.id, m]));
    const needle = q.trim().toLowerCase();
    const rows = data.contributions
      .filter((c) => monthFilter === 0 || c.month === monthFilter)
      .filter((c) => {
        if (!needle) return true;
        const m = memberMap.get(c.member_id);
        return (m?.name ?? '').toLowerCase().includes(needle) ||
          (m?.member_number ?? '').toLowerCase().includes(needle);
      })
      .sort((a, b) => +new Date(b.date) - +new Date(a.date));
    return { memberMap, rows, total: rows.reduce((a, c) => a + c.amount, 0) };
  }, [data, q, monthFilter]);
  if (!data || !view) return <Loading />;
  const exportCsv = () => downloadCsv('cash-in.csv',
    ['সদস্য নং', 'নাম', 'মাস', 'বছর', 'পরিমাণ', 'তারিখ', 'রসিদ নং'],
    view.rows.map((c) => {
      const m = view.memberMap.get(c.member_id);
      return [m?.member_number ?? '', m?.name ?? '', BN_MONTHS[c.month - 1] ?? c.month,
        c.year, c.amount, fmtDate(c.date), c.receipt_number ?? ''];
    }));
  return (
    <PageShell title="ক্যাশ ইন (আদায়)" subtitle="আদায়কৃত চাঁদার তালিকা — শুধু দেখার জন্য।"
      actions={<div className="flex flex-wrap gap-2">
        <Link to="/contributions/entry" className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700">
          নতুন আদায় এন্ট্রি
        </Link>
        <CsvButton onClick={exportCsv} />
      </div>}>
      <DataGate unavailable={data.dataUnavailable} errorMessage={data.errorMessage}>
        <StatGrid>
          <StatCard title="দেখানো আদায়" value={fmtBDT(view.total)} sub={`${view.rows.length}টি`} />
          <StatCard title="অনুমোদিত ফি দাবি" value={String(claims.length)}
            sub={fmtBDT(claims.reduce((a, c) => a + c.total_amount, 0))} />
        </StatGrid>
        <div className="flex flex-wrap gap-2">
          <SearchBox value={q} onChange={setQ} placeholder="সদস্যের নাম বা নম্বর…" />
          <select value={monthFilter} onChange={(e) => setMonthFilter(Number(e.target.value))} className={inputCls + ' w-auto'}>
            <option value={0}>সব মাস</option>
            {BN_MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
        </div>
        <CardList emptyMessage="কোনো আদায়ের রেকর্ড পাওয়া যায়নি।"
          rows={view.rows.map((c) => {
            const m = view.memberMap.get(c.member_id);
            return { key: c.id, title: m ? `${m.name} (${m.member_number ?? '—'})` : 'অজানা সদস্য',
              sub: `${BN_MONTHS[c.month - 1]} ${c.year} · ${fmtDate(c.date)}${c.receipt_number ? ` · রসিদ ${c.receipt_number}` : ''}`,
              right: fmtBDT(c.amount) };
          })} />
        {claims.length > 0 && (
          <>
            <h2 className="text-base font-semibold text-gray-800">অনুমোদিত ফি দাবি</h2>
            <CardList emptyMessage=""
              rows={claims.map((c) => ({ key: c.id, title: c.member_name,
                sub: `${fmtDate(c.payment_date)} · ${c.method}${c.collector_name ? ` · আদায়কারী: ${c.collector_name}` : ''}`,
                right: fmtBDT(c.total_amount), badge: 'অনুমোদিত' }))} />
          </>
        )}
      </DataGate>
    </PageShell>
  );
};
export default CashIn;
