// src/modules/contributions/pages/index.tsx
// Contribution Overview — visual dashboard (Nazrul 2026-12-31):
// data অল্প অল্প করে visual-এ (donut / bar chart / member chip grid),
// বড় table নয়; পুরোটা দেখতে "আরো দেখুন" দিয়ে বড় page-এ যাওয়া।
// সবার জন্য খোলা — সদস্যরাও মোট জমা/বকেয়া দেখবে, যাতে বকেয়া
// সদস্যরা অনুপ্রাণিত হয় (2026-12-29)। হিসাব Member Dues-এর একই
// cycle হিসাব (getAllMembersCycleWealth)। Design: THEME.md +
// FORMAT.md; chart pure SVG/CSS, নতুন library নয়।
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, ArrowRight, BarChart3, CalendarDays, CheckCircle2,
  ClipboardCheck, HandCoins, History, Loader2, PlusCircle,
  ReceiptText, RotateCcw, Users, Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useSomitySettings } from '../../../app/context/SomitySettingsProvider';
import {
  cycleMonthList,
  getAllMembersCycleWealth,
  type CycleWealth,
} from '../services/feeCycleService';
import {
  getContributionHistory,
  DESTINATION_LABELS,
  type ContributionHistoryRow,
  type DestinationType,
} from '../services/contributionEntryService';
import { summaryService } from '../services/summaryService';
import { claimService } from '../services/claimService';
import type { ClaimStats } from '../types/claims';
import { formatMonthBn } from '../../../utils/formatters/formatService';

const ENTRY_ROLES = ['super_admin', 'admin', 'cashier', 'collector'];
const STAFF_ROLES = ['admin', 'president', 'manager', 'cashier', 'accountant', 'collector', 'super_admin'];
// Member Dues (/members/ledger) guard/menu roles — collector নেই
const DUES_ROLES = ['admin', 'president', 'manager', 'cashier', 'accountant', 'super_admin'];
// Collection Status guard/menu roles
const COLLECTION_ROLES = ['super_admin', 'admin', 'president', 'manager', 'accountant'];

const METHOD_LABELS: Record<string, string> = {
  cash: 'নগদ',
  bank: 'ব্যাংক',
  bikash: 'বিকাশ',
  nogod: 'নগদ (Nagad)',
  rocket: 'রকেট',
};

// Donut segment রঙ — theme token-এরই মান (SVG stroke-এ var() চলে)
const SEGMENT_COLORS = [
  'rgb(var(--color-somity-primary))',
  'rgb(var(--color-somity-advance))',
  'rgb(var(--color-somity-warning))',
  'rgb(var(--color-somity-primary-accent))',
];

interface MemberChip {
  wealth: CycleWealth;
  paidElapsed: number;
  advanceCount: number;
  rate: number;
  isOwn: boolean;
}

interface RecentEntry {
  key: string;
  memberName: string;
  memberNumber: string;
  period: string;
  amount: number;
  date: string | null;
  receiptId: string;
  method: string | null;
  status: string;
}

const periodLabel = (months: string[]): string => {
  if (!months.length) return '—';
  const sorted = [...months].sort();
  return sorted.length > 1
    ? `${formatMonthBn(sorted[0])} – ${formatMonthBn(sorted[sorted.length - 1])} · ${sorted.length} মাস`
    : formatMonthBn(sorted[0]);
};

// এক entry (batch) = এক record — History-র একই grouped নিয়ম
function groupRecent(rows: ContributionHistoryRow[], limit: number): RecentEntry[] {
  const groups = new Map<string, ContributionHistoryRow[]>();
  const order: string[] = [];
  for (const r of rows) {
    if (r.type !== 'monthly_fee' || r.status === 'cancelled') continue;
    const key = r.batchId ?? r.id;
    if (!groups.has(key)) { groups.set(key, []); order.push(key); }
    groups.get(key)!.push(r);
  }
  return order.slice(0, limit).map((key) => {
    const group = groups.get(key)!;
    const head = group[0];
    return {
      key,
      memberName: head.memberName,
      memberNumber: head.memberNumber,
      period: periodLabel(group.map((g) => g.feeMonth).filter(Boolean) as string[]),
      amount: group.reduce((s, g) => s + g.amount, 0),
      date: head.date,
      receiptId: head.receiptNumber ?? head.batchId ?? head.id,
      method: head.paymentMethod,
      status: head.status,
    };
  });
}

const ymOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const addMonths = (ym: string, n: number) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return ymOf(d);
};
const shortMonthBn = (ym: string) => formatMonthBn(ym).replace(/ \d{4}$/, '');

/** সংগ্রহের হার donut — মাঝখানে বড় % */
const RateDonut: React.FC<{ rate: number }> = ({ rate }) => {
  const r = 52;
  const c = 2 * Math.PI * r;
  const filled = (Math.min(100, Math.max(0, rate)) / 100) * c;
  return (
    <div className="relative h-32 w-32 shrink-0" role="img" aria-label={`সংগ্রহের হার ${rate}%`}>
      <svg viewBox="0 0 128 128" className="h-full w-full -rotate-90">
        <circle cx="64" cy="64" r={r} fill="none" strokeWidth="14"
          stroke="rgb(var(--color-somity-surface-muted))" />
        <circle cx="64" cy="64" r={r} fill="none" strokeWidth="14" strokeLinecap="round"
          stroke="rgb(var(--color-somity-primary-accent))"
          strokeDasharray={`${filled} ${c - filled}`} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-3xl font-bold text-somity-primary">{rate}%</span>
        <span className="text-xs text-somity-muted">সংগ্রহের হার</span>
      </div>
    </div>
  );
};

/** টাকা কোথায় আছে — segment donut + legend */
const MoneyDonut: React.FC<{
  segments: { key: string; label: string; amount: number; pct: number }[];
  fmt: (n: number) => string;
}> = ({ segments, fmt }) => {
  const r = 44;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 112 112" className="h-28 w-28 shrink-0 -rotate-90" role="img" aria-label="টাকা কোথায় আছে">
        <circle cx="56" cy="56" r={r} fill="none" strokeWidth="16"
          stroke="rgb(var(--color-somity-surface-muted))" />
        {segments.map((s, i) => {
          const len = (s.pct / 100) * c;
          const el = (
            <circle key={s.key} cx="56" cy="56" r={r} fill="none" strokeWidth="16"
              stroke={SEGMENT_COLORS[i % SEGMENT_COLORS.length]}
              strokeDasharray={`${Math.max(0, len - 2)} ${c - len + 2}`}
              strokeDashoffset={-offset}>
              <title>{`${s.label}: ${fmt(s.amount)} (${s.pct}%)`}</title>
            </circle>
          );
          offset += len;
          return el;
        })}
      </svg>
      <ul className="min-w-0 flex-1 space-y-2">
        {segments.map((s, i) => (
          <li key={s.key} className="flex items-center justify-between gap-2 text-sm">
            <span className="flex min-w-0 items-center gap-2 text-somity-text-secondary">
              <span className="h-3 w-3 shrink-0 rounded-full"
                style={{ backgroundColor: SEGMENT_COLORS[i % SEGMENT_COLORS.length] }} />
              <span className="truncate">{s.label}</span>
            </span>
            <span className="shrink-0 whitespace-nowrap font-semibold text-somity-text">
              {s.pct}% <span className="block text-right text-xs font-normal text-somity-muted">{fmt(s.amount)}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};

const SeeMore: React.FC<{ to: string; label?: string }> = ({ to, label = 'আরো দেখুন' }) => (
  <Link
    to={to}
    className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-somity-primary hover:bg-somity-primary-soft"
  >
    {label} <ArrowRight className="h-4 w-4" />
  </Link>
);

const SectionCard: React.FC<{
  title: React.ReactNode;
  sub?: string;
  seeMoreTo?: string;
  children: React.ReactNode;
}> = ({ title, sub, seeMoreTo, children }) => (
  <section className="rounded-2xl border border-somity-border border-t-4 border-t-somity-primary bg-white p-5 shadow-sm">
    <div className="mb-4 flex items-start justify-between gap-2">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 font-semibold text-somity-text">{title}</h2>
        {sub && <p className="mt-0.5 text-xs text-somity-muted">{sub}</p>}
      </div>
      {seeMoreTo && <SeeMore to={seeMoreTo} />}
    </div>
    {children}
  </section>
);

const OverviewPage: React.FC = () => {
  const { somityInfo, userData, currentMember } = useAuth();
  const { formatAmount: fmtBDT, formatDate } = useSomitySettings();
  const role = userData?.role ?? '';
  const isPlainMember = role === 'member';
  const canEntry = ENTRY_ROLES.includes(role);
  const isStaff = STAFF_ROLES.includes(role);
  const canSeeDues = DUES_ROLES.includes(role);
  const canSeeCollection = COLLECTION_ROLES.includes(role);

  const [wealthRows, setWealthRows] = useState<CycleWealth[]>([]);
  const [historyRows, setHistoryRows] = useState<ContributionHistoryRow[]>([]);
  const [destinationTotals, setDestinationTotals] = useState<Record<string, number> | null>(null);
  const [thisMonth, setThisMonth] = useState(0);
  const [lastMonth, setLastMonth] = useState(0);
  const [claimStats, setClaimStats] = useState<ClaimStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const now = new Date();
        const thisStart = new Date(now.getFullYear(), now.getMonth(), 1);
        const thisEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        const lastStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const lastEnd = new Date(now.getFullYear(), now.getMonth(), 0);
        const [wealth, history, thisSummary, lastSummary] = await Promise.all([
          getAllMembersCycleWealth(),
          // trend chart-এর জন্য যথেষ্ট row (8 সদস্যের আকারে বহু মাস)
          getContributionHistory(500),
          summaryService.getSummaryByDateRange(thisStart, thisEnd),
          summaryService.getSummaryByDateRange(lastStart, lastEnd),
        ]);
        if (!alive) return;
        setWealthRows(wealth);
        setHistoryRows(history.rows);
        setThisMonth(thisSummary.totalAmount);
        setLastMonth(lastSummary.totalAmount);
        // টাকা কোথায় আছে + দাবির সংখ্যা সহায়ক তথ্য — ব্যর্থ হলে
        // মূল পেজ আটকাবে না, ওই card-টাই দেখাবে না
        summaryService.getCollectionStatusSummary()
          .then((d) => { if (alive) setDestinationTotals(d.destinationTotals); })
          .catch((err) => console.error('overview destination load failed:', err));
        if (isStaff) {
          claimService.getStats()
            .then((s) => { if (alive) setClaimStats(s); })
            .catch((err) => console.error('overview claim stats load failed:', err));
        }
      } catch (err) {
        console.error('overview load failed:', err);
        if (alive) {
          setError(err instanceof Error && err.message ? err.message : 'তথ্য লোড করতে ব্যর্থ হয়েছে।');
          toast.error('Overview লোড করতে ব্যর্থ');
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
    // isStaff role বদলালে দাবির card আবার যাচাই হবে
  }, [reloadKey, isStaff]);

  const cycle = wealthRows[0]?.cycle ?? null;
  const elapsedMonths = useMemo(() => (cycle ? cycleMonthList(cycle) : []), [cycle]);
  const currentMonthKey = elapsedMonths[elapsedMonths.length - 1] ?? '';

  const memberChips = useMemo<MemberChip[]>(() => {
    const elapsed = elapsedMonths.length;
    return wealthRows
      .map((wealth) => {
        const paidElapsed = elapsed - wealth.dueMonths.length;
        return {
          wealth,
          paidElapsed,
          advanceCount: wealth.paidMonths.filter((m) => m > currentMonthKey).length,
          rate: elapsed > 0 ? Math.round((paidElapsed / elapsed) * 100) : 100,
          isOwn:
            (!!userData?.memberId && wealth.memberId === userData.memberId) ||
            (!!currentMember?.memberId && wealth.memberNumber === currentMember.memberId),
        };
      })
      // সম্পূর্ণ পরিশোধ আগে (অনুপ্রেরণা), তারপর বকেয়া কম থেকে বেশি
      .sort((a, b) =>
        a.wealth.dueAmount - b.wealth.dueAmount ||
        (a.wealth.memberNumber ?? '').localeCompare(b.wealth.memberNumber ?? ''));
  }, [wealthRows, elapsedMonths, currentMonthKey, userData?.memberId, currentMember?.memberId]);

  const recent = useMemo(() => groupRecent(historyRows, 3), [historyRows]);

  // শেষ ১২ মাসের মাসিক সংগ্রহ (জমার তারিখ অনুযায়ী, শুধু সম্পন্ন)
  const trend = useMemo(() => {
    const endYm = ymOf(new Date());
    const months = Array.from({ length: 12 }, (_, i) => addMonths(endYm, i - 11));
    const sums = new Map(months.map((m) => [m, 0]));
    historyRows.forEach((r) => {
      if (r.type !== 'monthly_fee' || r.status !== 'completed' || !r.date) return;
      const ym = r.date.slice(0, 7);
      if (sums.has(ym)) sums.set(ym, (sums.get(ym) ?? 0) + r.amount);
    });
    return months.map((ym) => ({ ym, amount: sums.get(ym) ?? 0 }));
  }, [historyRows]);
  const trendMax = Math.max(...trend.map((t) => t.amount), 0);

  const totalCollected = memberChips.reduce((s, r) => s + r.wealth.cycleSavings, 0);
  const totalDue = memberChips.reduce((s, r) => s + r.wealth.dueAmount, 0);
  const expectedSoFar = memberChips.reduce((s, r) => s + elapsedMonths.length * r.wealth.monthlyFee, 0);
  const overallRate = expectedSoFar > 0
    ? Math.round(((expectedSoFar - totalDue) / expectedSoFar) * 100)
    : 100;
  const fullyPaidCount = memberChips.filter((r) => r.wealth.dueAmount <= 0).length;
  const dueCount = memberChips.length - fullyPaidCount;

  const moneySegments = useMemo(() => {
    if (!destinationTotals) return [];
    const total = Object.values(destinationTotals).reduce((s, v) => s + v, 0);
    if (total <= 0) return [];
    return Object.entries(destinationTotals)
      .filter(([, amount]) => amount > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([key, amount]) => ({
        key,
        label: DESTINATION_LABELS[key as DestinationType] ?? 'অন্যান্য',
        amount,
        pct: Math.round((amount / total) * 100),
      }));
  }, [destinationTotals]);

  if (loading) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-3 bg-somity-bg">
        <Loader2 className="h-10 w-10 animate-spin text-somity-primary" />
        <p className="text-sm text-somity-muted">Overview লোড হচ্ছে…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-full bg-somity-bg px-4 py-6">
        <div className="mx-auto max-w-2xl rounded-2xl border border-somity-border border-t-4 border-t-somity-due bg-white p-6 text-center shadow-sm">
          <AlertTriangle className="mx-auto mb-3 h-10 w-10 text-somity-due" />
          <p className="font-semibold text-somity-text">তথ্য লোড করা যায়নি</p>
          <p className="mt-1 text-sm text-somity-muted">{error}</p>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-somity-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-somity-primary-dark"
          >
            <RotateCcw className="h-4 w-4" /> আবার চেষ্টা করুন
          </button>
        </div>
      </div>
    );
  }

  // "আরো দেখুন" গন্তব্য role অনুযায়ী — dead-end নয়
  const memberSeeMore = canSeeDues ? '/members/ledger' : '/contributions/reports';

  const quickActions = [
    ...(canEntry
      ? [{ to: '/contributions/entry', label: 'নতুন জমা', icon: <PlusCircle className="h-5 w-5" />, cls: 'bg-somity-primary text-white hover:bg-somity-primary-dark' }]
      : []),
    ...(isPlainMember
      ? [{ to: '/contributions/claim', label: 'ফি দাবি', icon: <HandCoins className="h-5 w-5" />, cls: 'bg-somity-primary text-white hover:bg-somity-primary-dark' }]
      : []),
    { to: '/contributions/history', label: 'ইতিহাস', icon: <History className="h-5 w-5" />, cls: 'bg-white text-somity-primary border border-somity-border hover:bg-somity-surface' },
    { to: '/contributions/reports', label: 'রিপোর্ট', icon: <BarChart3 className="h-5 w-5" />, cls: 'bg-white text-somity-primary border border-somity-border hover:bg-somity-surface' },
  ];

  const kpis = [
    {
      label: 'মোট সংগৃহীত',
      value: fmtBDT(totalCollected),
      sub: cycle ? `Cycle ${cycle.cycleNumber} · অগ্রিমসহ` : 'মাসিক চাঁদা জমা',
      cls: 'border-t-somity-primary-accent bg-somity-primary-soft',
      valueCls: 'text-somity-primary',
    },
    {
      label: 'মোট বকেয়া',
      value: fmtBDT(totalDue),
      sub: dueCount > 0 ? `${dueCount} জন সদস্যের বকেয়া` : 'কারো বকেয়া নেই',
      cls: 'border-t-somity-due bg-somity-due-soft',
      valueCls: 'text-somity-due-dark',
    },
    {
      label: 'এই মাসে জমা',
      value: fmtBDT(thisMonth),
      sub: `গত মাসে ${fmtBDT(lastMonth)}`,
      cls: 'border-t-somity-info bg-somity-info-soft',
      valueCls: 'text-somity-info',
    },
    {
      label: 'সম্পূর্ণ পরিশোধ',
      value: `${fullyPaidCount} / ${memberChips.length} জন`,
      sub: 'বকেয়া নেই এমন সদস্য',
      // lavender accent — History-র pastel card, theme-এর বাইরে শুধু এই accent
      cls: 'border-t-purple-500 bg-purple-100',
      valueCls: 'text-purple-700',
    },
  ];

  return (
    <div className="min-h-full bg-somity-bg px-4 py-6">
      <div className="mx-auto max-w-7xl space-y-5">
        {/* Header */}
        <div className="rounded-2xl border-l-4 border-l-somity-warning-border-strong bg-gradient-to-r from-somity-primary-dark via-somity-primary to-somity-primary-light px-5 py-5 text-white shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold">চাঁদা Overview</h1>
              <p className="mt-1 text-sm text-white/85">
                {somityInfo?.name || 'সমিতি'}
                {cycle && <> · Cycle {cycle.cycleNumber} ({formatDate(cycle.startDate)} – {formatDate(cycle.endDate)}) · মাসিক চাঁদা {fmtBDT(cycle.monthlyFee)}</>}
              </p>
            </div>
            <span className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm">
              <CalendarDays className="h-4 w-4" /> {formatDate(new Date())}
            </span>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {quickActions.map((a) => (
              <Link
                key={a.to}
                to={a.to}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors ${a.cls}`}
              >
                {a.icon} {a.label}
              </Link>
            ))}
          </div>
        </div>

        {memberChips.length === 0 ? (
          <div className="rounded-2xl border border-somity-border border-t-4 border-t-somity-primary bg-white p-8 text-center shadow-sm">
            <Users className="mx-auto mb-3 h-10 w-10 text-somity-faint" />
            <p className="font-semibold text-somity-text">এখনো কোনো সক্রিয় সদস্য পাওয়া যায়নি</p>
            <p className="mt-1 text-sm text-somity-muted">সদস্য যোগ হলে এখানে সংগ্রহের সারাংশ দেখা যাবে।</p>
          </div>
        ) : (
          <>
            {/* KPI — ছোট কার্ড */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {kpis.map((k) => (
                <div key={k.label} className={`rounded-2xl border border-somity-border border-t-4 p-4 shadow-sm ${k.cls}`}>
                  <p className="text-sm text-somity-text-secondary">{k.label}</p>
                  <p className={`mt-1 whitespace-nowrap text-xl font-bold sm:text-2xl ${k.valueCls}`}>{k.value}</p>
                  <p className="mt-1 text-xs text-somity-muted">{k.sub}</p>
                </div>
              ))}
            </div>

            {/* Donut + মাসিক chart — পাশাপাশি ছোট visual */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
              <div className="lg:col-span-2">
                <SectionCard
                  title="সংগ্রহের অবস্থা"
                  sub={elapsedMonths.length
                    ? `${formatMonthBn(elapsedMonths[0])} – ${formatMonthBn(currentMonthKey)} · প্রাপ্য ${fmtBDT(expectedSoFar)}`
                    : 'চলতি মাস পর্যন্ত'}
                  seeMoreTo={memberSeeMore}
                >
                  <div className="flex items-center gap-4">
                    <RateDonut rate={overallRate} />
                    <ul className="min-w-0 flex-1 space-y-2.5 text-sm">
                      <li className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-somity-text-secondary">
                          <span className="h-3 w-3 rounded-full bg-somity-primary-accent" /> সংগৃহীত
                        </span>
                        <span className="whitespace-nowrap font-semibold text-somity-text">{fmtBDT(expectedSoFar - totalDue)}</span>
                      </li>
                      <li className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-somity-text-secondary">
                          <span className="h-3 w-3 rounded-full bg-somity-due" /> বকেয়া
                        </span>
                        <span className="whitespace-nowrap font-semibold text-somity-due-dark">{fmtBDT(totalDue)}</span>
                      </li>
                      <li className="border-t border-somity-border-soft pt-2 text-somity-text-secondary">
                        {fullyPaidCount} জন সম্পূর্ণ
                        {dueCount > 0 ? ` · ${dueCount} জনের বাকি` : ' · সবার সম্পূর্ণ'}
                      </li>
                    </ul>
                  </div>
                </SectionCard>
              </div>

              <div className="lg:col-span-3">
                <SectionCard
                  title={<><BarChart3 className="h-5 w-5 text-somity-primary" /> মাসিক সংগ্রহ</>}
                  sub="শেষ ১২ মাস · জমার তারিখ অনুযায়ী, শুধু সম্পন্ন জমা"
                  seeMoreTo="/contributions/reports"
                >
                  {trendMax === 0 ? (
                    <p className="py-8 text-center text-sm text-somity-muted">এই সময়ে কোনো জমা নেই।</p>
                  ) : (
                    <div className="flex h-40 items-end gap-1.5 sm:gap-2.5" role="img"
                      aria-label="শেষ ১২ মাসের মাসিক সংগ্রহের bar chart">
                      {trend.map((t) => (
                        <div key={t.ym} className="flex min-w-0 flex-1 flex-col items-center gap-1.5"
                          title={`${formatMonthBn(t.ym)}: ${fmtBDT(t.amount)}`}>
                          <div className="flex h-32 w-full items-end">
                            <div
                              className={`w-full rounded-t-md ${t.ym === ymOf(new Date()) ? 'bg-somity-primary' : 'bg-somity-primary-accent/60'}`}
                              style={{ height: `${Math.max((t.amount / trendMax) * 100, t.amount > 0 ? 4 : 1.5)}%` }}
                            />
                          </div>
                          <span className={`whitespace-nowrap text-[10px] sm:text-xs ${t.ym === ymOf(new Date()) ? 'font-bold text-somity-primary' : 'text-somity-muted'}`}>
                            {shortMonthBn(t.ym)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </SectionCard>
              </div>
            </div>

            {/* সদস্যদের অবস্থা — chip grid, বড় table নয় */}
            <SectionCard
              title={<><Users className="h-5 w-5 text-somity-primary" /> সদস্যদের চাঁদার অবস্থা</>}
              sub={`${elapsedMonths.length} মাসের হিসাব · সম্পূর্ণ পরিশোধ আগে`}
              seeMoreTo={memberSeeMore}
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {memberChips.map((r) => {
                  const due = r.wealth.dueAmount > 0;
                  const initial = (r.wealth.memberName ?? '?').trim().charAt(0) || '?';
                  return (
                    <Link
                      key={r.wealth.memberId}
                      to={memberSeeMore}
                      className={`flex min-h-[44px] items-center gap-3 rounded-2xl border p-3 transition-colors ${
                        r.isOwn
                          ? 'border-somity-primary bg-somity-primary-soft'
                          : 'border-somity-border bg-white hover:bg-somity-surface'
                      }`}
                    >
                      <span className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-base font-bold ${
                        due ? 'bg-somity-due-soft-strong text-somity-due-dark' : 'bg-somity-primary-soft-strong text-somity-primary'
                      }`}>
                        {initial}
                        {r.advanceCount > 0 && (
                          <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-white bg-somity-advance"
                            title={`${r.advanceCount} মাস অগ্রিম`} />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate font-semibold text-somity-text">{r.wealth.memberName ?? '—'}</span>
                          {r.isOwn && (
                            <span className="shrink-0 rounded-full bg-somity-primary px-1.5 py-0.5 text-[10px] font-semibold text-white">আপনি</span>
                          )}
                          {!due && <CheckCircle2 className="h-4 w-4 shrink-0 text-somity-primary" />}
                        </span>
                        <span className="block truncate text-xs text-somity-muted">
                          {r.wealth.memberNumber ?? '—'} · {r.paidElapsed}/{elapsedMonths.length} মাস
                        </span>
                        <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-somity-surface-muted">
                          <span className={`block h-full rounded-full ${due ? 'bg-somity-warning' : 'bg-somity-primary-accent'}`}
                            style={{ width: `${Math.min(100, Math.max(0, r.rate))}%` }} />
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        {due ? (
                          <>
                            <span className="block whitespace-nowrap text-sm font-bold text-somity-due-dark">{fmtBDT(r.wealth.dueAmount)}</span>
                            <span className="block text-xs text-somity-muted">বকেয়া</span>
                          </>
                        ) : r.advanceCount > 0 ? (
                          <>
                            <span className="block whitespace-nowrap text-sm font-bold text-somity-advance-deep">{r.advanceCount} মাস</span>
                            <span className="block text-xs text-somity-muted">অগ্রিম</span>
                          </>
                        ) : (
                          <span className="block whitespace-nowrap text-sm font-bold text-somity-primary">সম্পূর্ণ</span>
                        )}
                      </span>
                    </Link>
                  );
                })}
              </div>
              <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-somity-muted">
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-somity-primary-accent" /> সম্পূর্ণ পরিশোধ</span>
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-somity-due" /> বকেয়া আছে</span>
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-somity-advance" /> অগ্রিম জমা</span>
              </p>
            </SectionCard>

            {/* সাম্প্রতিক জমা (৩টা) + টাকা কোথায় / দাবি */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <SectionCard
                title={<><ReceiptText className="h-5 w-5 text-somity-primary" /> সাম্প্রতিক জমা</>}
                seeMoreTo="/contributions/history"
              >
                {recent.length === 0 ? (
                  <p className="py-4 text-sm text-somity-muted">এখনো কোনো জমা রেকর্ড হয়নি।</p>
                ) : (
                  <ul className="divide-y divide-somity-border-soft">
                    {recent.map((r) => (
                      <li key={r.key} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-somity-text">{r.memberName}</p>
                          <p className="truncate text-xs text-somity-muted">
                            {r.memberNumber} · {r.period}
                            {r.method ? ` · ${METHOD_LABELS[r.method] ?? r.method}` : ''}
                            {r.status === 'pending' ? ' · অপেক্ষমাণ' : ''}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="whitespace-nowrap font-semibold text-somity-primary">{fmtBDT(r.amount)}</p>
                          <p className="whitespace-nowrap text-xs text-somity-muted">{r.date ? formatDate(r.date) : ''}</p>
                        </div>
                        <Link
                          to={`/contributions/receipt/${encodeURIComponent(r.receiptId)}`}
                          className="inline-flex min-h-[44px] shrink-0 items-center rounded-xl border border-somity-border px-3 py-2 text-sm font-semibold text-somity-primary hover:bg-somity-primary-soft"
                        >
                          রসিদ
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </SectionCard>

              <div className="space-y-5">
                {moneySegments.length > 0 && (
                  <SectionCard
                    title={<><Wallet className="h-5 w-5 text-somity-primary" /> টাকা কোথায় আছে</>}
                    sub="চলতি cycle-এর মাসিক চাঁদা জমা"
                    seeMoreTo={canSeeCollection ? '/contributions/collection-status' : undefined}
                  >
                    <MoneyDonut segments={moneySegments} fmt={fmtBDT} />
                  </SectionCard>
                )}

                {isStaff && claimStats && (
                  <section className={`rounded-2xl border border-somity-border border-t-4 bg-white p-5 shadow-sm ${
                    claimStats.pendingCount > 0 ? 'border-t-somity-warning' : 'border-t-somity-primary'
                  }`}>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="flex items-center gap-2 font-semibold text-somity-text">
                          <ClipboardCheck className="h-5 w-5 text-somity-primary" /> ফি দাবি যাচাই
                        </h2>
                        <p className="mt-1 text-sm text-somity-text-secondary">
                          {claimStats.pendingCount > 0
                            ? `${claimStats.pendingCount}টি দাবি যাচাইয়ের অপেক্ষায় · ${fmtBDT(claimStats.pendingAmount)}`
                            : 'যাচাইয়ের অপেক্ষায় কোনো দাবি নেই'}
                        </p>
                        {claimStats.cashAwaitingConfirmCount > 0 && (
                          <p className="mt-0.5 text-xs text-somity-warning-text">
                            {claimStats.cashAwaitingConfirmCount}টি নগদ দাবিতে কালেক্টরের নিশ্চিতকরণ বাকি
                          </p>
                        )}
                      </div>
                      <SeeMore to="/contributions/claims" label="Fee Claims" />
                    </div>
                  </section>
                )}
              </div>
            </div>

            <p className="text-xs text-somity-muted">
              হিসাবের নিয়ম: বকেয়া চলতি cycle-এর শুরু থেকে চলতি মাস পর্যন্ত (Member Dues-এর একই হিসাব);
              মোট সংগৃহীতে অগ্রিম জমাও আছে; মাসিক chart জমার তারিখ অনুযায়ী, শুধু সম্পন্ন জমা।
            </p>
          </>
        )}
      </div>
    </div>
  );
};

export default OverviewPage;
