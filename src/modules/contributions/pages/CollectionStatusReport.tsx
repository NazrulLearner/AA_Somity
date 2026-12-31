// src/modules/contributions/pages/CollectionStatusReport.tsx
// Collection Status — চলতি cycle-এ সদস্যভিত্তিক সংগ্রহের অবস্থা।
// Data: getAllMembersCycleWealth() (Member Dues-এর একই cycle হিসাব) +
// destination অনুযায়ী টাকা কোথায় আছে (summaryService, আসল কলাম থেকে)।
// আগের সংস্করণ fee_amount/collection_status পড়ত — নতুন entry ওগুলো ভরে
// না বলে সবসময় 0 দেখাত। Design/format: History/Fee Claims-এর ধাঁচে
// (THEME.md + FORMAT.md); table: no-wrap, left align, row-only border,
// main data উপরে + sub-data ছোট ধূসর নিচে।
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, ChevronLeft, ChevronRight, ClipboardList, Download,
  Landmark, Loader2, Percent, RotateCcw, Search, Users, Wallet, X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  cycleMonthList,
  getAllMembersCycleWealth,
  type CycleWealth,
} from '../services/feeCycleService';
import { summaryService } from '../services/summaryService';
import { DESTINATION_LABELS, type DestinationType } from '../services/contributionEntryService';
import { useSomitySettings } from '../../../app/context/SomitySettingsProvider';
import { formatMonthBn } from '../../../utils/formatters/formatService';
import { buildXlsx, downloadXlsx, type XlsxColumn } from '../../../shared/export/xlsxWriter';

const PAGE_SIZE = 10;
const subCls = 'mt-0.5 block whitespace-nowrap text-xs text-somity-muted';
const inputCls =
  'min-h-[44px] w-full rounded-xl border border-somity-border-strong bg-white px-3 py-2.5 text-sm text-somity-text focus:border-somity-primary-accent focus:outline-none focus:ring-2 focus:ring-somity-primary-border';
const labelCls = 'mb-1.5 block text-xs font-semibold text-somity-primary';

type StatusFilter = '' | 'due' | 'paid' | 'advance';

interface MemberRow {
  wealth: CycleWealth;
  elapsed: number;
  paidElapsed: number;
  advanceMonths: string[];
  advanceAmount: number;
  rate: number; // 0-100, চলতি মাস পর্যন্ত পরিশোধের হার
}

const monthListLabel = (months: string[]): string =>
  months.length ? months.map(formatMonthBn).join(', ') : '—';

function downloadExcel(rows: MemberRow[], decimalPlaces: number, dateFormat: string) {
  const columns: XlsxColumn<MemberRow>[] = [
    { header: 'সদস্য', width: 24, value: (r) => r.wealth.memberName },
    { header: 'সদস্য নং', width: 12, value: (r) => r.wealth.memberNumber },
    { header: 'পরিশোধিত মাস', width: 14, kind: 'integer', value: (r) => r.paidElapsed },
    { header: 'মোট মাস (চলতি পর্যন্ত)', width: 18, kind: 'integer', value: (r) => r.elapsed },
    { header: 'বকেয়া মাস', width: 12, kind: 'integer', value: (r) => r.wealth.dueMonths.length },
    { header: 'বকেয়া টাকা', width: 16, kind: 'money', value: (r) => r.wealth.dueAmount },
    { header: 'অগ্রিম মাস', width: 12, kind: 'integer', value: (r) => r.advanceMonths.length },
    { header: 'অগ্রিম টাকা', width: 16, kind: 'money', value: (r) => r.advanceAmount },
    { header: 'এই cycle-এ জমা', width: 18, kind: 'money', value: (r) => r.wealth.cycleSavings },
    { header: 'সংগ্রহের হার (%)', width: 16, kind: 'percent', value: (r) => r.rate },
    { header: 'অবস্থা', width: 16, value: (r) => (r.wealth.dueAmount > 0 ? 'বকেয়া আছে' : 'সম্পূর্ণ পরিশোধ') },
  ];
  downloadXlsx(
    `collection-status-${new Date().toISOString().slice(0, 10)}.xlsx`,
    buildXlsx('Collection Status', columns, rows, { decimalPlaces, dateFormat }),
  );
}

const CollectionStatusReport: React.FC = () => {
  const { formatAmount: fmtBDT, formatDate, getDecimalPlaces, getDateFormat } = useSomitySettings();
  const [wealthRows, setWealthRows] = useState<CycleWealth[]>([]);
  const [destinationTotals, setDestinationTotals] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const [wealth, destination] = await Promise.all([
          getAllMembersCycleWealth(),
          summaryService.getCollectionStatusSummary(),
        ]);
        if (!alive) return;
        setWealthRows(wealth);
        setDestinationTotals(destination.destinationTotals);
      } catch (err) {
        console.error('collection status load failed:', err);
        if (alive) {
          setError(err instanceof Error && err.message ? err.message : 'তথ্য লোড করতে ব্যর্থ হয়েছে।');
          toast.error('Collection Status লোড করতে ব্যর্থ');
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [reloadKey]);

  const cycle = wealthRows[0]?.cycle ?? null;
  const elapsedMonths = useMemo(() => (cycle ? cycleMonthList(cycle) : []), [cycle]);
  const currentMonthKey = elapsedMonths[elapsedMonths.length - 1] ?? '';

  const memberRows = useMemo<MemberRow[]>(() => {
    const elapsed = elapsedMonths.length;
    return wealthRows
      .map((wealth) => {
        const paidElapsed = elapsed - wealth.dueMonths.length;
        const advanceMonths = wealth.paidMonths.filter((m) => m > currentMonthKey);
        return {
          wealth,
          elapsed,
          paidElapsed,
          advanceMonths,
          advanceAmount: advanceMonths.length * wealth.monthlyFee,
          rate: elapsed > 0 ? Math.round((paidElapsed / elapsed) * 100) : 100,
        };
      })
      // বকেয়া বেশি যার, সে উপরে; তারপর সদস্য নম্বর
      .sort((a, b) =>
        b.wealth.dueAmount - a.wealth.dueAmount ||
        (a.wealth.memberNumber ?? '').localeCompare(b.wealth.memberNumber ?? ''));
  }, [wealthRows, elapsedMonths, currentMonthKey]);

  const activeFilterCount = [search.trim(), statusFilter].filter(Boolean).length;
  const resetFilters = () => { setSearch(''); setStatusFilter(''); };
  useEffect(() => { setPage(1); }, [search, statusFilter]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return memberRows.filter((r) => {
      if (statusFilter === 'due' && r.wealth.dueAmount <= 0) return false;
      if (statusFilter === 'paid' && r.wealth.dueAmount > 0) return false;
      if (statusFilter === 'advance' && r.advanceMonths.length === 0) return false;
      if (!q) return true;
      return [r.wealth.memberName ?? '', r.wealth.memberNumber ?? '']
        .some((v) => v.toLowerCase().includes(q));
    });
  }, [memberRows, search, statusFilter]);

  // Summary — সব সদস্য থেকে (filter নয়, যাতে মোট হিসাব বদলে না যায়)
  const totalCollected = memberRows.reduce((s, r) => s + r.wealth.cycleSavings, 0);
  const totalDue = memberRows.reduce((s, r) => s + r.wealth.dueAmount, 0);
  const expectedSoFar = memberRows.reduce((s, r) => s + r.elapsed * r.wealth.monthlyFee, 0);
  const paidSoFar = expectedSoFar - totalDue;
  const overallRate = expectedSoFar > 0 ? Math.round((paidSoFar / expectedSoFar) * 100) : 100;
  const fullyPaidCount = memberRows.filter((r) => r.wealth.dueAmount <= 0).length;
  const destinationTotal = Object.values(destinationTotals).reduce((s, v) => s + v, 0);

  const pageCount = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pageRows = filteredRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const rangeStart = filteredRows.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(safePage * PAGE_SIZE, filteredRows.length);
  const rangeLabel = `${rangeStart}–${rangeEnd} of ${filteredRows.length}`;

  if (loading) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-3 bg-somity-bg">
        <Loader2 className="h-10 w-10 animate-spin text-somity-primary" />
        <p className="text-sm text-somity-muted">Collection Status লোড হচ্ছে…</p>
      </div>
    );
  }

  const statCards = [
    {
      label: 'মোট সংগৃহীত', value: fmtBDT(totalCollected),
      sub: cycle ? `Cycle ${cycle.cycleNumber} · মাসিক চাঁদা জমা` : 'মাসিক চাঁদা জমা',
      cls: 'border-t-somity-primary-accent bg-somity-primary-soft', valueCls: 'text-somity-primary',
    },
    {
      label: 'মোট বকেয়া', value: fmtBDT(totalDue),
      sub: `${memberRows.filter((r) => r.wealth.dueAmount > 0).length} জন সদস্যের বকেয়া`,
      cls: 'border-t-somity-due bg-somity-due-soft', valueCls: 'text-somity-due-dark',
    },
    {
      label: 'সংগ্রহের হার', value: `${overallRate}%`,
      sub: elapsedMonths.length
        ? `${formatMonthBn(elapsedMonths[0])} – ${formatMonthBn(currentMonthKey)} · ${elapsedMonths.length} মাস`
        : 'চলতি মাস পর্যন্ত',
      cls: 'border-t-somity-info bg-somity-info-soft', valueCls: 'text-somity-info',
    },
    {
      label: 'সম্পূর্ণ পরিশোধ', value: `${fullyPaidCount} / ${memberRows.length} জন`,
      sub: 'বকেয়া নেই এমন সদস্য',
      // lavender accent — History-র pastel card, theme-এর বাইরে শুধু এই accent
      cls: 'border-t-purple-500 bg-purple-100', valueCls: 'text-purple-700',
    },
  ];

  const statusChip = (r: MemberRow) => r.wealth.dueAmount > 0
    ? <span className="inline-block whitespace-nowrap rounded-full bg-somity-due-soft-strong px-2.5 py-1 text-xs font-semibold text-somity-due-dark">বকেয়া আছে</span>
    : <span className="inline-block whitespace-nowrap rounded-full bg-somity-primary-soft-strong px-2.5 py-1 text-xs font-semibold text-somity-primary">সম্পূর্ণ পরিশোধ</span>;

  const rateBar = (r: MemberRow) => (
    <>
      <span className="font-semibold text-somity-text">{r.rate}%</span>
      <span className="mt-1 block h-1.5 w-24 overflow-hidden rounded-full bg-somity-surface-muted">
        <span
          className={`block h-full rounded-full ${r.rate >= 100 ? 'bg-somity-primary' : r.rate >= 50 ? 'bg-somity-warning' : 'bg-somity-due'}`}
          style={{ width: `${Math.min(100, Math.max(0, r.rate))}%` }}
        />
      </span>
    </>
  );

  return (
    <div className="min-h-full bg-somity-bg">
      <div className="mx-auto w-full max-w-6xl space-y-4 p-4 pb-10 sm:p-6">
        {/* Header — গাঢ় সবুজ gradient + gold বাঁ accent (History-র ধাঁচে) */}
        <div className="flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-2xl border-l-8 border-l-somity-warning-border-strong bg-gradient-to-br from-somity-primary-dark via-somity-primary to-somity-primary-light p-5 text-white shadow-sm">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold">
              <ClipboardList className="h-7 w-7" /> Collection Status
            </h1>
            <p className="mt-1 text-sm text-somity-primary-soft-strong">
              {cycle
                ? `Cycle ${cycle.cycleNumber} · ${formatDate(cycle.startDate)} – ${formatDate(cycle.endDate)} · মাসিক চাঁদা ${fmtBDT(cycle.monthlyFee)}`
                : 'চলতি cycle-এ সদস্যভিত্তিক সংগ্রহের অবস্থা'}
            </p>
          </div>
          <button type="button" disabled={filteredRows.length === 0}
            onClick={() => downloadExcel(filteredRows, getDecimalPlaces(), getDateFormat())}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-white px-4 text-sm font-semibold text-somity-text-secondary shadow-sm transition hover:bg-somity-surface disabled:opacity-50">
            <Download className="h-4 w-4" /> Excel ডাউনলোড
          </button>
        </div>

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

        {/* টাকা কোথায় আছে — destination অনুযায়ী (আসল destination_type থেকে) */}
        {destinationTotal > 0 && (
          <section className="rounded-2xl border border-somity-border border-t-4 border-t-somity-primary bg-white p-4 shadow-sm">
            <h2 className="flex items-center gap-2 font-semibold text-somity-text">
              <Landmark className="h-5 w-5 text-somity-primary" /> টাকা কোথায় আছে
            </h2>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {(Object.keys(DESTINATION_LABELS) as DestinationType[])
                .filter((d) => (destinationTotals[d] ?? 0) > 0)
                .map((d) => (
                  <div key={d} className="rounded-xl bg-somity-surface p-3">
                    <p className="flex items-center gap-1.5 text-sm text-somity-text-tertiary">
                      <Wallet className="h-4 w-4 text-somity-primary" /> {DESTINATION_LABELS[d]}
                    </p>
                    <p className="mt-1 text-lg font-bold text-somity-primary">{fmtBDT(destinationTotals[d])}</p>
                    <p className="text-xs text-somity-muted">
                      মোট সংগৃহীতের {Math.round(((destinationTotals[d] ?? 0) / destinationTotal) * 100)}%
                    </p>
                  </div>
                ))}
              {(destinationTotals.unknown ?? 0) > 0 && (
                <div className="rounded-xl bg-somity-surface p-3">
                  <p className="text-sm text-somity-text-tertiary">জমার জায়গা জানা নেই</p>
                  <p className="mt-1 text-lg font-bold text-somity-text-secondary">{fmtBDT(destinationTotals.unknown)}</p>
                  <p className="text-xs text-somity-muted">পুরনো রেকর্ড</p>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Filter panel — হালকা সবুজ, বাঁ accent */}
        <section className="rounded-2xl border border-somity-primary-border border-l-8 border-l-somity-primary bg-somity-primary-soft p-4 shadow-sm">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
            <div className="sm:col-span-2 lg:col-span-5">
              <label htmlFor="collection-search" className={labelCls}>খুঁজুন</label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-somity-faint" />
                <input id="collection-search" type="text" value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="সদস্যের নাম বা নম্বর"
                  className={`${inputCls} pl-10 pr-10`} />
                {search && (
                  <button type="button" aria-label="খোঁজা মুছুন" onClick={() => setSearch('')}
                    className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-somity-muted">
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
            <div className="lg:col-span-3">
              <label htmlFor="collection-status" className={labelCls}>অবস্থা</label>
              <select id="collection-status" value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)} className={inputCls}>
                <option value="">সব</option>
                <option value="due">বকেয়া আছে</option>
                <option value="paid">সম্পূর্ণ পরিশোধ</option>
                <option value="advance">অগ্রিম আছে</option>
              </select>
            </div>
            <div className="flex items-end sm:col-span-2 lg:col-span-4">
              {activeFilterCount > 0 ? (
                <button type="button" onClick={resetFilters}
                  className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-somity-primary bg-white px-4 text-sm font-semibold text-somity-primary transition hover:bg-somity-primary-soft">
                  <X className="h-4 w-4" /> ফিল্টার মুছুন ({activeFilterCount}টি চালু)
                </button>
              ) : (
                <p className="flex min-h-[44px] items-center text-sm text-somity-muted">
                  <Users className="mr-1.5 h-4 w-4" /> সব সদস্য দেখানো হচ্ছে — বকেয়া বেশি যার, সে উপরে।
                </p>
              )}
            </div>
          </div>
        </section>

        {filteredRows.length === 0 ? (
          <section className="rounded-2xl border border-dashed border-somity-border-strong bg-white p-10 text-center shadow-sm">
            <ClipboardList className="mx-auto h-10 w-10 text-somity-faint" />
            <p className="mt-2 font-medium text-somity-text-secondary">কোনো সদস্য পাওয়া যায়নি</p>
            <p className="mt-1 text-sm text-somity-muted">
              {memberRows.length ? 'Filter বদলে আবার দেখুন।' : 'সক্রিয় সদস্য যোগ হলে এখানে দেখা যাবে।'}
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
            {/* Mobile cards — এক সদস্য এক card */}
            <div className="space-y-3 md:hidden">
              {pageRows.map((r) => (
                <article key={r.wealth.memberId}
                  className={`rounded-2xl border border-somity-border border-t-4 bg-white p-4 shadow-sm ${r.wealth.dueAmount > 0 ? 'border-t-somity-due' : 'border-t-somity-primary'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-somity-text">{r.wealth.memberName ?? '—'}</p>
                      <span className={subCls}>{r.wealth.memberNumber ?? '—'}</span>
                    </div>
                    {statusChip(r)}
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <dt className="text-xs text-somity-muted">পরিশোধিত মাস</dt>
                      <dd className="font-semibold text-somity-text">{r.paidElapsed} / {r.elapsed} মাস</dd>
                    </div>
                    <div>
                      <dt className="flex items-center gap-1 text-xs text-somity-muted"><Percent className="h-3.5 w-3.5" /> সংগ্রহের হার</dt>
                      <dd>{rateBar(r)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-somity-muted">বকেয়া</dt>
                      <dd className={`font-semibold ${r.wealth.dueAmount > 0 ? 'text-somity-due-dark' : 'text-somity-text'}`}>
                        {fmtBDT(r.wealth.dueAmount)}
                      </dd>
                      <span className={subCls}>{r.wealth.dueMonths.length} মাস</span>
                    </div>
                    <div>
                      <dt className="text-xs text-somity-muted">অগ্রিম</dt>
                      <dd className="font-semibold text-somity-advance-deep">
                        {r.advanceMonths.length ? fmtBDT(r.advanceAmount) : '—'}
                      </dd>
                      <span className={subCls}>{r.advanceMonths.length ? `${r.advanceMonths.length} মাস · অগ্রিম` : 'অগ্রিম নেই'}</span>
                    </div>
                  </dl>
                </article>
              ))}
            </div>

            {/* Desktop table — no-wrap, left align, row-only হালকা ধূসর border */}
            <section className="hidden overflow-hidden rounded-2xl border border-somity-border bg-white shadow-sm md:block">
              <div className="flex items-center justify-between bg-somity-warning-soft px-4 py-3">
                <h2 className="font-semibold text-somity-warning-text">সদস্যভিত্তিক সংগ্রহ</h2>
                <span className="text-sm font-medium text-somity-text-secondary">{rangeLabel}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[980px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="bg-somity-primary text-white">
                      {['সদস্য', 'পরিশোধিত মাস', 'বকেয়া মাস', 'বকেয়া টাকা', 'অগ্রিম', 'এই cycle-এ জমা', 'সংগ্রহের হার', 'অবস্থা'].map((h) => (
                        <th key={h} className="whitespace-nowrap px-4 py-3 text-left font-semibold">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-somity-border-soft">
                    {pageRows.map((r, i) => (
                      <tr key={r.wealth.memberId} className={i % 2 ? 'bg-somity-surface' : 'bg-white'}>
                        <td className="whitespace-nowrap px-4 py-3 text-left">
                          <span className="font-semibold text-somity-text">{r.wealth.memberName ?? '—'}</span>
                          <span className={subCls}>{r.wealth.memberNumber ?? '—'}</span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-left">
                          <span className="font-semibold text-somity-text">{r.paidElapsed} / {r.elapsed} মাস</span>
                          <span className={subCls}>
                            {elapsedMonths.length ? `${formatMonthBn(elapsedMonths[0])} – ${formatMonthBn(currentMonthKey)}` : '—'}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-left">
                          <span className={r.wealth.dueMonths.length ? 'font-semibold text-somity-due-dark' : 'text-somity-text'}>
                            {r.wealth.dueMonths.length} মাস
                          </span>
                          <span className={subCls}>{monthListLabel(r.wealth.dueMonths)}</span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-left">
                          <span className={`font-semibold ${r.wealth.dueAmount > 0 ? 'text-somity-due-dark' : 'text-somity-text'}`}>
                            {fmtBDT(r.wealth.dueAmount)}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-left">
                          {r.advanceMonths.length ? (
                            <>
                              <span className="font-semibold text-somity-advance-deep">{fmtBDT(r.advanceAmount)}</span>
                              <span className={subCls}>{r.advanceMonths.length} মাস · অগ্রিম · {monthListLabel(r.advanceMonths)}</span>
                            </>
                          ) : (
                            <span className="text-somity-muted">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-left font-semibold text-somity-primary">
                          {fmtBDT(r.wealth.cycleSavings)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-left">{rateBar(r)}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-left">{statusChip(r)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Pagination */}
            <div className="flex items-center justify-between rounded-2xl border border-somity-border bg-white px-4 py-2 shadow-sm">
              <span className="text-sm font-medium text-somity-text-secondary">{rangeLabel}</span>
              <div className="flex items-center gap-2">
                <button type="button" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}
                  className="flex min-h-[44px] items-center gap-1 rounded-lg border border-somity-border-strong bg-white px-3 text-sm font-semibold text-somity-text-secondary disabled:opacity-40">
                  <ChevronLeft className="h-4 w-4" /> আগের
                </button>
                <span className="text-sm font-semibold text-somity-text">পৃষ্ঠা {safePage} / {pageCount}</span>
                <button type="button" disabled={safePage >= pageCount} onClick={() => setPage(safePage + 1)}
                  className="flex min-h-[44px] items-center gap-1 rounded-lg border border-somity-border-strong bg-white px-3 text-sm font-semibold text-somity-text-secondary disabled:opacity-40">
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

export default CollectionStatusReport;
