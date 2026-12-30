// src/modules/contributions/pages/ContributionHistory.tsx
// ফি জমার ইতিহাস v2 — আসল contributions row পড়ে (member/collector/bank
// joinসহ)। আগের পেজ পুরোনো camelCase FeeTransaction shape আশা করত
// (memberName/receiptId/payType...), কিন্তু DB row snake_case, তাই
// filter-এ t.memberName.toLowerCase() crash করে পেজ খুলত না।
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, CalendarDays, ChevronDown, ChevronUp, Download, HandCoins, History,
  Landmark, Loader2, Plus, ReceiptText, Search, UserRound, Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  CONTRIBUTION_V2_SQL_BANNER_BN,
  DESTINATION_LABELS,
  PAYMENT_METHOD_LABELS,
  getContributionHistory,
  type ContributionHistoryRow,
  type DestinationType,
  type PaymentMethod,
} from '../services/contributionEntryService';

const BN_MONTHS = [
  'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
  'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
];
const fmtBDT = (n: number) => `৳${Math.round(n || 0).toLocaleString('en-US')}`;
const monthLabelBn = (ym: string | null): string => {
  if (!ym) return '—';
  const [y, m] = ym.split('-').map(Number);
  return m >= 1 && m <= 12 ? `${BN_MONTHS[m - 1]} ${y}` : ym;
};
const dateLabel = (iso: string | null): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('bn-BD');
};
const statusLabel = (s: string): string =>
  ({ completed: 'সম্পন্ন', pending: 'অপেক্ষমাণ', cancelled: 'বাতিল', reversed: 'ফেরত' } as Record<string, string>)[s] ?? s;

// এক entry (batch) = এক record: 3 মাসের জমা একসঙ্গে দেখাবে,
// আলাদা আলাদা নয়। batch_id না থাকলে (legacy) প্রতিটা row আলাদা।
interface EntryGroup {
  key: string;
  rows: ContributionHistoryRow[]; // feeMonth অনুযায়ী সাজানো
  head: ContributionHistoryRow;
  months: string[];
  total: number;
  periodLabel: string;
}
const groupRows = (rows: ContributionHistoryRow[]): EntryGroup[] => {
  const map = new Map<string, ContributionHistoryRow[]>();
  const order: string[] = [];
  rows.forEach((r) => {
    const key = r.batchId ?? r.id;
    if (!map.has(key)) { map.set(key, []); order.push(key); }
    map.get(key)!.push(r);
  });
  return order.map((key) => {
    const sorted = [...map.get(key)!].sort((a, b) => (a.feeMonth ?? '').localeCompare(b.feeMonth ?? ''));
    const months = sorted.map((r) => r.feeMonth).filter(Boolean) as string[];
    return {
      key,
      rows: sorted,
      head: sorted[0],
      months,
      total: sorted.reduce((sum, r) => sum + r.amount, 0),
      periodLabel: months.length > 1
        ? `${monthLabelBn(months[0])} – ${monthLabelBn(months[months.length - 1])} · ${months.length} মাস`
        : monthLabelBn(months[0] ?? null),
    };
  });
};

const selectCls =
  'w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200';

function downloadCsv(groups: EntryGroup[]) {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = [
    'তারিখ', 'রসিদ নং', 'সদস্য', 'সদস্য নং', 'মাস', 'টাকা', 'কালেক্টর',
    'কালেক্টর নং', 'Payment method', 'জমার জায়গা', 'ব্যাংক', 'রেফারেন্স', 'অবস্থা', 'নোট',
  ];
  const lines = groups.map((g) => { const r = g.head; return [
    r.date ?? '', r.receiptNumber ?? '', r.memberName, r.memberNumber,
    g.periodLabel, g.total, r.collectorName ?? '',
    r.collectorMemberNumber ?? '',
    r.paymentMethod ? PAYMENT_METHOD_LABELS[r.paymentMethod] : '',
    r.destinationType ? DESTINATION_LABELS[r.destinationType] : '',
    r.destinationBankLabel ?? '', r.paymentReference ?? '',
    statusLabel(r.status), r.notes ?? '',
  ].map(esc).join(','); });
  const blob = new Blob(['\ufeff' + [header.map(esc).join(','), ...lines].join('\n')],
    { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `contribution-history-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

const ContributionHistory: React.FC = () => {
  const [rows, setRows] = useState<ContributionHistoryRow[]>([]);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [collectorFilter, setCollectorFilter] = useState('');
  const [methodFilter, setMethodFilter] = useState<'' | PaymentMethod>('');
  const [destinationFilter, setDestinationFilter] = useState<'' | DestinationType>('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggleExpand = (key: string) => setExpanded((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await getContributionHistory(500);
        if (!alive) return;
        setRows(res.rows);
        setMigrationMissing(res.migrationMissing);
      } catch (err: any) {
        console.error('contribution history load failed:', err);
        if (alive) {
          setError(err?.message || 'ইতিহাস লোড করতে ব্যর্থ হয়েছে।');
          toast.error('লেনদেন ইতিহাস লোড করতে ব্যর্থ');
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  const monthOptions = useMemo(
    () => [...new Set(rows.map((r) => r.feeMonth).filter(Boolean) as string[])].sort().reverse(),
    [rows],
  );
  const collectorOptions = useMemo(() => {
    const map = new Map<string, string>();
    rows.forEach((r) => {
      if (r.collectorName) {
        map.set(r.collectorMemberNumber ?? r.collectorName,
          `${r.collectorName}${r.collectorMemberNumber ? ` (নং ${r.collectorMemberNumber})` : ''}`);
      }
    });
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [rows]);

  // Filter group-স্তরে: মাস filter ওই মাস থাকা পুরো entry-টাই দেখাবে
  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return groupRows(rows).filter((g) => {
      if (monthFilter && !g.months.includes(monthFilter)) return false;
      if (collectorFilter && !g.rows.some((r) => (r.collectorMemberNumber ?? r.collectorName) === collectorFilter)) return false;
      if (methodFilter && !g.rows.some((r) => r.paymentMethod === methodFilter)) return false;
      if (destinationFilter && !g.rows.some((r) => r.destinationType === destinationFilter)) return false;
      if (!q) return true;
      return g.rows.some((r) =>
        [r.memberName, r.memberNumber, r.receiptNumber ?? '', r.collectorName ?? '',
         r.paymentReference ?? '', r.destinationBankLabel ?? '', g.periodLabel]
          .some((v) => v.toLowerCase().includes(q)));
    });
  }, [rows, search, monthFilter, collectorFilter, methodFilter, destinationFilter]);

  const filteredRowCount = filteredGroups.reduce((s, g) => s + g.rows.length, 0);
  const total = filteredGroups
    .flatMap((g) => g.rows)
    .filter((r) => r.status === 'completed')
    .reduce((s, r) => s + r.amount, 0);
  const thisMonthKey = new Date().toISOString().slice(0, 7);
  const thisMonthTotal = rows
    .filter((r) => r.status === 'completed' && (r.date ?? '').slice(0, 7) === thisMonthKey)
    .reduce((s, r) => s + r.amount, 0);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-10 w-10 animate-spin text-emerald-600" />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 p-4 pb-10 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-700 via-emerald-600 to-teal-600 p-5 text-white shadow-sm">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <History className="h-7 w-7" /> ফি জমার ইতিহাস
          </h1>
          <p className="mt-1 text-sm text-emerald-50">সব মাসিক চাঁদা জমার রেকর্ড — কালেক্টর, payment method ও ব্যাংকসহ</p>
        </div>
        <Link to="/contributions/entry"
          className="flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-emerald-800 shadow-sm">
          <Plus className="h-4 w-4" /> নতুন জমা
        </Link>
      </div>

      {migrationMissing && (
        <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{CONTRIBUTION_V2_SQL_BANNER_BN} তার আগে পুরোনো রেকর্ডগুলো এখানে দেখা যাচ্ছে, কিন্তু collector/payment/bank তথ্য থাকবে না।</p>
        </div>
      )}
      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" /> {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="flex items-center gap-1 text-xs text-gray-500"><HandCoins className="h-3.5 w-3.5" /> দেখানো মোট জমা</p>
          <p className="mt-1 text-xl font-bold text-emerald-700">{fmtBDT(total)}</p>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="flex items-center gap-1 text-xs text-gray-500"><CalendarDays className="h-3.5 w-3.5" /> এই মাসে জমা</p>
          <p className="mt-1 text-xl font-bold text-gray-900">{fmtBDT(thisMonthTotal)}</p>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs text-gray-500">মাসের রেকর্ড</p>
          <p className="mt-1 text-xl font-bold text-gray-900">{filteredRowCount}</p>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs text-gray-500">জমার entry / রসিদ</p>
          <p className="mt-1 text-xl font-bold text-gray-900">{filteredGroups.length}</p>
        </div>
      </div>

      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="relative sm:col-span-2 lg:col-span-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="সদস্য, নম্বর, রসিদ, কালেক্টর বা রেফারেন্স…"
              className="w-full rounded-xl border border-gray-300 py-2.5 pl-10 pr-3 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200" />
          </div>
          <select value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)} className={selectCls} aria-label="মাস">
            <option value="">সব মাস</option>
            {monthOptions.map((m) => <option key={m} value={m}>{monthLabelBn(m)}</option>)}
          </select>
          <select value={collectorFilter} onChange={(e) => setCollectorFilter(e.target.value)} className={selectCls} aria-label="কালেক্টর">
            <option value="">সব কালেক্টর</option>
            {collectorOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select value={methodFilter} onChange={(e) => setMethodFilter(e.target.value as '' | PaymentMethod)} className={selectCls} aria-label="Payment method">
            <option value="">সব payment method</option>
            {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
              <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>
            ))}
          </select>
          <select value={destinationFilter} onChange={(e) => setDestinationFilter(e.target.value as '' | DestinationType)} className={selectCls} aria-label="জমার জায়গা">
            <option value="">সব জমার জায়গা</option>
            {(Object.keys(DESTINATION_LABELS) as DestinationType[]).map((d) => (
              <option key={d} value={d}>{DESTINATION_LABELS[d]}</option>
            ))}
          </select>
          <button type="button" disabled={filteredGroups.length === 0} onClick={() => downloadCsv(filteredGroups)}
            className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
            <Download className="h-4 w-4" /> CSV (Excel) ডাউনলোড
          </button>
        </div>
      </section>

      {filteredGroups.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center shadow-sm">
          <History className="mx-auto h-10 w-10 text-gray-300" />
          <p className="mt-2 font-medium text-gray-700">কোনো জমার রেকর্ড পাওয়া যায়নি</p>
          <p className="mt-1 text-sm text-gray-500">
            {rows.length ? 'ফিল্টার বদলে আবার দেখুন।' : 'প্রথম চাঁদা জমা দিলে তা এখানে দেখা যাবে।'}
          </p>
        </section>
      ) : (
        <>
          {/* Mobile cards — এক entry এক card */}
          <div className="space-y-3 md:hidden">
            {filteredGroups.map((g) => { const r = g.head; const open = expanded.has(g.key); return (
              <article key={g.key} className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-gray-900">{r.memberName}</p>
                    <p className="text-xs text-gray-500">নং {r.memberNumber || '—'} · {g.periodLabel}</p>
                  </div>
                  <p className="shrink-0 font-bold text-emerald-700">{fmtBDT(g.total)}</p>
                </div>
                <dl className="mt-3 space-y-1 text-sm text-gray-600">
                  <div className="flex gap-2"><CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" />{dateLabel(r.date)}{r.receiptNumber ? ` · রসিদ ${r.receiptNumber}` : ''}</div>
                  <div className="flex gap-2"><UserRound className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" />
                    কালেক্টর: {r.collectorName ?? '—'}{r.collectorMemberNumber ? ` (নং ${r.collectorMemberNumber})` : ''}</div>
                  <div className="flex gap-2"><Wallet className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" />
                    {r.paymentMethod ? PAYMENT_METHOD_LABELS[r.paymentMethod] : 'Payment method —'}
                    {r.destinationType ? ` · ${DESTINATION_LABELS[r.destinationType]}` : ''}</div>
                  {r.destinationBankLabel && (
                    <div className="flex gap-2"><Landmark className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" />{r.destinationBankLabel}</div>
                  )}
                  {r.paymentReference && <div className="text-xs text-gray-500">রেফারেন্স: {r.paymentReference}</div>}
                  {r.notes && <div className="text-xs text-gray-500">নোট: {r.notes}</div>}
                </dl>
                <div className="mt-3 flex items-center gap-2">
                  <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${
                    r.status === 'completed' ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-700'}`}>
                    {statusLabel(r.status)}
                  </span>
                  {g.rows.length > 1 && (
                    <button type="button" onClick={() => toggleExpand(g.key)} aria-expanded={open}
                      className="flex min-h-[44px] items-center gap-1 rounded-lg px-2 text-sm font-semibold text-emerald-700">
                      মাসভিত্তিক বিবরণ {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </button>
                  )}
                  <Link to={`/contributions/receipt/${encodeURIComponent(r.receiptNumber ?? r.batchId ?? r.id)}`}
                    className="flex min-h-[44px] items-center gap-1 rounded-lg px-2 text-sm font-semibold text-emerald-800">
                    <ReceiptText className="h-4 w-4" /> রসিদ
                  </Link>
                </div>
                {open && g.rows.length > 1 && (
                  <ul className="mt-2 divide-y divide-gray-100 rounded-xl bg-gray-50 px-3">
                    {g.rows.map((row) => (
                      <li key={row.id} className="flex items-center justify-between py-2 text-sm">
                        <span className="text-gray-700">{monthLabelBn(row.feeMonth)}</span>
                        <span className="font-semibold text-emerald-700">{fmtBDT(row.amount)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            ); })}
          </div>

          {/* Desktop table — এক entry এক সারি */}
          <section className="hidden overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm md:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-sm">
                <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-4 py-3">তারিখ / রসিদ</th>
                    <th className="px-4 py-3">সদস্য</th>
                    <th className="px-4 py-3">মাস</th>
                    <th className="px-4 py-3 text-right">টাকা</th>
                    <th className="px-4 py-3">কালেক্টর</th>
                    <th className="px-4 py-3">Payment / জমার জায়গা</th>
                    <th className="px-4 py-3">অবস্থা</th>
                    <th className="px-4 py-3">রসিদ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredGroups.map((g) => { const r = g.head; const open = expanded.has(g.key); return (
                    <React.Fragment key={g.key}>
                    <tr className="hover:bg-emerald-50/50">
                      <td className="px-4 py-3">
                        <div>{dateLabel(r.date)}</div>
                        <div className="font-mono text-xs text-gray-500">{r.receiptNumber ?? '—'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-gray-900">{r.memberName}</div>
                        <div className="text-xs text-gray-500">নং {r.memberNumber || '—'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div>{g.periodLabel}</div>
                        {g.rows.length > 1 && (
                          <button type="button" onClick={() => toggleExpand(g.key)} aria-expanded={open}
                            className="mt-0.5 flex min-h-[44px] items-center gap-1 text-xs font-semibold text-emerald-700">
                            মাসভিত্তিক বিবরণ {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-700">{fmtBDT(g.total)}</td>
                      <td className="px-4 py-3">
                        <div>{r.collectorName ?? '—'}</div>
                        {r.collectorMemberNumber && <div className="text-xs text-gray-500">নং {r.collectorMemberNumber}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <div>{r.paymentMethod ? PAYMENT_METHOD_LABELS[r.paymentMethod] : '—'}</div>
                        <div className="text-xs text-gray-500">
                          {r.destinationType ? DESTINATION_LABELS[r.destinationType] : ''}
                          {r.destinationBankLabel ? ` · ${r.destinationBankLabel}` : ''}
                          {r.paymentReference ? ` · রেফ ${r.paymentReference}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                          r.status === 'completed' ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-700'}`}>
                          {statusLabel(r.status)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <Link to={`/contributions/receipt/${encodeURIComponent(r.receiptNumber ?? r.batchId ?? r.id)}`}
                          className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-emerald-800">
                          <ReceiptText className="h-4 w-4" /> রসিদ
                        </Link>
                      </td>
                    </tr>
                    {open && g.rows.length > 1 && g.rows.map((row) => (
                      <tr key={row.id} className="bg-gray-50/70 text-gray-600">
                        <td className="px-4 py-2" />
                        <td className="px-4 py-2 text-xs">↳ মাসভিত্তিক</td>
                        <td className="px-4 py-2">{monthLabelBn(row.feeMonth)}</td>
                        <td className="px-4 py-2 text-right">{fmtBDT(row.amount)}</td>
                        <td className="px-4 py-2" colSpan={4} />
                      </tr>
                    ))}
                    </React.Fragment>
                  ); })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
};

export default ContributionHistory;
