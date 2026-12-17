// ব্যবসা/প্রকল্প তালিকা — আসল ডেটা investment_projects table থেকে।
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import {
  PageShell, Loading, StatCard, StatGrid, SearchBox, CsvButton, DataGate, EmptyState, inputCls,
} from '../../../components/BasicPage';
import { fmtBDT } from '../../../services/financeInsightsService';
import { downloadCsv, fmtDate, type ListData } from '../../../services/basicPagesService';
import { businessService } from '../services/businessService';
import BusinessCard from '../components/BusinessCard';
import {
  BUSINESS_STATUS_LABELS, BUSINESS_TYPE_LABELS, type BusinessProjectRow,
} from '../types/business.types';

const BusinessListPage: React.FC = () => {
  const [data, setData] = useState<ListData<BusinessProjectRow> | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');

  useEffect(() => { businessService.getAll().then(setData); }, []);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.rows ?? []).filter((r) =>
      (status === 'all' || r.status === status) &&
      (!q || r.name.toLowerCase().includes(q) ||
        (BUSINESS_TYPE_LABELS[r.type] ?? r.type).includes(q)));
  }, [data, search, status]);

  if (!data) return <Loading />;
  const totalBudget = data.rows.reduce((s, r) => s + r.budget, 0);
  const totalSpent = data.rows.reduce((s, r) => s + r.spent, 0);

  return (
    <PageShell
      title="ব্যবসা ও প্রকল্প"
      subtitle="সমিতির বিনিয়োগ প্রকল্পসমূহ"
      actions={
        <Link to="/business/create" className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700">
          <Plus className="h-4 w-4" /> নতুন প্রকল্প
        </Link>
      }
    >
      <DataGate unavailable={data.dataUnavailable} errorMessage={data.errorMessage}>
        <StatGrid>
          <StatCard title="মোট প্রকল্প" value={String(data.rows.length)} sub={`চলমান ${data.rows.filter((r) => r.status === 'active').length}টি`} />
          <StatCard title="মোট বাজেট" value={fmtBDT(totalBudget)} />
          <StatCard title="মোট খরচ" value={fmtBDT(totalSpent)} />
          <StatCard title="বাকি" value={fmtBDT(totalBudget - totalSpent)} />
        </StatGrid>
        <div className="flex flex-wrap items-center gap-3">
          <SearchBox value={search} onChange={setSearch} placeholder="প্রকল্পের নাম খুঁজুন…" />
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${inputCls} w-auto`}>
            <option value="all">সব অবস্থা</option>
            {Object.entries(BUSINESS_STATUS_LABELS).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
          <CsvButton onClick={() => downloadCsv(
            'business-projects.csv',
            ['নাম', 'ধরন', 'অবস্থা', 'শুরু', 'শেষ', 'বাজেট', 'খরচ', 'বাকি'],
            rows.map((r) => [r.name, BUSINESS_TYPE_LABELS[r.type] ?? r.type,
              BUSINESS_STATUS_LABELS[r.status] ?? r.status, fmtDate(r.start_date),
              fmtDate(r.end_date), r.budget, r.spent, r.budget - r.spent]),
          )} />
        </div>
        {rows.length === 0 ? (
          <EmptyState message={data.rows.length === 0
            ? 'এখনো কোনো প্রকল্প যোগ করা হয়নি। “নতুন প্রকল্প” বোতামে প্রথমটি যোগ করুন।'
            : 'খোঁজ/ফিল্টারে কোনো প্রকল্প মেলেনি।'} />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {rows.map((r) => <BusinessCard key={r.id} business={r} />)}
          </div>
        )}
      </DataGate>
    </PageShell>
  );
};

export default BusinessListPage;
