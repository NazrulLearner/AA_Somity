// ডেটা এক্সপোর্ট কেন্দ্র — আসল ডেটা CSV আকারে ডাউনলোড (Excel-এ খোলে)।
import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { fetchFinanceData, BN_MONTHS, type FinanceData } from '../../../services/financeInsightsService';
import { downloadCsv, fmtDate } from '../../../services/basicPagesService';
import { PageShell, Loading, DataGate } from '../../../components/BasicPage';

const ExportData: React.FC = () => {
  const [data, setData] = useState<FinanceData | null>(null);
  useEffect(() => { fetchFinanceData().then(setData); }, []);
  if (!data) return <Loading />;
  const memberMap = new Map(data.members.map((m) => [m.id, m]));
  const nameOf = (id: string) => memberMap.get(id)?.name ?? '';
  const numOf = (id: string) => memberMap.get(id)?.member_number ?? '';
  const exports: { key: string; title: string; count: number; run: () => void }[] = [
    { key: 'members', title: 'সদস্য তালিকা', count: data.members.length, run: () =>
      downloadCsv('members.csv', ['সদস্য নং', 'নাম', 'ফোন', 'যোগদান', 'অবস্থা'],
        data.members.map((m) => [m.member_number ?? '', m.name, m.phone ?? '', fmtDate(m.join_date), m.status ?? ''])) },
    { key: 'contributions', title: 'চাঁদা জমা', count: data.contributions.length, run: () =>
      downloadCsv('contributions.csv', ['সদস্য নং', 'নাম', 'মাস', 'বছর', 'পরিমাণ', 'তারিখ', 'রসিদ নং'],
        data.contributions.map((c) => [numOf(c.member_id), nameOf(c.member_id),
          BN_MONTHS[c.month - 1] ?? c.month, c.year, c.amount, fmtDate(c.date), c.receipt_number ?? ''])) },
    { key: 'loans', title: 'ঋণ', count: data.loans.length, run: () =>
      downloadCsv('loans.csv', ['সদস্য নং', 'নাম', 'আসল', 'মোট পরিশোধযোগ্য', 'বকেয়া', 'অবস্থা', 'বিতরণ'],
        data.loans.map((l) => [numOf(l.member_id), nameOf(l.member_id), l.principal_amount,
          l.total_payable, l.outstanding_amount, l.status ?? '', fmtDate(l.disbursed_at)])) },
    { key: 'deposits', title: 'ব্যাংক জমা (ডিপোজিট)', count: data.deposits.length, run: () =>
      downloadCsv('deposits.csv', ['ডিপোজিট নং', 'তারিখ', 'ব্যাংক হিসাব', 'পরিমাণ', 'অবস্থা'],
        data.deposits.map((d) => [d.deposit_no ?? '', fmtDate(d.date), d.bank_account_name ?? '', d.amount, d.status ?? ''])) },
    { key: 'repayments', title: 'ঋণ ফেরত', count: data.repayments.length, run: () =>
      downloadCsv('repayments.csv', ['সদস্য নং', 'নাম', 'পরিমাণ', 'তারিখ', 'রসিদ নং'],
        data.repayments.map((r) => [numOf(r.member_id), nameOf(r.member_id), r.amount, fmtDate(r.paid_at), r.receipt_number ?? ''])) },
  ];
  return (
    <PageShell title="ডেটা এক্সপোর্ট" subtitle="CSV ফাইল ডাউনলোড করুন — Excel দিয়ে সরাসরি খোলা যাবে।">
      <DataGate unavailable={data.dataUnavailable} errorMessage={data.errorMessage}>
        <div className="divide-y divide-gray-100 rounded-xl border border-gray-100 bg-white shadow-sm">
          {exports.map((e) => (
            <div key={e.key} className="flex items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="text-sm font-medium text-gray-800">{e.title}</p>
                <p className="text-xs text-gray-500">{e.count}টি রেকর্ড</p>
              </div>
              <button onClick={e.run} disabled={e.count === 0}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-40">
                <Download className="h-4 w-4" /> CSV
              </button>
            </div>
          ))}
        </div>
        <p className="text-xs text-gray-400">টিপস: ডাউনলোড করা CSV ফাইল Excel-এ খুললে বাংলা ঠিকমতো দেখাবে (UTF-8 BOM সহ তৈরি)।</p>
      </DataGate>
    </PageShell>
  );
};
export default ExportData;
