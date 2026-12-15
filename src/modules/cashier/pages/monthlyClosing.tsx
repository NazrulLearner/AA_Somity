// মাসিক ক্লোজিং — মাস শেষে বাধ্যতামূলক হিসাব মেলানো (owner decision 2026-12-13)
// এই মাসে মোট আদায়, ব্যাংকে জমা, ক্যাশিয়ারের হাতে থাকা ও পার্থক্য।
import React, { useEffect, useMemo, useState } from 'react';
import { CalendarCheck, Banknote, Landmark, Wallet, Scale } from 'lucide-react';
import { fetchFinanceData, BN_MONTHS, fmtBDT, type FinanceData } from '../../../services/financeInsightsService';
import FinanceDataBanner from '../../../components/FinanceDataBanner';

const Card = ({ title, value, sub, Icon, cls }: any) => (
  <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
    <div className="flex items-start justify-between">
      <div><p className="text-xs uppercase tracking-wide text-gray-500">{title}</p>
      <p className="mt-1 text-2xl font-bold text-gray-800">{value}</p>
      {sub && <p className="mt-1 text-xs text-gray-500">{sub}</p>}</div>
      <div className={`rounded-xl p-2.5 ${cls}`}><Icon className="h-5 w-5" /></div>
    </div>
  </div>
);

const MonthlyClosing: React.FC = () => {
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [data, setData] = useState<FinanceData | null>(null);
  useEffect(() => { fetchFinanceData().then(setData); }, []);

  const s = useMemo(() => {
    if (!data) return null;
    const inMonth = (iso: string) => { const d = new Date(iso); return d.getMonth() + 1 === month && d.getFullYear() === year; };
    const collected = data.contributions.filter((c) => c.month === month && c.year === year);
    const collectedTotal = collected.reduce((a, c) => a + c.amount, 0);
    const deposited = data.deposits.filter((d) => inMonth(d.date) && d.status !== 'rejected');
    const depositedTotal = deposited.reduce((a, d) => a + d.amount, 0);
    // ক্যাশিয়ারের হাতে: সর্বকালের আদায় − সর্বকালের ব্যাংক জমা (মাস শেষের অবস্থা)
    const allCollected = data.contributions.reduce((a, c) => a + c.amount, 0);
    const allDeposited = data.deposits.filter((d) => d.status !== 'rejected').reduce((a, d) => a + d.amount, 0);
    const holding = allCollected - allDeposited;
    const expected = data.members.filter((m) => m.status === 'active').length * data.monthlyFee;
    return { collected, collectedTotal, deposited, depositedTotal, holding, expected,
             difference: collectedTotal - depositedTotal, shortfall: expected - collectedTotal };
  }, [data, month, year]);

  if (!data || !s) return <div className="flex h-96 items-center justify-center"><div className="h-12 w-12 animate-spin rounded-full border-b-2 border-emerald-600" /></div>;

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-800"><CalendarCheck className="h-6 w-6 text-emerald-600" /> মাসিক ক্লোজিং</h1>
          <p className="mt-1 text-gray-500">মাস শেষে বাধ্যতামূলক হিসাব মেলানো — আদায়, ব্যাংক জমা ও ক্যাশিয়ারের হাতে থাকা টাকা।</p>
        </div>
        <div className="flex gap-2">
          <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="rounded-lg border border-gray-300 px-3 py-2">
            {BN_MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
          <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} className="w-24 rounded-lg border border-gray-300 px-3 py-2" />
        </div>
      </div>

      {data.dataUnavailable && <FinanceDataBanner errorMessage={data.errorMessage} />}

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
        <Card title={`${BN_MONTHS[month - 1]} ${year} — মোট আদায়`} value={fmtBDT(s.collectedTotal)} sub={`${s.collected.length}টি জমা · প্রত্যাশিত ${fmtBDT(s.expected)}`} Icon={Banknote} cls="bg-emerald-50 text-emerald-600" />
        <Card title="ব্যাংকে জমা (এই মাসে)" value={fmtBDT(s.depositedTotal)} sub={`${s.deposited.length}টি deposit`} Icon={Landmark} cls="bg-blue-50 text-blue-600" />
        <Card title="ক্যাশিয়ারের হাতে (মোট)" value={fmtBDT(s.holding)} sub="সর্বকালের আদায় − ব্যাংক জমা" Icon={Wallet} cls="bg-amber-50 text-amber-600" />
        <Card title="পার্থক্য (আদায় − জমা)" value={fmtBDT(s.difference)} sub={s.shortfall > 0 ? `প্রত্যাশিত থেকে কম ${fmtBDT(s.shortfall)}` : 'প্রত্যাশিত আদায় পূর্ণ'} Icon={Scale} cls="bg-purple-50 text-purple-600" />
      </div>

      <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
        <h2 className="mb-3 font-semibold text-gray-800">ক্লোজিং চেকলিস্ট</h2>
        <ul className="space-y-2 text-sm text-gray-700">
          <li>{s.collectedTotal >= s.expected && s.expected > 0 ? '✅' : '⬜'} সব সদস্যের মাসিক চাঁদা আদায় ({fmtBDT(s.collectedTotal)} / {fmtBDT(s.expected)})</li>
          <li>{s.holding <= 100000 ? '✅' : '⚠️'} ক্যাশিয়ারের হাতে সীমার মধ্যে (সর্বোচ্চ ৳১,০০,০০০ / ২ মাস) — এখন {fmtBDT(s.holding)}</li>
          <li>{s.difference === 0 ? '✅' : '⬜'} এই মাসের আদায় পুরোটা ব্যাংকে জমা (বাকি {fmtBDT(Math.max(s.difference, 0))})</li>
        </ul>
        <p className="mt-3 text-xs text-gray-500">নোট: ক্লোজিং “সম্পন্ন” হিসেবে সেভ করার জন্য আলাদা monthly_closings টেবিল লাগবে — এখন এটি হিসাব মেলানোর রিপোর্ট।</p>
      </div>
    </div>
  );
};
export default MonthlyClosing;
