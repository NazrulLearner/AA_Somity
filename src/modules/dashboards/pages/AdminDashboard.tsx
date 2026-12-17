// অ্যাডমিন ড্যাশবোর্ড — আসল Supabase ডেটা (আগের ভুয়া সংখ্যা/নাম সরানো হয়েছে)।
import React, { useEffect, useMemo, useState } from 'react';
import { PageShell, Loading, StatCard, StatGrid, CardList, DataGate } from '../../../components/BasicPage';
import { fetchFinanceData, fmtBDT, BN_MONTHS, type FinanceData } from '../../../services/financeInsightsService';
import { fetchBankAccounts, fetchFeeClaims, fmtDate, type BankAccountRow, type FeeClaimRow } from '../../../services/basicPagesService';
import ClaimsSummaryCard from '../components/ClaimsSummaryCard';
import QuickLinks from '../components/QuickLinks';

const AdminDashboard: React.FC = () => {
  const [fin, setFin] = useState<FinanceData | null>(null);
  const [banks, setBanks] = useState<BankAccountRow[]>([]);
  const [claims, setClaims] = useState<FeeClaimRow[]>([]);
  const [bankErr, setBankErr] = useState<string | undefined>();

  useEffect(() => {
    fetchFinanceData().then(setFin);
    fetchBankAccounts().then((r) => { setBanks(r.rows); if (r.dataUnavailable) setBankErr(r.errorMessage); });
    fetchFeeClaims().then((r) => setClaims(r.rows));
  }, []);

  const s = useMemo(() => {
    if (!fin) return null;
    const active = fin.members.filter((m) => m.status === 'active').length;
    const collected = fin.contributions.reduce((a, c) => a + c.amount, 0);
    const deposited = fin.deposits.filter((d) => d.status !== 'rejected').reduce((a, d) => a + d.amount, 0);
    const outstanding = fin.loans.reduce((a, l) => a + l.outstanding_amount, 0);
    const activeLoans = fin.loans.filter((l) => l.outstanding_amount > 0).length;
    const nameOf = new Map(fin.members.map((m) => [m.id, m]));
    const recent = [...fin.contributions]
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
      .slice(0, 8)
      .map((c) => {
        const m = nameOf.get(c.member_id);
        return {
          key: c.id,
          title: m ? `${m.name}${m.member_number ? ` (${m.member_number})` : ''}` : 'সদস্য',
          sub: `${BN_MONTHS[c.month - 1] ?? c.month} ${c.year}${c.receipt_number ? ` · রসিদ ${c.receipt_number}` : ''}`,
          right: fmtBDT(c.amount),
          rightSub: fmtDate(c.date),
        };
      });
    return { active, total: fin.members.length, collected, holding: collected - deposited, outstanding, activeLoans, recent };
  }, [fin]);

  const pendingClaims = claims.filter((c) => c.status === 'pending').length;
  const bankBalance = banks.filter((b) => b.is_active).reduce((a, b) => a + b.current_balance, 0);
  const today = new Date().toLocaleDateString('bn-BD', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

  return (
    <PageShell title="স্বাগতম, অ্যাডমিন!" subtitle={`আপনার সমিতির আজকের আপডেট · ${today}`}>
      {!fin || !s ? <Loading /> : (
        <DataGate unavailable={fin.dataUnavailable} errorMessage={fin.errorMessage}>
          <StatGrid>
            <StatCard title="সক্রিয় সদস্য" value={`${s.active} জন`} sub={`মোট ${s.total} জন`} />
            <StatCard title="মোট আদায় (চাঁদা)" value={fmtBDT(s.collected)} />
            <StatCard title="ক্যাশিয়ারের হাতে" value={fmtBDT(s.holding)} sub="মোট আদায় − ব্যাংকে জমা" />
            <StatCard title="ব্যাংক ব্যালেন্স" value={bankErr ? '—' : fmtBDT(bankBalance)} sub={bankErr ? 'ব্যাংক হিসাব পড়া যায়নি' : `${banks.length}টি হিসাব`} />
            <StatCard title="বকেয়া ঋণ" value={fmtBDT(s.outstanding)} sub={`${s.activeLoans}টি ঋণে বাকি আছে`} />
            <StatCard title="যাচাই বাকি ফি দাবি" value={`${pendingClaims}টি`} sub="fee_claims (pending)" />
          </StatGrid>
          <div className="mt-5">
            <h2 className="mb-2 font-semibold text-gray-800">সাম্প্রতিক চাঁদা জমা</h2>
            <CardList rows={s.recent} emptyMessage="এখনো কোনো চাঁদা জমা recorded হয়নি" />
          </div>
        </DataGate>
      )}
      <div className="mt-5 space-y-5">
        <ClaimsSummaryCard />
        <QuickLinks
          title="দ্রুত কর্ম"
          links={[
            { to: '/members/add', label: 'নতুন সদস্য যোগ' },
            { to: '/contributions/entry', label: 'চাঁদা গ্রহণ' },
            { to: '/contributions/claims', label: 'ফি দাবি যাচাই' },
            { to: '/contributions/due-list', label: 'বকেয়া তালিকা' },
            { to: '/financing/create', label: 'নতুন ঋণ' },
            { to: '/cashier/monthly-closing', label: 'মাসিক ক্লোজিং' },
            { to: '/reports', label: 'রিপোর্ট' },
            { to: '/users', label: 'ব্যবহারকারী ব্যবস্থাপনা' },
          ]}
        />
      </div>
    </PageShell>
  );
};

export default AdminDashboard;
