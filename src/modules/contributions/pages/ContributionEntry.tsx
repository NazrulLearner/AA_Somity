// src/modules/contributions/pages/ContributionEntry.tsx
// মাসিক চাঁদা জমা v2 — collector আলাদা select (Settings তালিকা থেকে),
// payment method + destination bank (সমিতির অফিসিয়াল / কালেক্টরের নিজের),
// একসঙ্গে একাধিক মাস, atomic batch save (record_contribution_batch RPC)।
// Entry যে দিচ্ছে সে created_by হিসেবে থাকে, collector নয়।
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle, Banknote, Building2, CalendarCheck2,
  HandCoins, Landmark, Loader2, Save, Search, Smartphone,
  UserCheck, Users, Wallet, X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../../app/providers/AuthProvider';
import {
  CYCLE_SQL_BANNER_BN,
  cycleMonthList,
  getActiveCycle,
  getMemberCycleWealth,
  getRecentContributions,
  monthsBetween,
  type CycleWealth,
  type FeeCycle,
} from '../services/feeCycleService';
import {
  CONTRIBUTION_V2_SQL_BANNER_BN,
  PAYMENT_METHOD_LABELS,
  bankBelongsToCollector,
  loadContributionEntryOptions,
  recordContributionBatch,
  type ContributionEntryOptions,
  type DestinationType,
  type EntryBankAccount,
  type EntryCollector,
  type EntryMember,
  type PaymentMethod,
} from '../services/contributionEntryService';

const BN_MONTHS = [
  'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
  'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
];
const SUBMIT_ROLES = ['super_admin', 'admin', 'cashier', 'collector']; // Nazrul 2026-12-29

const fmtBDT = (n: number) => `৳${Math.round(n || 0).toLocaleString('en-US')}`;
const monthLabelBn = (ym: string): string => {
  const [y, m] = String(ym).split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return String(ym);
  return `${BN_MONTHS[m - 1]} ${y}`;
};
const monthShortBn = (ym: string): string => {
  const [y, m] = String(ym).split('-').map(Number);
  return m >= 1 && m <= 12 ? `${BN_MONTHS[m - 1]} ${String(y).slice(2)}` : ym;
};
const currentYearMonth = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};
const fallbackMonths = (upTo: string): string[] => {
  const out: string[] = [];
  const cur = new Date(2026, 6, 1);
  const [ey, em] = upTo.split('-').map(Number);
  const end = new Date(ey, (em || 1) - 1, 1);
  while (cur <= end) {
    out.push(`${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}`);
    cur.setMonth(cur.getMonth() + 1);
  }
  return out;
};

interface RecentRow { key: string; memberLabel: string; monthLabel: string; amount: number; dateLabel: string; receiptNumber: string | null }
// এক entry (batch) এক লাইনে: "অক্টোবর 2026 – ডিসেম্বর 2026 · 3 মাস · ৳4,500"
const normalizeRecent = (rows: unknown): RecentRow[] => {
  if (!Array.isArray(rows)) return [];
  const groups = new Map<string, Record<string, any>[]>();
  const order: string[] = [];
  rows.forEach((raw, i) => {
    const r = (raw ?? {}) as Record<string, any>;
    const key = String(r.batchId ?? r.batch_id ?? r.id ?? i);
    if (!groups.has(key)) { groups.set(key, []); order.push(key); }
    groups.get(key)!.push(r);
  });
  return order.slice(0, 5).map((key) => {
    const list = groups.get(key)!;
    const sorted = [...list].sort((a, b) =>
      String(a.feeMonth ?? a.fee_month ?? '').localeCompare(String(b.feeMonth ?? b.fee_month ?? '')));
    const r = sorted[0];
    const months = sorted
      .map((x) => String(x.feeMonth ?? x.fee_month ?? '').slice(0, 7))
      .filter((m) => /^\d{4}-\d{2}$/.test(m));
    const d = r.date ? new Date(r.date) : null;
    return {
      key,
      memberLabel: r.memberName ? (r.memberNumber ? `${r.memberName} (${r.memberNumber})` : r.memberName) : (r.memberNumber ? `সদস্য ${r.memberNumber}` : 'সদস্য'),
      monthLabel: months.length > 1
        ? `${monthLabelBn(months[0])} – ${monthLabelBn(months[months.length - 1])} · ${months.length} মাস`
        : months.length === 1 ? monthLabelBn(months[0]) : '—',
      amount: sorted.reduce((sum, x) => sum + Number(x.amount ?? 0), 0),
      dateLabel: d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('bn-BD') : '—',
      receiptNumber: r.receiptNumber ?? r.receipt_number ?? null,
    };
  });
};

const inputCls =
  'w-full rounded-xl border border-gray-300 bg-white px-3 py-3 text-base focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/20 disabled:bg-gray-100';
const labelCls = 'mb-1 block text-sm font-medium text-gray-700';

const ContributionEntry: React.FC = () => {
  const { user, userData, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const role = userData?.role ?? user?.role ?? '';
  const canSubmit = SUBMIT_ROLES.includes(role);

  const [cycle, setCycle] = useState<FeeCycle | null>(null);
  const [cycleMissing, setCycleMissing] = useState(false);
  const [options, setOptions] = useState<ContributionEntryOptions | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<EntryMember | null>(null);
  const [wealth, setWealth] = useState<CycleWealth | null>(null);
  const [wealthLoading, setWealthLoading] = useState(false);

  const [monthCount, setMonthCount] = useState(1);
  const [collectorUuid, setCollectorUuid] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [bankDestination, setBankDestination] = useState<'somity_bank' | 'collector_bank'>('somity_bank');
  const [bankAccountId, setBankAccountId] = useState('');
  const [reference, setReference] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [recent, setRecent] = useState<RecentRow[]>([]);
  const [recentLoading, setRecentLoading] = useState(true);
  const [recentError, setRecentError] = useState<string | null>(null);
  const batchIdRef = useRef<string>(crypto.randomUUID());

  const migrationMissing = options?.migrationMissing ?? false;
  const blocked = cycleMissing || migrationMissing;

  const loadRecent = useCallback(async () => {
    setRecentLoading(true);
    setRecentError(null);
    try { setRecent(normalizeRecent(await getRecentContributions(5))); }
    catch (err) {
      console.error('recent contributions load failed:', err);
      setRecent([]);
      setRecentError('সাম্প্রতিক জমা লোড করা যায়নি।');
    } finally { setRecentLoading(false); }
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [cycleRes, opts] = await Promise.all([getActiveCycle(), loadContributionEntryOptions()]);
        if (!alive) return;
        setCycle(cycleRes.cycle ?? null);
        setCycleMissing(Boolean(cycleRes.missingTable));
        setOptions(opts);
        if (opts.allowedPaymentMethods.length && !opts.allowedPaymentMethods.includes('cash')) {
          setPaymentMethod(opts.allowedPaymentMethods[0]);
        }
        if (!cycleRes.missingTable) void loadRecent();
      } catch (err: any) {
        console.error('contribution entry load failed:', err);
        if (alive) setLoadError(err?.message || 'তথ্য লোড করতে ব্যর্থ হয়েছে।');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [loadRecent]);

  const loadWealth = useCallback(async (member: EntryMember) => {
    setWealthLoading(true);
    try {
      const w = await getMemberCycleWealth(member.id);
      setWealth(w);
      setMonthCount(1);
    } catch (err) {
      console.error('getMemberCycleWealth failed:', err);
      setWealth(null);
      toast.error('সদস্যের বকেয়া তথ্য লোড করতে ব্যর্থ হয়েছে।');
    } finally { setWealthLoading(false); }
  }, []);

  const members = options?.members ?? [];
  // Search না করলে তালিকা দেখানো হয় না — শুধু field-টাই থাকে (2026-12-30)।
  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return members
      .filter((m) => m.name.toLowerCase().includes(q) || m.memberNumber.toLowerCase().includes(q))
      .slice(0, 20);
  }, [members, search]);

  const monthOptions = useMemo<string[]>(() => {
    const upTo = currentYearMonth();
    if (cycle) {
      try {
        const list = cycleMonthList(cycle, new Date());
        if (list.length) return list.filter((m) => m <= upTo);
      } catch { /* fallback */ }
    }
    return fallbackMonths(upTo);
  }, [cycle]);

  const paidSet = useMemo(() => new Set(wealth?.paidMonths ?? []), [wealth]);
  const dueMonths = useMemo(
    () => monthOptions.filter((m) => !paidSet.has(m)),
    [monthOptions, paidSet],
  );

  // From Month = পরের অপরিশোধিত মাস (auto) — বকেয়া থাকলে সেখান থেকে,
  // বকেয়া না থাকলে অগ্রিম মাস থেকে। To Month চলতি মাস পেরিয়ে cycle-এর
  // ভেতরে ভবিষ্যৎ মাস পর্যন্ত যেতে পারে (বকেয়া + অগ্রিম একসঙ্গে, 2026-12-30)।
  // মাঝখানে paid মাস এলে সেখানেই থামবে।
  const allCycleMonths = useMemo<string[]>(() => {
    if (cycle) {
      const list = monthsBetween(cycle.startDate, cycle.endDate);
      if (list.length) return list;
    }
    return monthOptions;
  }, [cycle, monthOptions]);
  const eligibleMonths = useMemo<string[]>(() => {
    if (!wealth) return [];
    const out: string[] = [];
    for (const m of allCycleMonths) {
      if (out.length === 0 && paidSet.has(m)) continue;
      if (paidSet.has(m)) break;
      out.push(m);
    }
    return out;
  }, [wealth, allCycleMonths, paidSet]);
  const fromMonth = eligibleMonths[0] ?? null;
  const safeCount = Math.min(Math.max(monthCount, 1), Math.max(eligibleMonths.length, 1));
  const selectedMonths = eligibleMonths.slice(0, safeCount);
  const toMonth = selectedMonths[selectedMonths.length - 1] ?? null;
  const thisMonth = currentYearMonth();
  const dueEligibleCount = eligibleMonths.filter((m) => m <= thisMonth).length;
  const selectedDueCount = selectedMonths.filter((m) => m <= thisMonth).length;
  const selectedAdvanceCount = selectedMonths.length - selectedDueCount;

  const collector: EntryCollector | null = useMemo(
    () => options?.collectors.find((c) => c.memberUuid === collectorUuid) ?? null,
    [options, collectorUuid],
  );

  const destinationType: DestinationType =
    paymentMethod === 'cash' ? 'collector_cash'
    : paymentMethod === 'bank' ? bankDestination
    : 'mobile_wallet';

  const bankChoices: EntryBankAccount[] = useMemo(() => {
    if (!options || paymentMethod !== 'bank') return [];
    if (bankDestination === 'somity_bank') return options.somityBanks;
    if (!collector) return [];
    return options.collectorBanks.filter((b) => bankBelongsToCollector(b, collector));
  }, [options, paymentMethod, bankDestination, collector]);

  // Keep bank selection valid when method/destination/collector changes.
  useEffect(() => {
    if (paymentMethod !== 'bank') { setBankAccountId(''); return; }
    setBankAccountId((prev) =>
      bankChoices.some((b) => b.id === prev) ? prev : (bankChoices.find((b) => b.isDefault)?.id ?? bankChoices[0]?.id ?? ''),
    );
  }, [paymentMethod, bankChoices]);

  // মাসিক চাঁদা system থেকে fixed (fee_cycles.monthly_fee) — edit করা যায় না।
  const perMonth = wealth?.monthlyFee || cycle?.monthlyFee || 1500;
  const total = perMonth * selectedMonths.length;
  const needsReference = paymentMethod !== 'cash';

  const handleSelectMember = (member: EntryMember) => {
    setSelected(member);
    setSearch('');
    batchIdRef.current = crypto.randomUUID();
    void loadWealth(member);
  };

  const validationError = (): string | null => {
    if (cycleMissing) return CYCLE_SQL_BANNER_BN;
    if (migrationMissing) return CONTRIBUTION_V2_SQL_BANNER_BN;
    if (!selected) return 'আগে একজন সদস্য নির্বাচন করুন।';
    if (selectedMonths.length === 0) return 'জমা দেওয়ার মতো মাস নেই — এই cycle-এর সব মাস জমা আছে।';
    if (selectedMonths.some((m) => paidSet.has(m))) return 'নির্বাচিত মাসের কোনোটি আগেই জমা আছে।';
    if (!perMonth || perMonth <= 0) return 'মাসিক চাঁদার পরিমাণ system-এ সেট করা নেই।';
    if (!collector) return 'কালেক্টর নির্বাচন করুন (Settings-এর তালিকা থেকে)।';
    if (paymentMethod === 'bank') {
      if (bankDestination === 'collector_bank' && !options?.allowCollectorPersonalAccount) {
        return 'কালেক্টরের ব্যক্তিগত ব্যাংক ব্যবহার Settings থেকে চালু করা নেই। Settings > Bank Accounts থেকে চালু করুন।';
      }
      if (!bankAccountId) {
        return bankDestination === 'somity_bank'
          ? 'সমিতির অফিসিয়াল ব্যাংক অ্যাকাউন্ট Settings-এ যোগ করা নেই।'
          : 'এই কালেক্টরের ব্যাংক অ্যাকাউন্ট Settings-এ যোগ করা নেই।';
      }
    }
    if (needsReference && !reference.trim()) return 'ট্রানজেকশন রেফারেন্স / আইডি দিন।';
    if (!paymentDate) return 'জমার তারিখ দিন।';
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validationError();
    if (err) { toast.error(err); return; }
    if (!selected || !collector || !options) return;

    const receiptNumber =
      `${options.receiptPrefix}${paymentDate.replace(/-/g, '')}-${batchIdRef.current.slice(0, 6).toUpperCase()}`;
    setSubmitting(true);
    try {
      const rows = await recordContributionBatch({
        memberId: selected.id,
        feeMonths: selectedMonths,
        amountPerMonth: perMonth,
        paymentDate,
        collectorMemberUuid: collector.memberUuid,
        paymentMethod,
        destinationType,
        destinationBankAccountId: paymentMethod === 'bank' ? bankAccountId : null,
        paymentReference: reference,
        notes,
        batchId: batchIdRef.current,
        receiptNumber,
      });
      toast.success(`✅ ${selected.name} — ${rows.length} মাসের ${fmtBDT(total)} জমা হয়েছে।`);
      // পরের entry-র জন্য পরিষ্কার অবস্থা, তারপর সরাসরি রসিদ খুলবে
      // (Nazrul 2026-12-30, option 1)। Receipt page batch-এর সব মাস
      // Supabase থেকে পড়ে দেখায়।
      batchIdRef.current = crypto.randomUUID();
      setReference('');
      setNotes('');
      navigate(`/contributions/receipt/${encodeURIComponent(receiptNumber)}`);
    } catch (err: any) {
      console.error('recordContributionBatch failed:', err);
      toast.error(err?.message || 'জমা ব্যর্থ হয়েছে, আবার চেষ্টা করুন।');
      if (/আগেই জমা/.test(String(err?.message ?? ''))) await loadWealth(selected);
    } finally { setSubmitting(false); }
  };

  if (authLoading || loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-10 w-10 animate-spin text-emerald-800" />
      </div>
    );
  }
  if (!canSubmit) {
    return (
      <div className="mx-auto max-w-md p-4 pt-10 text-center sm:p-8">
        <h1 className="mb-2 text-xl font-bold text-gray-900">চাঁদা জমা</h1>
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-800">
          চাঁদা জমা দেওয়ার অনুমতি আপনার নেই। শুধু super admin, admin, cashier ও collector চাঁদা জমা দিতে পারেন।
        </p>
      </div>
    );
  }

  const submitDisabled = submitting || blocked || wealthLoading;

  return (
    <div className="min-h-full bg-[#edf2ef] p-4 pb-32 md:p-6 md:pb-10"><div className="mx-auto w-full max-w-3xl space-y-4">
      <div className="overflow-hidden rounded-3xl border-t-4 border-t-emerald-800 bg-gradient-to-br from-emerald-900 via-emerald-800 to-emerald-700 p-5 text-white shadow-sm">
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <HandCoins className="h-7 w-7" /> চাঁদা জমা
        </h1>
        <p className="mt-1 text-sm text-emerald-50">
          চলমান cycle{cycle ? ` ${cycle.cycleNumber}` : ''} · মাসিক ফি {fmtBDT(cycle?.monthlyFee || wealth?.monthlyFee || 1500)}
        </p>
      </div>

      {loadError && (
        <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" /> {loadError}
        </div>
      )}
      {cycleMissing && (
        <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div><p className="font-semibold">{CYCLE_SQL_BANNER_BN}</p></div>
        </div>
      )}
      {!cycleMissing && migrationMissing && (
        <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">{CONTRIBUTION_V2_SQL_BANNER_BN}</p>
            <p className="mt-1">SQL run না করা পর্যন্ত জমা বন্ধ থাকবে, যাতে collector/payment/bank তথ্য চুপচাপ হারিয়ে না যায়।</p>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* ১. সদস্য */}
        <section className="rounded-2xl border border-gray-200 border-t-4 border-t-emerald-800 bg-white p-4 shadow-sm md:p-5">
          <h2 className="mb-3 flex items-center gap-2 font-semibold text-gray-900">
            <UserCheck className="h-5 w-5 text-emerald-800" /> ১. সদস্য নির্বাচন করুন
          </h2>
          {selected ? (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-emerald-50 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-semibold text-gray-900">{selected.name}</p>
                <p className="text-xs text-gray-500">সদস্য নং: {selected.memberNumber}</p>
              </div>
              <button type="button" onClick={() => { setSelected(null); setWealth(null); setMonthCount(1); }}
                className="flex min-h-[44px] shrink-0 items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700">
                <X className="h-4 w-4" /> বদলান
              </button>
            </div>
          ) : (
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
                <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
                  placeholder="নাম বা সদস্য নম্বর দিয়ে খুঁজুন…"
                  className="w-full rounded-xl border border-gray-300 py-3 pl-10 pr-3 text-base focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/20" />
              </div>
              {search.trim() !== '' && (
              <div className="mt-2 max-h-72 divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-100">
                {filteredMembers.length === 0 ? (
                  <p className="p-4 text-sm text-gray-500">কোনো সক্রিয় সদস্য পাওয়া যায়নি।</p>
                ) : filteredMembers.map((m) => (
                  <button key={m.id} type="button" onClick={() => handleSelectMember(m)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-emerald-50 active:bg-emerald-100">
                    <span className="min-w-0 truncate font-medium text-gray-900">{m.name}</span>
                    <span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">নং {m.memberNumber}</span>
                  </button>
                ))}
              </div>
              )}
            </>
          )}

          {selected && (
            <div className="mt-4">
              {wealthLoading ? (
                <p className="flex items-center gap-2 text-sm text-gray-500">
                  <Loader2 className="h-4 w-4 animate-spin" /> বকেয়া তথ্য লোড হচ্ছে…
                </p>
              ) : wealth ? (
                <div className="space-y-3">
                  <div className={`rounded-xl p-4 ${wealth.dueMonths.length ? 'border border-red-200 border-t-4 border-t-red-600 bg-red-50' : 'border border-emerald-200 border-t-4 border-t-emerald-800 bg-emerald-50'}`}>
                    {wealth.dueMonths.length ? (
                      <>
                        <p className="font-semibold text-red-700">বকেয়া: {wealth.dueMonths.length} মাস — {fmtBDT(wealth.dueAmount)}</p>
                        <p className="mt-1 text-sm text-red-600">{wealth.dueMonths.map(monthLabelBn).join(', ')}</p>
                      </>
                    ) : (
                      <p className="font-semibold text-emerald-800">
                        কোনো বকেয়া নেই — সব মাস জমা আছে।
                        {wealth.paidMonths.filter((m) => m > currentYearMonth()).length > 0 &&
                          ` অগ্রিম জমা আছে ${wealth.paidMonths.filter((m) => m > currentYearMonth()).length} মাস (${wealth.paidMonths.filter((m) => m > currentYearMonth()).map(monthLabelBn).join(', ')})।`}
                      </p>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl border-t-4 border-t-gray-300 bg-gray-50 p-3">
                      <p className="text-[11px] text-gray-500">আগের জমা (opening)</p>
                      <p className="mt-0.5 font-semibold text-gray-900">{fmtBDT(wealth.openingBalance)}</p>
                    </div>
                    <div className="rounded-xl border-t-4 border-t-emerald-600 bg-gray-50 p-3">
                      <p className="text-[11px] text-gray-500">এই cycle-এর সঞ্চয়</p>
                      <p className="mt-0.5 font-semibold text-gray-900">{fmtBDT(wealth.cycleSavings)}</p>
                    </div>
                    <div className="rounded-xl border-t-4 border-t-emerald-800 bg-emerald-50 p-3">
                      <p className="text-[11px] text-emerald-700">মোট সম্পদ</p>
                      <p className="mt-0.5 font-bold text-emerald-800">{fmtBDT(wealth.totalWealth)}</p>
                    </div>
                  </div>
                  {wealth.openingMissing && (
                    <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                      ⚠️ এই সদস্যের আগের জমা (opening balance) এখনো সেট করা হয়নি।
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-sm text-gray-500">বকেয়া তথ্য পাওয়া যায়নি।</p>
              )}
            </div>
          )}
        </section>

        {/* ২. মাস — From (auto পরের বকেয়া) → To / কয় মাস */}
        <section className={`rounded-2xl border border-gray-200 border-t-4 bg-white p-4 shadow-sm md:p-5 ${selectedAdvanceCount > 0 && selectedDueCount === 0 ? 'border-t-sky-600' : wealth?.dueMonths.length ? 'border-t-red-600' : 'border-t-emerald-800'}`}>
          <h2 className="mb-3 flex items-center gap-2 font-semibold text-gray-900">
            <CalendarCheck2 className="h-5 w-5 text-emerald-800" /> ২. কয় মাসের ফি জমা দিচ্ছেন?
          </h2>
          {!selected ? (
            <p className="text-sm text-gray-400">আগে সদস্য নির্বাচন করুন।</p>
          ) : wealthLoading ? (
            <p className="flex items-center gap-2 text-sm text-gray-500">
              <Loader2 className="h-4 w-4 animate-spin" /> বকেয়া তথ্য লোড হচ্ছে…
            </p>
          ) : eligibleMonths.length === 0 ? (
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 font-semibold text-emerald-800">
              এই cycle-এর সব মাসের ফি জমা আছে — আর জমা দেওয়ার কিছু নেই।
            </p>
          ) : (
            <>
              {dueEligibleCount === 0 && (
                <p className="mb-3 rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm font-medium text-sky-800">
                  কোনো বকেয়া নেই — এখান থেকে জমা দিলে তা অগ্রিম (advance) হিসেবে যাবে।
                </p>
              )}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <span className={labelCls}>From Month ({dueEligibleCount > 0 ? 'পরের বকেয়া মাস' : 'অগ্রিম শুরু'})</span>
                  <div className="flex min-h-[52px] items-center rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3 font-semibold text-emerald-900">
                    {fromMonth ? monthLabelBn(fromMonth) : '—'}
                  </div>
                </div>
                <div>
                  <label htmlFor="to-month" className={labelCls}>To Month (শেষ মাস)</label>
                  <select id="to-month" value={toMonth ?? ''} disabled={blocked}
                    onChange={(e) => setMonthCount(eligibleMonths.indexOf(e.target.value) + 1)}
                    className={`${inputCls} min-h-[52px]`}>
                    {eligibleMonths.map((m) => (
                      <option key={m} value={m}>{monthLabelBn(m)}{m > thisMonth ? ' (অগ্রিম)' : ''}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="month-count" className={labelCls}>কয় মাসের ফি</label>
                  <div className="flex items-stretch gap-2">
                    <button type="button" aria-label="এক মাস কমান" disabled={blocked || safeCount <= 1}
                      onClick={() => setMonthCount(safeCount - 1)}
                      className="min-h-[52px] min-w-[48px] rounded-xl border border-gray-300 bg-white text-xl font-bold text-gray-700 disabled:opacity-40">−</button>
                    <input id="month-count" type="number" inputMode="numeric"
                      min={1} max={eligibleMonths.length} value={safeCount} disabled={blocked}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v)) setMonthCount(Math.min(Math.max(Math.trunc(v), 1), eligibleMonths.length));
                      }}
                      className={`${inputCls} min-h-[52px] text-center font-bold`} />
                    <button type="button" aria-label="এক মাস বাড়ান" disabled={blocked || safeCount >= eligibleMonths.length}
                      onClick={() => setMonthCount(safeCount + 1)}
                      className="min-h-[52px] min-w-[48px] rounded-xl border border-gray-300 bg-white text-xl font-bold text-gray-700 disabled:opacity-40">+</button>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                {selectedMonths.map((m) => (
                  <span key={m}
                    className={`rounded-full border px-3.5 py-2 text-sm font-medium ${
                      m > thisMonth
                        ? 'border-sky-600 bg-sky-600 text-white'
                        : 'border-emerald-800 bg-emerald-800 text-white'
                    }`}>
                    {monthShortBn(m)}{m > thisMonth ? ' · অগ্রিম' : ''}
                  </span>
                ))}
                <span className="text-sm font-semibold text-gray-700">
                  = {selectedMonths.length} মাস × {fmtBDT(perMonth)} = <span className="text-emerald-800">{fmtBDT(total)}</span>
                </span>
              </div>
              {(selectedDueCount > 0 || selectedAdvanceCount > 0) && (
                <p className="mt-2 text-sm text-gray-600">
                  {selectedDueCount > 0 && <>বকেয়া {selectedDueCount} মাস = <strong>{fmtBDT(selectedDueCount * perMonth)}</strong></>}
                  {selectedDueCount > 0 && selectedAdvanceCount > 0 && ' · '}
                  {selectedAdvanceCount > 0 && <>অগ্রিম {selectedAdvanceCount} মাস = <strong className="text-sky-700">{fmtBDT(selectedAdvanceCount * perMonth)}</strong></>}
                </p>
              )}
              {dueEligibleCount < dueMonths.length && (
                <p className="mt-2 text-xs text-gray-500">
                  মাঝখানে জমা মাস থাকায় একবারে টানা {dueEligibleCount} মাস পর্যন্ত বকেয়া নেওয়া যাবে, বাকিটা পরের entry-তে।
                </p>
              )}
              {dueEligibleCount > 1 && safeCount !== dueEligibleCount && (
                <button type="button" disabled={blocked} onClick={() => setMonthCount(dueEligibleCount)}
                  className="mt-3 min-h-[44px] rounded-lg bg-red-50 px-4 py-2 text-sm font-semibold text-red-700">
                  সব বকেয়া একসঙ্গে ({dueEligibleCount} মাস)
                </button>
              )}

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <span className={labelCls}>মাসিক চাঁদা (fixed)</span>
                  <div className="flex min-h-[52px] items-center rounded-xl border border-gray-200 bg-gray-50 px-3 py-3 font-semibold text-gray-900">
                    {fmtBDT(perMonth)} <span className="ml-2 text-xs font-normal text-gray-500">Settings থেকে</span>
                  </div>
                </div>
                <div>
                  <label htmlFor="payment-date" className={labelCls}>জমার তারিখ</label>
                  <input id="payment-date" type="date" value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)} disabled={blocked} className={inputCls} />
                </div>
              </div>
            </>
          )}
        </section>

        {/* ৩. কালেক্টর + পেমেন্ট */}
        <section className="rounded-2xl border border-gray-200 border-t-4 border-t-emerald-800 bg-white p-4 shadow-sm md:p-5">
          <h2 className="mb-3 flex items-center gap-2 font-semibold text-gray-900">
            <Users className="h-5 w-5 text-emerald-800" /> ৩. কালেক্টর ও পেমেন্ট
          </h2>

          <label htmlFor="collector" className={labelCls}>কালেক্টর (যিনি টাকা সংগ্রহ করেছেন)</label>
          <select id="collector" value={collectorUuid} onChange={(e) => setCollectorUuid(e.target.value)}
            disabled={blocked} className={inputCls}>
            <option value="">— কালেক্টর নির্বাচন করুন —</option>
            {(options?.collectors ?? []).map((c) => (
              <option key={c.memberUuid} value={c.memberUuid}>
                {c.name} (নং {c.memberNumber})
              </option>
            ))}
          </select>
          {options && options.collectors.length === 0 && (
            <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              Settings-এ কোনো সক্রিয় কালেক্টর যোগ করা নেই।{' '}
              <Link to="/settings" className="font-semibold underline">Settings &gt; Collectors</Link>{' '}
              থেকে কালেক্টর যোগ করে <strong>Save Changes</strong> চাপুন, তারপর এই পেজ আবার খুলুন।
            </p>
          )}

          <div className="mt-4">
            <span className={labelCls}>Payment method</span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {(options?.allowedPaymentMethods ?? ['cash']).map((method) => {
                const Icon = method === 'cash' ? Banknote : method === 'bank' ? Landmark : Smartphone;
                const active = paymentMethod === method;
                return (
                  <button key={method} type="button" disabled={blocked}
                    onClick={() => setPaymentMethod(method)} aria-pressed={active}
                    className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl border px-3 py-3 text-sm font-semibold transition ${
                      active ? 'border-emerald-800 bg-emerald-800 text-white shadow-sm'
                             : 'border-gray-300 bg-white text-gray-700 hover:border-emerald-400'
                    }`}>
                    <Icon className="h-4 w-4" /> {PAYMENT_METHOD_LABELS[method]}
                  </button>
                );
              })}
            </div>
          </div>

          {paymentMethod === 'cash' && (
            <p className="mt-3 flex items-center gap-2 rounded-xl bg-gray-50 p-3 text-sm text-gray-700">
              <Wallet className="h-4 w-4 text-emerald-800" />
              নগদ টাকা {collector ? <strong>{collector.name}</strong> : 'কালেক্টরের'} কাছে থাকবে, পরে ব্যাংকে জমা হবে।
            </p>
          )}

          {paymentMethod === 'bank' && (
            <div className="mt-4 space-y-3">
              <span className={labelCls}>টাকা কোন ব্যাংকে জমা হচ্ছে?</span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button type="button" disabled={blocked} onClick={() => setBankDestination('somity_bank')}
                  aria-pressed={bankDestination === 'somity_bank'}
                  className={`flex min-h-[48px] items-center gap-2 rounded-xl border px-3 py-3 text-left text-sm font-semibold ${
                    bankDestination === 'somity_bank' ? 'border-emerald-800 bg-emerald-50 text-emerald-900' : 'border-gray-300 text-gray-700'
                  }`}>
                  <Building2 className="h-5 w-5 shrink-0" /> সমিতির অফিসিয়াল ব্যাংক
                </button>
                <button type="button" disabled={blocked} onClick={() => setBankDestination('collector_bank')}
                  aria-pressed={bankDestination === 'collector_bank'}
                  className={`flex min-h-[48px] items-center gap-2 rounded-xl border px-3 py-3 text-left text-sm font-semibold ${
                    bankDestination === 'collector_bank' ? 'border-emerald-800 bg-emerald-50 text-emerald-900' : 'border-gray-300 text-gray-700'
                  }`}>
                  <Landmark className="h-5 w-5 shrink-0" /> কালেক্টরের ব্যাংক অ্যাকাউন্ট
                </button>
              </div>

              {bankDestination === 'collector_bank' && !options?.allowCollectorPersonalAccount && (
                <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  কালেক্টরের ব্যক্তিগত ব্যাংক ব্যবহার Settings থেকে চালু করা নেই।{' '}
                  <Link to="/settings" className="font-semibold underline">Settings &gt; Bank Accounts</Link>{' '}
                  থেকে চালু করে Save করুন।
                </p>
              )}

              <div>
                <label htmlFor="bank-account" className={labelCls}>
                  {bankDestination === 'somity_bank' ? 'সমিতির ব্যাংক অ্যাকাউন্ট (Settings থেকে)' : 'কালেক্টরের ব্যাংক অ্যাকাউন্ট (Settings থেকে)'}
                </label>
                <select id="bank-account" value={bankAccountId} onChange={(e) => setBankAccountId(e.target.value)}
                  disabled={blocked || bankChoices.length === 0} className={inputCls}>
                  <option value="">— ব্যাংক অ্যাকাউন্ট নির্বাচন করুন —</option>
                  {bankChoices.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.bankName} — {b.accountName} ({b.accountNumber}){b.branchName ? ` · ${b.branchName}` : ''}{b.isDefault ? ' · প্রধান' : ''}
                    </option>
                  ))}
                </select>
                {bankChoices.length === 0 && (
                  <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                    {bankDestination === 'collector_bank' && !collector
                      ? 'আগে কালেক্টর নির্বাচন করুন, তার ব্যাংক অ্যাকাউন্ট এখানে দেখা যাবে।'
                      : <>এই ধরনের কোনো সক্রিয় ব্যাংক অ্যাকাউন্ট Settings-এ নেই।{' '}
                          <Link to="/settings" className="font-semibold underline">Settings &gt; Bank Accounts</Link>{' '}
                          থেকে যোগ করুন।</>}
                  </p>
                )}
              </div>
            </div>
          )}

          {needsReference && (
            <div className="mt-4">
              <label htmlFor="reference" className={labelCls}>ট্রানজেকশন রেফারেন্স / আইডি *</label>
              <input id="reference" type="text" value={reference} onChange={(e) => setReference(e.target.value)}
                placeholder="যেমন: BK7H2M9QX1" disabled={blocked} className={inputCls} />
            </div>
          )}

          <div className="mt-4">
            <label htmlFor="notes" className={labelCls}>নোট (ঐচ্ছিক)</label>
            <textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2}
              disabled={blocked} className={inputCls} />
          </div>
        </section>

        {/* সারাংশ + submit (মোবাইলে নিচে আটকে থাকবে) */}
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-gray-200 bg-white/95 p-3 shadow-[0_-4px_16px_rgba(0,0,0,0.08)] backdrop-blur sm:static sm:rounded-2xl sm:border sm:p-4 sm:shadow-sm">
          <div className="mx-auto flex w-full max-w-3xl items-center gap-3">
            <div className="min-w-0 flex-1 text-sm">
              <p className="truncate font-semibold text-gray-900">
                {selected ? selected.name : 'সদস্য নির্বাচন করুন'}
                {selectedMonths.length > 0 && ` · ${selectedMonths.length} মাস`}
              </p>
              <p className="truncate text-xs text-gray-500">
                {collector ? `কালেক্টর: ${collector.name}` : 'কালেক্টর বাকি'} · {PAYMENT_METHOD_LABELS[paymentMethod]}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-[11px] text-gray-500">মোট</p>
              <p className="text-lg font-bold text-emerald-800">{fmtBDT(total)}</p>
            </div>
            <button type="submit" disabled={submitDisabled}
              className="flex shrink-0 items-center gap-2 rounded-xl bg-emerald-800 px-5 py-3.5 text-base font-semibold text-white shadow-sm transition hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50">
              {submitting ? <Loader2 className="h-5 w-5 animate-spin" /> : <Save className="h-5 w-5" />}
              {submitting ? 'জমা হচ্ছে…' : blocked ? 'আগে SQL run করুন' : 'জমা দিন'}
            </button>
          </div>
        </div>
      </form>

      <section className="rounded-2xl border border-gray-200 border-t-4 border-t-emerald-800 bg-white p-4 shadow-sm md:p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold text-gray-900">সাম্প্রতিক জমা</h2>
          <Link to="/contributions/history" className="inline-flex min-h-[44px] items-center text-sm font-semibold text-emerald-800">সব ইতিহাস →</Link>
        </div>
        {recentLoading ? (
          <p className="flex items-center gap-2 text-sm text-gray-500">
            <Loader2 className="h-4 w-4 animate-spin" /> সাম্প্রতিক জমা লোড হচ্ছে…
          </p>
        ) : recentError ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm font-medium text-red-700">{recentError}</p>
            <button type="button" onClick={() => void loadRecent()}
              className="inline-flex min-h-[44px] items-center rounded-xl border border-emerald-800 px-4 text-sm font-semibold text-emerald-800">
              আবার চেষ্টা করুন
            </button>
          </div>
        ) : recent.length === 0 ? (
          <p className="text-sm text-gray-500">এখনো কোনো জমা রেকর্ড হয়নি।</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {recent.map((r) => {
              const inner = (
                <>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-gray-900">{r.memberLabel}</p>
                    <p className="text-xs text-gray-500">
                      {r.monthLabel} · {r.dateLabel}
                      {r.receiptNumber ? ` · রসিদ ${r.receiptNumber}` : ''}
                    </p>
                  </div>
                  <span className="shrink-0 font-semibold text-emerald-800">{fmtBDT(r.amount)}</span>
                </>
              );
              return (
                <li key={r.key}>
                  {r.receiptNumber ? (
                    <Link to={`/contributions/receipt/${encodeURIComponent(r.receiptNumber)}`}
                      className="flex min-h-[44px] items-center justify-between gap-3 py-2.5">
                      {inner}
                    </Link>
                  ) : (
                    <div className="flex min-h-[44px] items-center justify-between gap-3 py-2.5">{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      </div>
    </div>
  );
};

export default ContributionEntry;
