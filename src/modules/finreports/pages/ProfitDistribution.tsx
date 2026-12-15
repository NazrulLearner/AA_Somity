// লাভ বণ্টন / ডিভিডেন্ড হিসাব — মোট লাভ সদস্যদের জমা চাঁদার অনুপাতে ভাগ।
// Data: members + contributions (financeInsightsService)। এটি হিসাবের পেজ,
// টাকা পাঠানো/সেভ করা হয় না — সারাংশ কপি করে রাখা যায়।
import React, { useEffect, useMemo, useState } from 'react';
import { Coins, Copy, Check } from 'lucide-react';
import {
  fetchFinanceData, BN_MONTHS, fmtBDT, type FinanceData,
} from '../../../services/financeInsightsService';
import FinanceDataBanner from '../../../components/FinanceDataBanner';

interface ShareRow {
  id: string; name: string; memberNumber: string;
  totalContribution: number; percent: number; profitShare: number;
}

const ProfitDistribution: React.FC = () => {
  const [data, setData] = useState<FinanceData | null>(null);
  const [totalProfit, setTotalProfit] = useState<number>(0);
  const [period, setPeriod] = useState<string>(
    `${BN_MONTHS[new Date().getMonth()]} ${new Date().getFullYear()}`,
  );
  const [copied, setCopied] = useState(false);
  useEffect(() => { fetchFinanceData().then(setData); }, []);

  const rows: ShareRow[] = useMemo(() => {
    if (!data) return [];
    const byMember = new Map<string, number>();
    data.contributions.forEach((c) =>
      byMember.set(c.member_id, (byMember.get(c.member_id) ?? 0) + c.amount));
    const grandTotal = [...byMember.values()].reduce((a, b) => a + b, 0);
    return data.members
      .filter((m) => m.status === 'active')
      .map((m) => {
        const total = byMember.get(m.id) ?? 0;
        const percent = grandTotal > 0 ? (total / grandTotal) * 100 : 0;
        return {
          id: m.id, name: m.name, memberNumber: m.member_number ?? '-',
          totalContribution: total, percent,
          profitShare: grandTotal > 0 ? (totalProfit * total) / grandTotal : 0,
        };
      })
      .sort((a, b) => b.totalContribution - a.totalContribution);
  }, [data, totalProfit]);

  if (!data) return (
    <div className="flex h-96 items-center justify-center">
      <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-emerald-600" />
    </div>
  );

  const totalContribution = rows.reduce((a, r) => a + r.totalContribution, 0);
  const distributed = rows.reduce((a, r) => a + Math.round(r.profitShare), 0);
  const remainder = Math.round(totalProfit) - distributed;

  const summary = () => [
    `লাভ বণ্টন — ${period}`,
    `মোট লাভ: ${fmtBDT(totalProfit)} · মোট জমা চাঁদা: ${fmtBDT(totalContribution)}`,
    ...rows.map((r) =>
      `${r.name} (${r.memberNumber}): জমা ${fmtBDT(r.totalContribution)} (${r.percent.toFixed(2)}%) → লাভের অংশ ${fmtBDT(r.profitShare)}`),
    `বণ্টন মোট: ${fmtBDT(distributed)}${remainder !== 0 ? ` · গোল করার পার্থক্য: ${fmtBDT(remainder)}` : ''}`,
  ].join('\n');

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-800">
          <Coins className="h-6 w-6 text-emerald-600" /> লাভ বণ্টন / ডিভিডেন্ড হিসাব
        </h1>
        <p className="mt-1 text-gray-500">
          মোট লাভ প্রত্যেক সদস্যের জমা চাঁদার অনুপাতে ভাগ হবে।
        </p>
      </div>

      {data.dataUnavailable && <FinanceDataBanner errorMessage={data.errorMessage} />}

      <div className="flex flex-wrap items-end gap-4 rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
        <label className="text-sm text-gray-600">মোট লাভ (৳)
          <input type="number" min={0} value={totalProfit || ''}
            onChange={(e) => setTotalProfit(Number(e.target.value) || 0)}
            placeholder="যেমন 50000"
            className="mt-1 block w-44 rounded-lg border border-gray-300 px-3 py-2" />
        </label>
        <label className="text-sm text-gray-600">সময়কাল
          <input value={period} onChange={(e) => setPeriod(e.target.value)}
            className="mt-1 block w-52 rounded-lg border border-gray-300 px-3 py-2" />
        </label>
        <button
          onClick={() => { navigator.clipboard.writeText(summary()); setCopied(true); }}
          className="flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-2 text-sm hover:bg-gray-50">
          {copied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
          সারাংশ কপি
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-gray-100 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-gray-50 text-gray-600"><tr>
            <th className="p-3">সদস্য</th>
            <th className="p-3">মোট জমা চাঁদা</th>
            <th className="p-3">অংশ (%)</th>
            <th className="p-3">লাভের অংশ</th>
          </tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-gray-100">
                <td className="p-3">
                  <span className="font-medium text-gray-800">{r.name}</span>
                  <br /><span className="text-xs text-gray-500">{r.memberNumber}</span>
                </td>
                <td className="p-3 text-gray-700">{fmtBDT(r.totalContribution)}</td>
                <td className="p-3 text-gray-700">{r.percent.toFixed(2)}%</td>
                <td className="p-3 font-semibold text-emerald-700">{fmtBDT(r.profitShare)}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={4} className="p-6 text-center text-gray-500">সদস্যের ডেটা পাওয়া যায়নি।</td></tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot className="bg-gray-50 font-semibold text-gray-800"><tr>
              <td className="p-3">মোট ({rows.length} জন)</td>
              <td className="p-3">{fmtBDT(totalContribution)}</td>
              <td className="p-3">100%</td>
              <td className="p-3">{fmtBDT(distributed)}</td>
            </tr></tfoot>
          )}
        </table>
      </div>

      {totalProfit > 0 && (
        <p className={`text-sm ${remainder === 0 ? 'text-green-700' : 'text-amber-700'}`}>
          {remainder === 0
            ? `✅ হিসাব মিলেছে — পুরো ${fmtBDT(totalProfit)} বণ্টন হয়েছে।`
            : `গোল (round) করার কারণে ${fmtBDT(Math.abs(remainder))} ${remainder > 0 ? 'বাকি' : 'বেশি'} — সমিতির তহবিলে রাখুন বা একজনকে সমন্বয় করুন।`}
        </p>
      )}
    </div>
  );
};

export default ProfitDistribution;
