// সম্পন্ন ঋণ — loans টেবিলে status='completed', পরিশোধ loan_repayments থেকে।
import React, { useEffect, useMemo, useState } from 'react';
import {
  PageShell, Loading, StatCard, StatGrid, SearchBox, CsvButton, CardList, DataGate,
} from '../../../components/BasicPage';
import { fetchFinanceData, fmtBDT, type FinanceData } from '../../../services/financeInsightsService';
import { downloadCsv, fmtDate } from '../../../services/basicPagesService';

const CompletedFinancingPage: React.FC = () => {
  const [data, setData] = useState<FinanceData | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => { fetchFinanceData().then(setData); }, []);

  const rows = useMemo(() => {
    if (!data) return [];
    const memberOf = new Map(data.members.map((m) => [m.id, m]));
    const repaidOf = new Map<string, number>();
    for (const r of data.repayments) {
      repaidOf.set(r.loan_id, (repaidOf.get(r.loan_id) ?? 0) + r.amount);
    }
    const q = search.trim().toLowerCase();
    return data.loans
      .filter((l) => l.status === 'completed')
      .map((l) => ({ loan: l, member: memberOf.get(l.member_id), repaid: repaidOf.get(l.id) ?? 0 }))
      .filter(({ member }) => !q ||
        (member?.name ?? '').toLowerCase().includes(q) ||
        (member?.member_number ?? '').toLowerCase().includes(q))
      .sort((a, b) => (b.loan.disbursed_at ?? b.loan.created_at)
        .localeCompare(a.loan.disbursed_at ?? a.loan.created_at));
  }, [data, search]);

  if (!data) return <Loading />;
  const totalPrincipal = rows.reduce((s, r) => s + r.loan.principal_amount, 0);
  const totalPayable = rows.reduce((s, r) => s + r.loan.total_payable, 0);
  const totalRepaid = rows.reduce((s, r) => s + r.repaid, 0);

  return (
    <PageShell title="সম্পন্ন ঋণ" subtitle="যেসব ঋণ পুরোপুরি পরিশোধ হয়ে গেছে">
      <DataGate unavailable={data.dataUnavailable} errorMessage={data.errorMessage}>
        <StatGrid>
          <StatCard title="সম্পন্ন ঋণ" value={`${rows.length}টি`} />
          <StatCard title="মোট আসল" value={fmtBDT(totalPrincipal)} />
          <StatCard title="মোট পরিশোধযোগ্য" value={fmtBDT(totalPayable)} />
          <StatCard title="মোট পরিশোধিত" value={fmtBDT(totalRepaid)} sub="কিস্তির যোগফল থেকে" />
        </StatGrid>
        <div className="flex flex-wrap items-center gap-3">
          <SearchBox value={search} onChange={setSearch} placeholder="সদস্যের নাম বা আইডি খুঁজুন…" />
          <CsvButton onClick={() => downloadCsv(
            'completed-loans.csv',
            ['সদস্য আইডি', 'সদস্যের নাম', 'আসল', 'পরিশোধযোগ্য', 'পরিশোধিত', 'বিতরণের তারিখ'],
            rows.map(({ loan, member, repaid }) => [
              member?.member_number ?? '', member?.name ?? 'অজানা সদস্য',
              loan.principal_amount, loan.total_payable, repaid,
              fmtDate(loan.disbursed_at ?? loan.created_at),
            ]),
          )} />
        </div>
        <CardList
          emptyMessage={search
            ? 'এই খোঁজে কোনো সম্পন্ন ঋণ মেলেনি।'
            : 'এখনো কোনো ঋণ সম্পন্ন হয়নি।'}
          rows={rows.map(({ loan, member, repaid }) => ({
            key: loan.id,
            title: member?.name ?? 'অজানা সদস্য',
            sub: `${member?.member_number ? `আইডি ${member.member_number} · ` : ''}আসল ${fmtBDT(loan.principal_amount)} · পরিশোধযোগ্য ${fmtBDT(loan.total_payable)} · ${fmtDate(loan.disbursed_at ?? loan.created_at)}`,
            right: fmtBDT(repaid),
            rightSub: 'পরিশোধিত',
            badge: 'সম্পন্ন',
            to: `/financing/${loan.id}`,
          }))}
        />
      </DataGate>
    </PageShell>
  );
};

export default CompletedFinancingPage;
