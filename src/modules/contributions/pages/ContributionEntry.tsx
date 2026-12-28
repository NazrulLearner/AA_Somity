// src/modules/contributions/pages/ContributionEntry.tsx
// মাসিক চাঁদা জমা v2 — collector আলাদা select (Settings তালিকা থেকে),
// payment method + destination bank (সমিতির অফিসিয়াল / কালেক্টরের নিজের),
// একসঙ্গে একাধিক মাস, atomic batch save (record_contribution_batch RPC)।
// Entry যে দিচ্ছে সে created_by হিসেবে থাকে, collector নয়।
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, Banknote, Building2, CalendarCheck2, CheckCircle2,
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
  type CycleWealth,
  type FeeCycle,
} from '../services/feeCycleService';
import {
  CONTRIBUTION_V2_SQL_BANNER_BN,
  DESTINATION_LABELS,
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
const SUBMIT_ROLES = ['super_admin', 'admin', 'manager', 'cashier', 'accountant'];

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

interface RecentRow { key: string; memberLabel: string; monthLabel: string; amount: number; dateLabel: string }
const normalizeRecent = (rows: unknown): RecentRow[] => {
  if (!Array.isArray(rows)) return [];
  return rows.map((raw, i) => {
    const r = (raw ?? {}) as Record<string, any>;
    const feeMonth = r.feeMonth ?? r.fee_month ?? '';
    const d = r.date ? new Date(r.date) : null;
    return {
      key: String(r.id ?? i),
      memberLabel: r.memberName ?? (r.memberNumber ? `সদস্য ${r.memberNumber}` : 'সদস্য'),
      monthLabel: /^\d{4}-\d{2}/.test(String(feeMonth)) ? monthLabelBn(String(feeMonth).slice(0, 7)) : '—',
      amount: Number(r.amount ?? 0),
      dateLabel: d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('bn-BD') : '—',
    };
  });
};

interface SuccessInfo {
  memberName: string;
  months: string[];
  total: number;
  collectorName: string;
  destinationLabel: string;
  receiptNumber: string;
}

const inputCls =
  'w-full rounded-xl border border-gray-300 bg-white px-3 py-3 text-base focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 disabled:bg-gray-100';
const labelCls = 'mb-1 block text-sm font-medium text-gray-700';

const ContributionEntry: React.FC = () => {
  const { user, userData, loading: authLoading } = useAuth();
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

  const [selectedMonths, setSelectedMonths] = useState<string[]>([]);
  const [amountPerMonth, setAmountPerMonth] = useState('1500');
  const [collectorUuid, setCollectorUuid] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [bankDestination, setBankDestination] = useState<'somity_bank' | 'collector_bank'>('somity_bank');
  const [bankAccountId, setBankAccountId] = useState('');
  const [reference, setReference] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<SuccessInfo | null>(null);
  const [recent, setRecent] = useState<RecentRow[]>([]);
  const batchIdRef = useRef<string>(crypto.randomUUID());

  const migrationMissing = options?.migrationMissing ?? false;
  const blocked = cycleMissing || migrationMissing;

  const loadRecent = useCallback(async () => {
    try { setRecent(normalizeRecent(await getRecentContributions(8))); }
    catch { setRecent([]); }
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
      setAmountPerMonth(String(w.monthlyFee || 1500));
      setSelectedMonths(w.dueMonths?.length ? [w.dueMonths[0]] : []);
    } catch (err) {
      console.error('getMemberCycleWealth failed:', err);
      setWealth(null);
      toast.error('সদস্যের বকেয়া তথ্য লোড করতে ব্যর্থ হয়েছে।');
    } finally { setWealthLoading(false); }
  }, []);

  const members = options?.members ?? [];
  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (q
      ? members.filter((m) => m.name.toLowerCase().includes(q) || m.memberNumber.toLowerCase().includes(q))
      : members
    ).slice(0, 20);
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

  const perMonth = Number(amountPerMonth) || 0;
  const total = perMonth * selectedMonths.length;
  const needsReference = paymentMethod !== 'cash';

  const toggleMonth = (m: string) => {
    if (paidSet.has(m)) return;
    setSelectedMonths((prev) =>
      prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m].sort(),
    );
  };

  const handleSelectMember = (member: EntryMember) => {
    setSelected(member);
    setSearch('');
    setSuccess(null);
    batchIdRef.current = crypto.randomUUID();
    void loadWealth(member);
  };

  const validationError = (): string | null => {
    if (cycleMissing) return CYCLE_SQL_BANNER_BN;
    if (migrationMissing) return CONTRIBUTION_V2_SQL_BANNER_BN;
    if (!selected) return 'আগে একজন সদস্য নির্বাচন করুন।';
    if (selectedMonths.length === 0) return 'কমপক্ষে একটা মাস নির্বাচন করুন।';
    if (selectedMonths.some((m) => paidSet.has(m))) return 'নির্বাচিত মাসের কোনোটি আগেই জমা আছে।';
    if (!perMonth || perMonth <= 0) return 'প্রতি মাসের সঠিক টাকার পরিমাণ দিন।';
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
    const bank = bankChoices.find((b) => b.id === bankAccountId);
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
      setSuccess({
        memberName: selected.name,
        months: rows.map((r) => r.feeMonth),
        total: rows.reduce((s, r) => s + r.amount, 0),
        collectorName: collector.name,
        destinationLabel:
          DESTINATION_LABELS[destinationType] +
          (bank ? ` — ${bank.bankName} (${bank.accountNumber})` : ''),
        receiptNumber,
      });
      toast.success(`✅ ${selected.name} — ${rows.length} মাসের ${fmtBDT(total)} জমা হয়েছে।`);
      batchIdRef.current = crypto.randomUUID();
      setReference('');
      setNotes('');
      await Promise.all([loadWealth(selected), loadRecent()]);
    } catch (err: any) {
      console.error('recordContributionBatch failed:', err);
      toast.error(err?.message || 'জমা ব্যর্থ হয়েছে, আবার চেষ্টা করুন।');
      if (/আগেই জমা/.test(String(err?.message ?? ''))) await loadWealth(selected);
    } finally { setSubmitting(false); }
  };

  if (authLoading || loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-10 w-10 animate-spin text-emerald-600" />
      </div>
    );
  }
  if (!canSubmit) {
    return (
      <div className="mx-auto max-w-md p-4 pt-10 text-center sm:p-8">
        <h1 className="mb-2 text-xl font-bold text-gray-900">চাঁদা জমা</h1>
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-800">
          চাঁদা জমা দেওয়ার অনুমতি আপনার নেই। শুধু super admin, admin, manager, cashier ও accountant চাঁদা জমা দিতে পারেন।
        </p>
      </div>
    );
  }

  const submitDisabled = submitting || blocked || wealthLoading;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 p-4 pb-32 sm:p-6 sm:pb-10">
      <div className="overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-700 via-emerald-600 to-teal-600 p-5 text-white shadow-sm">
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <HandCoins className="h-7 w-7" /> চাঁদা জমা
        </h1>
        <p className="mt-1 text-sm text-emerald-50">
          চলমান cycle{cycle ? ` ${cycle.cycleNumber}` : ''} · মাসিক ফি {fmtBDT(cycle?.monthlyFee || wealth?.monthlyFee || 1500)}
          {' '}· একসঙ্গে একাধিক মাস জমা দেওয়া যাবে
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

      {success && (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 shadow-sm">
          <h2 className="flex items-center gap-2 font-semibold text-emerald-900">
            <CheckCircle2 className="h-5 w-5" /> জমা সম্পন্ন
          </h2>
          <dl className="mt-2 grid grid-cols-1 gap-1 text-sm text-emerald-900 sm:grid-cols-2">
            <div>সদস্য: <strong>{success.memberName}</strong></div>
            <div>মোট: <strong>{fmtBDT(success.total)}</strong></div>
            <div>মাস: {success.months.map(monthLabelBn).join(', ')}</div>
            <div>রসিদ নং: <span className="font-mono">{success.receiptNumber}</span></div>
            <div>কালেক্টর: {success.collectorName}</div>
            <div>জমা: {success.destinationLabel}</div>
          </dl>
          <Link to="/contributions/history" className="mt-3 inline-block rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white">
            ইতিহাসে দেখুন
          </Link>
        </section>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* ১. সদস্য */}
        <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 flex items-center gap-2 font-semibold text-gray-900">
            <UserCheck className="h-5 w-5 text-emerald-600" /> ১. সদস্য নির্বাচন করুন
          </h2>
          {selected ? (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-emerald-50 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-semibold text-gray-900">{selected.name}</p>
                <p className="text-xs text-gray-500">সদস্য নং: {selected.memberNumber}</p>
              </div>
              <button type="button" onClick={() => { setSelected(null); setWealth(null); setSelectedMonths([]); }}
                className="flex shrink-0 items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700">
                <X className="h-4 w-4" /> বদলান
              </button>
            </div>
          ) : (
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
                <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
                  placeholder="নাম বা সদস্য নম্বর দিয়ে খুঁজুন…"
                  className="w-full rounded-xl border border-gray-300 py-3 pl-10 pr-3 text-base focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200" />
              </div>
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
                  <div className={`rounded-xl p-4 ${wealth.dueMonths.length ? 'border border-red-200 bg-red-50' : 'border border-emerald-200 bg-emerald-50'}`}>
                    {wealth.dueMonths.length ? (
                      <>
                        <p className="font-semibold text-red-700">বকেয়া: {wealth.dueMonths.length} মাস — {fmtBDT(wealth.dueAmount)}</p>
                        <p className="mt-1 text-sm text-red-600">{wealth.dueMonths.map(monthLabelBn).join(', ')}</p>
                      </>
                    ) : (
                      <p className="font-semibold text-emerald-700">🎉 কোনো বকেয়া নেই — সব মাস জমা আছে।</p>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-gray-50 p-3">
                      <p className="text-[11px] text-gray-500">আগের জমা (opening)</p>
                      <p className="mt-0.5 font-semibold text-gray-900">{fmtBDT(wealth.openingBalance)}</p>
                    </div>
                    <div className="rounded-xl bg-gray-50 p-3">
                      <p className="text-[11px] text-gray-500">এই cycle-এর সঞ্চয়</p>
                      <p className="mt-0.5 font-semibold text-gray-900">{fmtBDT(wealth.cycleSavings)}</p>
                    </div>
                    <div className="rounded-xl bg-emerald-50 p-3">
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

        {/* ২. মাস */}
        <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-semibold text-gray-900">
              <CalendarCheck2 className="h-5 w-5 text-emerald-600" /> ২. মাস নির্বাচন করুন (একাধিক চলবে)
            </h2>
            {selected && dueMonths.length > 0 && (
              <div className="flex gap-2">
                <button type="button" onClick={() => setSelectedMonths(dueMonths)}
                  className="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700">
                  সব বকেয়া ({dueMonths.length})
                </button>
                <button type="button" onClick={() => setSelectedMonths([])}
                  className="rounded-lg bg-gray-100 px-3 py-1.5 text-xs font-semibold text-gray-700">
                  মুছুন
                </button>
              </div>
            )}
          </div>
          {!selected ? (
            <p className="text-sm text-gray-400">আগে সদস্য নির্বাচন করুন, তারপর তার বকেয়া মাসগুলো এখানে দেখা যাবে।</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {monthOptions.map((m) => {
                  const paid = paidSet.has(m);
                  const active = selectedMonths.includes(m);
                  return (
                    <button key={m} type="button" disabled={paid || blocked} onClick={() => toggleMonth(m)}
                      aria-pressed={active}
                      className={`rounded-full border px-3.5 py-2 text-sm font-medium transition ${
                        paid
                          ? 'cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400 line-through'
                          : active
                            ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                            : 'border-red-200 bg-red-50 text-red-700 hover:border-emerald-400'
                      }`}>
                      {monthShortBn(m)}{paid ? ' ✓' : ''}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-gray-400">লাল = বকেয়া · সবুজ = নির্বাচিত · কাটা দাগ = আগেই জমা হয়েছে</p>
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="amount" className={labelCls}>প্রতি মাসের টাকা (৳)</label>
                  <input id="amount" type="number" inputMode="numeric" min={1} value={amountPerMonth}
                    onChange={(e) => setAmountPerMonth(e.target.value)} disabled={blocked} className={inputCls} />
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
        <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 flex items-center gap-2 font-semibold text-gray-900">
            <Users className="h-5 w-5 text-emerald-600" /> ৩. কালেক্টর ও পেমেন্ট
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
          <p className="mt-1 text-xs text-gray-400">
            Entry আপনি দিলেও কালেক্টর আলাদা করে বসবে; আপনার নাম entered-by হিসেবে থাকবে।
          </p>

          <div className="mt-4">
            <span className={labelCls}>Payment method</span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {(options?.allowedPaymentMethods ?? ['cash']).map((method) => {
                const Icon = method === 'cash' ? Banknote : method === 'bank' ? Landmark : Smartphone;
                const active = paymentMethod === method;
                return (
                  <button key={method} type="button" disabled={blocked}
                    onClick={() => setPaymentMethod(method)} aria-pressed={active}
                    className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-3 text-sm font-semibold transition ${
                      active ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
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
              <Wallet className="h-4 w-4 text-emerald-600" />
              নগদ টাকা {collector ? <strong>{collector.name}</strong> : 'কালেক্টরের'} কাছে থাকবে, পরে ব্যাংকে জমা হবে।
            </p>
          )}

          {paymentMethod === 'bank' && (
            <div className="mt-4 space-y-3">
              <span className={labelCls}>টাকা কোন ব্যাংকে জমা হচ্ছে?</span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button type="button" disabled={blocked} onClick={() => setBankDestination('somity_bank')}
                  aria-pressed={bankDestination === 'somity_bank'}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-3 text-left text-sm font-semibold ${
                    bankDestination === 'somity_bank' ? 'border-emerald-600 bg-emerald-50 text-emerald-900' : 'border-gray-300 text-gray-700'
                  }`}>
                  <Building2 className="h-5 w-5 shrink-0" /> সমিতির অফিসিয়াল ব্যাংক
                </button>
                <button type="button" disabled={blocked} onClick={() => setBankDestination('collector_bank')}
                  aria-pressed={bankDestination === 'collector_bank'}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-3 text-left text-sm font-semibold ${
                    bankDestination === 'collector_bank' ? 'border-emerald-600 bg-emerald-50 text-emerald-900' : 'border-gray-300 text-gray-700'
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
              placeholder="অতিরিক্ত তথ্য থাকলে লিখুন…" disabled={blocked} className={inputCls} />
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
              <p className="text-lg font-bold text-emerald-700">{fmtBDT(total)}</p>
            </div>
            <button type="submit" disabled={submitDisabled}
              className="flex shrink-0 items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3.5 text-base font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">
              {submitting ? <Loader2 className="h-5 w-5 animate-spin" /> : <Save className="h-5 w-5" />}
              {submitting ? 'জমা হচ্ছে…' : blocked ? 'আগে SQL run করুন' : 'জমা দিন'}
            </button>
          </div>
        </div>
      </form>

      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold text-gray-900">সাম্প্রতিক জমা</h2>
          <Link to="/contributions/history" className="text-sm font-semibold text-emerald-700">সব ইতিহাস →</Link>
        </div>
        {recent.length === 0 ? (
          <p className="text-sm text-gray-500">এখনো কোনো জমা রেকর্ড হয়নি।</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {recent.map((r) => (
              <li key={r.key} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate font-medium text-gray-900">{r.memberLabel}</p>
                  <p className="text-xs text-gray-500">{r.monthLabel} · {r.dateLabel}</p>
                </div>
                <span className="shrink-0 font-semibold text-emerald-700">{fmtBDT(r.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};

export default ContributionEntry;
