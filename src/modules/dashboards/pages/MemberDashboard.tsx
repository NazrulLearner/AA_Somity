// সদস্য ড্যাশবোর্ড — লগইন করা সদস্যের আসল হিসাব (ভুয়া ৳12,000/৳3,500 সরানো হয়েছে)।
// Member UUID: AuthProvider-এ currentMember.id এবং userData.memberId — দুটোই
// members.id (UUID); currentMember.memberId হলো member_number (মানুষের ID)।
// MyLoansPage-ও currentMember.id ব্যবহার করে — একই পথ এখানে।
import React, { useEffect, useMemo, useState } from 'react';
import { PageShell, Loading, StatCard, StatGrid, CardList, EmptyState, DataGate } from '../../../components/BasicPage';
import { useAuth } from '../../../app/providers/AuthProvider';
import { fetchFinanceData, fmtBDT, BN_MONTHS, type FinanceData } from '../../../services/financeInsightsService';
import { fetchMyLoans, type ListData, type MyLoanRow } from '../../../services/remainingService';
import { fetchNotices, type NoticeData } from '../../../services/noticeService';
import { fmtDate } from '../../../services/basicPagesService';
import QuickLinks from '../components/QuickLinks';

const MemberDashboard: React.FC = () => {
  const { currentMember, userData, loading: authLoading } = useAuth();
  const memberUuid = currentMember?.id || userData?.memberId || undefined;
  const [fin, setFin] = useState<FinanceData | null>(null);
  const [loans, setLoans] = useState<ListData<MyLoanRow> | null>(null);
  const [notices, setNotices] = useState<NoticeData | null>(null);

  useEffect(() => { fetchNotices().then(setNotices); }, []);
  useEffect(() => {
    if (!memberUuid) return;
    fetchFinanceData().then(setFin);
    fetchMyLoans(memberUuid).then(setLoans);
  }, [memberUuid]);

  const mine = useMemo(() => {
    if (!fin || !memberUuid) return null;
    const rows = fin.contributions.filter((c) => c.member_id === memberUuid);
    const total = rows.reduce((a, c) => a + c.amount, 0);
    const months = new Set(rows.map((c) => `${c.year}-${c.month}`)).size;
    const now = new Date();
    const thisMonthPaid = rows.some((c) => c.month === now.getMonth() + 1 && c.year === now.getFullYear());
    const recent = [...rows].sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 6)
      .map((c) => ({
        key: c.id,
        title: `${BN_MONTHS[c.month - 1] ?? c.month} ${c.year}`,
        sub: c.receipt_number ? `রসিদ ${c.receipt_number}` : undefined,
        right: fmtBDT(c.amount), rightSub: fmtDate(c.date),
      }));
    return { total, months, thisMonthPaid, recent };
  }, [fin, memberUuid]);

  const outstanding = (loans?.rows ?? []).reduce((a, l) => a + Number(l.outstanding_amount ?? 0), 0);
  const name = currentMember?.fullName || userData?.fullName || 'সদস্য';

  return (
    <PageShell
      title={`স্বাগতম, ${name}`}
      subtitle={currentMember?.memberId ? `সদস্য ID: ${currentMember.memberId}` : 'আপনার সমিতির হিসাব'}
    >
      {authLoading ? <Loading /> : !memberUuid ? (
        <EmptyState message="আপনার লগইন অ্যাকাউন্টের সাথে সদস্য প্রোফাইল যুক্ত নেই — তাই ব্যক্তিগত হিসাব দেখানো যাচ্ছে না। অ্যাডমিনকে আপনার সদস্য রেকর্ডের সাথে অ্যাকাউন্ট যুক্ত করতে বলুন।" />
      ) : !fin || !mine ? <Loading /> : (
        <DataGate unavailable={fin.dataUnavailable} errorMessage={fin.errorMessage}>
          <StatGrid>
            <StatCard title="আমার মোট জমা (চাঁদা)" value={fmtBDT(mine.total)} sub={`${mine.months} মাসের জমা recorded`} />
            <StatCard
              title="এই মাসের চাঁদা"
              value={mine.thisMonthPaid ? 'জমা হয়েছে' : 'বাকি আছে'}
              sub={`${BN_MONTHS[new Date().getMonth()]} ${new Date().getFullYear()} · মাসিক ${fmtBDT(fin.monthlyFee)}`}
            />
            <StatCard
              title="আমার ঋণ বাকি"
              value={loans?.dataUnavailable ? '—' : fmtBDT(outstanding)}
              sub={loans?.dataUnavailable ? 'ঋণের তথ্য পড়া যায়নি' : `${loans?.rows.length ?? 0}টি ঋণ`}
            />
          </StatGrid>
          <div className="mt-5">
            <h2 className="mb-2 font-semibold text-gray-800">আমার সাম্প্রতিক জমা</h2>
            <CardList rows={mine.recent} emptyMessage="আপনার নামে এখনো কোনো চাঁদা জমা recorded হয়নি" />
          </div>
        </DataGate>
      )}

      <div className="mt-5">
        <h2 className="mb-2 font-semibold text-gray-800">সর্বশেষ নোটিস</h2>
        {!notices ? <Loading /> : notices.dataUnavailable ? (
          <EmptyState message="নোটিস এখন পড়া যাচ্ছে না" />
        ) : (
          <CardList
            rows={notices.notices.slice(0, 5).map((n) => ({
              key: n.id, title: n.title, sub: n.body,
              rightSub: fmtDate(n.notice_date),
              badge: n.is_pinned ? 'পিন করা' : n.is_important ? 'গুরুত্বপূর্ণ' : undefined,
              to: '/communication/notices',
            }))}
            emptyMessage="এখনো কোনো নোটিস দেওয়া হয়নি"
          />
        )}
      </div>

      <div className="mt-5">
        <QuickLinks
          links={[
            { to: '/financing/my-loans', label: 'আমার ঋণ' },
            { to: '/my-profile', label: 'আমার প্রোফাইল' },
            { to: '/members/ledger', label: 'সদস্য লেজার' },
            { to: '/communication/notices', label: 'নোটিস বোর্ড' },
            { to: '/contributions/claim', label: 'ফি জমার দাবি (Claim)' },
          ]}
        />
      </div>
    </PageShell>
  );
};

export default MemberDashboard;
