// ডকুমেন্ট ভল্ট — সদস্যের NID / বিনিয়োগের কাগজপত্রের প্রাইভেট ক্লাউড লিংক।
// ফাইল এখানে আপলোড হয় না; প্রাইভেট Drive ফোল্ডারের লিংক সংরক্ষণ হয়
// (anyone-with-link শেয়ারিং নয় — owner decision 2026-12-13)।
// Data: public.member_documents (supabase/documents.sql run করা লাগবে)।
import React, { useCallback, useEffect, useState } from 'react';
import { FolderLock, Plus, Trash2, ExternalLink } from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthProvider';
import {
  fetchDocuments, createDocument, deleteDocument, fetchMemberOptions,
  type ListData, type DocumentRow, type MemberOption,
} from '../../../services/remainingService';
import FinanceDataBanner from '../../../components/FinanceDataBanner';

const DOC_TYPES = ['NID', 'ছবি', 'বিনিয়োগের কাগজ', 'ব্যাংক কাগজ', 'অন্যান্য'];
const inputCls = 'w-full rounded-lg border border-gray-300 px-3 py-2';

const DocumentVault: React.FC = () => {
  const { userData } = useAuth();
  const canEdit = ['admin', 'super_admin', 'president', 'manager'].includes(userData?.role ?? '');
  const [data, setData] = useState<ListData<DocumentRow> | null>(null);
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({ member_id: '', doc_type: 'NID', title: '', file_url: '', note: '' });

  const load = useCallback(() => {
    fetchDocuments().then(setData);
    fetchMemberOptions().then((m) => setMembers(m.rows));
  }, []);
  useEffect(load, [load]);

  const submit = async () => {
    if (!form.title.trim() || !form.file_url.trim()) {
      setFormError('শিরোনাম ও প্রাইভেট লিংক দুটোই দিন।');
      return;
    }
    if (!/^https:\/\//i.test(form.file_url.trim())) {
      setFormError('লিংক https:// দিয়ে শুরু হতে হবে।');
      return;
    }
    const member = members.find((m) => m.id === form.member_id);
    setSaving(true); setFormError(null);
    const res = await createDocument({
      member_id: form.member_id || null,
      member_name: member ? `${member.name}${member.member_number ? ` (${member.member_number})` : ''}` : null,
      doc_type: form.doc_type,
      title: form.title.trim(),
      file_url: form.file_url.trim(),
      note: form.note.trim() || null,
    });
    setSaving(false);
    if (!res.ok) { setFormError(res.errorMessage ?? 'সেভ করা যায়নি।'); return; }
    setForm({ member_id: '', doc_type: 'NID', title: '', file_url: '', note: '' });
    setShowForm(false);
    load();
  };

  const remove = async (id: string) => {
    if (!window.confirm('এই ডকুমেন্টের লিংকটি মুছে ফেলবেন? (আসল ফাইল Drive-এই থাকবে)')) return;
    const res = await deleteDocument(id);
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
            <FolderLock className="h-6 w-6 text-emerald-600" /> Document Vault
          </h1>
          <p className="mt-1 text-gray-500">
            NID ও কাগজপত্রের প্রাইভেট লিংক · মোট {data.rows.length}টি · anyone-with-link শেয়ার করবেন না
          </p>
        </div>
        {canEdit && (
          <button onClick={() => setShowForm((s) => !s)}
            className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700">
            <Plus className="h-4 w-4" /> নতুন ডকুমেন্ট
          </button>
        )}
      </div>

      {data.dataUnavailable && <FinanceDataBanner errorMessage={data.errorMessage} />}

      {canEdit && showForm && (
        <div className="space-y-3 rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
          <div className="grid gap-3 md:grid-cols-2">
            <select value={form.member_id} onChange={(e) => setForm({ ...form, member_id: e.target.value })} className={inputCls}>
              <option value="">সদস্য বেছে নিন (ঐচ্ছিক)</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>{m.name}{m.member_number ? ` (${m.member_number})` : ''}</option>
              ))}
            </select>
            <select value={form.doc_type} onChange={(e) => setForm({ ...form, doc_type: e.target.value })} className={inputCls}>
              {DOC_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="শিরোনাম (যেমন: রহিমের NID)" className={inputCls} />
          <input value={form.file_url} onChange={(e) => setForm({ ...form, file_url: e.target.value })}
            placeholder="প্রাইভেট Drive লিংক (https://…)" className={inputCls} />
          <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })}
            placeholder="নোট (ঐচ্ছিক)" className={inputCls} />
          {formError && <p className="text-sm text-red-600">{formError}</p>}
          <button onClick={submit} disabled={saving}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">
            {saving ? 'সেভ হচ্ছে…' : 'সংরক্ষণ করুন'}
          </button>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-gray-100 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-gray-50 text-gray-500">
            <tr>
              <th className="px-4 py-3">সদস্য</th><th className="px-4 py-3">ধরন</th>
              <th className="px-4 py-3">শিরোনাম</th><th className="px-4 py-3">লিংক</th>
              <th className="px-4 py-3">তারিখ</th>{canEdit && <th className="px-4 py-3" />}
            </tr>
          </thead>
          <tbody>
            {data.rows.map((d) => (
              <tr key={d.id} className="border-t border-gray-50">
                <td className="px-4 py-3">{d.member_name ?? '—'}</td>
                <td className="px-4 py-3">{d.doc_type}</td>
                <td className="px-4 py-3 font-medium text-gray-800">{d.title}</td>
                <td className="px-4 py-3">
                  <a href={d.file_url} target="_blank" rel="noreferrer"
                    className="inline-flex items-center gap-1 text-emerald-700 hover:underline">
                    খুলুন <ExternalLink className="h-3 w-3" />
                  </a>
                </td>
                <td className="px-4 py-3">{d.created_at?.slice(0, 10)}</td>
                {canEdit && (
                  <td className="px-4 py-3">
                    <button onClick={() => remove(d.id)} className="text-red-500 hover:text-red-700" aria-label="মুছুন">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                )}
              </tr>
            ))}
            {data.rows.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-6 text-center text-gray-400">কোনো ডকুমেন্ট নেই</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default DocumentVault;
