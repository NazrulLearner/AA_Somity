// src/modules/business/components/BusinessCard.tsx
// একটি ব্যবসা/প্রকল্পের কার্ড — ক্লিকে বিস্তারিত পেজ (/business/:id)।
import { Link } from 'react-router-dom';
import { fmtBDT } from '../../../services/financeInsightsService';
import {
  BUSINESS_STATUS_LABELS,
  BUSINESS_TYPE_LABELS,
  type BusinessProjectRow,
} from '../types/business.types';

export default function BusinessCard({ business }: { business: BusinessProjectRow }) {
  const remaining = business.budget - business.spent;
  const pct = business.budget > 0
    ? Math.min(100, Math.round((business.spent / business.budget) * 100))
    : 0;
  return (
    <Link
      to={`/business/${business.id}`}
      className="block rounded-xl border border-gray-100 bg-white p-4 shadow-sm transition hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 truncate font-semibold text-gray-800">{business.name}</p>
        <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
          {BUSINESS_STATUS_LABELS[business.status] ?? business.status}
        </span>
      </div>
      <p className="mt-1 text-xs text-gray-500">
        ধরন: {BUSINESS_TYPE_LABELS[business.type] ?? business.type}
      </p>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-gray-100">
        <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-gray-500">
        <span>বাজেট: <b className="text-gray-700">{fmtBDT(business.budget)}</b></span>
        <span>খরচ: <b className="text-gray-700">{fmtBDT(business.spent)}</b> ({pct}%)</span>
        <span>বাকি: <b className={remaining < 0 ? 'text-red-600' : 'text-gray-700'}>{fmtBDT(remaining)}</b></span>
      </div>
    </Link>
  );
}
