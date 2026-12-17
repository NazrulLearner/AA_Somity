// src/components/BasicPage.tsx
// Placeholder পেজগুলোর basic সংস্করণের shared Bangla, mobile-first UI টুকরো।
import React from 'react';
import { Link } from 'react-router-dom';
import { Search, Download, Inbox } from 'lucide-react';
import FinanceDataBanner from './FinanceDataBanner';

export const PageShell: React.FC<{
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, subtitle, actions, children }) => (
  <div className="space-y-5 p-4 md:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold text-gray-800 md:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-gray-500">{subtitle}</p>}
      </div>
      {actions}
    </div>
    {children}
  </div>
);

export const Loading: React.FC = () => (
  <div className="flex h-64 items-center justify-center">
    <div className="h-10 w-10 animate-spin rounded-full border-b-2 border-emerald-600" />
  </div>
);

export const StatCard: React.FC<{ title: string; value: string; sub?: string }> = ({
  title, value, sub,
}) => (
  <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
    <p className="text-xs uppercase tracking-wide text-gray-500">{title}</p>
    <p className="mt-1 text-xl font-bold text-gray-800 md:text-2xl">{value}</p>
    {sub && <p className="mt-1 text-xs text-gray-500">{sub}</p>}
  </div>
);

export const StatGrid: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{children}</div>
);

export const SearchBox: React.FC<{
  value: string; onChange: (v: string) => void; placeholder?: string;
}> = ({ value, onChange, placeholder = 'খুঁজুন…' }) => (
  <div className="relative w-full max-w-md">
    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-3 outline-none focus:ring-2 focus:ring-emerald-500"
    />
  </div>
);

export const CsvButton: React.FC<{ onClick: () => void; label?: string }> = ({
  onClick, label = 'CSV ডাউনলোড',
}) => (
  <button
    onClick={onClick}
    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
  >
    <Download className="h-4 w-4" /> {label}
  </button>
);

export const EmptyState: React.FC<{ message: string }> = ({ message }) => (
  <div className="flex flex-col items-center justify-center rounded-xl border border-gray-100 bg-white px-4 py-12 text-center text-gray-400">
    <Inbox className="mb-3 h-10 w-10 opacity-40" />
    <p className="text-sm text-gray-500">{message}</p>
  </div>
);

/** dataUnavailable হলে সৎ banner, নাহলে children। */
export const DataGate: React.FC<{
  unavailable?: boolean; errorMessage?: string; children: React.ReactNode;
}> = ({ unavailable, errorMessage, children }) =>
  unavailable ? <FinanceDataBanner errorMessage={errorMessage} /> : <>{children}</>;

/** Mobile-first তালিকা: প্রতিটি row একটি card, ডানদিকে অঙ্ক/মান। */
export interface ListRow {
  key: string;
  title: string;
  sub?: string;
  right?: string;
  rightSub?: string;
  to?: string;
  badge?: string;
}
export const CardList: React.FC<{ rows: ListRow[]; emptyMessage: string }> = ({
  rows, emptyMessage,
}) => {
  if (rows.length === 0) return <EmptyState message={emptyMessage} />;
  return (
    <div className="divide-y divide-gray-100 rounded-xl border border-gray-100 bg-white shadow-sm">
      {rows.map((r) => {
        const inner = (
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-gray-800">
                {r.title}
                {r.badge && (
                  <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                    {r.badge}
                  </span>
                )}
              </p>
              {r.sub && <p className="mt-0.5 truncate text-xs text-gray-500">{r.sub}</p>}
            </div>
            {(r.right || r.rightSub) && (
              <div className="shrink-0 text-right">
                {r.right && <p className="text-sm font-semibold text-gray-800">{r.right}</p>}
                {r.rightSub && <p className="text-xs text-gray-400">{r.rightSub}</p>}
              </div>
            )}
          </div>
        );
        return r.to ? (
          <Link key={r.key} to={r.to} className="block hover:bg-gray-50">{inner}</Link>
        ) : (
          <div key={r.key}>{inner}</div>
        );
      })}
    </div>
  );
};

export const LinkCard: React.FC<{ to: string; title: string; hint?: string }> = ({
  to, title, hint,
}) => (
  <Link
    to={to}
    className="block rounded-xl border border-gray-100 bg-white p-4 shadow-sm transition hover:shadow-md"
  >
    <p className="font-semibold text-gray-800">{title}</p>
    {hint && <p className="mt-1 text-sm text-gray-500">{hint}</p>}
  </Link>
);

export const inputCls =
  'w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:ring-2 focus:ring-emerald-500';
export const labelCls = 'mb-1 block text-sm font-medium text-gray-700';
