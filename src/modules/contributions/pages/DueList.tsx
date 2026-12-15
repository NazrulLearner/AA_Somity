// বকেয়া/ডিউ তালিকা ও রিমাইন্ডার — কোন সদস্যের কয় মাসের চাঁদা বাকি।
// Reminder = copy-ready Bangla message + WhatsApp link (আসল পাঠানো হয় না, owner নিজে পাঠাবেন)।
import React, { useEffect, useMemo, useState } from 'react';
import { BellRing, Copy, Check } from 'lucide-react';
import { fetchFinanceData, BN_MONTHS, fmtBDT, type FinanceData } from '../../../services/financeInsightsService';
import FinanceDataBanner from '../../../components/FinanceDataBanner';

interface DueRow { id: string; name: string; memberNumber: string; phone: string | null;
  dueMonths: { month: number; year: number }[]; totalDue: number; }

const DueList: React.FC = () => {
  const [data, setData] = useState<FinanceData | null>(null);
  const [fee, setFee] = useState<number | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => { fetchFinanceData().then((d) => { setData(d); setFee(d.monthlyFee); }); }, []);

  const rows: DueRow[] = useMemo(() => {
    if (!data || !fee) return [];
    const now = new Date();
    return data.members.filter((m) => m.status === 'active').map((m) => {
      const paid = new Set(data.contributions.filter((c) => c.member_id === m.id).map((c) => `${c.year}-${c.month}`));
      const start = m.join_date ? new Date(m.join_date) : now;
      const dueMonths: DueRow['dueMonths'] = [];
      const cur = new Date(start.getFullYear(), start.getMonth(), 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 1);
      while (cur <= end) {
        if (!paid.has(`${cur.getFullYear()}-${cur.getMonth() + 1}`))
          dueMonths.push({ month: cur.getMonth() + 1, year: cur.getFullYear() });
        cur.setMonth(cur.getMonth() + 1);
      }
      return { id: m.id, name: m.name, memberNumber: m.member_number ?? '-', phone: m.phone,
               dueMonths, totalDue: dueMonths.length * fee };
    }).filter((r) => r.dueMonths.length > 0).sort((a, b) => b.totalDue - a.totalDue);
  }, [data, fee]);

  if (!data) return <div className="flex h-96 items-center justify-center"><div className="h-12 w-12 animate-spin rounded-full border-b-2 border-emerald-600" /></div>;
  const totalDue = rows.reduce((a, r) => a + r.totalDue, 0);
  const msg = (r: DueRow) => `আসসালামু আলাইকুম ${r.name}, আপনার সমিতির ${r.dueMonths.length} মাসের চাঁদা বকেয়া আছে (${r.dueMonths.map((d) => `${BN_MONTHS[d.month - 1]} ${d.year}`).join(', ')})। মোট বকেয়া ${fmtBDT(r.totalDue)}। অনুগ্রহ করে জমা দিন। ধন্যবাদ।`;

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-800"><BellRing className="h-6 w-6 text-red-500" /> বকেয়া তালিকা ও রিমাইন্ডার</h1>
          <p className="mt-1 text-gray-500">{rows.length} জন সদস্যের বকেয়া · মোট {fmtBDT(totalDue)}</p>
        </div>
        <label className="text-sm text-gray-600">মাসিক চাঁদা (৳)
          <input type="number" value={fee ?? 1500} onChange={(e) => setFee(Number(e.target.value) || 0)}
            className="ml-2 w-28 rounded-lg border border-gray-300 px-3 py-2" />
        </label>
      </div>
      {data.dataUnavailable && <FinanceDataBanner errorMessage={data.errorMessage} />}
      <div className="overflow-x-auto rounded-xl border border-gray-100 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-gray-50 text-gray-600"><tr>
            <th className="p-3">সদস্য</th><th className="p-3">বকেয়া মাস</th><th className="p-3">মোট বকেয়া</th><th className="p-3">রিমাইন্ডার</th>
          </tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-gray-100">
                <td className="p-3"><span className="font-medium text-gray-800">{r.name}</span><br /><span className="text-xs text-gray-500">{r.memberNumber}{r.phone ? ` · ${r.phone}` : ''}</span></td>
                <td className="p-3 text-gray-700">{r.dueMonths.length} মাস — {r.dueMonths.map((d) => `${BN_MONTHS[d.month - 1]} ${d.year}`).join(', ')}</td>
                <td className="p-3 font-semibold text-red-600">{fmtBDT(r.totalDue)}</td>
                <td className="p-3"><div className="flex gap-2">
                  <button onClick={() => { navigator.clipboard.writeText(msg(r)); setCopied(r.id); }}
                    className="flex items-center gap-1 rounded-lg border border-gray-300 px-2 py-1 text-xs hover:bg-gray-50">
                    {copied === r.id ? <Check className="h-3 w-3 text-green-600" /> : <Copy className="h-3 w-3" />} মেসেজ কপি
                  </button>
                  {r.phone && <a target="_blank" rel="noreferrer"
                    href={`https://wa.me/${r.phone.replace(/\D/g, '')}?text=${encodeURIComponent(msg(r))}`}
                    className="rounded-lg bg-green-600 px-2 py-1 text-xs text-white hover:bg-green-700">WhatsApp</a>}
                </div></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={4} className="p-6 text-center text-gray-500">কোনো বকেয়া নেই 🎉</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
};
export default DueList;
