// FDR ট্র্যাকিং — ব্যাংকে মেয়াদি আমানতের তালিকা ও প্রত্যাশিত ফেরতের হিসাব।
// Data: public.fdr_accounts (supabase/fdr.sql run করা লাগবে)।
import React, { useCallback, useEffect, useState } from 'react';
import { Landmark, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthProvider';
import {
  fetchFdrs, createFdr, deleteFdr, fdrExpectedReturn,
  type ListData, type FdrRow,
} from '../../../services/remainingService';
import FinanceDataBanner from '../../../components/FinanceDataBanner';

const today = () => new Date().toISOString().slice(0, 10);
const inputCls = 'w-full rounded-lg border border-gray-300 px-3 py-2';
const fmt = (n: number) => `৳${n.toLocaleString('en-IN')}`;

const FdrTracking: React.FC = () => {
  const { userData } = useAuth();
  const canEdit = ['admin', 'super_admin', 'president', 'accountant', 'cashier'].includes(userData?.role ?? '');
  const [data, setData] = useState<ListData<FdrRow> | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({
    bank_name: '', account_no: '', principal_amount: '', interest_rate: '',
    start_date: today(), maturity_date: '', note: '',
  });

  const load = useCallback(() => { fetchFdrs().then(setData); }, []);
  useEffect(load, [load]);

  const preview = form.principal_amount && form.interest_rate && form.maturity_date
    ? fdrExpectedReturn({
        principal_amount: Number(form.principal_amount),
        interest_rate: Number(form.interest_rate),
        start_date: form.start_date,
        maturity_date: form.maturity_date,
      })
    : null;

  const submit = async () => {
    if (!form.bank_name.trim() || !form.principal_amount || !form.interest_rate || !form.maturity_date) {
      setFormError('ব্যাংক, আসল টাকা, সুদের হার ও মেয়াদ শেষের তারিখ দিন।');
      return;
    }
    if (form.maturity_date <= form.start_date) {
      setFormError('মেয়াদ শেষের তারিখ শুরুর তারিখের পরে হতে হবে।');
      return;
    }
    setSaving(true); setFormError(null);
    const res = await createFdr({
      bank_name: form.bank_name.trim(),
      account_no: form.account_no.trim() || null,
      principal_amount: Number(form.principal_amount),
      interest_rate: Number(form.interest_rate),
      start_date: form.start_date,
      maturity_date: form.maturity_date,
      status: 'active',
      note: form.note.trim() || null,
    });
    setSaving(false);
    if (!res.ok) { setFormError(res.errorMessage ?? 'সেভ করা যায়নি।'); return; }
    setForm({ bank_name: '', account_no: '', principal_amount: '', interest_rate: '', start_date: today(), maturity_date: '', note: '' });
    setShowForm(false);
    load();
  };

  const remove = async (id: string) => {
    if (!window.confirm('এই FDR রেকর্ডটি মুছে ফেলবেন?')) return;
    const res = await deleteFdr(id);
    if (res.ok) load(); else window.alert(res.errorMessage ?? 'মোছা যায়নি।');
  };

  if (!data) return (
    <div className="flex h-96 items-center justify-center">
      <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-emerald-600" />
    </div>
  );

  const totalPrincipal = data.rows.reduce((s, r) => s + Number(r.principal_amount), 0);
  const totalExpected = data.rows.reduce((s, r) => s + fdrExpectedReturn(r), 0);

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-800">
            <Landmark className="h-6 w-6 text-emerald-600" /> FDR ট্র্যাকিং
          </h1>
          <p className="mt-1 text-gray-500">
            মোট আসল {fmt(totalPrincipal)} · প্রত্যাশিত ফেরত {fmt(totalExpected)} · {data.rows.length}টি FDR
          </p>
        </div>
        {canEdit && (
          <button onClick={() => setShowForm((s) => !s)}
            className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700">
            <Plus className="h-4 w-4" /> নতুন FDR
          </button>
        )}
      </div>

      {data.dataUnavailable && <FinanceDataBanner errorMessage={data.errorMessage} />}

      {canEdit && showForm && (
        <div className="space-y-3 rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
          <div className="grid gap-3 md:grid-cols-2">
            <input value={form.bank_name} onChange={(e) => setForm({ ...form, bank_name: e.target.value })}
              placeholder="ব্যাংকের নাম" className={inputCls} />
            <input value={form.account_no} onChange={(e) => setForm({ ...form, account_no: e.target.value })}
              placeholder="FDR / অ্যাকাউন্ট নম্বর (ঐচ্ছিক)" className={inputCls} />
            <input type="number" min="0" value={form.principal_amount}
              onChange={(e) => setForm({ ...form, principal_amount: e.target.value })}
              placeholder="আসল টাকা (৳)" className={inputCls} />
            <input type="number" min="0" step="0.01" value={form.interest_rate}
              onChange={(e) => setForm({ ...form, interest_rate: e.target.value })}
              placeholder="বার্ষিক সুদের হার (%)" className={inputCls} />
            <label className="text-sm text-gray-600">শুরুর তারিখ
              <input type="date" value={form.start_date}
                onChange={(e) => setForm({ ...form, start_date: e.target.value })} className={`${inputCls} mt-1`} />
            </label>
            <label className="text-sm text-gray-600">মেয়াদ শেষ
              <input type="date" value={form.maturity_date}
                onChange={(e) => setForm({ ...form, maturity_date: e.target.value })} className={`${inputCls} mt-1`} />
            </label>
          </div>
          <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })}
            placeholder="নোট (ঐচ্ছিক)" className={inputCls} />
          {preview !== null && (
            <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              প্রত্যাশিত ফেরত (সরল সুদে): <strong>{fmt(preview)}</strong>
            </p>
          )}
          {formError && <p className="text-sm text-red-600">{formError}</p>}
          <button onClick={submit} disabled={saving}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">
            {saving ? 'সেভ হচ্ছে…' : 'FDR সংরক্ষণ করুন'}
          </button>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-gray-100 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-gray-50 text-gray-500">
            <tr>
              <th className="px-4 py-3">ব্যাংক</th><th className="px-4 py-3">আসল</th>
              <th className="px-4 py-3">হার</th><th className="px-4 py-3">শুরু</th>
              <th className="px-4 py-3">মেয়াদ শেষ</th><th className="px-4 py-3">প্রত্যাশিত ফেরত</th>
              <th className="px-4 py-3">অবস্থা</th>{canEdit && <th className="px-4 py-3" />}
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r) => {
              const matured = r.maturity_date < today();
              return (
                <tr key={r.id} className="border-t border-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-800">
                    {r.bank_name}
                    {r.account_no && <span className="block text-xs text-gray-400">{r.account_no}</span>}
                  </td>
                  <td className="px-4 py-3">{fmt(Number(r.principal_amount))}</td>
                  <td className="px-4 py-3">{r.interest_rate}%</td>
                  <td className="px-4 py-3">{r.start_date}</td>
                  <td className="px-4 py-3">{r.maturity_date}</td>
                  <td className="px-4 py-3 font-medium">{fmt(fdrExpectedReturn(r))}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2 py-0.5 text-xs ${matured ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>
                      {matured ? 'মেয়াদ শেষ' : 'চলমান'}
                    </span>
                  </td>
                  {canEdit && (
                    <td className="px-4 py-3">
                      <button onClick={() => remove(r.id)} className="text-red-500 hover:text-red-700" aria-label="মুছুন">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
            {data.rows.length === 0 && (
              <tr><td colSpan={8} className="px-4 py-6 text-center text-gray-400">কোনো FDR নেই</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default FdrTracking;
