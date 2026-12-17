// মাসিক আর্থিক রিপোর্ট — নির্বাচিত মাসের আদায়, ব্যাংক জমা, ঋণ ফেরত ও বিতরণ।
import React, { useEffect, useMemo, useState } from 'react';
import { fetchFinanceData, BN_MONTHS, fmtBDT, type FinanceData } from '../../../services/financeInsightsService';
import { fetchDisbursements, downloadCsv, fmtDate, type DisbursementRow } from '../../../services/basicPagesService';
import { PageShell, Loading, StatCard, StatGrid, CardList, CsvButton, DataGate, inputCls } from '../../../components/BasicPage';

const FinanceReport: React.FC = () => {
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [data, setData] = useState<FinanceData | null>(null);
  const [disb, setDisb] = useState<DisbursementRow[]>([]);
  useEffect(() => {
    fetchFinanceData().then(setData);
    fetchDisbursements().then((r) => setDisb(r.rows));
  }, []);
  const s = useMemo(() => {
    if (!data) return null;
    const inMonth = (iso: string) => { const d = new Date(iso); return d.getMonth() + 1 === month && d.getFullYear() === year; };
    const memberMap = new Map(data.members.map((m) => [m.id, m]));
    const contribs = data.contributions.filter((c) => c.month === month && c.year === year);
    const deposits = data.deposits.filter((d) => inMonth(d.date) && d.status !== 'rejected');
    const repayments = data.repayments.filter((r) => inMonth(r.paid_at));
    const disbursements = disb.filter((d) => inMonth(d.disbursed_at));
    const sum = (rows: { amount: number }[]) => rows.reduce((a, r) => a + r.amount, 0);
    return { memberMap, contribs, deposits, repayments, disbursements,
      collected: sum(contribs), deposited: sum(deposits), repaid: sum(repayments), disbursed: sum(disbursements) };
  }, [data, disb, month, year]);
  if (!data || !s) return <Loading />;
  const exportCsv = () => downloadCsv(`finance-report-${year}-${month}.csv`,
    ['ধরন', 'তারিখ', 'সদস্য/হিসাব', 'পরিমাণ'],
    [
      ...s.contribs.map((c) => ['চাঁদা আদায়', fmtDate(c.date), s.memberMap.get(c.member_id)?.name ?? '', c.amount]),
      ...s.deposits.map((d) => ['ব্যাংকে জমা', fmtDate(d.date), d.bank_account_name ?? '', d.amount]),
      ...s.repayments.map((r) => ['ঋণ ফেরত', fmtDate(r.paid_at), s.memberMap.get(r.member_id)?.name ?? '', r.amount]),
      ...s.disbursements.map((d) => ['ঋণ বিতরণ', fmtDate(d.disbursed_at), s.memberMap.get(d.member_id)?.name ?? '', d.amount]),
    ]);
  return (
    <PageShell title="মাসিক আর্থিক রিপোর্ট" subtitle={`${BN_MONTHS[month - 1]} ${year}`}
      actions={<div className="flex flex-wrap gap-2">
        <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className={inputCls + ' w-auto'}>
          {BN_MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} className={inputCls + ' w-24'} />
        <CsvButton onClick={exportCsv} />
      </div>}>
      <DataGate unavailable={data.dataUnavailable} errorMessage={data.errorMessage}>
        <StatGrid>
          <StatCard title="চাঁদা আদায়" value={fmtBDT(s.collected)} sub={`${s.contribs.length}টি`} />
          <StatCard title="ব্যাংকে জমা" value={fmtBDT(s.deposited)} sub={`${s.deposits.length}টি`} />
          <StatCard title="ঋণ ফেরত" value={fmtBDT(s.repaid)} sub={`${s.repayments.length}টি`} />
          <StatCard title="ঋণ বিতরণ" value={fmtBDT(s.disbursed)} sub={`${s.disbursements.length}টি`} />
        </StatGrid>
        <h2 className="text-base font-semibold text-gray-800">এই মাসের চাঁদা আদায়</h2>
        <CardList emptyMessage="এই মাসে কোনো চাঁদা আদায়ের রেকর্ড নেই।"
          rows={s.contribs.map((c) => {
            const m = s.memberMap.get(c.member_id);
            return { key: c.id, title: m ? `${m.name} (${m.member_number ?? '—'})` : 'অজানা সদস্য',
              sub: fmtDate(c.date), right: fmtBDT(c.amount) };
          })} />
      </DataGate>
    </PageShell>
  );
};
export default FinanceReport;
