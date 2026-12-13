// src/modules/deposits/pages/DepositHistory.tsx
// Deposit হিস্টরি — Supabase fetch + filter; না পেলে "Data Unavailable" banner + sample data
import React, { useEffect, useMemo, useState } from 'react';
import { Search, Download, Clock, Landmark } from 'lucide-react';
import { toast } from 'sonner';
import { fetchDeposits, sampleDeposits } from '../services/depositService.supabase';
import type { Deposit, DepositFetchResult } from '../types/deposit.types';
import DataUnavailableBanner, { SampleDataTag } from '../components/DataUnavailableBanner';
import { useSomitySettings } from '../../../app/context/SomitySettingsProvider';

const statusBadge: Record<string, { label: string; cls: string }> = {
  pending_verification: { label: 'Verify হয়নি', cls: 'bg-amber-100 text-amber-700' },
  verified: { label: 'Verified', cls: 'bg-green-100 text-green-700' },
  rejected: { label: 'Rejected', cls: 'bg-red-100 text-red-700' },
};

const sourceLabel: Record<string, string> = {
  cashier: 'ক্যাশিয়ার',
  collector: 'কালেক্টর',
  member_direct: 'সদস্য (সরাসরি)',
  office: 'অফিস',
};

const DepositHistory: React.FC = () => {
  const { formatAmount } = useSomitySettings();
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<DepositFetchResult>({ data: [], dataUnavailable: true });
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterSource, setFilterSource] = useState('all');

  useEffect(() => {
    (async () => {
      const r = await fetchDeposits(0, 200);
      setResult(r);
      setLoading(false);
    })();
  }, []);

  // Real data না পেলে sample দেখাই — labeled
  const deposits: Deposit[] = result.dataUnavailable ? sampleDeposits : result.data;
  const showBanner = result.dataUnavailable;

  const filtered = useMemo(() => {
    let list = deposits;
    if (searchTerm) {
      const s = searchTerm.toLowerCase();
      list = list.filter(
        (d) =>
          (d.depositNo || '').toLowerCase().includes(s) ||
          (d.collectorName || '').toLowerCase().includes(s) ||
          (d.reference || '').toLowerCase().includes(s)
      );
    }
    if (filterStatus !== 'all') list = list.filter((d) => d.status === filterStatus);
    if (filterSource !== 'all') list = list.filter((d) => d.source === filterSource);
    return list;
  }, [deposits, searchTerm, filterStatus, filterSource]);

  const total = filtered.reduce((s, d) => s + (d.amount || 0), 0);

  const handleExport = () => {
    const headers = ['জমা নম্বর', 'সোর্স', 'আনুমানিক', 'পরিমাণ', 'তারিখ', 'স্ট্যাটাস'];
    const rows = filtered.map((d) => [
      d.depositNo || d.id,
      sourceLabel[d.source] || d.source,
      d.collectorName || d.bankAccountName || '—',
      String(d.amount || 0),
      new Date(d.date).toLocaleDateString('bn-BD'),
      statusBadge[d.status]?.label || d.status,
    ]);
    const csv = [headers, ...rows].map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deposits_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(showBanner ? 'নমুনা ডেটা এক্সপোর্ট হয়েছে' : 'ডিপোজিট হিস্টরি এক্সপোর্ট সফল!');
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex justify-between items-center flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">জমা হিস্টরি</h1>
          <p className="text-gray-500 mt-1">সব bank deposit রেকর্ড ও verification status</p>
        </div>
        <button
          onClick={handleExport}
          className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 rounded-xl text-gray-700 hover:bg-gray-50 text-sm"
        >
          <Download className="w-4 h-4" /> এক্সপোর্ট CSV
        </button>
      </div>

      {showBanner && <DataUnavailableBanner />}

      {/* Filter */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="relative md:col-span-2">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="জমা নম্বর, নাম বা রেফারেন্স দিয়ে খুঁজুন..."
              className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>
          <select
            value={filterSource}
            onChange={(e) => setFilterSource(e.target.value)}
            className="px-3 py-2 border border-gray-200 rounded-lg bg-white text-sm"
          >
            <option value="all">সব সোর্স</option>
            <option value="cashier">ক্যাশিয়ার</option>
            <option value="collector">কালেক্টর</option>
            <option value="member_direct">সদস্য (সরাসরি)</option>
            <option value="office">অফিস</option>
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-2 border border-gray-200 rounded-lg bg-white text-sm"
          >
            <option value="all">সব স্ট্যাটাস</option>
            <option value="pending_verification">Verify হয়নি</option>
            <option value="verified">Verified</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
          <p className="text-sm text-gray-500 flex items-center gap-1.5"><Landmark size={14} /> মোট জমা</p>
          <p className="text-xl font-bold mt-1">{filtered.length}</p>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
          <p className="text-sm text-gray-500">মোট পরিমাণ</p>
          <p className="text-xl font-bold text-emerald-600 mt-1">{formatAmount(total)}</p>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
          <p className="text-sm text-gray-500 flex items-center gap-1.5"><Clock size={14} /> Pending</p>
          <p className="text-xl font-bold text-amber-600 mt-1">
            {filtered.filter((d) => d.status === 'pending_verification').length}
          </p>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap">জমা নম্বর</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap">সোর্স</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap">আনুমানিক</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap">রেফারেন্স</th>
                <th className="px-5 py-3 text-right text-xs font-medium text-gray-500 uppercase whitespace-nowrap">পরিমাণ</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap">তারিখ</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap">স্ট্যাটাস</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.map((d) => (
                <tr key={d.id} className="hover:bg-gray-50">
                  <td className="px-5 py-3.5 font-mono text-xs whitespace-nowrap">
                    <span className="inline-flex items-center gap-2">
                      {d.depositNo || d.id}
                      {showBanner && <SampleDataTag />}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-gray-600 whitespace-nowrap">{sourceLabel[d.source] || d.source}</td>
                  <td className="px-5 py-3.5 text-gray-500 whitespace-nowrap">
                    {d.collectorName || d.bankAccountName || '—'}
                  </td>
                  <td className="px-5 py-3.5 text-gray-500 whitespace-nowrap">{d.reference || '—'}</td>
                  <td className="px-5 py-3.5 text-right font-semibold whitespace-nowrap">{formatAmount(d.amount)}</td>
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
          {filtered.length === 0 && (
            <div className="text-center py-14 text-gray-500 text-sm">কোনো জমা পাওয়া যায়নি</div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DepositHistory;
