// সদস্য রিপোর্ট — সদস্য অনুযায়ী মোট জমা, ঋণ বকেয়া ও অবস্থা।
import React, { useEffect, useMemo, useState } from 'react';
import { fetchFinanceData, fmtBDT, type FinanceData } from '../../../services/financeInsightsService';
import { downloadCsv } from '../../../services/basicPagesService';
import { PageShell, Loading, CardList, CsvButton, SearchBox, DataGate } from '../../../components/BasicPage';

const MemberReport: React.FC = () => {
  const [data, setData] = useState<FinanceData | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => { fetchFinanceData().then(setData); }, []);
  const rows = useMemo(() => {
    if (!data) return [];
    const contributed = new Map<string, number>();
    for (const c of data.contributions) contributed.set(c.member_id, (contributed.get(c.member_id) ?? 0) + c.amount);
    const outstanding = new Map<string, number>();
    for (const l of data.loans) outstanding.set(l.member_id, (outstanding.get(l.member_id) ?? 0) + l.outstanding_amount);
    const needle = q.trim().toLowerCase();
    return data.members
      .filter((m) => !needle || m.name.toLowerCase().includes(needle) ||
        (m.member_number ?? '').toLowerCase().includes(needle))
      .map((m) => ({ member: m, total: contributed.get(m.id) ?? 0, due: outstanding.get(m.id) ?? 0 }));
  }, [data, q]);
  if (!data) return <Loading />;
  const exportCsv = () => downloadCsv('member-report.csv',
    ['সদস্য নং', 'নাম', 'অবস্থা', 'মোট জমা', 'ঋণ বকেয়া'],
    rows.map((r) => [r.member.member_number ?? '', r.member.name, r.member.status ?? '', r.total, r.due]));
  return (
    <PageShell title="সদস্য রিপোর্ট" subtitle="সদস্য অনুযায়ী মোট জমা ও ঋণ বকেয়া। নামে চাপ দিলে প্রোফাইল খুলবে।"
      actions={<CsvButton onClick={exportCsv} />}>
      <DataGate unavailable={data.dataUnavailable} errorMessage={data.errorMessage}>
        <SearchBox value={q} onChange={setQ} placeholder="নাম বা সদস্য নম্বর দিয়ে খুঁজুন…" />
        <CardList emptyMessage="কোনো সদস্য পাওয়া যায়নি।"
          rows={rows.map((r) => ({
            key: r.member.id, to: `/members/profile/${r.member.id}`,
            title: `${r.member.name} (${r.member.member_number ?? '—'})`,
            sub: `অবস্থা: ${r.member.status ?? '—'}${r.due > 0 ? ` · ঋণ বকেয়া ${fmtBDT(r.due)}` : ''}`,
            right: fmtBDT(r.total), rightSub: 'মোট জমা',
          }))} />
        <p className="text-xs text-gray-400">সদস্যের পুরো হিসাব (opening balance সহ) দেখতে <a className="text-emerald-700 underline" href="/members/ledger">সদস্য লেজার</a> পেজ ব্যবহার করুন।</p>
      </DataGate>
    </PageShell>
  );
};
export default MemberReport;
