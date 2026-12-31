// src/modules/contributions/pages/ContributionReports.tsx
// ফি রিপোর্ট — analytics page (History-র তালিকা নয়): সময়কাল অনুযায়ী
// KPI, মাসিক সংগ্রহের trend, মাধ্যম/কালেক্টর breakdown, সদস্যভিত্তিক সারাংশ।
// Data: আসল contributions row (getContributionHistory) — শুধু সম্পন্ন
// (completed) monthly_fee জমা হিসেবে ধরা হয়; বাতিল/অপেক্ষমাণ বাদ।
// Access (Nazrul 2026-12-29): Reports সবার জন্য, plain member শুধু নিজের
// জমা দেখবে, staff সব সদস্যেরটা। Auth load শেষ না হলে data দেখানো হয় না
// (role জানার আগে সবার data flash হওয়ার পথ বন্ধ)।
// রঙ official somity theme (THEME.md), amount/date Settings format
// (FORMAT.md), Excel shared xlsxWriter দিয়ে।
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, BarChart3, CalendarRange, Download, HandCoins,
  Landmark, Loader2, Printer, RotateCcw, TrendingUp, UserRound, Users,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  DESTINATION_LABELS,
  PAYMENT_METHOD_LABELS,
  getContributionHistory,
  type ContributionHistoryRow,
  type PaymentMethod,
} from '../services/contributionEntryService';
import { useSomitySettings } from '../../../app/context/SomitySettingsProvider';
import { useAuth } from '../../../app/providers/AuthProvider';
import { formatMonthBn } from '../../../utils/formatters/formatService';
import { buildXlsx, downloadXlsx, type XlsxColumn } from '../../../shared/export/xlsxWriter';

const ROW_LIMIT = 2000;
const subCls = 'mt-0.5 block whitespace-nowrap text-xs text-somity-muted';
const inputCls =
  'min-h-[44px] rounded-xl border border-somity-border-strong bg-white px-3 py-2.5 text-sm text-somity-text focus:border-somity-primary-accent focus:outline-none focus:ring-2 focus:ring-somity-primary-border';

type Period = 'thisMonth' | 'lastMonth' | 'thisYear' | 'customMonth' | 'all';
const PERIODS: { key: Period; label: string }[] = [
  { key: 'thisMonth', label: 'এই মাস' },
  { key: 'lastMonth', label: 'গত মাস' },
  { key: 'thisYear', label: 'এই বছর' },
  { key: 'customMonth', label: 'নির্দিষ্ট মাস' },
  { key: 'all', label: 'সব সময়' },
];

const pad2 = (n: number) => String(n).padStart(2, '0');
const ymOf = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
const addMonths = (ym: string, delta: number): string => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return ymOf(d);
};
/** জমার তারিখ (payment date); না থাকলে created_at-এর local দিন। */
const paidOn = (r: ContributionHistoryRow): string | null => {
  if (r.date) return String(r.date).slice(0, 10);
  if (!r.createdAt) return null;
  const d = new Date(r.createdAt);
  return Number.isNaN(d.getTime()) ? null : `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};

interface EntryGroup {
  key: string;
  head: ContributionHistoryRow;
  months: string[];
  total: number;
  paidOn: string | null;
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
    return {
      key,
      head: sorted[0],
      months: sorted.map((r) => r.feeMonth).filter(Boolean) as string[],
      total: sorted.reduce((s, r) => s + r.amount, 0),
      paidOn: paidOn(sorted[0]),
    };
  });
};

interface MemberSummary {
  memberId: string;
  name: string;
  number: string;
  entries: number;
  months: number;
  total: number;
  lastPaidOn: string | null;
  share: number; // মোটের %
}

const methodChipCls = (m: PaymentMethod | null): string => ({
  cash: 'bg-somity-primary-soft-strong text-somity-primary',
  bank: 'bg-somity-info-soft text-somity-info',
  bikash: 'bg-pink-100 text-pink-700', // bKash brand accent
  nogod: 'bg-somity-warning-soft-strong text-somity-warning-text',
  rocket: 'bg-somity-advance-soft-strong text-somity-advance-deep',
} as Record<string, string>)[m ?? ''] ?? 'bg-somity-surface-muted text-somity-text-tertiary';

const ContributionReports: React.FC = () => {
  const { formatAmount: fmt, formatDate: fmtDate, getDecimalPlaces, getDateFormat } = useSomitySettings();
  const { userData, currentMember, loading: authLoading } = useAuth();
  const isPlainMember = userData?.role === 'member';
  // নিজের পরিচয়: members.id (uuid) + member_number — দুটো দিয়েই মেলানো হয়।
  // Link না থাকলে ownIds খালি → কিছুই দেখাবে না (অন্যের data নয়)।
  const ownIds = useMemo(
    () => [currentMember?.id, currentMember?.memberId, userData?.memberId].filter(Boolean) as string[],
    [currentMember, userData],
  );

  const [rows, setRows] = useState<ContributionHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [period, setPeriod] = useState<Period>('thisMonth');
  const [customMonth, setCustomMonth] = useState(ymOf(new Date()));

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        setError(null);
        const { rows: data } = await getContributionHistory(ROW_LIMIT);
        if (!cancelled) setRows(data);
      } catch (e) {
        console.error('Error loading reports:', e);
        if (!cancelled) setError('রিপোর্ট লোড করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [reloadKey]);

  // Scope: plain member = শুধু নিজের; staff = সবাই। তারপর সম্পন্ন monthly_fee।
  const scopedRows = useMemo(() => {
    const base = isPlainMember
      ? rows.filter((r) => ownIds.includes(r.memberId) || ownIds.includes(r.memberNumber))
      : rows;
    return base.filter((r) => r.status === 'completed' && (!r.type || r.type === 'monthly_fee'));
  }, [rows, isPlainMember, ownIds]);

  const periodRange = useMemo((): { from: string | null; to: string | null; label: string } => {
    const now = new Date();
    const thisYm = ymOf(now);
    switch (period) {
      case 'thisMonth': return { from: thisYm, to: thisYm, label: formatMonthBn(thisYm) };
      case 'lastMonth': {
        const ym = addMonths(thisYm, -1);
        return { from: ym, to: ym, label: formatMonthBn(ym) };
      }
      case 'thisYear': return { from: `${now.getFullYear()}-01`, to: `${now.getFullYear()}-12`, label: `${now.getFullYear()} সাল` };
      case 'customMonth': return { from: customMonth, to: customMonth, label: formatMonthBn(customMonth) };
      default: return { from: null, to: null, label: 'সব সময়' };
    }
  }, [period, customMonth]);

  const periodRows = useMemo(() => scopedRows.filter((r) => {
    const on = paidOn(r);
    if (!on) return periodRange.from === null;
    const ym = on.slice(0, 7);
    return (!periodRange.from || ym >= periodRange.from) && (!periodRange.to || ym <= periodRange.to);
  }), [scopedRows, periodRange]);

  const groups = useMemo(() => groupRows(periodRows), [periodRows]);
  const totalAmount = periodRows.reduce((s, r) => s + r.amount, 0);
  const totalMonths = periodRows.length;
  const avgEntry = groups.length ? totalAmount / groups.length : 0;

  const memberSummaries = useMemo<MemberSummary[]>(() => {
    const map = new Map<string, MemberSummary>();
    groups.forEach((g) => {
      const id = g.head.memberId;
      const cur = map.get(id) ?? {
        memberId: id, name: g.head.memberName, number: g.head.memberNumber,
        entries: 0, months: 0, total: 0, lastPaidOn: null, share: 0,
      };
      cur.entries += 1;
      cur.months += g.months.length || 1;
      cur.total += g.total;
      if (g.paidOn && (!cur.lastPaidOn || g.paidOn > cur.lastPaidOn)) cur.lastPaidOn = g.paidOn;
      map.set(id, cur);
    });
    return [...map.values()]
      .map((m) => ({ ...m, share: totalAmount > 0 ? (m.total / totalAmount) * 100 : 0 }))
      .sort((a, b) => b.total - a.total);
  }, [groups, totalAmount]);

  // Trend: নির্বাচিত সময়কালের শেষ মাস পর্যন্ত শেষ ১২ মাস (জমার তারিখ অনুযায়ী)
  const trend = useMemo(() => {
    const endYm = periodRange.to && periodRange.to < ymOf(new Date()) ? periodRange.to : ymOf(new Date());
    const months = Array.from({ length: 12 }, (_, i) => addMonths(endYm, i - 11));
    const sums = new Map(months.map((m) => [m, 0]));
    scopedRows.forEach((r) => {
      const on = paidOn(r);
      if (!on) return;
      const ym = on.slice(0, 7);
      if (sums.has(ym)) sums.set(ym, (sums.get(ym) ?? 0) + r.amount);
    });
    return months.map((ym) => ({ ym, amount: sums.get(ym) ?? 0 }));
  }, [scopedRows, periodRange]);
  const trendMax = Math.max(...trend.map((t) => t.amount), 0);

  const breakdown = (keyOf: (r: ContributionHistoryRow) => string, labelOf: (k: string) => string) => {
    const map = new Map<string, { amount: number; count: number }>();
    periodRows.forEach((r) => {
      const k = keyOf(r);
      const cur = map.get(k) ?? { amount: 0, count: 0 };
      cur.amount += r.amount;
      cur.count += 1;
      map.set(k, cur);
    });
    return [...map.entries()]
      .map(([k, v]) => ({ key: k, label: labelOf(k), ...v, pct: totalAmount > 0 ? (v.amount / totalAmount) * 100 : 0 }))
      .sort((a, b) => b.amount - a.amount);
  };
  const byMethod = breakdown(
    (r) => r.paymentMethod ?? 'unknown',
    (k) => (k === 'unknown' ? 'জানা নেই' : PAYMENT_METHOD_LABELS[k as PaymentMethod] ?? k),
  );
  const byCollector = breakdown(
    (r) => r.collectorName || 'জানা নেই',
    (k) => k,
  );
  const byDestination = breakdown(
    (r) => r.destinationType ?? 'unknown',
    (k) => (k === 'unknown' ? 'জানা নেই' : DESTINATION_LABELS[k as keyof typeof DESTINATION_LABELS] ?? k),
  );

  const scopeLabel = isPlainMember ? 'শুধু আপনার নিজের জমা' : 'সব সদস্যের জমা';

  const handleExportExcel = () => {
    const columns: XlsxColumn<MemberSummary>[] = [
      { header: 'সদস্য', width: 26, value: (m) => m.name },
      { header: 'সদস্য নং', width: 14, value: (m) => m.number },
      { header: 'জমা (entry)', width: 14, kind: 'integer', value: (m) => m.entries },
      { header: 'মাস', width: 10, kind: 'integer', value: (m) => m.months },
      { header: 'মোট জমা', width: 18, kind: 'money', value: (m) => m.total },
      { header: 'মোটের %', width: 12, kind: 'percent', value: (m) => m.share / 100 },
      { header: 'শেষ জমা', width: 16, kind: 'date', value: (m) => m.lastPaidOn },
    ];
    downloadXlsx(
      `fee-report-${periodRange.from ?? 'all'}.xlsx`,
      buildXlsx('Fee Report', columns, memberSummaries, {
        decimalPlaces: getDecimalPlaces(),
        dateFormat: getDateFormat(),
      }),
    );
    toast.success('রিপোর্ট Excel-এ ডাউনলোড হয়েছে');
  };

  if (authLoading || loading) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 bg-somity-bg">
        <Loader2 className="h-8 w-8 animate-spin text-somity-primary" />
        <p className="text-sm text-somity-muted">রিপোর্ট লোড হচ্ছে…</p>
      </div>
    );
  }

  const kpis = [
    {
      label: 'মোট সংগ্রহ', value: fmt(totalAmount),
      sub: `${periodRange.label} · ${scopeLabel}`, icon: HandCoins,
      card: 'bg-[#e6f4ec] border-t-somity-primary-accent', valueCls: 'text-somity-primary',
    },
    {
      label: 'জমা (entry)', value: String(groups.length),
      sub: `${totalMonths} মাসের ফি`, icon: BarChart3,
      card: 'bg-somity-info-soft border-t-somity-info', valueCls: 'text-somity-info',
    },
    {
      label: 'গড় জমা (প্রতি entry)', value: fmt(avgEntry),
      sub: groups.length ? 'মোট ÷ entry সংখ্যা' : 'এই সময়ে জমা নেই', icon: TrendingUp,
      card: 'bg-somity-warning-soft border-t-somity-warning', valueCls: 'text-somity-warning-text',
    },
    {
      label: isPlainMember ? 'আপনার মোট মাস' : 'জমা দিয়েছেন',
      value: isPlainMember ? String(totalMonths) : `${memberSummaries.length} জন`,
      sub: isPlainMember ? 'সম্পন্ন জমা থেকে' : 'এই সময়কালে', icon: isPlainMember ? UserRound : Users,
      card: 'bg-[#f3e8fd] border-t-purple-500', valueCls: 'text-purple-700',
    },
  ];

  const breakdownCard = (
    title: string,
    icon: React.ReactNode,
    items: ReturnType<typeof breakdown>,
    emptyText: string,
  ) => (
    <section className="somity-card somity-card-accent p-5">
      <h3 className="mb-4 flex items-center gap-2 font-semibold text-somity-text">{icon}{title}</h3>
      {items.length === 0 ? (
        <p className="text-sm text-somity-muted">{emptyText}</p>
      ) : (
        <ul className="space-y-3.5">
          {items.map((it) => (
            <li key={it.key}>
              <div className="mb-1 flex items-baseline justify-between gap-3">
                <span className="truncate text-sm font-medium text-somity-text-secondary">{it.label}</span>
                <span className="whitespace-nowrap text-sm font-semibold text-somity-text">
                  {fmt(it.amount)}
                  <span className="ml-1.5 text-xs font-normal text-somity-muted">{it.pct.toFixed(1)}%</span>
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-somity-surface-muted">
                <div className="h-full rounded-full bg-somity-primary-accent" style={{ width: `${Math.max(it.pct, it.amount > 0 ? 2 : 0)}%` }} />
              </div>
              <span className={subCls}>{it.count} মাসের জমা</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <div className="min-h-screen bg-somity-bg px-4 py-6 sm:py-8">
      <div className="mx-auto max-w-7xl">
        {/* Header — reports-এর নিজস্ব সাজ: শিরোনাম বাঁয়ে, সময়কাল + export ডানে */}
        <header className="somity-card somity-card-accent mb-6 flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-somity-primary text-white">
              <BarChart3 className="h-6 w-6" />
            </span>
            <div>
              <h1 className="text-2xl font-bold text-somity-text">ফি রিপোর্ট</h1>
              <p className="mt-0.5 text-sm text-somity-muted">
                {scopeLabel} · শুধু সম্পন্ন জমা · {periodRange.label}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <div className="flex flex-wrap gap-1 rounded-xl bg-somity-surface-muted p-1" role="group" aria-label="সময়কাল">
              {PERIODS.map((p) => (
                <button
                  key={p.key}
                  onClick={() => setPeriod(p.key)}
                  className={`min-h-[44px] rounded-lg px-3 text-sm font-semibold transition ${
                    period === p.key
                      ? 'bg-somity-primary text-white shadow-sm'
                      : 'text-somity-text-tertiary hover:text-somity-primary'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            {period === 'customMonth' && (
              <input
                type="month"
                value={customMonth}
                onChange={(e) => e.target.value && setCustomMonth(e.target.value)}
                className={inputCls}
                aria-label="মাস বাছুন"
              />
            )}
            <button
              onClick={handleExportExcel}
              disabled={memberSummaries.length === 0}
              className="somity-btn-primary inline-flex items-center gap-2 px-4 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-4 w-4" /> Excel
            </button>
            <button
              onClick={() => window.print()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-somity-border-strong bg-white px-4 text-sm font-semibold text-somity-text-secondary transition hover:border-somity-primary-accent hover:text-somity-primary"
            >
              <Printer className="h-4 w-4" /> প্রিন্ট
            </button>
          </div>
        </header>

        {isPlainMember && ownIds.length === 0 && (
          <div className="mb-6 flex items-start gap-3 rounded-xl border border-t-4 border-somity-warning-border border-t-somity-warning bg-somity-warning-soft p-4 text-sm text-somity-warning-text">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            <p>আপনার অ্যাকাউন্টের সঙ্গে সদস্য রেকর্ড যুক্ত নেই, তাই আপনার জমা দেখানো যাচ্ছে না। অ্যাডমিনকে জানান।</p>
          </div>
        )}
        {rows.length >= ROW_LIMIT && (
          <div className="mb-6 flex items-start gap-3 rounded-xl border border-t-4 border-somity-warning-border border-t-somity-warning bg-somity-warning-soft p-4 text-sm text-somity-warning-text">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            <p>সর্বশেষ {ROW_LIMIT}টি জমার রেকর্ড থেকে রিপোর্ট তৈরি — এর আগের জমা এই হিসেবে নেই।</p>
          </div>
        )}

        {error ? (
          <div className="somity-card somity-card-accent-due flex flex-col items-center gap-3 p-10 text-center">
            <AlertTriangle className="h-8 w-8 text-somity-due" />
            <p className="text-sm text-somity-text-secondary">{error}</p>
            <button onClick={() => setReloadKey((k) => k + 1)} className="somity-btn-primary inline-flex items-center gap-2 px-4">
              <RotateCcw className="h-4 w-4" /> আবার চেষ্টা করুন
            </button>
          </div>
        ) : (
          <>
            {/* KPI */}
            <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {kpis.map((k) => (
                <section key={k.label} className={`rounded-xl border border-somity-border border-t-4 p-5 shadow-sm ${k.card}`}>
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-somity-text-tertiary">{k.label}</p>
                    <k.icon className="h-5 w-5 text-somity-faint" />
                  </div>
                  <p className={`mt-2 whitespace-nowrap text-2xl font-bold ${k.valueCls}`}>{k.value}</p>
                  <span className={subCls}>{k.sub}</span>
                </section>
              ))}
            </div>

            {/* Trend + breakdown */}
            <div className="mb-6 grid grid-cols-1 gap-6 xl:grid-cols-3">
              <section className="somity-card somity-card-accent p-5 xl:col-span-2">
                <div className="mb-1 flex items-center justify-between gap-3">
                  <h2 className="flex items-center gap-2 font-semibold text-somity-text">
                    <TrendingUp className="h-5 w-5 text-somity-primary" /> মাসিক সংগ্রহ
                  </h2>
                  <span className="inline-flex items-center gap-1 text-xs text-somity-muted">
                    <CalendarRange className="h-4 w-4" /> শেষ ১২ মাস · {scopeLabel}
                  </span>
                </div>
                <p className="mb-5 text-xs text-somity-muted">জমার তারিখ অনুযায়ী, শুধু সম্পন্ন জমা</p>
                {trendMax === 0 ? (
                  <p className="py-10 text-center text-sm text-somity-muted">এই সময়ে কোনো সম্পন্ন জমা নেই।</p>
                ) : (
                  <div className="flex h-52 items-end gap-2 sm:gap-3">
                    {trend.map((t) => {
                      const inPeriod = (!periodRange.from || t.ym >= periodRange.from) && (!periodRange.to || t.ym <= periodRange.to);
                      return (
                        <div key={t.ym} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2" title={`${formatMonthBn(t.ym)}: ${fmt(t.amount)}`}>
                          <span className="hidden whitespace-nowrap text-[11px] font-semibold text-somity-text-tertiary lg:block">
                            {t.amount > 0 ? fmt(t.amount) : ''}
                          </span>
                          <div
                            className={`w-full max-w-12 rounded-t-lg transition-all ${inPeriod ? 'bg-somity-primary' : 'bg-somity-primary-border'}`}
                            style={{ height: `${Math.max((t.amount / trendMax) * 72, t.amount > 0 ? 3 : 1)}%` }}
                          />
                          <span className="whitespace-nowrap text-[11px] text-somity-muted">
                            {formatMonthBn(t.ym).split(' ')[0].slice(0, 4)}
                            <span className="block text-center">{t.ym.slice(2, 4)}</span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <div className="space-y-6">
                {breakdownCard('মাধ্যম অনুযায়ী', <HandCoins className="h-5 w-5 text-somity-primary" />, byMethod, 'এই সময়কালে জমা নেই।')}
              </div>
            </div>

            <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
              {breakdownCard('কালেক্টর অনুযায়ী', <UserRound className="h-5 w-5 text-somity-primary" />, byCollector, 'এই সময়কালে জমা নেই।')}
              {breakdownCard('টাকা কোথায় জমা হয়েছে', <Landmark className="h-5 w-5 text-somity-primary" />, byDestination, 'এই সময়কালে জমা নেই।')}
            </div>

            {/* সদস্যভিত্তিক সারাংশ */}
            <section className="somity-card overflow-hidden">
              <div className="flex items-center justify-between gap-3 bg-[#fff7e6] px-5 py-3.5">
                <h2 className="font-semibold text-somity-warning-text">
                  {isPlainMember ? 'আপনার সারাংশ' : 'সদস্যভিত্তিক সারাংশ'}
                </h2>
                <span className="whitespace-nowrap text-sm text-somity-text-tertiary">
                  {periodRange.label} · {memberSummaries.length} জন
                </span>
              </div>
              {memberSummaries.length === 0 ? (
                <p className="px-5 py-14 text-center text-sm text-somity-muted">
                  {periodRange.label}-এ কোনো সম্পন্ন জমা পাওয়া যায়নি। অন্য সময়কাল বেছে দেখুন।
                </p>
              ) : (
                <>
                  {/* Desktop table */}
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full min-w-[820px] border-collapse">
                      <thead>
                        <tr className="bg-somity-primary text-left text-xs font-semibold uppercase tracking-wide text-white">
                          <th className="whitespace-nowrap px-5 py-3.5 text-left">সদস্য</th>
                          <th className="whitespace-nowrap px-5 py-3.5 text-left">জমা (entry)</th>
                          <th className="whitespace-nowrap px-5 py-3.5 text-left">মাস</th>
                          <th className="whitespace-nowrap px-5 py-3.5 text-left">মোট জমা</th>
                          <th className="whitespace-nowrap px-5 py-3.5 text-left">মোটের অংশ</th>
                          <th className="whitespace-nowrap px-5 py-3.5 text-left">শেষ জমা</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-somity-border-soft">
                        {memberSummaries.map((m) => (
                          <tr key={m.memberId} className="transition hover:bg-somity-surface">
                            <td className="whitespace-nowrap px-5 py-3.5">
                              <span className="block whitespace-nowrap font-semibold text-somity-text">{m.name}</span>
                              <span className={subCls}>{m.number || '—'}</span>
                            </td>
                            <td className="whitespace-nowrap px-5 py-3.5 text-left text-somity-text-secondary">{m.entries}</td>
                            <td className="whitespace-nowrap px-5 py-3.5 text-left text-somity-text-secondary">{m.months} মাস</td>
                            <td className="whitespace-nowrap px-5 py-3.5 text-left font-semibold text-somity-primary">{fmt(m.total)}</td>
                            <td className="whitespace-nowrap px-5 py-3.5 text-left">
                              <span className="flex items-center gap-2">
                                <span className="h-2 w-20 overflow-hidden rounded-full bg-somity-surface-muted">
                                  <span className="block h-full rounded-full bg-somity-primary-accent" style={{ width: `${Math.min(m.share, 100)}%` }} />
                                </span>
                                <span className="text-sm text-somity-text-secondary">{m.share.toFixed(1)}%</span>
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-5 py-3.5 text-left text-somity-text-secondary">{fmtDate(m.lastPaidOn)}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t-2 border-somity-border bg-somity-primary-soft font-semibold text-somity-text">
                          <td className="whitespace-nowrap px-5 py-3.5 text-left">মোট</td>
                          <td className="whitespace-nowrap px-5 py-3.5 text-left">{groups.length}</td>
                          <td className="whitespace-nowrap px-5 py-3.5 text-left">{totalMonths} মাস</td>
                          <td className="whitespace-nowrap px-5 py-3.5 text-left text-somity-primary">{fmt(totalAmount)}</td>
                          <td className="whitespace-nowrap px-5 py-3.5 text-left">100%</td>
                          <td className="px-5 py-3.5" />
                        </tr>
                      </tfoot>
                    </table>
                  </div>

                  {/* Mobile cards */}
                  <ul className="divide-y divide-somity-border-soft md:hidden">
                    {memberSummaries.map((m) => (
                      <li key={m.memberId} className="border-l-4 border-l-somity-primary-accent px-5 py-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-somity-text">{m.name}</p>
                            <span className={subCls}>{m.number || '—'}</span>
                          </div>
                          <div className="text-right">
                            <p className="whitespace-nowrap font-bold text-somity-primary">{fmt(m.total)}</p>
                            <span className={subCls}>{m.share.toFixed(1)}%</span>
                          </div>
                        </div>
                        <p className="mt-2 text-xs text-somity-muted">
                          {m.entries} entry · {m.months} মাস · শেষ জমা {fmtDate(m.lastPaidOn)}
                        </p>
                        <div className="mt-2 h-2 overflow-hidden rounded-full bg-somity-surface-muted">
                          <div className="h-full rounded-full bg-somity-primary-accent" style={{ width: `${Math.min(m.share, 100)}%` }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>

            <p className="mt-4 text-xs text-somity-muted">
              হিসাবের নিয়ম: শুধু সম্পন্ন (completed) মাসিক চাঁদা, জমার তারিখ অনুযায়ী সময়কাল ধরা হয়।
              বহু মাসের এক entry একটাই জমা হিসেবে গোনা হয়। বকেয়া দেখতে Member Dues / Collection Status দেখুন।
            </p>
          </>
        )}
      </div>
    </div>
  );
};

export default ContributionReports;
