// src/modules/contributions/pages/ContributionHistory.tsx
// ফি জমার ইতিহাস — আসল contributions row পড়ে (member/collector/bank joinসহ)।
// এক entry (batch) = এক record: বহু মাসের জমা একসঙ্গে, আলাদা নয়।
// Design: Nazrul-এর পছন্দের screenshot অনুযায়ী (গাঢ় সবুজ header + gold accent,
// pastel stat card, হালকা সবুজ filter panel, cream table header) — রঙ official
// somity theme token থেকে (THEME.md); gold/lavender/bKash-pink শুধু accent।
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ChevronUp,
  Download, HandCoins, History, Loader2, Plus, ReceiptText, RotateCcw,
  Search, UserRound, Wallet, X,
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
import { useSomitySettings } from '../../../app/context/SomitySettingsProvider';
import { useAuth } from '../../../app/providers/AuthProvider';
import { buildXlsx, downloadXlsx, type XlsxColumn } from '../../../shared/export/xlsxWriter';

const BN_MONTHS = [
  'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
  'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
];
const PAGE_SIZE = 10;
const monthLabelBn = (ym: string | null): string => {
  if (!ym) return '—';
  const [y, m] = ym.split('-').map(Number);
  return m >= 1 && m <= 12 ? `${BN_MONTHS[m - 1]} ${y}` : ym;
};
const STATUS_LABELS: Record<string, string> = {
  completed: 'সম্পন্ন', pending: 'অপেক্ষমাণ', cancelled: 'বাতিল', reversed: 'ফেরত',
};
const statusLabel = (s: string): string => STATUS_LABELS[s] ?? s;
const statusChipCls = (s: string): string => ({
  completed: 'bg-somity-primary-soft-strong text-somity-primary',
  pending: 'bg-somity-warning-soft-strong text-somity-warning-text',
  cancelled: 'bg-somity-due-soft-strong text-somity-due-dark',
  reversed: 'bg-somity-surface-muted text-somity-text-tertiary',
} as Record<string, string>)[s] ?? 'bg-somity-surface-muted text-somity-text-tertiary';
// bKash pink brand accent; বাকিগুলো theme token
const methodChipCls = (m: PaymentMethod | null): string => ({
  cash: 'bg-somity-primary-soft-strong text-somity-primary',
  bank: 'bg-somity-info-soft text-somity-info',
  bikash: 'bg-pink-100 text-pink-700',
  nogod: 'bg-somity-warning-soft-strong text-somity-warning-text',
  rocket: 'bg-somity-advance-soft-strong text-somity-advance-deep',
} as Record<string, string>)[m ?? ''] ?? 'bg-somity-surface-muted text-somity-text-tertiary';
// Sub-data: main data-র নিচে ছোট ধূসর লেখা (নাম → নিচে ID, মাধ্যম → নিচে অ্যাকাউন্ট)
const subCls = 'mt-0.5 block whitespace-nowrap text-xs text-somity-muted';
// মাধ্যমের sub-data: bank/wallet হলে শুধু অ্যাকাউন্ট (নাম — holder (নম্বর)),
// না থাকলে জমার জায়গার label (সমিতির অফিসিয়াল ব্যাংক / কালেক্টরের কাছে নগদ…)
const destinationSubLabel = (r: ContributionHistoryRow): string | null =>
  r.destinationBankLabel ?? (r.destinationType ? DESTINATION_LABELS[r.destinationType] : null);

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

const inputCls =
  'min-h-[44px] w-full rounded-xl border border-somity-border-strong bg-white px-3 py-2.5 text-sm text-somity-text focus:border-somity-primary-accent focus:outline-none focus:ring-2 focus:ring-somity-primary-border';
const labelCls = 'mb-1.5 block text-xs font-semibold text-somity-primary';
const actionBtnCls =
  'inline-flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-somity-border-strong bg-white px-3 text-sm font-semibold text-somity-text-secondary transition hover:border-somity-primary-accent hover:text-somity-primary';

// Export: shared xlsxWriter (আসল .xlsx, সংখ্যা সংখ্যাই থাকে, formula injection নেই);
// money/date display Settings format অনুযায়ী (FORMAT.md)
function downloadExcel(groups: EntryGroup[], decimalPlaces: number, dateFormat: string) {
  const columns: XlsxColumn<EntryGroup>[] = [
    { header: 'তারিখ', width: 14, kind: 'date', value: (g) => g.head.date },
    { header: 'রসিদ নং', width: 16, value: (g) => g.head.receiptNumber },
    { header: 'সদস্য', width: 24, value: (g) => g.head.memberName },
    { header: 'সদস্য নং', width: 12, value: (g) => g.head.memberNumber },
    { header: 'মাস', width: 30, value: (g) => g.periodLabel },
    { header: 'টাকা', width: 16, kind: 'money', value: (g) => g.total },
    { header: 'কালেক্টর', width: 22, value: (g) => g.head.collectorName },
    { header: 'কালেক্টর নং', width: 12, value: (g) => g.head.collectorMemberNumber },
    { header: 'মাধ্যম', width: 16, value: (g) => g.head.paymentMethod ? PAYMENT_METHOD_LABELS[g.head.paymentMethod] : '' },
    { header: 'জমার জায়গা', width: 24, value: (g) => g.head.destinationType ? DESTINATION_LABELS[g.head.destinationType] : '' },
    { header: 'ব্যাংক', width: 34, value: (g) => g.head.destinationBankLabel },
    { header: 'রেফারেন্স', width: 18, value: (g) => g.head.paymentReference },
    { header: 'অবস্থা', width: 12, value: (g) => statusLabel(g.head.status) },
    { header: 'নোট', width: 28, value: (g) => g.head.notes },
  ];
  downloadXlsx(
    `contribution-history-${new Date().toISOString().slice(0, 10)}.xlsx`,
    buildXlsx('Fee History', columns, groups, { decimalPlaces, dateFormat }),
  );
}

const ContributionHistory: React.FC = () => {
  const { formatAmount: fmtBDT, formatDate: dateLabel, getDecimalPlaces, getDateFormat } = useSomitySettings();
  const { userData } = useAuth();
  // Entry শুধু super_admin/admin/cashier/collector — বাকিদের কাছে button-ই নয় (dead-end নয়)
  const canEntry = ['super_admin', 'admin', 'cashier', 'collector'].includes(userData?.role ?? '');
  const [rows, setRows] = useState<ContributionHistoryRow[]>([]);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  // সব filter default "সব" — page খুললেই সব entry দেখাবে
  const [search, setSearch] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [collectorFilter, setCollectorFilter] = useState('');
  const [methodFilter, setMethodFilter] = useState<'' | PaymentMethod>('');
  const [destinationFilter, setDestinationFilter] = useState<'' | DestinationType>('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggleExpand = (key: string) => setExpanded((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const res = await getContributionHistory(500);
        if (!alive) return;
        setRows(res.rows);
        setMigrationMissing(res.migrationMissing);
      } catch (err) {
        console.error('contribution history load failed:', err);
        if (alive) {
          setError(err instanceof Error && err.message ? err.message : 'ইতিহাস লোড করতে ব্যর্থ হয়েছে।');
          toast.error('লেনদেন ইতিহাস লোড করতে ব্যর্থ');
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [reloadKey]);

  const activeFilterCount = [search.trim(), monthFilter, collectorFilter, methodFilter, destinationFilter, statusFilter]
    .filter(Boolean).length;
  const resetFilters = () => {
    setSearch(''); setMonthFilter(''); setCollectorFilter('');
    setMethodFilter(''); setDestinationFilter(''); setStatusFilter('');
  };
  // filter বদলালে প্রথম পৃষ্ঠায় ফিরে যাও
  useEffect(() => { setPage(1); },
    [search, monthFilter, collectorFilter, methodFilter, destinationFilter, statusFilter]);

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
  const statusOptions = useMemo(
    () => [...new Set(rows.map((r) => r.status).filter(Boolean))],
    [rows],
  );

  // Filter group-স্তরে: মাস filter ওই মাস থাকা পুরো entry-টাই দেখাবে
  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return groupRows(rows).filter((g) => {
      if (monthFilter && !g.months.includes(monthFilter)) return false;
      if (collectorFilter && !g.rows.some((r) => (r.collectorMemberNumber ?? r.collectorName) === collectorFilter)) return false;
      if (methodFilter && !g.rows.some((r) => r.paymentMethod === methodFilter)) return false;
      if (destinationFilter && !g.rows.some((r) => r.destinationType === destinationFilter)) return false;
      if (statusFilter && !g.rows.some((r) => r.status === statusFilter)) return false;
      if (!q) return true;
      return g.rows.some((r) =>
        [r.memberName, r.memberNumber, r.receiptNumber ?? '', r.collectorName ?? '',
         r.paymentReference ?? '', r.destinationBankLabel ?? '', g.periodLabel]
          .some((v) => v.toLowerCase().includes(q)));
    });
  }, [rows, search, monthFilter, collectorFilter, methodFilter, destinationFilter, statusFilter]);

  // Stat: "দেখানো" = বর্তমান filter অনুযায়ী; "এই মাসে" = সব entry থেকে চলতি মাসে জমা পড়া
  const filteredRows = filteredGroups.flatMap((g) => g.rows);
  const shownTotal = filteredRows.filter((r) => r.status === 'completed')
    .reduce((s, r) => s + r.amount, 0);
  const pendingTotal = filteredRows.filter((r) => r.status === 'pending')
    .reduce((s, r) => s + r.amount, 0);
  const now = new Date();
  const thisMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const thisMonthTotal = rows
    .filter((r) => r.status === 'completed' && (r.date ?? '').slice(0, 7) === thisMonthKey)
    .reduce((s, r) => s + r.amount, 0);

  const pageCount = Math.max(1, Math.ceil(filteredGroups.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pageGroups = filteredGroups.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const rangeStart = filteredGroups.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(safePage * PAGE_SIZE, filteredGroups.length);
  const rangeLabel = `${rangeStart}–${rangeEnd} of ${filteredGroups.length}`;

  if (loading) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-3 bg-somity-bg">
        <Loader2 className="h-10 w-10 animate-spin text-somity-primary" />
        <p className="text-sm text-somity-muted">জমার ইতিহাস লোড হচ্ছে…</p>
      </div>
    );
  }

  const statCards = [
    {
      label: 'দেখানো মোট জমা', value: fmtBDT(shownTotal),
      sub: activeFilterCount ? 'filter অনুযায়ী · সম্পন্ন' : 'সব entry · সম্পন্ন',
      cls: 'border-t-somity-primary-accent bg-somity-primary-soft', valueCls: 'text-somity-primary',
    },
    {
      label: 'এই মাসে জমা', value: fmtBDT(thisMonthTotal),
      sub: `${monthLabelBn(thisMonthKey)} · সব entry থেকে`,
      cls: 'border-t-somity-info bg-somity-info-soft', valueCls: 'text-somity-info',
    },
    {
      label: 'অপেক্ষমাণ', value: fmtBDT(pendingTotal),
      sub: activeFilterCount ? 'filter অনুযায়ী' : 'সব entry',
      cls: 'border-t-somity-warning bg-somity-warning-soft', valueCls: 'text-somity-warning-text',
    },
    {
      label: 'মোট রসিদ', value: String(filteredGroups.length),
      sub: activeFilterCount ? 'filter অনুযায়ী entry' : 'মোট entry',
      // lavender accent — screenshot-এর pastel card, theme-এর বাইরে শুধু এই accent
      cls: 'border-t-purple-500 bg-purple-100', valueCls: 'text-purple-700',
    },
  ];

  return (
    <div className="min-h-full bg-somity-bg">
      <div className="mx-auto w-full max-w-6xl space-y-4 p-4 pb-10 sm:p-6">
        {/* Header — গাঢ় সবুজ gradient + gold বাঁ accent */}
        <div className="flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-2xl border-l-8 border-l-somity-warning-border-strong bg-gradient-to-br from-somity-primary-dark via-somity-primary to-somity-primary-light p-5 text-white shadow-sm">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold">
              <History className="h-7 w-7" /> ফি জমার ইতিহাস
            </h1>
            <p className="mt-1 text-sm text-somity-primary-soft-strong">সব মাসিক চাঁদা জমার রেকর্ড</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={filteredGroups.length === 0}
              onClick={() => downloadExcel(filteredGroups, getDecimalPlaces(), getDateFormat())}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-white px-4 text-sm font-semibold text-somity-text-secondary shadow-sm transition hover:bg-somity-surface disabled:opacity-50">
              <Download className="h-4 w-4" /> Excel ডাউনলোড
            </button>
{canEntry && (
              <Link to="/contributions/entry"
                className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-somity-warning-border-strong px-4 text-sm font-bold text-somity-warning-deep shadow-sm transition hover:bg-somity-warning-border">
                <Plus className="h-4 w-4" /> নতুন জমা
              </Link>
            )}
          </div>
        </div>

        {migrationMissing && (
          <div className="flex items-start gap-2 rounded-2xl border border-somity-warning-border bg-somity-warning-soft p-4 text-sm text-somity-warning-text">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            <p>{CONTRIBUTION_V2_SQL_BANNER_BN} তার আগে পুরোনো রেকর্ডগুলো এখানে দেখা যাচ্ছে, কিন্তু collector/payment/bank তথ্য থাকবে না।</p>
          </div>
        )}
        {error && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-somity-due-border border-t-4 border-t-somity-due bg-somity-due-soft p-4 text-sm text-somity-due-dark">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <p className="min-w-0 flex-1">{error}</p>
            <button type="button" onClick={() => setReloadKey((k) => k + 1)}
              className="flex min-h-[44px] items-center gap-1.5 rounded-lg bg-white px-3 font-semibold text-somity-due-dark">
              <RotateCcw className="h-4 w-4" /> আবার চেষ্টা করুন
            </button>
          </div>
        )}

        {/* Stat cards — pastel + রঙিন top border */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {statCards.map((c) => (
            <div key={c.label} className={`rounded-2xl border border-somity-border border-t-4 p-4 shadow-sm ${c.cls}`}>
              <p className="text-sm text-somity-text-tertiary">{c.label}</p>
              <p className={`mt-1 text-2xl font-bold ${c.valueCls}`}>{c.value}</p>
              <p className="mt-0.5 text-xs text-somity-muted">{c.sub}</p>
            </div>
          ))}
        </div>

        {/* Filter panel — হালকা সবুজ, বাঁ accent, labelসহ aligned grid */}
        <section className="rounded-2xl border border-somity-primary-border border-l-8 border-l-somity-primary bg-somity-primary-soft p-4 shadow-sm">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
            <div className="sm:col-span-2 lg:col-span-4">
              <label htmlFor="history-search" className={labelCls}>খুঁজুন</label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-somity-faint" />
                <input id="history-search" type="text" value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="নাম, ID বা রসিদ"
                  className={`${inputCls} pl-10 pr-10`} />
                {search && (
                  <button type="button" aria-label="খোঁজা মুছুন" onClick={() => setSearch('')}
                    className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-somity-muted">
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
            <div className="lg:col-span-2">
              <label htmlFor="history-month" className={labelCls}>মাস</label>
              <select id="history-month" value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)} className={inputCls}>
                <option value="">সব</option>
                {monthOptions.map((m) => <option key={m} value={m}>{monthLabelBn(m)}</option>)}
              </select>
            </div>
            <div className="lg:col-span-2">
              <label htmlFor="history-method" className={labelCls}>মাধ্যম</label>
              <select id="history-method" value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value as '' | PaymentMethod)} className={inputCls}>
                <option value="">সব</option>
                {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                  <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>
                ))}
              </select>
            </div>
            <div className="lg:col-span-2">
              <label htmlFor="history-collector" className={labelCls}>কালেক্টর</label>
              <select id="history-collector" value={collectorFilter}
                onChange={(e) => setCollectorFilter(e.target.value)} className={inputCls}>
                <option value="">সব</option>
                {collectorOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            <div className="lg:col-span-2">
              <label htmlFor="history-status" className={labelCls}>অবস্থা</label>
              <select id="history-status" value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)} className={inputCls}>
                <option value="">সব</option>
                {statusOptions.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <label htmlFor="history-destination" className={labelCls}>জমার জায়গা</label>
              <select id="history-destination" value={destinationFilter}
                onChange={(e) => setDestinationFilter(e.target.value as '' | DestinationType)} className={inputCls}>
                <option value="">সব</option>
                {(Object.keys(DESTINATION_LABELS) as DestinationType[]).map((d) => (
                  <option key={d} value={d}>{DESTINATION_LABELS[d]}</option>
                ))}
              </select>
            </div>
            <div className="flex items-end sm:col-span-2 lg:col-span-8">
              {activeFilterCount > 0 ? (
                <button type="button" onClick={resetFilters}
                  className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-somity-primary bg-white px-4 text-sm font-semibold text-somity-primary transition hover:bg-somity-primary-soft">
                  <X className="h-4 w-4" /> ফিল্টার মুছুন ({activeFilterCount}টি চালু)
                </button>
              ) : (
                <p className="flex min-h-[44px] items-center text-sm text-somity-muted">
                  সব entry দেখানো হচ্ছে — দরকার হলে filter বেছে নিন।
                </p>
              )}
            </div>
          </div>
        </section>

        {filteredGroups.length === 0 ? (
          <section className="rounded-2xl border border-dashed border-somity-border-strong bg-white p-10 text-center shadow-sm">
            <History className="mx-auto h-10 w-10 text-somity-faint" />
            <p className="mt-2 font-medium text-somity-text-secondary">কোনো জমার রেকর্ড পাওয়া যায়নি</p>
            <p className="mt-1 text-sm text-somity-muted">
              {rows.length ? 'Filter বদলে আবার দেখুন।' : 'প্রথম চাঁদা জমা দিলে তা এখানে দেখা যাবে।'}
            </p>
            {activeFilterCount > 0 && (
              <button type="button" onClick={resetFilters}
                className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-somity-primary px-4 text-sm font-semibold text-white transition hover:bg-somity-primary-dark">
                <X className="h-4 w-4" /> ফিল্টার মুছুন
              </button>
            )}
          </section>
        ) : (
          <>
            {/* Mobile cards — এক entry এক card */}
            <div className="space-y-3 md:hidden">
              <p className="text-sm font-semibold text-somity-text-secondary">জমার তালিকা · {rangeLabel}</p>
              {pageGroups.map((g) => { const r = g.head; const open = expanded.has(g.key); return (
                <article key={g.key}
                  className="rounded-2xl border border-somity-border border-t-4 border-t-somity-primary bg-white p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-somity-text">{r.memberName}</p>
                      <p className="text-xs text-somity-muted">{r.memberNumber || '—'}</p>
                      <p className="text-xs text-somity-muted">{g.periodLabel}</p>
                    </div>
                    <p className="shrink-0 text-lg font-bold text-somity-primary">{fmtBDT(g.total)}</p>
                  </div>
                  <dl className="mt-3 space-y-1.5 text-sm text-somity-text-tertiary">
                    <div className="flex gap-2"><CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-somity-faint" />
                      {dateLabel(r.date)}{r.receiptNumber ? ` · রসিদ ${r.receiptNumber}` : ''}</div>
                    <div className="flex gap-2"><UserRound className="mt-0.5 h-4 w-4 shrink-0 text-somity-faint" />
                      <span>
                        <span className="block">কালেক্টর: {r.collectorName ?? '—'}</span>
                        {r.collectorMemberNumber && <span className="block text-xs text-somity-muted">{r.collectorMemberNumber}</span>}
                      </span></div>
                    <div className="flex gap-2"><Wallet className="mt-0.5 h-4 w-4 shrink-0 text-somity-faint" />
                      <span>
                        <span className="block">{r.paymentMethod ? PAYMENT_METHOD_LABELS[r.paymentMethod] : 'মাধ্যম —'}</span>
                        {destinationSubLabel(r) && <span className="block text-xs text-somity-muted">{destinationSubLabel(r)}</span>}
                      </span></div>
                    {r.paymentReference && <div className="text-xs text-somity-muted">রেফারেন্স: {r.paymentReference}</div>}
                    {r.notes && <div className="text-xs text-somity-muted">নোট: {r.notes}</div>}
                  </dl>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${statusChipCls(r.status)}`}>
                      {statusLabel(r.status)}
                    </span>
                    {r.paymentMethod && (
                      <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${methodChipCls(r.paymentMethod)}`}>
                        {PAYMENT_METHOD_LABELS[r.paymentMethod]}
                      </span>
                    )}
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Link to={`/contributions/receipt/${encodeURIComponent(r.receiptNumber ?? r.batchId ?? r.id)}`}
                      className={actionBtnCls}>
                      <ReceiptText className="h-4 w-4" /> রসিদ
                    </Link>
                    {g.rows.length > 1 ? (
                      <button type="button" onClick={() => toggleExpand(g.key)} aria-expanded={open}
                        className={actionBtnCls}>
                        বিবরণ {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                      </button>
                    ) : (
                      <span className={`${actionBtnCls} cursor-default opacity-50`}>বিবরণ</span>
                    )}
                  </div>
                  {open && g.rows.length > 1 && (
                    <ul className="mt-3 divide-y divide-somity-border-soft rounded-xl bg-somity-surface px-3">
                      {g.rows.map((row) => (
                        <li key={row.id} className="flex items-center justify-between py-2.5 text-sm">
                          <span className="text-somity-text-secondary">{monthLabelBn(row.feeMonth)}</span>
                          <span className="font-semibold text-somity-primary">{fmtBDT(row.amount)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              ); })}
            </div>

            {/* Desktop table — cream শিরোনাম, গাঢ় সবুজ column header, এক entry এক সারি */}
            <section className="hidden overflow-hidden rounded-2xl border border-somity-border bg-white shadow-sm md:block">
              <div className="flex items-center justify-between bg-somity-warning-soft px-5 py-3">
                <h2 className="flex items-center gap-2 font-bold text-somity-warning-text">
                  <HandCoins className="h-5 w-5" /> জমার তালিকা
                </h2>
                <span className="text-sm font-semibold text-somity-text-secondary">{rangeLabel}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1240px] text-left text-sm [&_td]:whitespace-nowrap [&_td]:text-left [&_th]:whitespace-nowrap [&_th]:text-left">
                  <thead className="bg-somity-primary text-left text-white">
                    <tr>
                      <th className="px-4 py-3 font-semibold">তারিখ</th>
                      <th className="px-4 py-3 font-semibold">রসিদ ID</th>
                      <th className="px-4 py-3 font-semibold">সদস্য</th>
                      <th className="px-4 py-3 font-semibold">মাস</th>
                      <th className="px-4 py-3 font-semibold">টাকা</th>
                      <th className="px-4 py-3 font-semibold">মাধ্যম</th>
                      <th className="px-4 py-3 font-semibold">কালেক্টর</th>
                      <th className="px-4 py-3 font-semibold">অবস্থা</th>
                      <th className="px-4 py-3 font-semibold">অ্যাকশন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-somity-border-soft">
                    {pageGroups.map((g, i) => { const r = g.head; const open = expanded.has(g.key); return (
                      <React.Fragment key={g.key}>
                      <tr className={`transition hover:bg-somity-primary-soft ${i % 2 === 1 ? 'bg-somity-surface' : 'bg-white'}`}>
                        <td className="whitespace-nowrap px-4 py-3 text-somity-text-secondary">{dateLabel(r.date)}</td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <Link to={`/contributions/receipt/${encodeURIComponent(r.receiptNumber ?? r.batchId ?? r.id)}`}
                            className="font-mono font-semibold text-somity-info hover:underline">
                            {r.receiptNumber ?? '—'}
                          </Link>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-left">
                          <span className="block whitespace-nowrap font-semibold text-somity-text">{r.memberName}</span>
                          <span className={subCls}>{r.memberNumber || '—'}</span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-left text-somity-text-secondary">{g.periodLabel}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-left font-bold text-somity-primary">{fmtBDT(g.total)}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-left">
                          {r.paymentMethod ? (
                            <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${methodChipCls(r.paymentMethod)}`}>
                              {PAYMENT_METHOD_LABELS[r.paymentMethod]}
                            </span>
                          ) : <span className="text-somity-muted">—</span>}
                          {destinationSubLabel(r) && (
                            <span className={subCls}>{destinationSubLabel(r)}</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-left">
                          <span className="block whitespace-nowrap font-medium text-somity-text">{r.collectorName ?? '—'}</span>
                          {r.collectorMemberNumber && (
                            <span className={subCls}>{r.collectorMemberNumber}</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-left">
                          <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${statusChipCls(r.status)}`}>
                            {statusLabel(r.status)}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-left">
                          <div className="flex gap-2">
                            <Link to={`/contributions/receipt/${encodeURIComponent(r.receiptNumber ?? r.batchId ?? r.id)}`}
                              className={actionBtnCls}>
                              রসিদ
                            </Link>
                            {g.rows.length > 1 ? (
                              <button type="button" onClick={() => toggleExpand(g.key)} aria-expanded={open}
                                className={actionBtnCls}>
                                বিবরণ {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                              </button>
                            ) : (
                              <span className={`${actionBtnCls} cursor-default opacity-50`}>বিবরণ</span>
                            )}
                          </div>
                        </td>
                      </tr>
                      {open && g.rows.length > 1 && g.rows.map((row) => (
                        <tr key={row.id} className="bg-somity-surface text-somity-text-tertiary">
                          <td className="whitespace-nowrap px-4 py-2 text-left" colSpan={3}>
                            <span className="text-xs text-somity-muted">↳ মাসভিত্তিক বিবরণ</span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-2 text-left">{monthLabelBn(row.feeMonth)}</td>
                          <td className="px-4 py-2 text-left font-semibold text-somity-primary">{fmtBDT(row.amount)}</td>
                          <td className="px-4 py-2" colSpan={4} />
                        </tr>
                      ))}
                      </React.Fragment>
                    ); })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Pagination */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-somity-border bg-white px-4 py-3 shadow-sm">
              <span className="text-sm font-semibold text-somity-text-secondary">{rangeLabel}</span>
              <div className="flex items-center gap-2">
                <button type="button" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}
                  className="flex min-h-[44px] items-center gap-1 rounded-lg border border-somity-border-strong bg-white px-3 text-sm font-semibold text-somity-text-secondary transition enabled:hover:border-somity-primary-accent enabled:hover:text-somity-primary disabled:opacity-40">
                  <ChevronLeft className="h-4 w-4" /> আগের
                </button>
                <span className="px-1 text-sm font-bold text-somity-text">
                  পৃষ্ঠা {safePage} / {pageCount}
                </span>
                <button type="button" disabled={safePage >= pageCount} onClick={() => setPage(safePage + 1)}
                  className="flex min-h-[44px] items-center gap-1 rounded-lg border border-somity-border-strong bg-white px-3 text-sm font-semibold text-somity-text-secondary transition enabled:hover:border-somity-primary-accent enabled:hover:text-somity-primary disabled:opacity-40">
                  পরের <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default ContributionHistory;
