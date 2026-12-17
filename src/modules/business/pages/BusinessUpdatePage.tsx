// প্রকল্প সম্পাদনা — investment_projects update (super_admin/admin/cashier)।
import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PageShell, Loading, DataGate, EmptyState, inputCls, labelCls } from '../../../components/BasicPage';
import { businessService } from '../services/businessService';
import { BUSINESS_STATUS_LABELS, BUSINESS_TYPE_LABELS } from '../types/business.types';

const BusinessUpdatePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [loaded, setLoaded] = useState<'loading' | 'ready' | 'notfound' | 'unavailable'>('loading');
  const [loadError, setLoadError] = useState<string | undefined>(undefined);
  const [form, setForm] = useState({
    name: '', type: 'business', status: 'planning',
    start_date: '', end_date: '', budget: '', spent: '0', description: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  useEffect(() => {
    if (!id) return;
    businessService.getById(id).then((r) => {
      if (r.dataUnavailable) { setLoadError(r.errorMessage); setLoaded('unavailable'); return; }
      if (!r.row) { setLoaded('notfound'); return; }
      setForm({
        name: r.row.name, type: r.row.type, status: r.row.status,
        start_date: r.row.start_date?.slice(0, 10) ?? '',
        end_date: r.row.end_date?.slice(0, 10) ?? '',
        budget: String(r.row.budget), spent: String(r.row.spent),
        description: r.row.description ?? '',
      });
      setLoaded('ready');
    });
  }, [id]);

  const submit = async () => {
    if (!id) return;
    const budget = Number(form.budget);
    const spent = Number(form.spent || 0);
    if (!form.name.trim()) return setError('প্রকল্পের নাম লিখুন।');
    if (!form.start_date) return setError('শুরুর তারিখ দিন।');
    if (form.end_date && form.end_date < form.start_date) return setError('শেষের তারিখ শুরুর তারিখের আগে হতে পারে না।');
    if (!Number.isFinite(budget) || budget < 0) return setError('বাজেট সঠিক সংখ্যায় লিখুন (০ বা বেশি)।');
    if (!Number.isFinite(spent) || spent < 0) return setError('খরচ সঠিক সংখ্যায় লিখুন (০ বা বেশি)।');
    setSaving(true); setError(null);
    const res = await businessService.update(id, {
      name: form.name.trim(), description: form.description.trim() || null,
      type: form.type, status: form.status, start_date: form.start_date,
      end_date: form.end_date || null, budget, spent,
    });
    setSaving(false);
    if (!res.ok) return setError(`সেভ করা যায়নি: ${res.errorMessage ?? 'অজানা সমস্যা'} (admin/cashier ছাড়া সেভ করা যায় না)`);
    navigate(`/business/${id}`);
  };

  if (loaded === 'loading') return <Loading />;
  if (loaded === 'unavailable') {
    return (
      <PageShell title="প্রকল্প সম্পাদনা">
        <DataGate unavailable errorMessage={loadError}><span /></DataGate>
      </PageShell>
    );
  }
  if (loaded === 'notfound') {
    return (
      <PageShell title="প্রকল্প সম্পাদনা">
        <EmptyState message="এই প্রকল্পটি পাওয়া যায়নি।" />
        <Link to="/business" className="text-sm font-medium text-emerald-700 hover:underline">← সব প্রকল্পে ফিরুন</Link>
      </PageShell>
    );
  }

  return (
    <PageShell title="প্রকল্প সম্পাদনা" subtitle={form.name}>
      <div className="max-w-2xl space-y-4 rounded-xl border border-gray-100 bg-white p-4 shadow-sm md:p-6">
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div>
          <label className={labelCls}>প্রকল্পের নাম *</label>
          <input className={inputCls} value={form.name} onChange={set('name')} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>ধরন</label>
            <select className={inputCls} value={form.type} onChange={set('type')}>
              {Object.entries(BUSINESS_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>অবস্থা</label>
            <select className={inputCls} value={form.status} onChange={set('status')}>
              {Object.entries(BUSINESS_STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>শুরুর তারিখ *</label>
            <input type="date" className={inputCls} value={form.start_date} onChange={set('start_date')} />
          </div>
          <div>
            <label className={labelCls}>শেষের তারিখ (ঐচ্ছিক)</label>
            <input type="date" className={inputCls} value={form.end_date} onChange={set('end_date')} />
          </div>
          <div>
            <label className={labelCls}>বাজেট (৳)</label>
            <input type="number" min="0" inputMode="numeric" className={inputCls} value={form.budget} onChange={set('budget')} />
          </div>
          <div>
            <label className={labelCls}>এখন পর্যন্ত খরচ (৳)</label>
            <input type="number" min="0" inputMode="numeric" className={inputCls} value={form.spent} onChange={set('spent')} />
          </div>
        </div>
        <div>
          <label className={labelCls}>বিবরণ</label>
          <textarea className={inputCls} rows={3} value={form.description} onChange={set('description')} />
        </div>
        <div className="flex flex-wrap gap-3">
          <button onClick={submit} disabled={saving} className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">
            {saving ? 'সেভ হচ্ছে…' : 'পরিবর্তন সেভ করুন'}
          </button>
          <Link to={`/business/${id}`} className="rounded-lg border border-gray-300 px-5 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">বাতিল</Link>
        </div>
      </div>
    </PageShell>
  );
};

export default BusinessUpdatePage;
