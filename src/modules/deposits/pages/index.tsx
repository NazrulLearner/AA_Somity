// src/modules/deposits/pages/index.tsx
// Deposits Overview — Supabase fetch; আসল error হলে honest banner, খালি হলে empty state (sample data কখনো নয়)
import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { Banknote, Building2, Clock, CheckCircle2, PlusCircle, ArrowRight } from 'lucide-react';
import { fetchDeposits } from '../services/depositService.supabase';
import type { Deposit, DepositFetchResult } from '../types/deposit.types';
import DataUnavailableBanner from '../components/DataUnavailableBanner';
import { useSomitySettings } from '../../../app/context/SomitySettingsProvider';

const statusBadge: Record<string, { label: string; cls: string }> = {
  pending_verification: { label: 'Verify হয়নি', cls: 'bg-amber-100 text-amber-700' },
  verified: { label: 'Verified', cls: 'bg-green-100 text-green-700' },
  rejected: { label: 'Rejected', cls: 'bg-red-100 text-red-700' },
};

const StatCard = ({ title, value, icon: Icon, color, bgColor }: any) => (
  <motion.div
    whileHover={{ y: -4 }}
    className="bg-white rounded-xl shadow-sm p-5 border border-gray-100"
  >
    <div className="flex justify-between items-start">
      <div>
        <p className="text-gray-500 text-xs uppercase tracking-wide">{title}</p>
        <p className="text-2xl font-bold text-gray-800 mt-1">{value}</p>
      </div>
      <div className={`p-2.5 rounded-xl ${bgColor}`}>
        <Icon className={`w-5 h-5 ${color}`} />
      </div>
    </div>
  </motion.div>
);

const DepositsOverview: React.FC = () => {
  const { formatAmount } = useSomitySettings();
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<DepositFetchResult>({ data: [], dataUnavailable: false });

  useEffect(() => {
    (async () => {
      const r = await fetchDeposits();
      setResult(r);
      setLoading(false);
    })();
  }, []);

  const deposits: Deposit[] = result.data;
  const showBanner = result.dataUnavailable;

  const totals = {
    count: deposits.length,
    amount: deposits.reduce((s, d) => s + (d.amount || 0), 0),
    pending: deposits.filter((d) => d.status === 'pending_verification').length,
    verified: deposits.filter((d) => d.status === 'verified').length,
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Deposits (জমা)</h1>
          <p className="text-gray-500 mt-1">
            সদস্য contribution / সংগ্রহের টাকা bank এ জমা ও verification ট্র্যাকিং
          </p>
        </div>
        <Link
          to="/deposits/entry"
          className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700"
        >
          <PlusCircle className="w-4 h-4" /> নতুন জমা যোগ করুন
        </Link>
      </div>

      {/* Data Unavailable — owner pattern */}
      {showBanner && <DataUnavailableBanner />}

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        <StatCard title="মোট জমা" value={totals.count} icon={Banknote} color="text-emerald-600" bgColor="bg-emerald-50" />
        <StatCard title="মোট পরিমাণ" value={formatAmount(totals.amount)} icon={Building2} color="text-blue-600" bgColor="bg-blue-50" />
        <StatCard title="Pending Verification" value={totals.pending} icon={Clock} color="text-amber-600" bgColor="bg-amber-50" />
        <StatCard title="Verified" value={totals.verified} icon={CheckCircle2} color="text-green-600" bgColor="bg-green-50" />
      </div>

      {/* Recent Deposits Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
          <h3 className="font-semibold text-gray-800">সাম্প্রতিক জমা</h3>
          <Link to="/deposits/history" className="text-sm text-emerald-600 flex items-center gap-1 hover:underline">
            পূর্ণ হিস্টরি <ArrowRight size={14} />
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap">জমা নম্বর</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap">সোর্স</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap">আনুমানিক তথ্য</th>
                <th className="px-5 py-3 text-right text-xs font-medium text-gray-500 uppercase whitespace-nowrap">পরিমাণ</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap">তারিখ</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap">স্ট্যাটাস</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {deposits.slice(0, 10).map((d) => (
                <tr key={d.id} className="hover:bg-gray-50">
                  <td className="px-5 py-3.5 font-mono text-xs whitespace-nowrap">
                    <span className="inline-flex items-center gap-2">
                      {d.depositNo || d.id}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 capitalize text-gray-600 whitespace-nowrap">{d.source}</td>
                  <td className="px-5 py-3.5 text-gray-500 whitespace-nowrap">
                    {d.collectorName || d.bankAccountName || '—'}
                  </td>
                  <td className="px-5 py-3.5 text-right font-semibold text-gray-800 whitespace-nowrap">
                    {formatAmount(d.amount)}
                  </td>
                  <td className="px-5 py-3.5 text-gray-500 whitespace-nowrap">
                    {new Date(d.date).toLocaleDateString('bn-BD')}
                  </td>
                  <td className="px-5 py-3.5 whitespace-nowrap">
                    <span className={`px-2 py-0.5 rounded-full text-xs ${statusBadge[d.status]?.cls || 'bg-gray-100 text-gray-600'}`}>
                      {statusBadge[d.status]?.label || d.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {deposits.length === 0 && !showBanner && (
            <div className="text-center py-14 text-sm text-gray-500">
              <p>এখনো কোনো জমা নেই</p>
              <Link to="/deposits/entry" className="mt-2 inline-block font-medium text-emerald-600 hover:underline">
                নতুন জমা যোগ করুন
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DepositsOverview;
