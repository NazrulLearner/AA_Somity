// আমার ঋণ — লগইন করা সদস্যের নিজের ঋণের তালিকা (/financing/my-loans)।
// আগে এই menu link ভাঙা ছিল (route ছিল না, :id-তে ধরা পড়ত) — 2026-12-15 ঠিক করা।
import React, { useEffect, useState } from 'react';
import { HandCoins } from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthProvider';
import {
  fetchMyLoans, type ListData, type MyLoanRow,
} from '../../../services/remainingService';
import FinanceDataBanner from '../../../components/FinanceDataBanner';

const fmt = (n: number) => `৳${Number(n).toLocaleString('en-IN')}`;
const STATUS_BN: Record<string, string> = {
  pending: 'অপেক্ষমাণ', approved: 'অনুমোদিত', disbursed: 'দেওয়া হয়েছে',
  active: 'চলমান', completed: 'সম্পন্ন', defaulted: 'খেলাপি', rejected: 'বাতিল',
};

const MyLoansPage: React.FC = () => {
  const { currentMember } = useAuth();
  const [data, setData] = useState<ListData<MyLoanRow> | null>(null);

  useEffect(() => {
    fetchMyLoans(currentMember?.id).then(setData);
  }, [currentMember?.id]);

  if (!data) return (
    <div className="flex h-96 items-center justify-center">
      <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-emerald-600" />
    </div>
  );

  const totalOutstanding = data.rows.reduce((s, r) => s + Number(r.outstanding_amount ?? 0), 0);

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-800">
          <HandCoins className="h-6 w-6 text-emerald-600" /> আমার ঋণ
        </h1>
        <p className="mt-1 text-gray-500">
          মোট {data.rows.length}টি ঋণ · বাকি আছে {fmt(totalOutstanding)}
        </p>
      </div>

      {data.dataUnavailable && <FinanceDataBanner errorMessage={data.errorMessage} />}

      <div className="overflow-x-auto rounded-xl border border-gray-100 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-gray-50 text-gray-500">
            <tr>
              <th className="px-4 py-3">তারিখ</th><th className="px-4 py-3">আসল</th>
              <th className="px-4 py-3">মোট দিতে হবে</th><th className="px-4 py-3">বাকি</th>
              <th className="px-4 py-3">অবস্থা</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.id} className="border-t border-gray-50">
                <td className="px-4 py-3">{(r.disbursed_at ?? r.created_at)?.slice(0, 10)}</td>
                <td className="px-4 py-3">{fmt(r.principal_amount)}</td>
                <td className="px-4 py-3">{fmt(r.total_payable)}</td>
                <td className="px-4 py-3 font-medium">{fmt(r.outstanding_amount)}</td>
                <td className="px-4 py-3">
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-700">
                    {STATUS_BN[r.status] ?? r.status}
                  </span>
                </td>
              </tr>
            ))}
            {data.rows.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-6 text-center text-gray-400">আপনার কোনো ঋণ নেই</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default MyLoansPage;
