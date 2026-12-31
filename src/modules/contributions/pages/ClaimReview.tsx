// src/modules/contributions/pages/ClaimReview.tsx
// Fee Claims — Admin / Cashier / Collector: member দের fee claim যাচাই
// (route: /contributions/claims, staff-only)। Approve -> record_contribution_batch
// RPC (collector + destination বাছাই করে)। Design: Contribution History-র ধাঁচে
// (গাঢ় সবুজ header + gold accent, pastel stat card, হালকা সবুজ filter panel,
// cream table header) — রঙ official somity theme token (THEME.md),
// amount/date Settings format (FORMAT.md)।
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, BadgeCheck, ChevronLeft, ChevronRight, ExternalLink,
  FileSearch, HandCoins, Loader2, RotateCcw, Search, X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useSomitySettings } from '../../../app/context/SomitySettingsProvider';
import { claimService } from '../services/claimService';
import {
  CONTRIBUTION_V2_SQL_BANNER_BN,
  DESTINATION_LABELS,
  bankBelongsToCollector,
  loadContributionEntryOptions,
  type ContributionEntryOptions,
  type DestinationType,
} from '../services/contributionEntryService';
import { contributionPermissions } from '../permissions';
import type { ClaimMethod, ClaimStatus, FeeClaim } from '../types/claims';
import { CLAIM_STATUS_UI, isMobileWallet, methodLabel } from '../utils/claimHelpers';

const PAGE_SIZE = 10;
const BN_MONTHS = [
  'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
  'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
];
const EN_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
/** Claim-এর মাস (English নাম + বছর) -> বাংলা period label, এক লাইনে */
const periodLabel = (c: FeeClaim): string => {
  const sorted = [...c.months].sort(
    (a, b) => a.year - b.year || EN_MONTHS.indexOf(a.month) - EN_MONTHS.indexOf(b.month),
  );
  const label = (m: { month: string; year: number }) => {
    const i = EN_MONTHS.indexOf(m.month);
    return i >= 0 ? `${BN_MONTHS[i]} ${m.year}` : `${m.month} ${m.year}`;
  };
  if (!sorted.length) return '—';
  return sorted.length > 1
    ? `${label(sorted[0])} – ${label(sorted[sorted.length - 1])} · ${sorted.length} মাস`
    : label(sorted[0]);
};
// bKash pink brand accent; বাকিগুলো theme token (History-র মতোই)
const methodChipCls = (m: ClaimMethod): string => ({
  cash: 'bg-somity-primary-soft-strong text-somity-primary',
  bank: 'bg-somity-info-soft text-somity-info',
  bikash: 'bg-pink-100 text-pink-700',
  nogod: 'bg-somity-warning-soft-strong text-somity-warning-text',
  rocket: 'bg-somity-advance-soft-strong text-somity-advance-deep',
} as Record<string, string>)[m] ?? 'bg-somity-surface-muted text-somity-text-tertiary';
// Sub-data: main data-র নিচে ছোট ধূসর লেখা (নাম → নিচে ID, মাধ্যম → নিচে ref/account)
const subCls = 'mt-0.5 block whitespace-nowrap text-xs text-somity-muted';
const methodSubLabel = (c: FeeClaim): string | null =>
  c.method === 'bank'
    ? (c.bankName ?? c.transactionRef ?? null)
    : c.method === 'cash'
      ? (c.collectorName ? `কালেক্টর: ${c.collectorName}` : null)
      : (c.transactionRef ? `TrxID ${c.transactionRef}` : c.senderNumber ?? null);

const inputCls =
  'min-h-[44px] w-full rounded-xl border border-somity-border-strong bg-white px-3 py-2.5 text-sm text-somity-text focus:border-somity-primary-accent focus:outline-none focus:ring-2 focus:ring-somity-primary-border disabled:bg-somity-surface-muted';
const labelCls = 'mb-1.5 block text-xs font-semibold text-somity-primary';
const actionBtnCls =
  'inline-flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-somity-border-strong bg-white px-3 text-sm font-semibold text-somity-text-secondary transition hover:border-somity-primary-accent hover:text-somity-primary disabled:cursor-not-allowed disabled:opacity-50';

const ClaimReview: React.FC = () => {
  const { userData } = useAuth();
  const { formatAmount: fmtBDT, formatDate: dateLabel } = useSomitySettings();
  const role: string = userData?.role ?? '';
  const myMemberId: string = (userData as any)?.memberId ?? '';
  const reviewerName: string = (userData as any)?.fullName ?? (userData as any)?.name ?? role;

  const canView = contributionPermissions.canReviewClaims.includes(role);
  const canAct = contributionPermissions.canApproveClaims.includes(role);

  const [claims, setClaims] = useState<FeeClaim[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<FeeClaim | null>(null);
  const [reason, setReason] = useState('');
  const [viewing, setViewing] = useState<FeeClaim | null>(null);
  const [options, setOptions] = useState<ContributionEntryOptions | null>(null);
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const navigate = useNavigate();

  // Filter — সব default "সব", page খুললেই সব দাবি (যাচাই চলছে সবার উপরে)
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | ClaimStatus>('');
  const [methodFilter, setMethodFilter] = useState<'' | ClaimMethod>('');
  const [collectorFilter, setCollectorFilter] = useState('');
  const [page, setPage] = useState(1);

  // Approve dialog state
  const [approving, setApproving] = useState<FeeClaim | null>(null);
  const [collectorUuid, setCollectorUuid] = useState('');
  const [destination, setDestination] = useState<DestinationType>('somity_bank');
  const [bankAccountId, setBankAccountId] = useState('');

  const isOwnClaim = useCallback((c: FeeClaim) => !!myMemberId && c.memberId === myMemberId, [myMemberId]);
  const canApproveClaim = useCallback(
    (c: FeeClaim) => canAct && !isOwnClaim(c),
    [canAct, isOwnClaim],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setClaims(await claimService.listClaims());
    } catch (err) {
      console.error('fee claims load failed:', err);
      setError(err instanceof Error && err.message ? err.message : 'দাবির তালিকা লোড করা যায়নি।');
      toast.error('দাবির তালিকা লোড করা যায়নি');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load, reloadKey]);

  useEffect(() => {
    loadContributionEntryOptions()
      .then(setOptions)
      .catch((e) => setOptionsError(e instanceof Error ? e.message : 'Collector/bank তালিকা লোড করা যায়নি'));
  }, []);

  const activeFilterCount = [search.trim(), statusFilter, methodFilter, collectorFilter].filter(Boolean).length;
  const resetFilters = () => {
    setSearch(''); setStatusFilter(''); setMethodFilter(''); setCollectorFilter('');
  };
  useEffect(() => { setPage(1); }, [search, statusFilter, methodFilter, collectorFilter]);

  const collectorOptions = useMemo(
    () => [...new Set(claims.map((c) => c.collectorName).filter(Boolean) as string[])].sort(),
    [claims],
  );

  // যাচাই চলছে সবার উপরে, তারপর নতুন থেকে পুরনো (service-এর ক্রমই থাকে)
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return claims
      .filter((c) => {
        if (statusFilter && c.status !== statusFilter) return false;
        if (methodFilter && c.method !== methodFilter) return false;
        if (collectorFilter && c.collectorName !== collectorFilter) return false;
        if (!q) return true;
        return [c.claimId, c.memberName, c.memberNumber ?? '', c.collectorName ?? '',
          c.transactionRef ?? '', c.senderNumber ?? '', c.bankName ?? '', c.receiptId ?? '', periodLabel(c)]
          .some((v) => v.toLowerCase().includes(q));
      })
      .sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending'));
  }, [claims, search, statusFilter, methodFilter, collectorFilter]);

  const sumBy = (s: ClaimStatus) => claims.filter((c) => c.status === s)
    .reduce((sum, c) => sum + c.totalAmount, 0);
  const countBy = (s: ClaimStatus) => claims.filter((c) => c.status === s).length;

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pageClaims = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const rangeStart = filtered.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(safePage * PAGE_SIZE, filtered.length);
  const rangeLabel = `${rangeStart}–${rangeEnd} of ${filtered.length}`;

  const selectedCollector = useMemo(
    () => options?.collectors.find((c) => c.memberUuid === collectorUuid) ?? null,
    [options, collectorUuid],
  );

  const bankChoices = useMemo(() => {
    if (!options || !approving || approving.method !== 'bank') return [];
    if (destination === 'somity_bank') return options.somityBanks;
    if (destination === 'collector_bank' && selectedCollector) {
      return options.collectorBanks.filter((b) => bankBelongsToCollector(b, selectedCollector));
    }
    return [];
  }, [options, approving, destination, selectedCollector]);

  const openApprove = (c: FeeClaim) => {
    setApproving(c);
    setViewing(null);
    // Claim-এ বসানো collector নামের সাথে মিললে আগে থেকে বাছাই
    const match = options?.collectors.find(
      (x) => x.name.trim().toLowerCase() === (c.collectorName ?? '').trim().toLowerCase(),
    );
    setCollectorUuid(match?.memberUuid ?? '');
    if (c.method === 'bank') {
      const dest: DestinationType = (options?.somityBanks.length ?? 0) > 0 ? 'somity_bank' : 'collector_bank';
      setDestination(dest);
      setBankAccountId(dest === 'somity_bank' ? (options?.somityBanks.find((b) => b.isDefault)?.id ?? options?.somityBanks[0]?.id ?? '') : '');
    } else {
      setDestination(c.method === 'cash' ? 'collector_cash' : 'mobile_wallet');
      setBankAccountId('');
    }
  };

  const pickCollector = (uuid: string) => {
    setCollectorUuid(uuid);
    if (destination === 'collector_bank' && options) {
      const collector = options.collectors.find((c) => c.memberUuid === uuid);
      const first = collector
        ? options.collectorBanks.find((b) => bankBelongsToCollector(b, collector))
        : undefined;
      setBankAccountId(first?.id ?? '');
    }
  };

  const pickDestination = (dest: DestinationType) => {
    setDestination(dest);
    if (!options) return;
    if (dest === 'somity_bank') setBankAccountId(options.somityBanks.find((b) => b.isDefault)?.id ?? options.somityBanks[0]?.id ?? '');
    else if (dest === 'collector_bank' && selectedCollector) {
      const first = options.collectorBanks.find((b) => bankBelongsToCollector(b, selectedCollector));
      setBankAccountId(first?.id ?? '');
    } else setBankAccountId('');
  };

  const approveBlockedReason = (c: FeeClaim): string | null => {
    if (!options) return optionsError ?? 'Collector/bank তালিকা লোড হচ্ছে…';
    if (options.migrationMissing) return CONTRIBUTION_V2_SQL_BANNER_BN;
    if (options.collectors.length === 0) return 'Settings-এ সক্রিয় কালেক্টর নেই। Settings > Collectors থেকে যোগ করে Save করুন।';
    if (!collectorUuid) return 'কালেক্টর বাছাই করুন।';
    if (c.method === 'cash' && !c.collectorConfirmed) {
      return 'কালেক্টর এখনো নগদ টাকা পাওয়ার কথা নিশ্চিত করেননি। আগে বিস্তারিত থেকে নিশ্চিত করুন।';
    }
    if (c.method === 'bank') {
      if (destination === 'collector_bank' && !options.allowCollectorPersonalAccount) {
        return 'Settings-এ কালেক্টরের ব্যক্তিগত অ্যাকাউন্টে জমা বন্ধ আছে। সমিতির ব্যাংক বাছাই করুন।';
      }
      if (!bankAccountId) {
        return destination === 'somity_bank'
          ? 'সমিতির অফিসিয়াল ব্যাংক অ্যাকাউন্ট Settings-এ যোগ করা নেই। আগে Settings > Bank Accounts থেকে যোগ করুন।'
          : 'এই কালেক্টরের ব্যাংক অ্যাকাউন্ট Settings-এ যোগ করা নেই।';
      }
    }
    return null;
  };

  const approve = async () => {
    if (!approving) return;
    const blocked = approveBlockedReason(approving);
    if (blocked) return toast.error(blocked);
    setBusyId(approving.claimId);
    try {
      const done = await claimService.approveClaim(
        approving.claimId,
        {
          collectorMemberUuid: collectorUuid,
          destinationType: approving.method === 'bank' ? destination : undefined,
          destinationBankAccountId: approving.method === 'bank' ? bankAccountId : null,
        },
        myMemberId || undefined,
      );
      toast.success(`অনুমোদিত হয়েছে। রসিদ ${done.receiptId}`);
      setApproving(null);
      navigate(`/contributions/receipt/${done.receiptId}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'অনুমোদন করা যায়নি');
      load();
    } finally {
      setBusyId(null);
    }
  };

  const confirmCash = async (c: FeeClaim) => {
    setBusyId(c.claimId);
    try {
      setViewing(await claimService.confirmCashReceived(c.claimId, reviewerName));
      toast.success('নগদ টাকা পাওয়ার কথা নিশ্চিত হয়েছে');
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'নিশ্চিত করা যায়নি');
    } finally {
      setBusyId(null);
    }
  };

  const reject = async () => {
    if (!rejecting) return;
    setBusyId(rejecting.claimId);
    try {
      await claimService.rejectClaim(rejecting.claimId, reason, myMemberId || undefined);
      toast.success('দাবি প্রত্যাখ্যান করা হয়েছে');
      setRejecting(null); setReason('');
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'প্রত্যাখ্যান করা যায়নি');
    } finally {
      setBusyId(null);
    }
  };

  const openProof = async (c: FeeClaim) => {
    if (!c.proofPath) return;
    try {
      const url = await claimService.getProofSignedUrl(c.proofPath);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'প্রমাণের ছবি খোলা যায়নি');
    }
  };

  if (!canView) {
    return (
      <div className="flex min-h-full items-center justify-center bg-somity-bg p-8">
        <p className="rounded-2xl border border-somity-border border-t-4 border-t-somity-due bg-white px-6 py-8 text-center text-somity-text-secondary shadow-sm">
          এই পেজ দেখার অনুমতি আপনার নেই।
        </p>
      </div>
    );
  }

  const approveBlocked = approving ? approveBlockedReason(approving) : null;

  const statCards = [
    {
      label: 'যাচাই চলছে', value: String(countBy('pending')),
      sub: fmtBDT(sumBy('pending')),
      cls: 'border-t-somity-info bg-somity-info-soft', valueCls: 'text-somity-info',
    },
    {
      label: 'অনুমোদিত', value: String(countBy('approved')),
      sub: fmtBDT(sumBy('approved')),
      cls: 'border-t-somity-primary-accent bg-somity-primary-soft', valueCls: 'text-somity-primary',
    },
    {
      label: 'প্রত্যাখ্যাত', value: String(countBy('rejected')),
      sub: fmtBDT(sumBy('rejected')),
      cls: 'border-t-somity-due bg-somity-due-soft', valueCls: 'text-somity-due-dark',
    },
    {
      label: 'মোট দাবি', value: String(claims.length),
      sub: fmtBDT(claims.reduce((s, c) => s + c.totalAmount, 0)),
      // lavender accent — History-র pastel card-এর মতোই, theme-এর বাইরে শুধু এই accent
      cls: 'border-t-purple-500 bg-purple-100', valueCls: 'text-purple-700',
    },
  ];

  const statusCell = (c: FeeClaim) => (
    <>
      <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${CLAIM_STATUS_UI[c.status].cls}`}>
        {CLAIM_STATUS_UI[c.status].label}
      </span>
      {c.status === 'pending' && c.method === 'cash' && !c.collectorConfirmed && (
        <span className={subCls}>কালেক্টর নিশ্চিত করেননি</span>
      )}
      {c.rejectReason && <span className={subCls}>{c.rejectReason}</span>}
      {c.receiptId && <span className={`${subCls} font-mono`}>{c.receiptId}</span>}
    </>
  );

  const actionCell = (c: FeeClaim) => (
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => setViewing(c)} className={actionBtnCls}>বিস্তারিত</button>
      {c.status === 'pending' && canAct && (
        <>
          <button type="button" disabled={busyId === c.claimId || !canApproveClaim(c)}
            onClick={() => openApprove(c)}
            title={isOwnClaim(c) ? 'নিজের দাবি নিজে অনুমোদন করা যাবে না' : undefined}
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-somity-primary px-3 text-sm font-semibold text-white transition hover:bg-somity-primary-dark disabled:cursor-not-allowed disabled:opacity-50">
            অনুমোদন
          </button>
          <button type="button" disabled={busyId === c.claimId || isOwnClaim(c)}
            onClick={() => setRejecting(c)}
            title={isOwnClaim(c) ? 'নিজের দাবি নিজে প্রত্যাখ্যান করা যাবে না' : undefined}
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-somity-due-border bg-white px-3 text-sm font-semibold text-somity-due-dark transition hover:bg-somity-due-soft disabled:cursor-not-allowed disabled:opacity-50">
            প্রত্যাখ্যান
          </button>
        </>
      )}
      {c.receiptId && (
        <button type="button" onClick={() => navigate(`/contributions/receipt/${c.receiptId}`)}
          className={actionBtnCls}>রসিদ</button>
      )}
    </div>
  );

  return (
    <div className="min-h-full bg-somity-bg">
      <div className="mx-auto w-full max-w-6xl space-y-4 p-4 pb-10 sm:p-6">
        {/* Header — গাঢ় সবুজ gradient + gold বাঁ accent (History-র মতো) */}
        <div className="overflow-hidden rounded-2xl border-l-8 border-l-somity-warning-border-strong bg-gradient-to-br from-somity-primary-dark via-somity-primary to-somity-primary-light p-5 text-white shadow-sm">
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <FileSearch className="h-7 w-7" /> সদস্যদের ফি দাবি
          </h1>
          <p className="mt-1 text-sm text-somity-primary-soft-strong">
            সদস্যরা যে পেমেন্টের কথা জানিয়েছেন, যাচাই করে অনুমোদন দিন।
          </p>
        </div>

        {options?.migrationMissing && (
          <div className="flex items-start gap-2 rounded-2xl border border-somity-warning-border bg-somity-warning-soft p-4 text-sm text-somity-warning-text">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            <p>{CONTRIBUTION_V2_SQL_BANNER_BN} ততক্ষণ দাবি অনুমোদন বন্ধ থাকবে।</p>
          </div>
        )}
        {optionsError && (
          <div className="flex items-start gap-2 rounded-2xl border border-somity-due-border border-t-4 border-t-somity-due bg-somity-due-soft p-4 text-sm text-somity-due-dark">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            <p>Collector/bank তালিকা লোড করা যায়নি: {optionsError}</p>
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
              <label htmlFor="claims-search" className={labelCls}>খুঁজুন</label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-somity-faint" />
                <input id="claims-search" type="text" value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="নাম, ID, দাবি নং বা রেফারেন্স"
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
              <label htmlFor="claims-status" className={labelCls}>অবস্থা</label>
              <select id="claims-status" value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as '' | ClaimStatus)} className={inputCls}>
                <option value="">সব</option>
                {(Object.keys(CLAIM_STATUS_UI) as ClaimStatus[]).map((s) => (
                  <option key={s} value={s}>{CLAIM_STATUS_UI[s].label}</option>
                ))}
              </select>
            </div>
            <div className="lg:col-span-2">
              <label htmlFor="claims-method" className={labelCls}>মাধ্যম</label>
              <select id="claims-method" value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value as '' | ClaimMethod)} className={inputCls}>
                <option value="">সব</option>
                {(['bikash', 'nogod', 'rocket', 'bank', 'cash'] as ClaimMethod[]).map((m) => (
                  <option key={m} value={m}>{methodLabel(m)}</option>
                ))}
              </select>
            </div>
            <div className="lg:col-span-2">
              <label htmlFor="claims-collector" className={labelCls}>কালেক্টর</label>
              <select id="claims-collector" value={collectorFilter}
                onChange={(e) => setCollectorFilter(e.target.value)} className={inputCls}>
                <option value="">সব</option>
                {collectorOptions.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </div>
            <div className="flex items-end sm:col-span-2 lg:col-span-2">
              {activeFilterCount > 0 ? (
                <button type="button" onClick={resetFilters}
                  className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-somity-primary bg-white px-4 text-sm font-semibold text-somity-primary transition hover:bg-somity-primary-soft">
                  <X className="h-4 w-4" /> ফিল্টার মুছুন ({activeFilterCount}টি চালু)
                </button>
              ) : (
                <p className="flex min-h-[44px] items-center text-sm text-somity-muted">
                  সব দাবি — যাচাই চলছে উপরে।
                </p>
              )}
            </div>
          </div>
        </section>

        {loading ? (
          <div className="flex h-64 flex-col items-center justify-center gap-3 rounded-2xl border border-somity-border bg-white shadow-sm">
            <Loader2 className="h-10 w-10 animate-spin text-somity-primary" />
            <p className="text-sm text-somity-muted">দাবির তালিকা লোড হচ্ছে…</p>
          </div>
        ) : filtered.length === 0 ? (
          <section className="rounded-2xl border border-dashed border-somity-border-strong bg-white p-10 text-center shadow-sm">
            <FileSearch className="mx-auto h-10 w-10 text-somity-faint" />
            <p className="mt-2 font-medium text-somity-text-secondary">কোনো দাবি পাওয়া যায়নি</p>
            <p className="mt-1 text-sm text-somity-muted">
              {claims.length ? 'Filter বদলে আবার দেখুন।' : 'সদস্য ফি দাবি করলে তা এখানে যাচাইয়ের জন্য আসবে।'}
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
            {/* Mobile cards — এক দাবি এক card */}
            <div className="space-y-3 md:hidden">
              <p className="text-sm font-semibold text-somity-text-secondary">দাবির তালিকা · {rangeLabel}</p>
              {pageClaims.map((c) => (
                <article key={c.claimId}
                  className="rounded-2xl border border-somity-border border-t-4 border-t-somity-primary bg-white p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-somity-text">{c.memberName}</p>
                      <p className="text-xs text-somity-muted">{c.memberNumber ?? c.claimId}</p>
                      <p className="text-xs text-somity-muted">{periodLabel(c)}</p>
                      {isOwnClaim(c) && <p className="text-xs font-medium text-somity-warning-text">আপনার নিজের দাবি</p>}
                    </div>
                    <p className="shrink-0 text-lg font-bold text-somity-primary">{fmtBDT(c.totalAmount)}</p>
                  </div>
                  <dl className="mt-3 space-y-1.5 text-sm text-somity-text-tertiary">
                    <div>{dateLabel(c.createdAt)} · <span className="font-mono text-xs">{c.claimId}</span></div>
                    <div>
                      <span className="block">{methodLabel(c.method)}</span>
                      {methodSubLabel(c) && <span className="block text-xs text-somity-muted">{methodSubLabel(c)}</span>}
                    </div>
                  </dl>
                  <div className="mt-3">{statusCell(c)}</div>
                  <div className="mt-3">{actionCell(c)}</div>
                </article>
              ))}
            </div>

            {/* Desktop table — cream শিরোনাম, গাঢ় সবুজ column header, এক দাবি এক সারি */}
            <section className="hidden overflow-hidden rounded-2xl border border-somity-border bg-white shadow-sm md:block">
              <div className="flex items-center justify-between bg-somity-warning-soft px-5 py-3">
                <h2 className="flex items-center gap-2 font-bold text-somity-warning-text">
                  <HandCoins className="h-5 w-5" /> দাবির তালিকা
                </h2>
                <span className="text-sm font-semibold text-somity-text-secondary">{rangeLabel}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1180px] text-left text-sm [&_td]:whitespace-nowrap [&_td]:text-left [&_th]:whitespace-nowrap [&_th]:text-left">
                  <thead className="bg-somity-primary text-left text-white">
                    <tr>
                      <th className="px-4 py-3 font-semibold">তারিখ</th>
                      <th className="px-4 py-3 font-semibold">দাবি নং</th>
                      <th className="px-4 py-3 font-semibold">সদস্য</th>
                      <th className="px-4 py-3 font-semibold">মাস</th>
                      <th className="px-4 py-3 font-semibold">টাকা</th>
                      <th className="px-4 py-3 font-semibold">মাধ্যম</th>
                      <th className="px-4 py-3 font-semibold">অবস্থা</th>
                      <th className="px-4 py-3 font-semibold">অ্যাকশন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-somity-border-soft">
                    {pageClaims.map((c, i) => (
                      <tr key={c.claimId}
                        className={`transition hover:bg-somity-primary-soft ${i % 2 === 1 ? 'bg-somity-surface' : 'bg-white'}`}>
                        <td className="whitespace-nowrap px-4 py-3 text-left text-somity-text-secondary">
                          {dateLabel(c.createdAt)}
                          <span className={subCls}>পেমেন্ট {dateLabel(c.paymentDate)}</span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-left">
                          <button type="button" onClick={() => setViewing(c)}
                            className="font-mono font-semibold text-somity-info hover:underline">
                            {c.claimId}
                          </button>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-left">
                          <span className="block whitespace-nowrap font-semibold text-somity-text">{c.memberName}</span>
                          <span className={subCls}>{c.memberNumber ?? '—'}</span>
                          {isOwnClaim(c) && (
                            <span className="mt-0.5 block whitespace-nowrap text-xs font-medium text-somity-warning-text">
                              আপনার নিজের দাবি
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-left text-somity-text-secondary">{periodLabel(c)}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-left font-bold text-somity-primary">{fmtBDT(c.totalAmount)}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-left">
                          <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${methodChipCls(c.method)}`}>
                            {methodLabel(c.method)}
                          </span>
                          {methodSubLabel(c) && <span className={subCls}>{methodSubLabel(c)}</span>}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-left">{statusCell(c)}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-left">{actionCell(c)}</td>
                      </tr>
                    ))}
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
                <span className="px-1 text-sm font-bold text-somity-text">পৃষ্ঠা {safePage} / {pageCount}</span>
                <button type="button" disabled={safePage >= pageCount} onClick={() => setPage(safePage + 1)}
                  className="flex min-h-[44px] items-center gap-1 rounded-lg border border-somity-border-strong bg-white px-3 text-sm font-semibold text-somity-text-secondary transition enabled:hover:border-somity-primary-accent enabled:hover:text-somity-primary disabled:opacity-40">
                  পরের <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {viewing && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="দাবির বিস্তারিত">
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl border-t-4 border-t-somity-primary bg-white p-6 shadow-xl sm:rounded-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-somity-text">দাবি {viewing.claimId}</h2>
                <p className="text-sm text-somity-muted">
                  {viewing.memberName}{viewing.memberNumber ? ` · ${viewing.memberNumber}` : ''}
                </p>
              </div>
              <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${CLAIM_STATUS_UI[viewing.status].cls}`}>
                {CLAIM_STATUS_UI[viewing.status].label}
              </span>
            </div>
            <dl className="mt-3 divide-y divide-somity-border-soft text-sm">
              {([
                ['মাস', viewing.months.map((m) => {
                  const i = EN_MONTHS.indexOf(m.month);
                  return `${i >= 0 ? BN_MONTHS[i] : m.month} ${m.year}: ${fmtBDT(m.amount)}`;
                }).join(', ')],
                ['মোট', fmtBDT(viewing.totalAmount)],
                ['পদ্ধতি', methodLabel(viewing.method)],
                ['পেমেন্টের তারিখ', dateLabel(viewing.paymentDate)],
                ['ট্রানজেকশন / স্লিপ নম্বর', viewing.transactionRef],
                ['প্রেরকের নম্বর', viewing.senderNumber],
                ['ব্যাংক', viewing.bankName],
                ['কালেক্টর', viewing.collectorName],
                ['নগদ নিশ্চিত করেছেন', viewing.collectorConfirmedBy],
                ['প্রমাণের ফাইল', viewing.proofName],
                ['নোট', viewing.note],
                ['জমা দিয়েছেন', dateLabel(viewing.createdAt)],
                ['রসিদ নম্বর', viewing.receiptId],
                ['প্রত্যাখ্যানের কারণ', viewing.rejectReason],
              ] as [string, string | undefined][]).filter(([, v]) => v).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 py-2">
                  <dt className="text-somity-muted">{k}</dt>
                  <dd className="break-all text-right font-medium text-somity-text">{v}</dd>
                </div>
              ))}
            </dl>
            {viewing.proofPath ? (
              <button type="button" onClick={() => openProof(viewing)}
                className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-somity-primary-border bg-somity-primary-soft px-5 font-semibold text-somity-primary transition hover:bg-somity-primary-soft-strong">
                <ExternalLink size={16} /> প্রমাণের ছবি দেখুন
              </button>
            ) : viewing.proofName ? (
              <p className="mt-4 rounded-xl border border-somity-warning-border bg-somity-warning-soft px-4 py-3 text-sm text-somity-warning-text">
                প্রমাণের ফাইলের নাম আছে, কিন্তু ছবিটি upload হয়নি (পুরনো দাবি)। সদস্যের কাছে আবার ছবি চান।
              </p>
            ) : null}
            <div className="mt-4 flex flex-wrap justify-end gap-3">
              <button type="button" onClick={() => setViewing(null)}
                className="min-h-[44px] rounded-xl border border-somity-border-strong px-5 font-semibold text-somity-text-secondary">
                বন্ধ করুন
              </button>
              {viewing.status === 'pending' && viewing.method === 'cash' && !viewing.collectorConfirmed && contributionPermissions.canConfirmCashClaims.includes(role) && (
                <button type="button" disabled={busyId === viewing.claimId} onClick={() => confirmCash(viewing)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-somity-info px-5 font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
                  {busyId === viewing.claimId && <Loader2 size={16} className="animate-spin" />}
                  নগদ পেয়েছি — নিশ্চিত করুন
                </button>
              )}
              {viewing.status === 'pending' && canApproveClaim(viewing) && (
                <button type="button" disabled={busyId === viewing.claimId} onClick={() => openApprove(viewing)}
                  className="min-h-[44px] rounded-xl bg-somity-primary px-5 font-semibold text-white transition hover:bg-somity-primary-dark disabled:cursor-not-allowed disabled:opacity-50">
                  অনুমোদন
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {approving && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="দাবি অনুমোদন">
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl border-t-4 border-t-somity-primary bg-white p-6 shadow-xl sm:rounded-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-bold text-somity-text">
                  <BadgeCheck className="h-5 w-5 text-somity-primary" /> দাবি অনুমোদন করুন
                </h2>
                <p className="text-sm text-somity-muted">
                  {approving.claimId} · {approving.memberName} · {fmtBDT(approving.totalAmount)} · {methodLabel(approving.method)}
                </p>
                <p className="text-sm text-somity-muted">
                  মাস: {periodLabel(approving)} · তারিখ: {dateLabel(approving.paymentDate)}
                </p>
              </div>
              <button type="button" aria-label="বন্ধ করুন" onClick={() => setApproving(null)}
                className="flex h-11 w-11 items-center justify-center text-somity-muted hover:text-somity-text">
                <X size={18} />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label className={labelCls} htmlFor="claim-approve-collector">কালেক্টর (Settings তালিকা থেকে)</label>
                <select id="claim-approve-collector" className={inputCls} value={collectorUuid}
                  onChange={(e) => pickCollector(e.target.value)}>
                  <option value="">— কালেক্টর বাছাই করুন —</option>
                  {(options?.collectors ?? []).map((c) => (
                    <option key={c.memberUuid} value={c.memberUuid}>
                      {c.name}{c.memberNumber ? ` (${c.memberNumber})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {approving.method === 'bank' ? (
                <>
                  <div>
                    <label className={labelCls} htmlFor="claim-approve-destination">টাকা কোথায় জমা হয়েছে?</label>
                    <select id="claim-approve-destination" className={inputCls} value={destination}
                      onChange={(e) => pickDestination(e.target.value as DestinationType)}>
                      <option value="somity_bank">{DESTINATION_LABELS.somity_bank}</option>
                      <option value="collector_bank" disabled={!options?.allowCollectorPersonalAccount}>
                        {DESTINATION_LABELS.collector_bank}{options && !options.allowCollectorPersonalAccount ? ' (Settings-এ বন্ধ)' : ''}
                      </option>
                    </select>
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="claim-approve-bank">ব্যাংক অ্যাকাউন্ট</label>
                    <select id="claim-approve-bank" className={inputCls} value={bankAccountId}
                      onChange={(e) => setBankAccountId(e.target.value)}>
                      <option value="">— অ্যাকাউন্ট বাছাই করুন —</option>
                      {bankChoices.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.bankName} — {b.accountName} ({b.accountNumber}){b.branchName ? `, ${b.branchName}` : ''}
                        </option>
                      ))}
                    </select>
                    {bankChoices.length === 0 && (
                      <p className="mt-1.5 text-sm font-medium text-somity-warning-text">
                        {destination === 'somity_bank'
                          ? 'Settings-এ সমিতির অফিসিয়াল ব্যাংক অ্যাকাউন্ট নেই। আগে Settings থেকে যোগ করুন।'
                          : 'বাছাই করা কালেক্টরের কোনো ব্যাংক অ্যাকাউন্ট Settings-এ নেই।'}
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <p className="rounded-xl border border-somity-border bg-somity-surface px-4 py-3 text-sm text-somity-text-secondary">
                  টাকা যাবে: <span className="font-semibold">{DESTINATION_LABELS[approving.method === 'cash' ? 'collector_cash' : 'mobile_wallet']}</span>
                  {isMobileWallet(approving.method) && approving.transactionRef ? ` · TrxID ${approving.transactionRef}` : ''}
                </p>
              )}

              {approveBlocked && (
                <div className="flex gap-2 rounded-xl border border-somity-warning-border bg-somity-warning-soft px-4 py-3 text-sm text-somity-warning-text">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                  <p>{approveBlocked}</p>
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-3">
              <button type="button" onClick={() => setApproving(null)}
                className="min-h-[44px] rounded-xl border border-somity-border-strong px-5 font-semibold text-somity-text-secondary">
                পিছনে
              </button>
              <button type="button" onClick={approve} disabled={!!approveBlocked || busyId === approving.claimId}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-somity-primary px-5 font-semibold text-white transition hover:bg-somity-primary-dark disabled:cursor-not-allowed disabled:bg-somity-surface-muted disabled:text-somity-muted">
                {busyId === approving.claimId && <Loader2 size={16} className="animate-spin" />}
                অনুমোদন ও রসিদ তৈরি করুন
              </button>
            </div>
          </div>
        </div>
      )}

      {rejecting && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="দাবি প্রত্যাখ্যান">
          <div className="w-full max-w-md rounded-t-2xl border-t-4 border-t-somity-due bg-white p-6 shadow-xl sm:rounded-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold text-somity-text">দাবি প্রত্যাখ্যান করুন</h2>
                <p className="text-sm text-somity-muted">{rejecting.claimId} · {rejecting.memberName}</p>
              </div>
              <button type="button" aria-label="বন্ধ করুন" onClick={() => setRejecting(null)}
                className="flex h-11 w-11 items-center justify-center text-somity-muted hover:text-somity-text">
                <X size={18} />
              </button>
            </div>
            <label className="mt-4 block text-sm font-semibold text-somity-text" htmlFor="claim-reject-reason">
              কারণ (সদস্য দেখতে পাবেন)
            </label>
            <textarea id="claim-reject-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3}
              className="mt-1.5 w-full rounded-xl border border-somity-border-strong p-3 text-sm text-somity-text focus:border-somity-due focus:outline-none focus:ring-2 focus:ring-somity-due-border"
              placeholder="যেমন: ট্রানজেকশন আইডি মেলেনি" />
            <div className="mt-4 flex justify-end gap-3">
              <button type="button" onClick={() => setRejecting(null)}
                className="min-h-[44px] rounded-xl border border-somity-border-strong px-5 font-semibold text-somity-text-secondary">
                পিছনে
              </button>
              <button type="button" onClick={reject} disabled={!reason.trim() || busyId === rejecting.claimId}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-somity-due px-5 font-semibold text-white transition hover:bg-somity-due-dark disabled:cursor-not-allowed disabled:bg-somity-surface-muted disabled:text-somity-muted">
                {busyId === rejecting.claimId && <Loader2 size={16} className="animate-spin" />}
                প্রত্যাখ্যান নিশ্চিত করুন
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ClaimReview;
