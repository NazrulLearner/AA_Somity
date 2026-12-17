// প্রকল্পের বিস্তারিত — investment_projects + যুক্ত investments।
import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Pencil } from 'lucide-react';
import {
  PageShell, Loading, StatCard, StatGrid, CardList, DataGate, EmptyState,
} from '../../../components/BasicPage';
import { fmtBDT } from '../../../services/financeInsightsService';
import { fetchInvestments, fmtDate, type InvestmentRow } from '../../../services/basicPagesService';
import { businessService } from '../services/businessService';
import {
  BUSINESS_STATUS_LABELS, BUSINESS_TYPE_LABELS, type BusinessProjectRow,
} from '../types/business.types';

const BusinessDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [state, setState] = useState<
    { row: BusinessProjectRow | null; dataUnavailable: boolean; errorMessage?: string } | null
  >(null);
  const [investments, setInvestments] = useState<InvestmentRow[]>([]);

  useEffect(() => {
    if (!id) return;
    businessService.getById(id).then(setState);
    fetchInvestments().then((r) => setInvestments(r.rows.filter((i) => i.project_id === id)));
  }, [id]);

  if (!state) return <Loading />;
  if (state.dataUnavailable) {
    return (
      <PageShell title="প্রকল্পের বিস্তারিত">
        <DataGate unavailable errorMessage={state.errorMessage}><span /></DataGate>
      </PageShell>
    );
  }
  const p = state.row;
  if (!p) {
    return (
      <PageShell title="প্রকল্পের বিস্তারিত">
        <EmptyState message="এই প্রকল্পটি পাওয়া যায়নি। হয়তো মুছে ফেলা হয়েছে বা লিংকটি ভুল।" />
        <Link to="/business" className="text-sm font-medium text-emerald-700 hover:underline">← সব প্রকল্পে ফিরুন</Link>
      </PageShell>
    );
  }
  const remaining = p.budget - p.spent;
  const pct = p.budget > 0 ? Math.min(100, Math.round((p.spent / p.budget) * 100)) : 0;

  return (
    <PageShell
      title={p.name}
      subtitle={`${BUSINESS_TYPE_LABELS[p.type] ?? p.type} · ${BUSINESS_STATUS_LABELS[p.status] ?? p.status}`}
      actions={
        <Link to={`/business/update/${p.id}`} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700">
          <Pencil className="h-4 w-4" /> সম্পাদনা
        </Link>
      }
    >
      <StatGrid>
        <StatCard title="বাজেট" value={fmtBDT(p.budget)} />
        <StatCard title="খরচ" value={fmtBDT(p.spent)} sub={`বাজেটের ${pct}%`} />
        <StatCard title="বাকি" value={fmtBDT(remaining)} sub={remaining < 0 ? 'বাজেট ছাড়িয়ে গেছে' : undefined} />
        <StatCard title="যুক্ত বিনিয়োগ" value={String(investments.length)} sub={fmtBDT(investments.reduce((s, i) => s + i.current_funded, 0)) + ' জমা'} />
      </StatGrid>
      <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm md:p-6">
        <div className="h-3 overflow-hidden rounded-full bg-gray-100">
          <div className={`h-full ${remaining < 0 ? 'bg-red-500' : 'bg-emerald-500'}`} style={{ width: `${pct}%` }} />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
          <div><dt className="text-gray-500">শুরু</dt><dd className="font-medium text-gray-800">{fmtDate(p.start_date)}</dd></div>
          <div><dt className="text-gray-500">শেষ</dt><dd className="font-medium text-gray-800">{fmtDate(p.end_date)}</dd></div>
          <div><dt className="text-gray-500">তৈরি</dt><dd className="font-medium text-gray-800">{fmtDate(p.created_at)}</dd></div>
          <div><dt className="text-gray-500">সর্বশেষ হালনাগাদ</dt><dd className="font-medium text-gray-800">{fmtDate(p.updated_at)}</dd></div>
        </dl>
        {p.description && <p className="mt-4 whitespace-pre-wrap text-sm text-gray-700">{p.description}</p>}
      </div>
      <h2 className="text-base font-semibold text-gray-800">এই প্রকল্পের বিনিয়োগ</h2>
      <CardList
        emptyMessage="এই প্রকল্পের সঙ্গে এখনো কোনো বিনিয়োগ যুক্ত নেই।"
        rows={investments.map((i) => ({
          key: i.id,
          title: i.name,
          sub: `${i.type} · শুরু ${fmtDate(i.start_date)}${i.maturity_date ? ` · মেয়াদ ${fmtDate(i.maturity_date)}` : ''}`,
          right: fmtBDT(i.current_funded),
          rightSub: `লক্ষ্য ${fmtBDT(i.total_amount)}`,
          badge: i.status,
        }))}
      />
      <Link to="/business" className="text-sm font-medium text-emerald-700 hover:underline">← সব প্রকল্পে ফিরুন</Link>
    </PageShell>
  );
};

export default BusinessDetailPage;
