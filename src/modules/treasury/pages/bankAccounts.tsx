// src/modules/treasury/pages/bankAccounts.tsx
// Treasury > Bank Accounts — সমিতির অফিসিয়াল + কালেক্টরের ব্যক্তিগত ব্যাংক হিসাব।
// Balance-এর source: bank_accounts.current_balance (শুধু transaction দিয়ে বদলায়,
// সরাসরি edit নয়)। Account যোগ/সম্পাদনা এখান থেকেই; Settings-এও একই table-এর
// পুরনো screen আছে (duplicate — পরে এক জায়গায় আনা হবে)।

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Plus, Building2, Landmark, Wallet, Loader2, Search, X, CheckCircle,
  AlertCircle, Pencil, Power, Star, ArrowDownLeft, ArrowUpRight, RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { useSomitySettings } from '../../../app/context/SomitySettingsProvider';
import { useBankAccounts, type BankAccount } from '../../settings/hooks/useBankAccounts';
import { OWNER_TYPES } from '../../settings/constants/bank.constants';
import { supabase } from '../../../services/supabase/client';

interface RecentTxn {
  id: string;
  bank_account_id: string;
  amount: number;
  direction?: string | null;
  transaction_type?: string | null;
  type?: string | null;
  member_name?: string | null;
  member_number?: string | null;
  source_receipt_id?: string | null;
  is_reconciled?: boolean | null;
  created_at: string;
}

const TXN_LABELS: Record<string, string> = {
  contribution: 'মাসিক ফি জমা',
  loan_repayment: 'লোনের কিস্তি',
  investment_return: 'ইনভেস্টমেন্ট ফেরত',
  fdr_maturity: 'FDR মেয়াদপূর্তি',
  fdr_profit: 'FDR লাভ',
  other_income: 'অন্য আয়',
  transfer_in: 'ট্রান্সফার (জমা)',
  deposit_collection: 'কালেক্টরের জমা',
  opening_balance: 'প্রাথমিক ব্যালেন্স',
  investment_out: 'ইনভেস্টমেন্ট',
  loan_disbursement: 'লোন প্রদান',
  expense_withdrawal: 'খরচ উত্তোলন',
  transfer_out: 'ট্রান্সফার (উত্তোলন)',
  bank_fee: 'ব্যাংক চার্জ',
  other_expense: 'অন্য খরচ',
  deposit: 'জমা',
  withdrawal: 'উত্তোলন',
};

const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  savings: 'সেভিংস',
  current: 'কারেন্ট',
  fixed: 'ফিক্সড ডিপোজিট',
};

const emptyForm = {
  accountName: '', accountNumber: '', bankName: '', branchName: '',
  accountType: 'savings', openingBalance: 0, routingNumber: '', swiftCode: '', notes: '',
};

const BankAccounts: React.FC = () => {
  const { formatAmount, formatDate } = useSomitySettings();
  const somity = useBankAccounts(OWNER_TYPES.SOMITY);
  const collector = useBankAccounts(OWNER_TYPES.COLLECTOR);

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<BankAccount | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [search, setSearch] = useState('');
  const [recent, setRecent] = useState<RecentTxn[]>([]);
  const [txnStats, setTxnStats] = useState<Record<string, { count: number; last: string }>>({});
  const [txnError, setTxnError] = useState(false);

  const loadTxns = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('bank_transactions')
        .select('id,bank_account_id,amount,direction,transaction_type,type,member_name,member_number,source_receipt_id,is_reconciled,created_at')
        .order('created_at', { ascending: false })
        .limit(500);
      if (error) throw error;
      const rows = (data || []) as RecentTxn[];
      setRecent(rows.slice(0, 5));
      const stats: Record<string, { count: number; last: string }> = {};
      rows.forEach((r) => {
        if (!stats[r.bank_account_id]) stats[r.bank_account_id] = { count: 0, last: r.created_at };
        stats[r.bank_account_id].count += 1;
      });
      setTxnStats(stats);
      setTxnError(false);
    } catch (e) {
      console.error('Error loading bank transactions:', e);
      setTxnError(true);
    }
  }, []);

  useEffect(() => { loadTxns(); }, [loadTxns]);

  const match = (a: BankAccount) =>
    !search ||
    [a.accountName, a.accountNumber, a.bankName, a.collectorName || '']
      .some((v) => v.toLowerCase().includes(search.toLowerCase()));

  const somityAccounts = useMemo(
    () => [...somity.accounts].sort((a, b) =>
      Number(b.isDefault) - Number(a.isDefault) || Number(b.isActive) - Number(a.isActive)),
    [somity.accounts],
  );
  const totalOfficial = somity.accounts.filter((a) => a.isActive).reduce((s, a) => s + a.balance, 0);
  const totalCollector = collector.accounts.filter((a) => a.isActive).reduce((s, a) => s + a.balance, 0);
  const activeCount = somity.accounts.filter((a) => a.isActive).length;
  const accountNameById = useMemo(() => {
    const m: Record<string, string> = {};
    [...somity.accounts, ...collector.accounts].forEach((a) => { m[a.accountId] = `${a.bankName} (${a.accountNumber})`; });
    return m;
  }, [somity.accounts, collector.accounts]);

  const openAdd = () => { setEditing(null); setForm(emptyForm); setErrors({}); setShowModal(true); };
  const openEdit = (a: BankAccount) => {
    setEditing(a);
    setForm({
      accountName: a.accountName, accountNumber: a.accountNumber, bankName: a.bankName,
      branchName: a.branchName || '', accountType: a.accountType, openingBalance: a.balance,
      routingNumber: a.routingNumber || '', swiftCode: a.swiftCode || '', notes: a.notes || '',
    });
    setErrors({});
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!form.bankName.trim()) errs.bankName = 'ব্যাংকের নাম দিন';
    if (!form.accountName.trim()) errs.accountName = 'অ্যাকাউন্টের নাম দিন';
    if (!form.accountNumber.trim()) errs.accountNumber = 'অ্যাকাউন্ট নম্বর দিন';
    if (!editing && form.openingBalance < 0) errs.openingBalance = 'প্রাথমিক ব্যালেন্স ০ বা তার বেশি হতে হবে';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSubmitting(true);
    try {
      if (editing) {
        await somity.updateAccount(editing.accountId, {
          accountName: form.accountName, accountNumber: form.accountNumber, bankName: form.bankName,
          branchName: form.branchName, accountType: form.accountType,
          routingNumber: form.routingNumber, swiftCode: form.swiftCode, notes: form.notes,
        });
      } else {
        await somity.addAccount({
          accountName: form.accountName, accountNumber: form.accountNumber, bankName: form.bankName,
          branchName: form.branchName, accountType: form.accountType, isActive: true,
          balance: form.openingBalance, openingBalance: form.openingBalance,
          routingNumber: form.routingNumber, swiftCode: form.swiftCode, notes: form.notes,
          ownerType: OWNER_TYPES.SOMITY, ownerId: 'somity_main',
        });
      }
      setShowModal(false);
      setEditing(null);
      setForm(emptyForm);
    } catch {
      // hook toast দিয়েছে
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggle = async (a: BankAccount) => {
    if (a.isActive && a.isDefault) {
      toast.warning('প্রধান অ্যাকাউন্ট নিষ্ক্রিয় করা যাবে না — আগে অন্য অ্যাকাউন্টকে প্রধান করুন');
      return;
    }
    if (a.isActive && !window.confirm(`"${a.bankName} (${a.accountNumber})" নিষ্ক্রিয় করবেন? লেনদেনের ইতিহাস থাকবে, নতুন জমায় এই অ্যাকাউন্ট আসবে না।`)) return;
    try { await somity.toggleAccountStatus(a.accountId); } catch { /* hook toast */ }
  };

  const renderCard = (a: BankAccount, official: boolean) => {
    const stat = txnStats[a.accountId];
    return (
      <div
        key={a.accountId}
        className={`rounded-2xl border border-somity-border border-t-4 bg-white p-5 shadow-sm ${
          a.isActive ? 'border-t-somity-primary' : 'border-t-somity-border-strong opacity-70'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-bold text-somity-text">{a.bankName}</p>
            <p className="truncate text-sm text-somity-muted">{a.accountName}</p>
            <p className="mt-0.5 truncate text-xs text-somity-muted">
              {a.accountNumber}{a.branchName ? ` · ${a.branchName}` : ''}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            {a.isDefault && (
              <span className="inline-flex items-center gap-1 rounded-full bg-somity-primary-soft-strong px-2 py-0.5 text-xs font-semibold text-somity-primary">
                <Star className="h-3 w-3" /> প্রধান
              </span>
            )}
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${
              a.isActive ? 'bg-somity-success-soft text-somity-success-dark' : 'bg-somity-surface-muted text-somity-muted'
            }`}>
              {a.isActive ? 'সক্রিয়' : 'নিষ্ক্রিয়'}
            </span>
          </div>
        </div>

        <p className="mt-4 text-2xl font-bold text-somity-primary">{formatAmount(a.balance)}</p>
        <p className="text-xs text-somity-muted">
          {official ? 'সমিতির অফিসিয়াল ব্যাংক' : `কালেক্টরের ব্যক্তিগত ব্যাংক${a.collectorName ? ` · ${a.collectorName}` : ''}`}
          {' · '}{ACCOUNT_TYPE_LABELS[a.accountType] || a.accountType}
        </p>
        <p className="mt-1 text-xs text-somity-muted">
          {stat ? `লেনদেন ${stat.count}টি · শেষ ${formatDate(stat.last)}` : 'এখনো কোনো লেনদেন নেই'}
        </p>

        {official && (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-somity-border-soft pt-3">
            <button onClick={() => openEdit(a)} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-somity-border px-3 text-sm font-medium text-somity-text-secondary hover:bg-somity-surface">
              <Pencil className="h-4 w-4" /> সম্পাদনা
            </button>
            {!a.isDefault && a.isActive && (
              <button onClick={() => somity.setDefaultAccount(a.accountId).catch(() => {})} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-somity-border px-3 text-sm font-medium text-somity-primary hover:bg-somity-primary-soft">
                <Star className="h-4 w-4" /> প্রধান করুন
              </button>
            )}
            <button onClick={() => handleToggle(a)} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-somity-border px-3 text-sm font-medium text-somity-text-secondary hover:bg-somity-surface">
              <Power className="h-4 w-4" /> {a.isActive ? 'নিষ্ক্রিয় করুন' : 'সক্রিয় করুন'}
            </button>
          </div>
        )}
      </div>
    );
  };

  if (somity.loading || collector.loading) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-3 bg-somity-bg">
        <Loader2 className="h-10 w-10 animate-spin text-somity-primary" />
        <p className="text-sm text-somity-muted">ব্যাংক অ্যাকাউন্ট লোড হচ্ছে…</p>
      </div>
    );
  }

  const inputCls = (err?: string) =>
    `min-h-[44px] w-full rounded-xl border px-3 py-2.5 text-somity-text focus:outline-none focus:ring-2 focus:ring-somity-primary-light ${
      err ? 'border-somity-due' : 'border-somity-border-strong'
    }`;

  return (
    <div className="min-h-full bg-somity-bg px-4 py-6">
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Header */}
        <div className="rounded-2xl border-l-4 border-l-somity-warning-border-strong bg-gradient-to-r from-somity-primary-dark via-somity-primary to-somity-primary-light p-5 text-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-bold">Bank Accounts</h1>
              <p className="mt-0.5 text-sm text-white/80">সমিতির অফিসিয়াল ব্যাংক হিসাব ও ব্যালেন্স</p>
            </div>
            <button onClick={openAdd} className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-somity-primary hover:bg-somity-primary-soft">
              <Plus className="h-5 w-5" /> নতুন অ্যাকাউন্ট
            </button>
          </div>
        </div>

        {/* KPI */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-somity-border border-t-4 border-t-somity-primary-accent bg-somity-primary-soft p-5 shadow-sm">
            <p className="flex items-center gap-2 text-sm text-somity-muted"><Landmark className="h-5 w-5 text-somity-primary" /> মোট ব্যাংক ব্যালেন্স</p>
            <p className="mt-1 text-2xl font-bold text-somity-text">{formatAmount(totalOfficial)}</p>
            <p className="text-xs text-somity-muted">সক্রিয় অফিসিয়াল অ্যাকাউন্টগুলোর যোগফল</p>
          </div>
          <div className="rounded-2xl border border-somity-border border-t-4 border-t-somity-warning bg-somity-warning-soft p-5 shadow-sm">
            <p className="flex items-center gap-2 text-sm text-somity-muted"><Building2 className="h-5 w-5 text-somity-warning" /> অফিসিয়াল অ্যাকাউন্ট</p>
            <p className="mt-1 text-2xl font-bold text-somity-text">{activeCount}টি সক্রিয়</p>
            <p className="text-xs text-somity-muted">মোট {somity.accounts.length}টি{somity.accounts.some((a) => a.isDefault) ? ' · প্রধান অ্যাকাউন্ট সেট আছে' : ' · প্রধান অ্যাকাউন্ট সেট নেই'}</p>
          </div>
          <div className="rounded-2xl border border-somity-border border-t-4 border-t-somity-info bg-somity-info-soft p-5 shadow-sm">
            <p className="flex items-center gap-2 text-sm text-somity-muted"><Wallet className="h-5 w-5 text-somity-info" /> কালেক্টরের ব্যাংকে</p>
            <p className="mt-1 text-2xl font-bold text-somity-text">{formatAmount(totalCollector)}</p>
            <p className="text-xs text-somity-muted">কালেক্টরের ব্যক্তিগত ব্যাংকে থাকা সমিতির টাকা</p>
          </div>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-somity-faint" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ব্যাংক, অ্যাকাউন্ট নাম বা নম্বর দিয়ে খুঁজুন…"
            className="min-h-[44px] w-full rounded-xl border border-somity-border bg-white py-2.5 pl-10 pr-4 text-somity-text focus:outline-none focus:ring-2 focus:ring-somity-primary-light"
          />
        </div>

        {/* Official accounts */}
        <section>
          <h2 className="mb-3 font-semibold text-somity-text">সমিতির অফিসিয়াল অ্যাকাউন্ট</h2>
          {somityAccounts.filter(match).length === 0 ? (
            <div className="rounded-2xl border border-somity-border bg-white p-8 text-center shadow-sm">
              <Building2 className="mx-auto mb-3 h-12 w-12 text-somity-faint" />
              <p className="text-somity-muted">কোনো অফিসিয়াল ব্যাংক অ্যাকাউন্ট পাওয়া যায়নি</p>
              <button onClick={openAdd} className="somity-btn-primary mt-4 inline-flex items-center gap-2 px-5">
                <Plus className="h-4 w-4" /> অ্যাকাউন্ট যোগ করুন
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {somityAccounts.filter(match).map((a) => renderCard(a, true))}
            </div>
          )}
        </section>

        {/* Collector accounts (read-only here) */}
        {collector.accounts.filter(match).length > 0 && (
          <section>
            <h2 className="mb-1 font-semibold text-somity-text">কালেক্টরের ব্যক্তিগত ব্যাংক</h2>
            <p className="mb-3 text-xs text-somity-muted">এগুলো Settings থেকে পরিচালিত হয় — এখানে শুধু ব্যালেন্স দেখা যাচ্ছে</p>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {collector.accounts.filter(match).map((a) => renderCard(a, false))}
            </div>
          </section>
        )}

        {/* Recent bank transactions */}
        <section className="rounded-2xl border border-somity-border border-t-4 border-t-somity-primary bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-somity-text">সাম্প্রতিক ব্যাংক লেনদেন</h2>
              <p className="text-xs text-somity-muted">সর্বশেষ ৫টি · পুরো Bank Ledger পরের ধাপে আসছে</p>
            </div>
            <button onClick={loadTxns} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-somity-primary hover:bg-somity-primary-soft">
              <RefreshCw className="h-4 w-4" /> রিফ্রেশ
            </button>
          </div>
          {txnError ? (
            <p className="flex items-center gap-2 text-sm text-somity-due-dark">
              <AlertCircle className="h-4 w-4" /> লেনদেন লোড করা যায়নি — রিফ্রেশ করে দেখুন
            </p>
          ) : recent.length === 0 ? (
            <p className="text-sm text-somity-muted">এখনো কোনো ব্যাংক লেনদেন নেই</p>
          ) : (
            <ul className="divide-y divide-somity-border-soft">
              {recent.map((t) => {
                const isIn = t.direction ? t.direction === 'in' : t.type !== 'withdrawal' && t.type !== 'transfer_out';
                return (
                  <li key={t.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${isIn ? 'bg-somity-primary-soft text-somity-primary' : 'bg-somity-due-soft text-somity-due'}`}>
                        {isIn ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-somity-text">
                          {TXN_LABELS[t.transaction_type || t.type || ''] || 'ব্যাংক লেনদেন'}
                          {t.member_name ? ` · ${t.member_name}` : ''}
                        </p>
                        <p className="truncate text-xs text-somity-muted">
                          {formatDate(t.created_at)}
                          {accountNameById[t.bank_account_id] ? ` · ${accountNameById[t.bank_account_id]}` : ''}
                          {t.source_receipt_id ? ` · রসিদ ${t.source_receipt_id}` : ''}
                          {t.is_reconciled ? ' · মেলানো হয়েছে' : ' · মেলানো বাকি'}
                        </p>
                      </div>
                    </div>
                    <p className={`shrink-0 whitespace-nowrap font-semibold ${isIn ? 'text-somity-primary' : 'text-somity-due-dark'}`}>
                      {isIn ? '+' : '−'}{formatAmount(Number(t.amount))}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <p className="text-xs text-somity-muted">
          ব্যালেন্স সরাসরি বদলানো যায় না — টাকা ঢুকলে/বের হলে লেনদেনের মাধ্যমেই ব্যালেন্স বদলাবে।
          অ্যাকাউন্ট মুছে ফেলা হয় না, দরকার হলে নিষ্ক্রিয় করুন — লেনদেনের ইতিহাস থেকে যাবে।
          কালেক্টরের হিসাব দেখতে <Link to="/settings" className="font-semibold text-somity-primary">Settings</Link>।
        </p>
      </div>

      {/* Add/Edit modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white shadow-xl">
            <div className="sticky top-0 flex items-center justify-between border-b border-somity-border bg-white px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-somity-text">{editing ? 'অ্যাকাউন্ট সম্পাদনা' : 'নতুন ব্যাংক অ্যাকাউন্ট'}</h2>
                <p className="text-sm text-somity-muted">সমিতির অফিসিয়াল ব্যাংক অ্যাকাউন্ট</p>
              </div>
              <button onClick={() => setShowModal(false)} className="rounded-lg p-2 text-somity-muted hover:bg-somity-surface" aria-label="বন্ধ করুন">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4 p-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-medium text-somity-text-secondary">ব্যাংকের নাম *</label>
                  <input value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} className={inputCls(errors.bankName)} placeholder="যেমন: ঢাকা ব্যাংক" />
                  {errors.bankName && <p className="mt-1 text-xs text-somity-due-dark">{errors.bankName}</p>}
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-somity-text-secondary">অ্যাকাউন্টের নাম *</label>
                  <input value={form.accountName} onChange={(e) => setForm({ ...form, accountName: e.target.value })} className={inputCls(errors.accountName)} placeholder="অ্যাকাউন্টের নাম" />
                  {errors.accountName && <p className="mt-1 text-xs text-somity-due-dark">{errors.accountName}</p>}
                </div>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-somity-text-secondary">অ্যাকাউন্ট নম্বর *</label>
                <input value={form.accountNumber} onChange={(e) => setForm({ ...form, accountNumber: e.target.value })} className={`${inputCls(errors.accountNumber)} font-mono`} placeholder="অ্যাকাউন্ট নম্বর" />
                {errors.accountNumber && <p className="mt-1 text-xs text-somity-due-dark">{errors.accountNumber}</p>}
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-medium text-somity-text-secondary">শাখার নাম</label>
                  <input value={form.branchName} onChange={(e) => setForm({ ...form, branchName: e.target.value })} className={inputCls()} placeholder="শাখার নাম" />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-somity-text-secondary">অ্যাকাউন্ট টাইপ</label>
                  <select value={form.accountType} onChange={(e) => setForm({ ...form, accountType: e.target.value })} className={inputCls()}>
                    <option value="savings">সেভিংস</option>
                    <option value="current">কারেন্ট</option>
                    <option value="fixed">ফিক্সড ডিপোজিট</option>
                  </select>
                </div>
              </div>
              {!editing && (
                <div>
                  <label className="mb-1 block text-sm font-medium text-somity-text-secondary">প্রাথমিক ব্যালেন্স (opening balance)</label>
                  <input type="number" min="0" step="any" value={form.openingBalance || ''} onChange={(e) => setForm({ ...form, openingBalance: parseFloat(e.target.value) || 0 })} className={inputCls(errors.openingBalance)} placeholder="0" />
                  {errors.openingBalance && <p className="mt-1 text-xs text-somity-due-dark">{errors.openingBalance}</p>}
                  <p className="mt-1 text-xs text-somity-muted">ব্যাংকে এখন সত্যিই যত টাকা আছে ততই বসান — এটাই শুরুর ব্যালেন্স হবে, পরে লেনদেনে বদলাবে।</p>
                </div>
              )}
              {editing && (
                <div className="rounded-xl border border-somity-warning-border bg-somity-warning-soft p-3 text-sm text-somity-warning-text">
                  ব্যালেন্স এখান থেকে বদলানো যাবে না ({formatAmount(editing.balance)}) — লেনদেনের মাধ্যমেই বদলাবে।
                </div>
              )}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-medium text-somity-text-secondary">রাউটিং নম্বর (ঐচ্ছিক)</label>
                  <input value={form.routingNumber} onChange={(e) => setForm({ ...form, routingNumber: e.target.value })} className={`${inputCls()} font-mono`} />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-somity-text-secondary">SWIFT কোড (ঐচ্ছিক)</label>
                  <input value={form.swiftCode} onChange={(e) => setForm({ ...form, swiftCode: e.target.value })} className={`${inputCls()} font-mono`} />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-somity-text-secondary">নোট (ঐচ্ছিক)</label>
                <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} className={inputCls()} />
              </div>
              <div className="flex gap-3 border-t border-somity-border pt-4">
                <button type="button" onClick={() => setShowModal(false)} className="min-h-[44px] flex-1 rounded-xl border border-somity-border-strong px-4 py-2.5 font-medium text-somity-text-secondary hover:bg-somity-surface">
                  বাতিল
                </button>
                <button type="submit" disabled={submitting} className="somity-btn-primary flex flex-1 items-center justify-center gap-2 px-4 disabled:opacity-50">
                  {submitting ? <Loader2 className="h-5 w-5 animate-spin" /> : <CheckCircle className="h-5 w-5" />}
                  {submitting ? 'সংরক্ষণ হচ্ছে…' : editing ? 'আপডেট করুন' : 'অ্যাকাউন্ট যোগ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default BankAccounts;
