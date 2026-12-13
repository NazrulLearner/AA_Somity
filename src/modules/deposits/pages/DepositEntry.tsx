// src/modules/deposits/pages/DepositEntry.tsx
// নতুন Deposit এন্ট্রি — UI form + Supabase persist
import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Banknote, Building2, User, FileText, Loader2, CheckCircle2, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../../services/supabase/client';
import { createDeposit, CreateDepositInput } from '../services/depositService.supabase';

const DepositEntry: React.FC = () => {
  const [form, setForm] = useState({
    source: 'cashier' as 'cashier' | 'collector' | 'member_direct' | 'office',
    collectorName: '',
    memberId: '',
    bankAccount: '',
    bankAccountId: '',
    amount: '',
    reference: '',
    notes: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [bankAccounts, setBankAccounts] = useState<Array<{id: string; name: string}>>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [currentUser, setCurrentUser] = useState<string | null>(null);

  const update = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    const fetchBankAccounts = async () => {
      try {
        const { data, error } = await supabase
          .from('bank_accounts')
          .select('id, name')
          .eq('type', 'somity')
          .eq('is_active', true)
          .order('name');

        if (!error && data) {
          setBankAccounts(data);
        }
      } catch (err) {
        console.error('[DepositEntry] Failed to fetch bank accounts:', err);
      } finally {
        setLoadingAccounts(false);
      }
    };

    const fetchCurrentUser = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) setCurrentUser(user.id);
    };

    fetchBankAccounts();
    fetchCurrentUser();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.amount || Number(form.amount) <= 0) {
      toast.error('সঠিক পরিমাণ দিন');
      return;
    }
    if (!form.bankAccountId) {
      toast.error('ব্যাংক অ্যাকাউন্ট নির্বাচন করুন');
      return;
    }
    if (!currentUser) {
      toast.error('ব্যবহারকারী লগইন করা নেই');
      return;
    }

    setSubmitting(true);
    try {
      const input: CreateDepositInput = {
        depositNo: `DEP_${Date.now()}`,
        date: new Date().toISOString(),
        source: form.source,
        collectorId: form.source === 'collector' ? form.collectorName || undefined : undefined,
        collectorName: form.source === 'collector' || form.source === 'cashier' ? form.collectorName || undefined : undefined,
        memberIds: form.source === 'member_direct' && form.memberId ? [form.memberId] : [],
        amount: Number(form.amount),
        bankAccountId: form.bankAccountId,
        bankAccountName: bankAccounts.find(a => a.id === form.bankAccountId)?.name || form.bankAccount,
        reference: form.reference || undefined,
        contributionIds: [],
        status: 'pending_verification',
        notes: form.notes || undefined,
        createdBy: currentUser,
      };

      const result = await createDeposit(input);

      if (result.success) {
        setSubmitting(false);
        setDone(true);
        toast.success(`জমা রেকর্ড তৈরি হয়েছে (${result.data?.depositNo})`);
      } else {
        setSubmitting(false);
        toast.error(result.error || 'জমা রেকর্ড তৈরি ব্যর্থ হয়েছে');
      }
    } catch (err) {
      setSubmitting(false);
      console.error('[DepositEntry] Submit error:', err);
      toast.error('অপ্রত্যাশিত ত্রুটি ঘটেছে');
    }
  };

  if (done) {
    return (
      <div className="flex flex-col items-center justify-center h-96 gap-4">
        <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center">
          <CheckCircle2 className="w-9 h-9 text-green-600" />
        </motion.div>
        <h2 className="text-lg font-bold text-gray-800">জমা এন্ট্রি সফল হয়েছে</h2>
        <p className="text-sm text-gray-500">নতুন এন্ট্রি দিলে ফর্ম আবার আসবে।</p>
        <button onClick={() => { setDone(false); setForm({ source: 'cashier', collectorName: '', memberId: '', bankAccount: '', bankAccountId: '', amount: '', reference: '', notes: '' }); }} className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-sm hover:bg-emerald-700">
          আরেকটা এন্ট্রি করুন
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-800">নতুন জমা এন্ট্রি</h1>
        <p className="text-gray-500 mt-1">Cash / সংগ্রহ থেকে bank-এ জমার রেকর্ড করুন</p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-5">
        {/* সোর্স */}
        <div>
          <label className="block text-sm font-medium text-gray-600 mb-2">জমার সোর্স</label>
          <div className="grid grid-cols-2 gap-3">
            {[
              { v: 'cashier', l: 'ক্যাশিয়ার', i: <Banknote size={15} /> },
              { v: 'collector', l: 'কালেক্টর', i: <User size={15} /> },
              { v: 'member_direct', l: 'সদস্য (সরাসরি)', i: <User size={15} /> },
              { v: 'office', l: 'অফিস', i: <Building2 size={15} /> },
            ].map((s) => (
              <button
                key={s.v}
                type="button"
                onClick={() => update('source', s.v)}
                className={`flex items-center gap-2 p-3 rounded-lg border text-sm transition ${
                  form.source === s.v
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                    : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                }`}
              >
                {s.i} {s.l}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-600 mb-1">পরিমাণ (৳)</label>
            <input
              type="number"
              min="0"
              value={form.amount}
              onChange={(e) => update('amount', e.target.value)}
              placeholder="যেমন: 25000"
              required
              className="w-full px-3 py-2.5 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-600 mb-1">ব্যাংক অ্যাকাউন্ট</label>
            {loadingAccounts ? (
              <div className="w-full px-3 py-2.5 border border-gray-200 rounded-lg bg-gray-50">লোড হচ্ছে...</div>
            ) : (
              <select
                value={form.bankAccountId}
                onChange={(e) => update('bankAccountId', e.target.value)}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/40 bg-white"
              >
                <option value="">ব্যাংক অ্যাকাউন্ট নির্বাচন করুন</option>
                {bankAccounts.map(acc => (
                  <option key={acc.id} value={acc.id}>{acc.name}</option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-600 mb-1">
              {form.source === 'collector' || form.source === 'cashier' ? 'কালেক্টর / ক্যাশিয়ারের নাম' : 'সদস্য ID'}
            </label>
            <input
              value={form.source === 'member_direct' ? form.memberId : form.collectorName}
              onChange={(e) => update(form.source === 'member_direct' ? 'memberId' : 'collectorName', e.target.value)}
              placeholder={form.source === 'member_direct' ? 'MBR_0001' : 'নাম লিখুন'}
              className="w-full px-3 py-2.5 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-600 mb-1">রেফারেন্স / Slip No</label>
            <input
              value={form.reference}
              onChange={(e) => update('reference', e.target.value)}
              placeholder="SLIP_0001"
              className="w-full px-3 py-2.5 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-600 mb-1">নোট</label>
          <textarea
            value={form.notes}
            onChange={(e) => update('notes', e.target.value)}
            rows={2}
            placeholder="অতিরিক্ত তথ্য (ঐচ্ছিক)"
            className="w-full px-3 py-2.5 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/40 resize-none"
          />
        </div>

        <button
          type="submit"
          disabled={submitting || loadingAccounts}
          className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-emerald-600 text-white rounded-xl font-semibold hover:bg-emerald-700 disabled:opacity-60"
        >
          {submitting ? <Loader2 size={18} className="animate-spin" /> : <Banknote size={18} />}
          জমা রেকর্ড করুন
        </button>
      </form>
    </div>
  );
};

export default DepositEntry;