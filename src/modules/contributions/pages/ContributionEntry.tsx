// src/modules/contributions/pages/ContributionEntry.tsx
// মাসিক চাঁদা জমা (fee-cycle ভিত্তিক) — Cycle 2: জুলাই ২০২৬ – জুন ২০৩১, মাসিক ফি ৳১,৫০০।
// পুরোনো cycle-এর data কখনো delete হয় না; এই পেজ শুধু চলমান cycle-এ জমা নেয়।
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Loader2, Save, Search, UserCheck, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../../services/supabase/client';
import { useAuth } from '../../../app/providers/AuthProvider';
import {
  CYCLE_SQL_BANNER_BN,
  cycleMonthList,
  getActiveCycle,
  getMemberCycleWealth,
  getRecentContributions,
  recordContribution,
  type CycleWealth,
  type FeeCycle,
} from '../services/feeCycleService';

const BN_MONTHS = [
  'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
  'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
];

const SUBMIT_ROLES = ['super_admin', 'admin', 'manager', 'cashier', 'accountant'];

interface MemberRow {
  id: string;
  member_number: string;
  name: string;
}

interface RecentRow {
  key: string;
  memberLabel: string;
  monthLabel: string;
  amount: number;
  dateLabel: string;
}

const fmtBDT = (n: number) => `৳${Math.round(n || 0).toLocaleString('en-US')}`;

/** 'YYYY-MM' → 'ডিসেম্বর 2026' */
const monthLabelBn = (ym: string): string => {
  const [y, m] = String(ym).split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return String(ym);
  return `${BN_MONTHS[m - 1]} ${y}`;
};

const currentYearMonth = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

/** Fallback month list (cycle শুরু জুলাই ২০২৬) — service-এর cycleMonthList না চললে। */
const fallbackMonths = (upTo: string): string[] => {
  const out: string[] = [];
  const cur = new Date(2026, 6, 1); // জুলাই ২০২৬
  const [ey, em] = upTo.split('-').map(Number);
  const end = new Date(ey, (em || 1) - 1, 1);
  while (cur <= end) {
    out.push(`${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}`);
    cur.setMonth(cur.getMonth() + 1);
  }
  return out;
};

/** getRecentContributions-এর row shape সামান্য ভিন্ন হলেও চলবে এমনভাবে পড়া। */
const normalizeRecent = (rows: unknown): RecentRow[] => {
  if (!Array.isArray(rows)) return [];
  return rows.map((raw, i) => {
    const r = (raw ?? {}) as Record<string, any>;
    const member = (r.member ?? r.members ?? {}) as Record<string, any>;
    const memberLabel =
      r.member_name ?? r.memberName ?? member.name ??
      ((r.member_number ?? r.memberNumber ?? member.member_number) ? `সদস্য ${r.member_number ?? r.memberNumber ?? member.member_number}` : 'সদস্য');
    const feeMonth = r.fee_month ?? r.feeMonth ?? r.month ?? '';
    const monthLabel = /^\d{4}-\d{2}/.test(String(feeMonth))
      ? monthLabelBn(String(feeMonth).slice(0, 7))
      : String(feeMonth || '—');
    const dateRaw = r.payment_date ?? r.paymentDate ?? r.created_at ?? r.date ?? '';
    const d = dateRaw ? new Date(dateRaw) : null;
    return {
      key: String(r.id ?? i),
      memberLabel: String(memberLabel),
      monthLabel,
      amount: Number(r.amount ?? 0),
      dateLabel: d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('bn-BD') : '—',
    };
  });
};

const ContributionEntry: React.FC = () => {
  const { user, userData, loading: authLoading } = useAuth();
  const role = userData?.role ?? user?.role ?? '';
  const canSubmit = SUBMIT_ROLES.includes(role);

  const [cycle, setCycle] = useState<FeeCycle | null>(null);
  const [missingTable, setMissingTable] = useState(false);
  const [cycleLoading, setCycleLoading] = useState(true);

  const [members, setMembers] = useState<MemberRow[]>([]);
  const [membersLoading, setMembersLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<MemberRow | null>(null);

  const [wealth, setWealth] = useState<CycleWealth | null>(null);
  const [wealthLoading, setWealthLoading] = useState(false);

  const [feeMonth, setFeeMonth] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [recent, setRecent] = useState<RecentRow[]>([]);

  const loadRecent = useCallback(async () => {
    try {
      setRecent(normalizeRecent(await getRecentContributions(10)));
    } catch {
      setRecent([]);
    }
  }, []);

  // চলমান cycle + সদস্য তালিকা
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await getActiveCycle();
        if (!alive) return;
        setCycle(res.cycle ?? null);
        setMissingTable(Boolean(res.missingTable));
        if (!res.missingTable) void loadRecent();
      } catch (err) {
        console.error('getActiveCycle failed:', err);
        if (alive) toast.error('চলমান cycle লোড করতে ব্যর্থ হয়েছে।');
      } finally {
        if (alive) setCycleLoading(false);
      }
    })();

    (async () => {
      const { data, error } = await supabase
        .from('members')
        .select('id, member_number, name')
        .eq('status', 'active')
        .order('member_number', { ascending: true });
      if (!alive) return;
      if (error) {
        console.error('members load failed:', error);
        toast.error('সদস্য তালিকা লোড করতে ব্যর্থ হয়েছে।');
      } else {
        setMembers((data ?? []) as MemberRow[]);
      }
      setMembersLoading(false);
    })();

    return () => { alive = false; };
  }, [loadRecent]);

  const loadWealth = useCallback(async (member: MemberRow) => {
    setWealthLoading(true);
    try {
      const w = await getMemberCycleWealth(member.id);
      setWealth(w);
      setAmount(String(w.monthlyFee || 1500));
      // প্রথম বকেয়া মাস default; বকেয়া না থাকলে চলমান মাস
      const firstDue = (w.dueMonths ?? [])[0];
      setFeeMonth(firstDue ?? currentYearMonth());
    } catch (err) {
      console.error('getMemberCycleWealth failed:', err);
      setWealth(null);
      toast.error('সদস্যের বকেয়া তথ্য লোড করতে ব্যর্থ হয়েছে।');
    } finally {
      setWealthLoading(false);
    }
  }, []);

  const handleSelect = (member: MemberRow) => {
    setSelected(member);
    setSearch('');
    setNotes('');
    void loadWealth(member);
  };

  const handleClear = () => {
    setSelected(null);
    setWealth(null);
    setFeeMonth('');
    setNotes('');
  };

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? members.filter(
          (m) => m.name.toLowerCase().includes(q) || String(m.member_number).toLowerCase().includes(q),
        )
      : members;
    return list.slice(0, 20);
  }, [members, search]);

  // মাসের তালিকা: cycle শুরু থেকে চলমান মাস পর্যন্ত (ভবিষ্যতের মাস নয়)
  const monthOptions = useMemo<string[]>(() => {
    const upTo = currentYearMonth();
    if (cycle) {
      try {
        const list = cycleMonthList(cycle, new Date());
        if (Array.isArray(list) && list.length > 0) {
          return list.filter((m) => m <= upTo);
        }
      } catch {
        /* fallback below */
      }
    }
    return fallbackMonths(upTo);
  }, [cycle]);

  const paidSet = useMemo(() => new Set(wealth?.paidMonths ?? []), [wealth]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (missingTable) {
      toast.error(CYCLE_SQL_BANNER_BN);
      return;
    }
    if (!canSubmit) {
      toast.error('চাঁদা জমা দেওয়ার অনুমতি আপনার নেই।');
      return;
    }
    if (!selected) {
      toast.error('আগে একজন সদস্য নির্বাচন করুন।');
      return;
    }
    if (!feeMonth) {
      toast.error('কোন মাসের চাঁদা, সেটা নির্বাচন করুন।');
      return;
    }
    if (paidSet.has(feeMonth)) {
      toast.error(`${monthLabelBn(feeMonth)} মাসের চাঁদা ইতিমধ্যে জমা হয়েছে।`);
      return;
    }
    const amt = Number(amount);
    if (!amt || amt <= 0) {
      toast.error('সঠিক টাকার পরিমাণ দিন।');
      return;
    }
    if (!user?.id) {
      toast.error('লগইন তথ্য পাওয়া যাচ্ছে না, আবার লগইন করুন।');
      return;
    }

    setSubmitting(true);
    try {
      await recordContribution({
        memberId: selected.id,
        feeMonth,
        amount: amt,
        collectorId: user.id,
        createdBy: user.id,
        notes: notes.trim() || undefined,
        paymentDate: paymentDate || undefined,
      });
      toast.success(
        `✅ ${selected.name} — ${monthLabelBn(feeMonth)} মাসের ${fmtBDT(amt)} জমা হয়েছে।`,
      );
      setNotes('');
      await Promise.all([loadWealth(selected), loadRecent()]);
    } catch (err: any) {
      console.error('recordContribution failed:', err);
      const msg = String(err?.message ?? err ?? '');
      if (/duplicate|unique|already|23505|আগেই জমা|দুইবার/i.test(msg)) {
        toast.error(
          `⚠️ ${selected.name}-এর ${monthLabelBn(feeMonth)} মাসের চাঁদা আগেই জমা আছে — একই মাসে দুইবার জমা হবে না।`,
        );
        await loadWealth(selected);
      } else {
        toast.error(`জমা ব্যর্থ হয়েছে: ${msg || 'অজানা সমস্যা, আবার চেষ্টা করুন।'}`);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (authLoading || cycleLoading) {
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
          চাঁদা জমা দেওয়ার অনুমতি আপনার নেই। শুধু super admin, admin, manager, cashier ও
          accountant চাঁদা জমা দিতে পারেন।
        </p>
      </div>
    );
  }

  const submitDisabled = submitting || missingTable || !selected || wealthLoading;

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 p-4 pb-10 sm:p-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">চাঁদা জমা</h1>
        <p className="mt-1 text-sm text-gray-500">
          চলমান cycle-এ (জুলাই ২০২৬ থেকে) সদস্যের মাসিক চাঁদা জমা দিন।
        </p>
      </div>

      {missingTable && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">{CYCLE_SQL_BANNER_BN}</p>
            <p className="mt-1">
              Supabase SQL Editor-এ <span className="font-mono font-semibold">supabase/fee-cycles.sql</span>{' '}
              ফাইলটি একবার run করুন। তার আগে চাঁদা জমা বন্ধ থাকবে — কোনো ভুয়া data দেখানো হচ্ছে না।
            </p>
          </div>
        </div>
      )}

      {/* সদস্য নির্বাচন */}
      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 flex items-center gap-2 font-semibold text-gray-900">
          <UserCheck className="h-5 w-5 text-emerald-600" /> ১. সদস্য নির্বাচন করুন
        </h2>

        {selected ? (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-emerald-50 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate font-semibold text-gray-900">{selected.name}</p>
              <p className="text-xs text-gray-500">সদস্য নং: {selected.member_number}</p>
            </div>
            <button
              type="button"
              onClick={handleClear}
              className="flex shrink-0 items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700"
            >
              <X className="h-4 w-4" /> বদলান
            </button>
          </div>
        ) : (
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="নাম বা সদস্য নম্বর দিয়ে খুঁজুন…"
                className="w-full rounded-xl border border-gray-300 py-3 pl-10 pr-3 text-base focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
              />
            </div>
            <div className="mt-2 max-h-72 divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-100">
              {membersLoading ? (
                <p className="flex items-center gap-2 p-4 text-sm text-gray-500">
                  <Loader2 className="h-4 w-4 animate-spin" /> সদস্য তালিকা লোড হচ্ছে…
                </p>
              ) : filteredMembers.length === 0 ? (
                <p className="p-4 text-sm text-gray-500">কোনো সদস্য পাওয়া যায়নি।</p>
              ) : (
                filteredMembers.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelect(m)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-emerald-50 active:bg-emerald-100"
                  >
                    <span className="min-w-0 truncate font-medium text-gray-900">{m.name}</span>
                    <span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                      নং {m.member_number}
                    </span>
                  </button>
                ))
              )}
            </div>
          </>
        )}

        {/* বকেয়া সারাংশ */}
        {selected && (
          <div className="mt-4">
            {wealthLoading ? (
              <p className="flex items-center gap-2 text-sm text-gray-500">
                <Loader2 className="h-4 w-4 animate-spin" /> বকেয়া তথ্য লোড হচ্ছে…
              </p>
            ) : wealth ? (
              <div className="space-y-3">
                <div
                  className={`rounded-xl p-4 ${
                    (wealth.dueMonths?.length ?? 0) > 0
                      ? 'border border-red-200 bg-red-50'
                      : 'border border-emerald-200 bg-emerald-50'
                  }`}
                >
                  {(wealth.dueMonths?.length ?? 0) > 0 ? (
                    <>
                      <p className="font-semibold text-red-700">
                        বকেয়া: {wealth.dueMonths.length} মাস — {fmtBDT(wealth.dueAmount)}
                      </p>
                      <p className="mt-1 text-sm text-red-600">
                        {wealth.dueMonths.map(monthLabelBn).join(', ')}
                      </p>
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
                    ⚠️ এই সদস্যের আগের জমা (opening balance) এখনো সেট করা হয়নি — মোট সম্পদে সেটা যোগ হয়নি।
                  </p>
                )}
              </div>
            ) : (
              <p className="text-sm text-gray-500">বকেয়া তথ্য পাওয়া যায়নি।</p>
            )}
          </div>
        )}
      </section>

      {/* জমার ফরম */}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm"
      >
        <h2 className="font-semibold text-gray-900">২. মাস ও টাকা</h2>

        <div>
          <label htmlFor="fee-month" className="mb-1 block text-sm font-medium text-gray-700">
            কোন মাসের চাঁদা?
          </label>
          <select
            id="fee-month"
            value={feeMonth}
            onChange={(e) => setFeeMonth(e.target.value)}
            disabled={!selected || missingTable}
            className="w-full rounded-xl border border-gray-300 bg-white px-3 py-3 text-base focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 disabled:bg-gray-100"
          >
            <option value="">— মাস নির্বাচন করুন —</option>
            {monthOptions.map((m) => {
              const paid = paidSet.has(m);
              return (
                <option key={m} value={m} disabled={paid}>
                  {monthLabelBn(m)}{paid ? ' — জমা হয়েছে ✓' : ''}
                </option>
              );
            })}
          </select>
          {!selected && <p className="mt-1 text-xs text-gray-400">আগে সদস্য নির্বাচন করুন।</p>}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="amount" className="mb-1 block text-sm font-medium text-gray-700">
              টাকার পরিমাণ (৳)
            </label>
            <input
              id="amount"
              type="number"
              inputMode="numeric"
              min={1}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              disabled={missingTable}
              className="w-full rounded-xl border border-gray-300 px-3 py-3 text-base focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 disabled:bg-gray-100"
            />
            <p className="mt-1 text-xs text-gray-400">
              মাসিক ফি {fmtBDT(wealth?.monthlyFee || 1500)} — দরকার হলে বদলানো যাবে।
            </p>
          </div>
          <div>
            <label htmlFor="payment-date" className="mb-1 block text-sm font-medium text-gray-700">
              জমার তারিখ
            </label>
            <input
              id="payment-date"
              type="date"
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              disabled={missingTable}
              className="w-full rounded-xl border border-gray-300 px-3 py-3 text-base focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 disabled:bg-gray-100"
            />
          </div>
        </div>

        <div>
          <label htmlFor="notes" className="mb-1 block text-sm font-medium text-gray-700">
            নোট (ঐচ্ছিক)
          </label>
          <textarea
            id="notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder="যেমন: ব্যাংকের মাধ্যমে, অগ্রিম জমা…"
            disabled={missingTable}
            className="w-full rounded-xl border border-gray-300 px-3 py-3 text-base focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 disabled:bg-gray-100"
          />
        </div>

        <p className="text-xs text-gray-400">
          কালেক্টর হিসেবে আপনার নামেই (লগইন করা user) জমা রেকর্ড হবে।
        </p>

        <button
          type="submit"
          disabled={submitDisabled}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3.5 text-base font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? <Loader2 className="h-5 w-5 animate-spin" /> : <Save className="h-5 w-5" />}
          {submitting
            ? 'জমা হচ্ছে…'
            : missingTable
              ? 'আগে SQL run করুন'
              : `চাঁদা জমা দিন${amount ? ` — ${fmtBDT(Number(amount) || 0)}` : ''}`}
        </button>
      </form>

      {/* সাম্প্রতিক জমা */}
      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 font-semibold text-gray-900">সাম্প্রতিক জমা</h2>
        {recent.length === 0 ? (
          <p className="text-sm text-gray-500">
            {missingTable ? 'SQL run করার পর সাম্প্রতিক জমা এখানে দেখা যাবে।' : 'এখনো কোনো জমা রেকর্ড হয়নি।'}
          </p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {recent.map((r) => (
              <li key={r.key} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate font-medium text-gray-900">{r.memberLabel}</p>
                  <p className="text-xs text-gray-500">
                    {r.monthLabel} · {r.dateLabel}
                  </p>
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
