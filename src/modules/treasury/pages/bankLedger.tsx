// Financial Ledger — Central Financial Engine-এর সব লেনদেন এক পেজে।
// VITE_FINANCIAL_ENGINE=true হলে financial_transactions পড়ে;
// flag বন্ধ থাকলে নিরাপদ notice দেখায় (পুরনো ভাঙা ledger আর ডাকে না)।
// Access: দেখা admin/super_admin/accountant/manager/president;
// verify/reject/reverse শুধু admin/super_admin;
// manual আয়/খরচ admin/super_admin/accountant।

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowLeftRight,
  ArrowUpCircle,
  BadgeCheck,
  BookOpenCheck,
  Landmark,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useSomitySettings } from '../../../app/context/SomitySettingsProvider';
import {
  ACCOUNT_TYPE_LABELS,
  FINANCIAL_ENGINE_ENABLED,
  METHOD_LABELS,
  STATUS_LABELS,
  TXN_TYPE_LABELS,
  loadLedgerData,
  postManualEntry,
  rejectTransaction,
  reverseTransaction,
  verifyTransaction,
  type CounterLedgerAccount,
  type LedgerAccount,
  type LedgerData,
  type LedgerTransaction,
} from '../services/financialLedgerService';

const inputCls =
  'min-h-[44px] w-full rounded-xl border border-somity-border-strong bg-white px-3 py-2.5 text-somity-text focus:outline-none focus:ring-2 focus:ring-somity-primary-light';

type ActionKind = 'verify' | 'reject' | 'reverse';

const ACTION_META: Record<
  ActionKind,
  { title: string; confirmLabel: string; needsReason: boolean; explain: string }
> = {
  verify: {
    title: 'লেনদেন যাচাই করুন',
    confirmLabel: 'যাচাই নিশ্চিত করুন',
    needsReason: false,
    explain:
      'ব্যাংক SMS/statement-এ টাকাটা মিলিয়ে দেখেছেন তো? যাচাই হলেই টাকা balance-এ যোগ/বিয়োগ হবে। নিজের entry নিজে যাচাই করা যাবে না।',
  },
  reject: {
    title: 'লেনদেন বাতিল করুন (Reject)',
    confirmLabel: 'বাতিল নিশ্চিত করুন',
    needsReason: true,
    explain:
      'এই যাচাই-বাকি লেনদেন বাতিল হবে। টাকা balance-এ কখনো যায়নি, তাই balance বদলাবে না। Record মুছবে না — ইতিহাসে থেকে যাবে।',
  },
  reverse: {
    title: 'ভুল সংশোধন করুন (Reverse)',
    confirmLabel: 'Reverse নিশ্চিত করুন',
    needsReason: true,
    explain:
      'আসল লেনদেন মোছা হবে না। উল্টো একটি সংশোধনী লেনদেন তৈরি হয়ে balance ঠিক হয়ে যাবে। দুটোই ইতিহাসে দেখা যাবে।',
  },
};

function statusChip(status: LedgerTransaction['status']): string {
  switch (status) {
    case 'verified':
      return 'bg-somity-success-soft text-somity-success-dark';
    case 'pending_verification':
      return 'bg-somity-warning-soft text-somity-warning-dark';
    case 'rejected':
      return 'bg-somity-due-soft text-somity-due';
    case 'reversed':
      return 'bg-somity-surface-muted text-somity-muted';
  }
}

const BankLedger: React.FC = () => {
  const { userData } = useAuth();
  const { formatAmount, formatDate } = useSomitySettings();
  const role = userData?.role;
  const canVerify = role === 'admin' || role === 'super_admin';
  const canManual = canVerify || role === 'accountant';

  const [data, setData] = useState<LedgerData | null>(null);
  const [loading, setLoading] = useState(FINANCIAL_ENGINE_ENABLED);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [accountFilter, setAccountFilter] = useState('all');
  const [directionFilter, setDirectionFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [action, setAction] = useState<{ kind: ActionKind; txn: LedgerTransaction } | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [showManual, setShowManual] = useState(false);

  const load = useCallback(async () => {
    if (!FINANCIAL_ENGINE_ENABLED) return;
    setLoading(true);
    setError(null);
    try {
      setData(await loadLedgerData());
    } catch (e) {
      console.error('Financial ledger load failed', e);
      setError(e instanceof Error ? e.message : 'লেজার লোড করতে সমস্যা হয়েছে।');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const accountById = useMemo(() => {
    const map = new Map<string, LedgerAccount>();
    for (const a of data?.accounts ?? []) map.set(a.id, a);
    return map;
  }, [data]);

  const pending = useMemo(
    () => (data?.transactions ?? []).filter((t) => t.status === 'pending_verification'),
    [data],
  );

  const filtered = useMemo(() => {
    return (data?.transactions ?? []).filter((t) => {
      if (
        accountFilter !== 'all' &&
        t.fromAccountId !== accountFilter &&
        t.toAccountId !== accountFilter
      )
        return false;
      if (directionFilter !== 'all' && t.direction !== directionFilter) return false;
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      return true;
    });
  }, [data, accountFilter, directionFilter, typeFilter, statusFilter]);

  const typesPresent = useMemo(
    () => Array.from(new Set((data?.transactions ?? []).map((t) => t.type))).sort(),
    [data],
  );

  const totalBalance = (data?.accounts ?? [])
    .filter((a) => a.isActive)
    .reduce((sum, a) => sum + a.currentBalance, 0);
  const pendingAmount = pending.reduce((sum, t) => sum + t.amount, 0);

  const runAction = async () => {
    if (!action) return;
    const { kind, txn } = action;
    if (ACTION_META[kind].needsReason && !actionReason.trim()) {
      toast.error('কারণ লেখা বাধ্যতামূলক।');
      return;
    }
    setBusyId(txn.id);
    try {
      if (kind === 'verify') await verifyTransaction(txn.id);
      else if (kind === 'reject') await rejectTransaction(txn.id, actionReason.trim());
      else await reverseTransaction(txn.id, actionReason.trim());
      toast.success(
        kind === 'verify'
          ? 'যাচাই হয়ে গেছে, balance আপডেট হয়েছে।'
          : kind === 'reject'
            ? 'লেনদেন বাতিল হয়েছে।'
            : 'Reverse হয়ে গেছে, balance ঠিক হয়েছে।',
      );
      setAction(null);
      setActionReason('');
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'সমস্যা হয়েছে। আবার চেষ্টা করুন।');
    } finally {
      setBusyId(null);
    }
  };

  const accountLabel = (id: string | null): string => {
    if (!id) return '—';
    const a = accountById.get(id);
    return a ? a.name : 'অজানা অ্যাকাউন্ট';
  };

  const flowLabel = (t: LedgerTransaction): string => {
    if (t.direction === 'transfer')
      return `${accountLabel(t.fromAccountId)} → ${accountLabel(t.toAccountId)}`;
    if (t.direction === 'in') return `জমা: ${accountLabel(t.toAccountId)}`;
    return `উত্তোলন: ${accountLabel(t.fromAccountId)}`;
  };

  // Flag বন্ধ — আসল app-এ নিরাপদ notice, কোনো Engine call নয়।
  if (!FINANCIAL_ENGINE_ENABLED) {
    return (
      <div className="min-h-full bg-somity-bg px-4 py-6">
        <div className="mx-auto max-w-3xl rounded-2xl border border-somity-border border-t-4 border-t-somity-warning bg-white p-6 shadow-sm">
          <p className="flex items-center gap-2 text-lg font-bold text-somity-text">
            <ShieldAlert className="h-6 w-6 text-somity-warning" />
            Financial Engine এখনো চালু হয়নি
          </p>
          <p className="mt-2 text-sm text-somity-muted">
            এই Ledger পেজ নতুন Central Financial Engine-এর জন্য তৈরি হচ্ছে এবং এখনো test
            পর্যায়ে আছে। চালু হলে সব লেনদেন, যাচাই আর সংশোধন এখান থেকেই হবে। আপাতত
            ব্যাংক অ্যাকাউন্টের balance দেখুন Bank Accounts পেজে।
          </p>
          <Link
            to="/treasury/bank-accounts"
            className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-somity-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-somity-primary-dark"
          >
            <Landmark className="h-5 w-5" /> Bank Accounts দেখুন
          </Link>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-3 bg-somity-bg">
        <Loader2 className="h-10 w-10 animate-spin text-somity-primary" />
        <p className="text-sm text-somity-muted">Financial Ledger লোড হচ্ছে…</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-full bg-somity-bg px-4 py-6">
        <div className="mx-auto max-w-3xl rounded-2xl border border-somity-border border-t-4 border-t-somity-due bg-white p-6 shadow-sm">
          <p className="flex items-center gap-2 font-bold text-somity-text">
            <AlertTriangle className="h-6 w-6 text-somity-due" /> লেজার লোড হয়নি
          </p>
          <p className="mt-2 text-sm text-somity-muted">{error ?? 'অজানা সমস্যা।'}</p>
          <button
            onClick={() => void load()}
            className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-somity-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-somity-primary-dark"
          >
            <RefreshCw className="h-5 w-5" /> আবার চেষ্টা করুন
          </button>
        </div>
      </div>
    );
  }

  const actionButtons = (t: LedgerTransaction) => {
    if (!canVerify) return null;
    const busy = busyId === t.id;
    return (
      <div className="flex flex-wrap gap-2">
        {t.status === 'pending_verification' && (
          <>
            <button
              disabled={busy}
              onClick={() => { setAction({ kind: 'verify', txn: t }); setActionReason(''); }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-somity-primary px-3 text-sm font-semibold text-white hover:bg-somity-primary-dark disabled:opacity-50"
            >
              <BadgeCheck className="h-4 w-4" /> যাচাই
            </button>
            <button
              disabled={busy}
              onClick={() => { setAction({ kind: 'reject', txn: t }); setActionReason(''); }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-somity-due px-3 text-sm font-semibold text-somity-due hover:bg-somity-due-soft disabled:opacity-50"
            >
              <XCircle className="h-4 w-4" /> বাতিল
            </button>
          </>
        )}
        {t.status === 'verified' && !t.reversalOf && (
          <button
            disabled={busy}
            onClick={() => { setAction({ kind: 'reverse', txn: t }); setActionReason(''); }}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-somity-border px-3 text-sm font-semibold text-somity-text-secondary hover:bg-somity-surface disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" /> Reverse
          </button>
        )}
      </div>
    );
  };

  const txnMain = (t: LedgerTransaction) => (
    <>
      <p className="font-semibold text-somity-text">
        {TXN_TYPE_LABELS[t.type] ?? t.type}
        {t.memberName ? ` — ${t.memberName}` : ''}
      </p>
      <p className="text-xs text-somity-muted">
        {t.memberNumber ? `${t.memberNumber} · ` : ''}
        {t.txnNo} · {formatDate(t.txnDate)}
        {t.method ? ` · ${METHOD_LABELS[t.method] ?? t.method}` : ''}
        {t.referenceNo ? ` · Ref: ${t.referenceNo}` : ''}
      </p>
      <p className="text-xs text-somity-muted">{flowLabel(t)}</p>
      {(t.entryByName || t.verifiedByName) && (
        <p className="text-xs text-somity-muted">
          {t.entryByName ? `Entry: ${t.entryByName}` : ''}
          {t.verifiedByName ? ` · যাচাই: ${t.verifiedByName}` : ''}
        </p>
      )}
      {t.reason && <p className="text-xs text-somity-muted">কারণ: {t.reason}</p>}
      {t.rejectReason && <p className="text-xs text-somity-due">বাতিলের কারণ: {t.rejectReason}</p>}
    </>
  );

  const amountCell = (t: LedgerTransaction) => (
    <span
      className={`inline-flex items-center gap-1 font-bold ${
        t.direction === 'in'
          ? 'text-somity-success-dark'
          : t.direction === 'out'
            ? 'text-somity-due'
            : 'text-somity-primary'
      }`}
    >
      {t.direction === 'in' ? (
        <ArrowDownCircle className="h-4 w-4" />
      ) : t.direction === 'out' ? (
        <ArrowUpCircle className="h-4 w-4" />
      ) : (
        <ArrowLeftRight className="h-4 w-4" />
      )}
      {t.direction === 'out' ? '−' : t.direction === 'in' ? '+' : ''}
      {formatAmount(t.amount)}
    </span>
  );

  return (
    <div className="min-h-full bg-somity-bg px-4 py-6">
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Header */}
        <div className="rounded-2xl border-l-4 border-l-somity-warning-border-strong bg-gradient-to-r from-somity-primary-dark via-somity-primary to-somity-primary-light p-5 text-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="flex items-center gap-2 text-xl font-bold">
                <BookOpenCheck className="h-6 w-6" /> Financial Ledger
              </h1>
              <p className="mt-1 text-sm text-white/85">
                সব টাকার আসা-যাওয়া এক খাতায় · যাচাই হলেই balance বদলায় · ভুল হলে
                মোছা নয়, Reverse
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => void load()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/40 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/10"
              >
                <RefreshCw className="h-5 w-5" /> Refresh
              </button>
              {canManual && (
                <button
                  onClick={() => setShowManual(true)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-somity-primary hover:bg-somity-primary-soft"
                >
                  <Plus className="h-5 w-5" /> Manual আয়/খরচ
                </button>
              )}
            </div>
          </div>
        </div>

        {/* KPI */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-2xl border border-somity-border border-t-4 border-t-somity-primary-accent bg-somity-primary-soft p-5 shadow-sm">
            <p className="flex items-center gap-2 text-sm text-somity-muted">
              <Wallet className="h-5 w-5 text-somity-primary" /> মোট balance
            </p>
            <p className="mt-1 text-2xl font-bold text-somity-text">{formatAmount(totalBalance)}</p>
            <p className="text-xs text-somity-muted">সব সক্রিয় অ্যাকাউন্ট মিলিয়ে (যাচাই-হওয়া টাকা)</p>
          </div>
          <div className="rounded-2xl border border-somity-border border-t-4 border-t-somity-warning bg-somity-warning-soft p-5 shadow-sm">
            <p className="flex items-center gap-2 text-sm text-somity-muted">
              <BadgeCheck className="h-5 w-5 text-somity-warning" /> যাচাই বাকি
            </p>
            <p className="mt-1 text-2xl font-bold text-somity-text">{pending.length}টি</p>
            <p className="text-xs text-somity-muted">মোট {formatAmount(pendingAmount)} · balance-এ এখনো যায়নি</p>
          </div>
          <div className="rounded-2xl border border-somity-border border-t-4 border-t-somity-primary bg-white p-5 shadow-sm">
            <p className="flex items-center gap-2 text-sm text-somity-muted">
              <Landmark className="h-5 w-5 text-somity-primary" /> অ্যাকাউন্ট
            </p>
            <p className="mt-1 text-2xl font-bold text-somity-text">
              {data.accounts.filter((a) => a.isActive).length}টি সক্রিয়
            </p>
            <p className="text-xs text-somity-muted">ব্যাংক, নগদ, ওয়ালেট — টাকা যেখানে আছে</p>
          </div>
          <div className="rounded-2xl border border-somity-border border-t-4 border-t-somity-border-strong bg-white p-5 shadow-sm">
            <p className="flex items-center gap-2 text-sm text-somity-muted">
              <BookOpenCheck className="h-5 w-5 text-somity-primary" /> লেনদেন দেখাচ্ছে
            </p>
            <p className="mt-1 text-2xl font-bold text-somity-text">{filtered.length}টি</p>
            <p className="text-xs text-somity-muted">সর্বশেষ ৫০০টির মধ্যে filter অনুযায়ী</p>
          </div>
        </div>

        {/* Pending queue */}
        {pending.length > 0 && (
          <section className="rounded-2xl border border-somity-warning-border-strong border-t-4 border-t-somity-warning bg-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 font-bold text-somity-text">
              <BadgeCheck className="h-5 w-5 text-somity-warning" />
              যাচাইয়ের অপেক্ষায় ({pending.length}টি)
            </h2>
            <p className="mt-1 text-xs text-somity-muted">
              ব্যাংক SMS/statement মিলিয়ে যাচাই করুন। যাচাই না হলে টাকা balance-এ যাবে না।
              {!canVerify && ' যাচাই শুধু Admin/Super Admin করতে পারবেন।'}
            </p>
            <div className="mt-4 space-y-3">
              {pending.map((t) => (
                <div
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-somity-border-soft bg-somity-warning-soft/40 p-4"
                >
                  <div className="min-w-0">{txnMain(t)}</div>
                  <div className="flex flex-wrap items-center gap-3">
                    {amountCell(t)}
                    {actionButtons(t)}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Filters */}
        <section className="rounded-2xl border border-somity-border bg-white p-5 shadow-sm">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-somity-text-secondary">অ্যাকাউন্ট</span>
              <select value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)} className={inputCls}>
                <option value="all">সব অ্যাকাউন্ট</option>
                {data.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({ACCOUNT_TYPE_LABELS[a.type] ?? a.type})
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-somity-text-secondary">দিক</span>
              <select value={directionFilter} onChange={(e) => setDirectionFilter(e.target.value)} className={inputCls}>
                <option value="all">সব দিক</option>
                <option value="in">জমা (In)</option>
                <option value="out">উত্তোলন (Out)</option>
                <option value="transfer">টাকা সরানো (Transfer)</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-somity-text-secondary">ধরন</span>
              <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className={inputCls}>
                <option value="all">সব ধরন</option>
                {typesPresent.map((type) => (
                  <option key={type} value={type}>
                    {TXN_TYPE_LABELS[type] ?? type}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-somity-text-secondary">অবস্থা</span>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={inputCls}>
                <option value="all">সব অবস্থা</option>
                {(Object.keys(STATUS_LABELS) as Array<keyof typeof STATUS_LABELS>).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </section>

        {/* Table (desktop) */}
        <section className="hidden overflow-hidden rounded-2xl border border-somity-border bg-white shadow-sm md:block">
          <div className="border-b border-somity-border-soft bg-somity-surface-muted px-5 py-3">
            <h2 className="font-bold text-somity-text">সব লেনদেন</h2>
            <p className="text-xs text-somity-muted">
              যাচাই-হওয়া মানেই ব্যাংকের সঙ্গে মেলানো হয়েছে · কোনো record মোছা হয় না
            </p>
          </div>
          {filtered.length === 0 ? (
            <p className="px-5 py-12 text-center text-sm text-somity-muted">
              এই filter-এ কোনো লেনদেন নেই। Filter বদলে দেখুন।
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full whitespace-nowrap text-left">
                <thead>
                  <tr className="bg-somity-primary-dark text-white">
                    <th className="px-5 py-3 text-left text-sm font-semibold">লেনদেন</th>
                    <th className="px-5 py-3 text-left text-sm font-semibold">টাকা</th>
                    <th className="px-5 py-3 text-left text-sm font-semibold">অবস্থা</th>
                    <th className="px-5 py-3 text-left text-sm font-semibold">কাজ</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((t) => (
                    <tr
                      key={t.id}
                      className={`border-b border-somity-border-soft ${
                        t.status === 'pending_verification' ? 'bg-somity-warning-soft/40' : ''
                      }`}
                    >
                      <td className="px-5 py-3">{txnMain(t)}</td>
                      <td className="px-5 py-3">{amountCell(t)}</td>
                      <td className="px-5 py-3">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${statusChip(t.status)}`}>
                          {STATUS_LABELS[t.status]}
                        </span>
                      </td>
                      <td className="px-5 py-3">{actionButtons(t) ?? <span className="text-xs text-somity-muted">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Cards (mobile) */}
        <section className="space-y-3 md:hidden">
          <h2 className="font-bold text-somity-text">সব লেনদেন</h2>
          {filtered.length === 0 && (
            <p className="rounded-2xl border border-somity-border bg-white px-5 py-12 text-center text-sm text-somity-muted">
              এই filter-এ কোনো লেনদেন নেই। Filter বদলে দেখুন।
            </p>
          )}
          {filtered.map((t) => (
            <article
              key={t.id}
              className={`rounded-2xl border border-somity-border border-t-4 bg-white p-4 shadow-sm ${
                t.status === 'pending_verification'
                  ? 'border-t-somity-warning'
                  : t.direction === 'out'
                    ? 'border-t-somity-due'
                    : 'border-t-somity-primary'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">{txnMain(t)}</div>
                {amountCell(t)}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${statusChip(t.status)}`}>
                  {STATUS_LABELS[t.status]}
                </span>
                {actionButtons(t)}
              </div>
            </article>
          ))}
        </section>

        <p className="text-xs text-somity-muted">
          হিসাবের নিয়ম: টাকা একটাই, খাতা দুইটা — module-এর বিস্তারিত নিজের জায়গায়,
          টাকার চলাচল এই খাতায়। দুই খাতার টাকা কখনো যোগ হয় না। Official ব্যাংকের
          লেনদেন যাচাইয়ের আগে balance-এ যায় না।
        </p>
      </div>

      {/* Confirm modal */}
      {action && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-lg font-bold text-somity-text">{ACTION_META[action.kind].title}</h3>
              <button
                onClick={() => setAction(null)}
                aria-label="বন্ধ করুন"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-somity-muted hover:bg-somity-surface"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-3 rounded-xl bg-somity-surface p-4">
              {txnMain(action.txn)}
              <p className="mt-2">{amountCell(action.txn)}</p>
            </div>
            <p className="mt-3 text-sm text-somity-muted">{ACTION_META[action.kind].explain}</p>
            {ACTION_META[action.kind].needsReason && (
              <label className="mt-4 block">
                <span className="mb-1 block text-sm font-medium text-somity-text-secondary">
                  কারণ (বাধ্যতামূলক)
                </span>
                <textarea
                  value={actionReason}
                  onChange={(e) => setActionReason(e.target.value)}
                  rows={3}
                  className={inputCls}
                  placeholder="কেন বাতিল/সংশোধন করছেন লিখুন"
                />
              </label>
            )}
            <div className="mt-5 flex gap-2">
              <button
                onClick={() => setAction(null)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-somity-border px-4 text-sm font-semibold text-somity-text-secondary hover:bg-somity-surface"
              >
                ফিরে যান
              </button>
              <button
                disabled={busyId === action.txn.id}
                onClick={() => void runAction()}
                className={`inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-50 ${
                  action.kind === 'reject'
                    ? 'bg-somity-due hover:opacity-90'
                    : 'bg-somity-primary hover:bg-somity-primary-dark'
                }`}
              >
                {busyId === action.txn.id ? 'অপেক্ষা করুন…' : ACTION_META[action.kind].confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {showManual && canManual && (
        <ManualEntryModal
          accounts={data.accounts.filter((a) => a.isActive)}
          counterAccounts={data.counterAccounts}
          onClose={() => setShowManual(false)}
          onDone={async () => {
            setShowManual(false);
            await load();
          }}
        />
      )}
    </div>
  );
};

const ManualEntryModal: React.FC<{
  accounts: LedgerAccount[];
  counterAccounts: CounterLedgerAccount[];
  onClose: () => void;
  onDone: () => Promise<void>;
}> = ({ accounts, counterAccounts, onClose, onDone }) => {
  const [kind, setKind] = useState<'income' | 'expense'>('income');
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [amount, setAmount] = useState('');
  const [txnDate, setTxnDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [method, setMethod] = useState('bank');
  const [referenceNo, setReferenceNo] = useState('');
  const [reason, setReason] = useState('');
  const counters = counterAccounts.filter((c) => c.type === kind);
  const [counterCode, setCounterCode] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setCounterCode(counters[0]?.code ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  const selectedAccount = accounts.find((a) => a.id === accountId);

  const submit = async () => {
    const value = Number(amount);
    if (!accountId) return toast.error('অ্যাকাউন্ট বাছুন।');
    if (!Number.isFinite(value) || value <= 0)
      return toast.error('টাকার পরিমাণ শূন্যের বেশি হতে হবে।');
    if (!counterCode)
      return toast.error('আয়/খরচের খাত পাওয়া যায়নি। আগে chart of accounts seed করুন।');
    if (!reason.trim()) return toast.error('কারণ/বিবরণ লেখা বাধ্যতামূলক।');
    setSaving(true);
    try {
      await postManualEntry({
        kind,
        accountId,
        amount: value,
        txnDate,
        method,
        referenceNo,
        reason,
        counterLedgerCode: counterCode,
      });
      toast.success(
        selectedAccount?.requiresVerification
          ? 'Entry save হয়েছে, যাচাইয়ের অপেক্ষায় আছে।'
          : 'Entry save হয়েছে, balance আপডেট হয়েছে।',
      );
      await onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Save হয়নি। আবার চেষ্টা করুন।');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-lg font-bold text-somity-text">Manual আয়/খরচ entry</h3>
          <button
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-somity-muted hover:bg-somity-surface"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          {(['income', 'expense'] as const).map((k) => (
            <button
              key={k}
              onClick={() => setKind(k)}
              className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold ${
                kind === k
                  ? k === 'income'
                    ? 'border-somity-primary bg-somity-primary text-white'
                    : 'border-somity-due bg-somity-due text-white'
                  : 'border-somity-border text-somity-text-secondary hover:bg-somity-surface'
              }`}
            >
              {k === 'income' ? <ArrowDownCircle className="h-5 w-5" /> : <ArrowUpCircle className="h-5 w-5" />}
              {k === 'income' ? 'আয় (টাকা ঢুকবে)' : 'খরচ (টাকা বের হবে)'}
            </button>
          ))}
        </div>

        <div className="mt-4 space-y-3">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-somity-text-secondary">
              {kind === 'income' ? 'কোন অ্যাকাউন্টে ঢুকবে' : 'কোন অ্যাকাউন্ট থেকে বের হবে'}
            </span>
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className={inputCls}>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({ACCOUNT_TYPE_LABELS[a.type] ?? a.type})
                </option>
              ))}
            </select>
            {selectedAccount?.requiresVerification && (
              <span className="mt-1 block text-xs text-somity-warning-dark">
                এই অ্যাকাউন্টে যাচাই লাগে — entry pending থাকবে, Admin/Super Admin যাচাই
                করলেই balance বদলাবে।
              </span>
            )}
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-somity-text-secondary">টাকার পরিমাণ (৳)</span>
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={inputCls}
                placeholder="0.00"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-somity-text-secondary">তারিখ</span>
              <input type="date" value={txnDate} onChange={(e) => setTxnDate(e.target.value)} className={inputCls} />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-somity-text-secondary">মাধ্যম</span>
              <select value={method} onChange={(e) => setMethod(e.target.value)} className={inputCls}>
                {Object.entries(METHOD_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-somity-text-secondary">
                {kind === 'income' ? 'আয়ের খাত' : 'খরচের খাত'}
              </span>
              <select value={counterCode} onChange={(e) => setCounterCode(e.target.value)} className={inputCls}>
                {counters.length === 0 && <option value="">খাত পাওয়া যায়নি</option>}
                {counters.map((c) => (
                  <option key={c.code} value={c.code}>{c.name}</option>
                ))}
              </select>
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-somity-text-secondary">
              Reference (ব্যাংক SMS/চেক নম্বর)
            </span>
            <input value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} className={inputCls} />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-somity-text-secondary">
              কারণ/বিবরণ (বাধ্যতামূলক)
            </span>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              className={inputCls}
              placeholder={kind === 'income' ? 'কোথা থেকে আয় হলো লিখুন' : 'কী খরচ হলো লিখুন'}
            />
          </label>
        </div>

        <div className="mt-5 flex gap-2">
          <button
            onClick={onClose}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-somity-border px-4 text-sm font-semibold text-somity-text-secondary hover:bg-somity-surface"
          >
            ফিরে যান
          </button>
          <button
            disabled={saving}
            onClick={() => void submit()}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-somity-primary px-4 text-sm font-semibold text-white hover:bg-somity-primary-dark disabled:opacity-50"
          >
            {saving ? 'Save হচ্ছে…' : 'Entry save করুন'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default BankLedger;
