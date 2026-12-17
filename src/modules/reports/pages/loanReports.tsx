// ঋণ রিপোর্ট — সব ঋণের পোর্টফোলিও, অবস্থা অনুযায়ী সারসংক্ষেপ ও খোঁজ।
import React, { useEffect, useMemo, useState } from 'react';
import { fetchFinanceData, fmtBDT, type FinanceData } from '../../../services/financeInsightsService';
import { downloadCsv, fmtDate } from '../../../services/basicPagesService';
import { PageShell, Loading, StatCard, StatGrid, CardList, CsvButton, SearchBox, DataGate } from '../../../components/BasicPage';

const STATUS_BN: Record<string, string> = {
  active: 'চলমান', approved: 'অনুমোদিত', pending: 'অপেক্ষমাণ', completed: 'সম্পন্ন',
  paid: 'পরিশোধিত', overdue: 'মেয়াদোত্তীর্ণ', rejected: 'বাতিল', disbursed: 'বিতরণকৃত',
};

const LoanReports: React.FC = () => {
  const [data, setData] = useState<FinanceData | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => { fetchFinanceData().then(setData); }, []);
  const view = useMemo(() => {
    if (!data) return null;
    const memberMap = new Map(data.members.map((m) => [m.id, m]));
    const byStatus = new Map<string, { count: number; outstanding: number }>();
    for (const l of data.loans) {
      const k = l.status ?? 'unknown';
      const cur = byStatus.get(k) ?? { count: 0, outstanding: 0 };
      cur.count += 1; cur.outstanding += l.outstanding_amount;
      byStatus.set(k, cur);
    }
    const needle = q.trim().toLowerCase();
    const rows = data.loans.filter((l) => {
      if (!needle) return true;
      const m = memberMap.get(l.member_id);
      return (m?.name ?? '').toLowerCase().includes(needle) ||
        (m?.member_number ?? '').toLowerCase().includes(needle);
    });
    return { memberMap, byStatus, rows,
      principal: data.loans.reduce((a, l) => a + l.principal_amount, 0),
      outstanding: data.loans.reduce((a, l) => a + l.outstanding_amount, 0) };
  }, [data, q]);
  if (!data || !view) return <Loading />;
  const exportCsv = () => downloadCsv('loan-report.csv',
    ['সদস্য নং', 'সদস্য', 'আসল', 'মোট পরিশোধযোগ্য', 'বকেয়া', 'অবস্থা', 'বিতরণের তারিখ'],
    view.rows.map((l) => {
      const m = view.memberMap.get(l.member_id);
      return [m?.member_number ?? '', m?.name ?? '', l.principal_amount, l.total_payable,
        l.outstanding_amount, l.status ?? '', fmtDate(l.disbursed_at)];
    }));
  return (
    <PageShell title="ঋণ রিপোর্ট" subtitle="সব ঋণের অবস্থা ও বকেয়া — আসল ডেটা থেকে।"
      actions={<CsvButton onClick={exportCsv} />}>
      <DataGate unavailable={data.dataUnavailable} errorMessage={data.errorMessage}>
        <StatGrid>
          <StatCard title="মোট ঋণ" value={String(data.loans.length)} />
          <StatCard title="মোট আসল" value={fmtBDT(view.principal)} />
          <StatCard title="মোট বকেয়া" value={fmtBDT(view.outstanding)} />
          <StatCard title="চলমান ঋণ" value={String(view.byStatus.get('active')?.count ?? 0)} />
        </StatGrid>
        {view.byStatus.size > 0 && (
          <div className="flex flex-wrap gap-2 text-sm">
            {[...view.byStatus.entries()].map(([k, v]) => (
              <span key={k} className="rounded-full bg-emerald-50 px-3 py-1 text-emerald-700">
                {STATUS_BN[k] ?? k}: {v.count}টি · বকেয়া {fmtBDT(v.outstanding)}
              </span>
            ))}
          </div>
        )}
        <SearchBox value={q} onChange={setQ} placeholder="সদস্যের নাম বা নম্বর দিয়ে খুঁজুন…" />
        <CardList emptyMessage="কোনো ঋণের রেকর্ড পাওয়া যায়নি।"
          rows={view.rows.map((l) => {
            const m = view.memberMap.get(l.member_id);
            return { key: l.id, to: `/financing/${l.id}`,
              title: m ? `${m.name} (${m.member_number ?? '—'})` : 'অজানা সদস্য',
              sub: `আসল ${fmtBDT(l.principal_amount)} · বিতরণ ${fmtDate(l.disbursed_at)}`,
              right: fmtBDT(l.outstanding_amount), rightSub: 'বকেয়া',
              badge: STATUS_BN[l.status ?? ''] ?? l.status ?? undefined };
          })} />
      </DataGate>
    </PageShell>
  );
};
export default LoanReports;
