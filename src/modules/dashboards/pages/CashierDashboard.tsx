// ক্যাশিয়ার ড্যাশবোর্ড — আসল ডেটা (আগের dummy সংখ্যা সরানো হয়েছে)।
// Holding = সর্বকালের আদায় − ব্যাংকে জমা (monthlyClosing-এর একই হিসাব)।
// সীমা: সর্বোচ্চ ~২ মাস / ~৳১,০০,০০০ — সীমা ছাড়ালে শুধু সতর্কতা, জমা বন্ধ নয়।
import React, { useEffect, useMemo, useState } from 'react';
import { PageShell, Loading, StatCard, StatGrid, CardList, DataGate } from '../../../components/BasicPage';
import { fetchFinanceData, fmtBDT, BN_MONTHS, type FinanceData } from '../../../services/financeInsightsService';
import { fmtDate } from '../../../services/basicPagesService';
import QuickLinks from '../components/QuickLinks';

const HOLDING_WARN = 80000; // ৮০% সতর্কতা
const HOLDING_LIMIT = 100000;

const CashierDashboard: React.FC = () => {
  const [fin, setFin] = useState<FinanceData | null>(null);
  useEffect(() => { fetchFinanceData().then(setFin); }, []);

  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();

  const s = useMemo(() => {
    if (!fin) return null;
    const thisMonth = fin.contributions.filter((c) => c.month === month && c.year === year);
    const collectedMonth = thisMonth.reduce((a, c) => a + c.amount, 0);
    const allCollected = fin.contributions.reduce((a, c) => a + c.amount, 0);
    const depositedRows = fin.deposits.filter((d) => d.status !== 'rejected');
    const deposited = depositedRows.reduce((a, d) => a + d.amount, 0);
    const expected = fin.members.filter((m) => m.status === 'active').length * fin.monthlyFee;
    const nameOf = new Map(fin.members.map((m) => [m.id, m]));
    const recentContrib = [...fin.contributions]
      .sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 6)
      .map((c) => {
        const m = nameOf.get(c.member_id);
        return {
          key: c.id,
          title: m ? `${m.name}${m.member_number ? ` (${m.member_number})` : ''}` : 'সদস্য',
          sub: `${BN_MONTHS[c.month - 1] ?? c.month} ${c.year}`,
          right: fmtBDT(c.amount), rightSub: fmtDate(c.date),
        };
      });
    const recentDeposits = [...depositedRows]
      .sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 6)
      .map((d) => ({
        key: d.id,
        title: d.bank_account_name || 'ব্যাংক জমা',
        sub: `${d.deposit_no ? `জমা নং ${d.deposit_no} · ` : ''}${d.status ?? ''}`,
        right: fmtBDT(d.amount), rightSub: fmtDate(d.date),
      }));
    return { collectedMonth, countMonth: thisMonth.length, deposited, holding: allCollected - deposited, expected, recentContrib, recentDeposits };
  }, [fin, month, year]);

  return (
    <PageShell title="ক্যাশিয়ার ড্যাশবোর্ড" subtitle={`${BN_MONTHS[month - 1]} ${year} — আদায়, ব্যাংক জমা ও হাতে থাকা টাকা`}>
      {!fin || !s ? <Loading /> : (
        <DataGate unavailable={fin.dataUnavailable} errorMessage={fin.errorMessage}>
          <StatGrid>
            <StatCard title="এই মাসে আদায়" value={fmtBDT(s.collectedMonth)} sub={`${s.countMonth}টি জমা`} />
            <StatCard title="এই মাসে প্রত্যাশিত" value={fmtBDT(s.expected)} sub={`সক্রিয় সদস্য × ${fmtBDT(fin.monthlyFee)}`} />
            <StatCard title="ব্যাংকে জমা (মোট)" value={fmtBDT(s.deposited)} />
            <StatCard title="ক্যাশিয়ারের হাতে" value={fmtBDT(s.holding)} sub="মোট আদায় − ব্যাংকে জমা" />
          </StatGrid>

          {s.holding > HOLDING_LIMIT ? (
            <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              ⚠️ হাতে থাকা টাকা সীমা (~{fmtBDT(HOLDING_LIMIT)} / ২ মাস) ছাড়িয়ে গেছে — ব্যাংকে জমা দেওয়ার ব্যবস্থা করুন। জমা গ্রহণ বন্ধ করা হয়নি, এটি শুধু সতর্কতা।
            </p>
          ) : s.holding >= HOLDING_WARN ? (
            <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
              ⚠️ হাতে থাকা টাকা সীমার ৮০%-এর বেশি — শীঘ্রই ব্যাংকে জমা দেওয়ার পরিকল্পনা করুন।
            </p>
          ) : (
            <p className="mt-4 rounded-xl border border-gray-100 bg-white px-4 py-3 text-sm text-gray-500">
              নিয়ম: ক্যাশিয়ার সর্বোচ্চ ~২ মাস / ~{fmtBDT(HOLDING_LIMIT)} হাতে রাখতে পারবেন; সীমা ছাড়ালে সতর্কতা আসবে, জমা বন্ধ হবে না।
            </p>
          )}

          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <div>
              <h2 className="mb-2 font-semibold text-gray-800">সাম্প্রতিক চাঁদা আদায়</h2>
              <CardList rows={s.recentContrib} emptyMessage="এখনো কোনো চাঁদা আদায় recorded হয়নি" />
            </div>
            <div>
              <h2 className="mb-2 font-semibold text-gray-800">সাম্প্রতিক ব্যাংক জমা</h2>
              <CardList rows={s.recentDeposits} emptyMessage="এখনো কোনো ব্যাংক জমা recorded হয়নি" />
            </div>
          </div>
        </DataGate>
      )}
      <div className="mt-5">
        <QuickLinks
          title="ক্যাশিয়ার কাজ"
          links={[
            { to: '/contributions/entry', label: 'চাঁদা গ্রহণ' },
            { to: '/deposits/entry', label: 'ব্যাংকে জমা এন্ট্রি' },
            { to: '/cashier/cash-in', label: 'Cash In' },
            { to: '/cashier/cash-out', label: 'Cash Out' },
            { to: '/cashier/transfer', label: 'Transfer' },
            { to: '/cashier/ledger', label: 'ক্যাশিয়ার লেজার' },
            { to: '/cashier/monthly-closing', label: 'মাসিক ক্লোজিং', hint: 'মাস শেষে বাধ্যতামূলক মিলকরণ' },
            { to: '/contributions/due-list', label: 'বকেয়া তালিকা' },
          ]}
        />
      </div>
    </PageShell>
  );
};

export default CashierDashboard;
