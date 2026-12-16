// সদস্য লেজার — এক সদস্যের পুরো হিসাব: চাঁদা, ঋণ, কিস্তি, ব্যাংক জমা; running balance সহ।
import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { fetchFinanceData, BN_MONTHS, fmtBDT, type FinanceData } from '../../../services/financeInsightsService';
import FinanceDataBanner from '../../../components/FinanceDataBanner';
import CycleWealthCard from '../components/CycleWealthCard';

interface Entry { date: string; label: string; debit: number; credit: number; ref?: string | null; }

const MemberLedger: React.FC = () => {
  const [data, setData] = useState<FinanceData | null>(null);
  const [memberId, setMemberId] = useState('');
  useEffect(() => { fetchFinanceData().then((d) => { setData(d); if (d.members[0]) setMemberId(d.members[0].id); }); }, []);

  const { entries, totals } = useMemo(() => {
    if (!data || !memberId) return { entries: [] as (Entry & { balance: number })[], totals: { contrib: 0, loan: 0, repaid: 0, outstanding: 0 } };
    const list: Entry[] = [];
    data.contributions.filter((c) => c.member_id === memberId).forEach((c) =>
      list.push({ date: c.date, label: `মাসিক চাঁদা — ${BN_MONTHS[c.month - 1]} ${c.year}`, debit: 0, credit: c.amount, ref: c.receipt_number }));
    data.loans.filter((l) => l.member_id === memberId).forEach((l) =>
      list.push({ date: (l.disbursed_at ?? l.created_at).slice(0, 10), label: 'ঋণ গ্রহণ', debit: l.principal_amount, credit: 0 }));
    data.repayments.filter((r) => r.member_id === memberId).forEach((r) =>
      list.push({ date: r.paid_at.slice(0, 10), label: 'ঋণের কিস্তি পরিশোধ', debit: 0, credit: r.amount, ref: r.receipt_number }));
    data.deposits.filter((d) => d.member_ids?.includes(memberId)).forEach((d) =>
      list.push({ date: d.date.slice(0, 10), label: `ব্যাংকে জমা${d.bank_account_name ? ` (${d.bank_account_name})` : ''}`, debit: 0, credit: 0, ref: d.deposit_no }));
    list.sort((a, b) => a.date.localeCompare(b.date));
    let bal = 0;
    const withBal = list.map((e) => ({ ...e, balance: (bal += e.credit - e.debit) }));
    const memberLoans = data.loans.filter((l) => l.member_id === memberId);
    return { entries: withBal, totals: {
      contrib: data.contributions.filter((c) => c.member_id === memberId).reduce((a, c) => a + c.amount, 0),
      loan: memberLoans.reduce((a, l) => a + l.principal_amount, 0),
      repaid: data.repayments.filter((r) => r.member_id === memberId).reduce((a, r) => a + r.amount, 0),
      outstanding: memberLoans.reduce((a, l) => a + l.outstanding_amount, 0),
    } };
  }, [data, memberId]);

  if (!data) return <div className="flex h-96 items-center justify-center"><div className="h-12 w-12 animate-spin rounded-full border-b-2 border-emerald-600" /></div>;
  const member = data.members.find((m) => m.id === memberId);

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-800"><BookOpen className="h-6 w-6 text-emerald-600" /> সদস্য লেজার</h1>
          <p className="mt-1 text-gray-500">এক সদস্যের পুরো হিসাব — চাঁদা, ঋণ ও কিস্তি।</p>
        </div>
        <select value={memberId} onChange={(e) => setMemberId(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2">
          {data.members.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.member_number ?? '-'})</option>)}
        </select>
      </div>
      {data.dataUnavailable && <FinanceDataBanner errorMessage={data.errorMessage} />}
      {member && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[['মোট চাঁদা জমা', totals.contrib], ['মোট ঋণ', totals.loan], ['কিস্তি পরিশোধ', totals.repaid], ['ঋণ বকেয়া', totals.outstanding]].map(([t, v]) => (
            <div key={t as string} className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
              <p className="text-xs uppercase tracking-wide text-gray-500">{t}</p>
              <p className="mt-1 text-xl font-bold text-gray-800">{fmtBDT(v as number)}</p>
            </div>
          ))}
        </div>
      )}
      {member && <CycleWealthCard memberUuid={memberId} />}
      <div className="overflow-x-auto rounded-xl border border-gray-100 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-gray-50 text-gray-600"><tr>
            <th className="p-3">তারিখ</th><th className="p-3">বিবরণ</th><th className="p-3">রসিদ/রেফ</th>
            <th className="p-3 text-right">ডেবিট (নেওয়া)</th><th className="p-3 text-right">ক্রেডিট (জমা)</th><th className="p-3 text-right">ব্যালান্স</th>
          </tr></thead>
          <tbody>
            {entries.map((e, i) => (
              <tr key={i} className="border-t border-gray-100">
                <td className="p-3 text-gray-600">{e.date}</td><td className="p-3 text-gray-800">{e.label}</td>
                <td className="p-3 text-gray-500">{e.ref ?? '-'}</td>
                <td className="p-3 text-right text-red-600">{e.debit ? fmtBDT(e.debit) : '-'}</td>
                <td className="p-3 text-right text-green-600">{e.credit ? fmtBDT(e.credit) : '-'}</td>
                <td className="p-3 text-right font-semibold text-gray-800">{fmtBDT(e.balance)}</td>
              </tr>
            ))}
            {entries.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-gray-500">এই সদস্যের কোনো লেনদেন পাওয়া যায়নি।</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500">ব্যালান্স = মোট জমা (চাঁদা + কিস্তি) − মোট ঋণ গ্রহণ। ব্যাংক জমা তথ্যের জন্য দেখানো হয়, ব্যালান্সে ধরা হয় না (টাকা আগেই চাঁদা হিসেবে গণনা হয়েছে)।</p>
    </div>
  );
};
export default MemberLedger;
