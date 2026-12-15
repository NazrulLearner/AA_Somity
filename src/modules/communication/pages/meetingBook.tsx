// মিটিং খাতা — সভার তারিখ, আলোচ্য বিষয়, সিদ্ধান্ত ও উপস্থিতি।
// Data: public.meetings (supabase/meetings.sql run করা লাগবে)।
import React, { useCallback, useEffect, useState } from 'react';
import { NotebookPen, Plus, Trash2, Users } from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthProvider';
import {
  fetchMeetings, createMeeting, deleteMeeting,
  type ListData, type MeetingRow,
} from '../../../services/remainingService';
import FinanceDataBanner from '../../../components/FinanceDataBanner';

const today = () => new Date().toISOString().slice(0, 10);
const inputCls = 'w-full rounded-lg border border-gray-300 px-3 py-2';

const MeetingBook: React.FC = () => {
  const { userData } = useAuth();
  const canEdit = ['admin', 'super_admin', 'president', 'manager'].includes(userData?.role ?? '');
  const [data, setData] = useState<ListData<MeetingRow> | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({
    meeting_date: today(), title: '', agenda: '', decisions: '', attendees: '',
  });

  const load = useCallback(() => { fetchMeetings().then(setData); }, []);
  useEffect(load, [load]);

  const submit = async () => {
    if (!form.title.trim()) { setFormError('সভার শিরোনাম লিখুন।'); return; }
    setSaving(true); setFormError(null);
    const res = await createMeeting({
      meeting_date: form.meeting_date,
      title: form.title.trim(),
      agenda: form.agenda.trim() || null,
      decisions: form.decisions.trim() || null,
      attendees: form.attendees.trim() || null,
    });
    setSaving(false);
    if (!res.ok) { setFormError(res.errorMessage ?? 'সেভ করা যায়নি।'); return; }
    setForm({ meeting_date: today(), title: '', agenda: '', decisions: '', attendees: '' });
    setShowForm(false);
    load();
  };

  const remove = async (id: string) => {
    if (!window.confirm('এই সভার রেকর্ডটি মুছে ফেলবেন?')) return;
    const res = await deleteMeeting(id);
    if (res.ok) load(); else window.alert(res.errorMessage ?? 'মোছা যায়নি।');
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
            <NotebookPen className="h-6 w-6 text-emerald-600" /> মিটিং খাতা
          </h1>
          <p className="mt-1 text-gray-500">সভা ও সিদ্ধান্তের রেকর্ড · মোট {data.rows.length}টি সভা</p>
        </div>
        {canEdit && (
          <button onClick={() => setShowForm((s) => !s)}
            className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700">
            <Plus className="h-4 w-4" /> নতুন সভা
          </button>
        )}
      </div>

      {data.dataUnavailable && <FinanceDataBanner errorMessage={data.errorMessage} />}

      {canEdit && showForm && (
        <div className="space-y-3 rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
          <div className="grid gap-3 md:grid-cols-[180px_1fr]">
            <input type="date" value={form.meeting_date}
              onChange={(e) => setForm({ ...form, meeting_date: e.target.value })} className={inputCls} />
            <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="সভার শিরোনাম (যেমন: ডিসেম্বর মাসিক সভা)" className={inputCls} />
          </div>
          <textarea value={form.agenda} onChange={(e) => setForm({ ...form, agenda: e.target.value })}
            placeholder="আলোচ্য বিষয়…" rows={3} className={inputCls} />
          <textarea value={form.decisions} onChange={(e) => setForm({ ...form, decisions: e.target.value })}
            placeholder="গৃহীত সিদ্ধান্ত…" rows={3} className={inputCls} />
          <input value={form.attendees} onChange={(e) => setForm({ ...form, attendees: e.target.value })}
            placeholder="উপস্থিত সদস্যদের নাম (কমা দিয়ে)" className={inputCls} />
          {formError && <p className="text-sm text-red-600">{formError}</p>}
          <button onClick={submit} disabled={saving}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">
            {saving ? 'সেভ হচ্ছে…' : 'সভা সংরক্ষণ করুন'}
          </button>
        </div>
      )}

      <div className="space-y-3">
        {data.rows.map((m) => (
          <article key={m.id} className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <h2 className="font-semibold text-gray-800">
                {m.title}
                <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">{m.meeting_date}</span>
              </h2>
              {canEdit && (
                <button onClick={() => remove(m.id)} className="text-red-500 hover:text-red-700" aria-label="মুছুন">
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
            {m.agenda && <p className="mt-2 text-sm text-gray-600"><strong>আলোচ্য:</strong> {m.agenda}</p>}
            {m.decisions && <p className="mt-1 text-sm text-gray-600"><strong>সিদ্ধান্ত:</strong> {m.decisions}</p>}
            {m.attendees && (
              <p className="mt-2 flex items-center gap-1 text-sm text-gray-500">
                <Users className="h-4 w-4" /> {m.attendees}
              </p>
            )}
          </article>
        ))}
        {data.rows.length === 0 && (
          <p className="rounded-xl border border-gray-100 bg-white p-6 text-center text-gray-400">কোনো সভার রেকর্ড নেই</p>
        )}
      </div>
    </div>
  );
};

export default MeetingBook;
