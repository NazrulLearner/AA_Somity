// src/pages/super-admin/UsageTracking.tsx
import React, { useEffect, useState } from 'react';
import { supabase } from '../../../services/supabase/client';
import { AlertCircle, Database, DollarSign, Users, CreditCard, TrendingUp, RefreshCw } from 'lucide-react';

interface SomityUsage {
  somityName: string;
  totalMembers: number;
  totalLoans: number;
  totalFees: number;
  totalReads: number;
  totalWrites: number;
  totalCost: number;
}

const UsageTracking: React.FC = () => {
  const [somityUsage, setSomityUsage] = useState<SomityUsage | null>(null);
  const [loading, setLoading] = useState(true);
  const [totalCost, setTotalCost] = useState(0);
  const [dataUnavailable, setDataUnavailable] = useState(false);

  useEffect(() => {
    loadUsageData();
  }, []);

  const loadUsageData = async () => {
    setLoading(true);
    setDataUnavailable(false);
    try {
      // Query counts from Supabase tables
      const [membersRes, loansRes, feesRes, settingsRes] = await Promise.all([
        supabase.from('members').select('*', { count: 'exact', head: true }),
        supabase.from('loans').select('*', { count: 'exact', head: true }),
        supabase.from('fee_claims').select('*', { count: 'exact', head: true }),
        supabase.from('somity_settings').select('general').eq('id', 'config').single(),
      ]);

      // Check if any queries failed (indicating tables don't exist or RLS issues)
      const errors = [membersRes.error, loansRes.error, feesRes.error, settingsRes.error].filter(Boolean);
      if (errors.length > 0) {
        console.warn('Some Supabase queries failed, showing sample data:', errors);
        setDataUnavailable(true);
      }

      const settingsData = settingsRes.data?.general;
      const totalMembers = membersRes.count || 0;
      const totalLoans = loansRes.count || 0;
      const totalFees = feesRes.count || 0;

      // Estimate reads/writes based on data volume
      const totalReads = totalMembers + totalLoans + totalFees + 1;
      const totalWrites = Math.floor(totalReads * 0.2);
      const readCost = totalReads * 0.00003;
      const writeCost = totalWrites * 0.00018;
      const total = readCost + writeCost;

      setSomityUsage({
        somityName: settingsData?.appName || 'AA Somity',
        totalMembers,
        totalLoans,
        totalFees,
        totalReads,
        totalWrites,
        totalCost: total,
      });
      setTotalCost(total);
    } catch (error) {
      console.error('Error loading usage:', error);
      setDataUnavailable(true);
      // Show sample data as fallback
      setSomityUsage({
        somityName: 'AA Somity (Sample)',
        totalMembers: 150,
        totalLoans: 45,
        totalFees: 320,
        totalReads: 516,
        totalWrites: 103,
        totalCost: 0.034,
      });
      setTotalCost(0.034);
    } finally {
      setLoading(false);
    }
  };

  const totalReads = somityUsage?.totalReads || 0;
  const totalWrites = somityUsage?.totalWrites || 0;

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-600"></div>
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Database Usage Tracking</h1>
          <p className="text-gray-500">Monitor Supabase database reads, writes, and estimated costs</p>
        </div>
        <button
          onClick={loadUsageData}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50"
        >
          <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {dataUnavailable && (
        <div className="mb-6 p-4 bg-yellow-50 border border-yellow-200 rounded-lg flex items-center gap-3">
          <AlertCircle className="text-yellow-600" size={20} />
          <div>
            <p className="font-medium text-yellow-800">Data Unavailable — Showing Sample Data</p>
            <p className="text-sm text-yellow-700">Unable to fetch live database statistics. This may be due to RLS policies, missing tables, or connection issues. Sample data shown below for reference.</p>
          </div>
        </div>
      )}

      {/* Cost Summary */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
        <div className="bg-white rounded-lg shadow p-6 border border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center">
              <Users className="w-6 h-6 text-blue-600" />
            </div>
            <div>
              <p className="text-sm text-gray-500">Total Members</p>
              <p className="text-2xl font-bold text-gray-800">{somityUsage?.totalMembers?.toLocaleString() || 0}</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-lg shadow p-6 border border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-green-100 rounded-lg flex items-center justify-center">
              <CreditCard className="w-6 h-6 text-green-600" />
            </div>
            <div>
              <p className="text-sm text-gray-500">Total Loans</p>
              <p className="text-2xl font-bold text-gray-800">{somityUsage?.totalLoans?.toLocaleString() || 0}</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-lg shadow p-6 border border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-amber-100 rounded-lg flex items-center justify-center">
              <TrendingUp className="w-6 h-6 text-amber-600" />
            </div>
            <div>
              <p className="text-sm text-gray-500">Total Fees</p>
              <p className="text-2xl font-bold text-gray-800">{somityUsage?.totalFees?.toLocaleString() || 0}</p>
            </div>
          </div>
        </div>
        <div className="rounded-lg shadow p-6 bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-100">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-blue-500 rounded-lg flex items-center justify-center">
              <DollarSign className="w-6 h-6 text-white" />
            </div>
            <div>
              <p className="text-sm text-blue-600">Estimated Monthly Cost</p>
              <p className="text-2xl font-bold text-blue-700">${totalCost.toFixed(4)}</p>
              <p className="text-sm text-blue-500">≈ ৳{(totalCost * 110).toFixed(2)}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Read/Write Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
        <div className="bg-white rounded-lg shadow p-6 border border-gray-100">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 bg-green-100 rounded-lg flex items-center justify-center">
              <Database className="w-5 h-5 text-green-600" />
            </div>
            <h3 className="text-lg font-semibold text-gray-800">Database Reads</h3>
          </div>
          <p className="text-3xl font-bold text-gray-800">{totalReads.toLocaleString()}</p>
          <p className="text-sm text-green-600 mt-1">≈ ${(totalReads * 0.00003).toFixed(4)} (at $0.03/100k reads)</p>
        </div>
        <div className="bg-white rounded-lg shadow p-6 border border-gray-100">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 bg-yellow-100 rounded-lg flex items-center justify-center">
              <Database className="w-5 h-5 text-yellow-600" />
            </div>
            <h3 className="text-lg font-semibold text-gray-800">Database Writes</h3>
          </div>
          <p className="text-3xl font-bold text-gray-800">{totalWrites.toLocaleString()}</p>
          <p className="text-sm text-yellow-600 mt-1">≈ ${(totalWrites * 0.00018).toFixed(4)} (at $0.18/100k writes)</p>
        </div>
      </div>

      {/* Somity Usage Table */}
      <div className="bg-white rounded-lg shadow overflow-hidden border border-gray-100">
        <div className="px-6 py-4 border-b border-gray-100">
          <h2 className="text-lg font-semibold text-gray-800">Somity Usage Summary</h2>
        </div>
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Somity</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Members</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Loans</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Fees</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Reads</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Writes</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Cost (USD)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {somityUsage && (
              <tr className="hover:bg-gray-50">
                <td className="px-6 py-4">
                  <div className="font-medium">{somityUsage.somityName}</div>
                  <div className="text-sm text-gray-500">Root tables</div>
                </td>
                <td className="px-6 py-4">{somityUsage.totalMembers}</td>
                <td className="px-6 py-4">{somityUsage.totalLoans}</td>
                <td className="px-6 py-4">{somityUsage.totalFees}</td>
                <td className="px-6 py-4">{somityUsage.totalReads.toLocaleString()}</td>
                <td className="px-6 py-4">{somityUsage.totalWrites.toLocaleString()}</td>
                <td className="px-6 py-4 font-medium">${somityUsage.totalCost.toFixed(4)}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {!somityUsage && !dataUnavailable && (
        <div className="text-center py-8 text-gray-500">
          No somity usage found
        </div>
      )}

      {/* Info Section */}
      <div className="mt-8 p-4 bg-gray-50 rounded-lg">
        <h3 className="font-medium text-gray-800 mb-2">Pricing Reference (Supabase Free Tier)</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          <div className="bg-white p-3 rounded border">
            <p className="font-medium text-green-600">Database</p>
            <p className="text-gray-600">500 MB included</p>
          </div>
          <div className="bg-white p-3 rounded border">
            <p className="font-medium text-blue-600">Bandwidth</p>
            <p className="text-gray-600">2 GB included</p>
          </div>
          <div className="bg-white p-3 rounded border">
            <p className="font-medium text-amber-600">Reads</p>
            <p className="text-gray-600">$0.03 per 100k</p>
          </div>
          <div className="bg-white p-3 rounded border">
            <p className="font-medium text-red-600">Writes</p>
            <p className="text-gray-600">$0.18 per 100k</p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default UsageTracking;