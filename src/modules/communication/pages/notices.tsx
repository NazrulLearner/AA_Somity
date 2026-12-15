// নোটিস বোর্ড — admin নোটিস দেবেন, সব সদস্য দেখবেন।
// Data: public.notices (supabase/notices.sql run করা লাগবে)।
// Table না থাকলে banner দেখায়, ভুয়া নোটিস নয়।
import React, { useCallback, useEffect, useState } from 'react';
import { Megaphone, Pin, AlertCircle, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthProvider';
import {
  fetchNotices, createNotice, deleteNotice, type NoticeData,
} from '../../../services/noticeService';
import FinanceDataBanner from '../../../components/FinanceDataBanner';

const today = () => new Date().toISOString().slice(0, 10);

const NoticeBoard: React.FC = () => {
  const { userData } = useAuth();
  const isAdmin = userData?.role === 'admin' || userData?.role === 'super_admin';
  const [data, setData] = useState<NoticeData | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: '', body: '', notice_date: today(), is_pinned: false, is_important: false,
  });

  const load = useCallback(() => { fetchNotices().then(setData); }, []);
  useEffect(load, [load]);

  const submit = async () => {
    if (!form.title.trim() || !form.body.trim()) {
      setFormError('শিরোনাম ও বিস্তারিত দুটোই লিখুন।');
      return;
    }
    setSaving(true); setFormError(null);
    const res = await createNotice({ ...form, title: form.title.trim(), body: form.body.trim() });
    setSaving(false);
    if (!res.ok) { setFormError(res.errorMessage ?? 'সেভ করা যায়নি।'); return; }
    setForm({ title: '', body: '', notice_date: today(), is_pinned: false, is_important: false });
    setShowForm(false);
    load();
  };

  const remove = async (id: string) => {
    if (!window.confirm('এই নোটিসটি মুছে ফেলবেন?')) return;
    const res = await deleteNotice(id);
    if (res.ok) load();
    else window.alert(res.errorMessage ?? 'মোছা যায়নি।');
  };

  if (!data) return (
    <div className="flex h-96 items-center justify-center">
      <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-emerald-600" />
    </div>
  );

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-800">
            <Megaphone className="h-6 w-6 text-amber-500" /> নোটিস বোর্ড
          </h1>
          <p className="mt-1 text-gray-500">সমিতির সব ঘোষণা এখানে · মোট {data.notices.length}টি নোটিস</p>
        </div>
        {isAdmin && (
          <button onClick={() => setShowForm((s) => !s)}
            className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700">
            <Plus className="h-4 w-4" /> নতুন নোটিস
          </button>
        )}
      </div>

      {data.dataUnavailable && <FinanceDataBanner errorMessage={data.errorMessage} />}

      {isAdmin && showForm && (
        <div className="space-y-3 rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
          <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="নোটিসের শিরোনাম" className="w-full rounded-lg border border-gray-300 px-3 py-2" />
          <textarea value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })}
            placeholder="বিস্তারিত লিখুন…" rows={4}
            className="w-full rounded-lg border border-gray-300 px-3 py-2" />
          <div className="flex flex-wrap items-center gap-4 text-sm text-gray-700">
            <label>তারিখ
              <input type="date" value={form.notice_date}
                onChange={(e) => setForm({ ...form, notice_date: e.target.value })}
                className="ml-2 rounded-lg border border-gray-300 px-2 py-1" />
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={form.is_pinned}
                onChange={(e) => setForm({ ...form, is_pinned: e.target.checked })} /> উপরে পিন করুন
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={form.is_important}
                onChange={(e) => setForm({ ...form, is_important: e.target.checked })} /> গুরুত্বপূর্ণ
            </label>
          </div>
          {formError && <p className="text-sm text-red-600">{formError}</p>}
          <button onClick={submit} disabled={saving}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">
            {saving ? 'সেভ হচ্ছে…' : 'নোটিস প্রকাশ করুন'}
          </button>
        </div>
      )}

      <div className="space-y-3">
        {data.notices.map((n) => (
          <article key={n.id}
            className={`rounded-xl border bg-white p-4 shadow-sm ${n.is_important ? 'border-red-200' : 'border-gray-100'}`}>
            <div className="flex items-start justify-between gap-3">
              <h2 className="flex flex-wrap items-center gap-2 font-semibold text-gray-800">
                {n.title}
                {n.is_pinned && (
                  <span className="flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-700">
                    <Pin className="h-3 w-3" /> পিন করা
                  </span>
                )}
                {n.is_important && (
                  <span className="flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-700">
                    <AlertCircle className="h-3 w-3" /> গুরুত্বপূর্ণ
                  </span>
                )}
              </h2>
              <div className="flex shrink-0 items-center gap-2">
                <span className="text-xs text-gray-500">{n.notice_date}</span>
                {isAdmin && (
                  <button onClick={() => remove(n.id)} title="মুছুন"
                    className="rounded-lg border border-gray-200 p-1 text-red-500 hover:bg-red-50">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
            <p className="mt-2 whitespace-pre-wrap text-sm text-gray-700">{n.body}</p>
          </article>
        ))}
        {!data.dataUnavailable && data.notices.length === 0 && (
          <div className="rounded-xl border border-gray-100 bg-white p-6 text-center text-gray-500">
            এখনো কোনো নোটিস নেই।
          </div>
        )}
      </div>
    </div>
  );
};

export default NoticeBoard;
