// src/modules/contributions/pages/ClaimReview.tsx
// Admin / Cashier / Collector: member দের fee claim যাচাই  (route: /contributions/claims)
// Approve -> record_contribution_batch RPC (collector + destination বাছাই করে)।
// supabase/contribution-entry-v2.sql run না হলে approve বন্ধ + Bangla banner।
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ExternalLink, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../../app/providers/AuthProvider';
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
import type { ClaimStatus, FeeClaim } from '../types/claims';
import { CLAIM_STATUS_UI, isMobileWallet, methodLabel, money } from '../utils/claimHelpers';

const FILTERS: { id: ClaimStatus; label: string }[] = [
  { id: 'pending', label: 'যাচাই চলছে' },
  { id: 'approved', label: 'অনুমোদিত' },
  { id: 'rejected', label: 'প্রত্যাখ্যাত' },
  { id: 'cancelled', label: 'প্রত্যাহার করা' },
];

const inputCls =
  'min-h-[48px] w-full rounded-xl border border-gray-300 bg-white px-3 text-[15px] text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-gray-100';
const labelCls = 'mb-1.5 block text-sm font-semibold text-gray-800';

const ClaimReview: React.FC = () => {
  const { userData } = useAuth();
  const role: string = userData?.role ?? '';
  const myMemberId: string = (userData as any)?.memberId ?? '';
  const reviewerName: string = (userData as any)?.fullName ?? (userData as any)?.name ?? role;

  const canView = contributionPermissions.canReviewClaims.includes(role);
  const canAct = contributionPermissions.canApproveClaims.includes(role);

  const [filter, setFilter] = useState<ClaimStatus>('pending');
  const [claims, setClaims] = useState<FeeClaim[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<FeeClaim | null>(null);
  const [reason, setReason] = useState('');
  const [viewing, setViewing] = useState<FeeClaim | null>(null);
  const [options, setOptions] = useState<ContributionEntryOptions | null>(null);
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const navigate = useNavigate();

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
    try {
      setClaims(await claimService.listClaims({ status: filter }));
    } catch {
      toast.error('দাবির তালিকা লোড করা যায়নি');
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    loadContributionEntryOptions()
      .then(setOptions)
      .catch((e) => setOptionsError(e instanceof Error ? e.message : 'Collector/bank তালিকা লোড করা যায়নি'));
  }, []);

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
      setBankAccountId(dest === 'somity_bank' ? options?.somityBanks[0]?.id ?? '' : '');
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
    if (dest === 'somity_bank') setBankAccountId(options.somityBanks[0]?.id ?? '');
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
      if (!bankAccountId) return 'ব্যাংক অ্যাকাউন্ট বাছাই করুন।';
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
    try {
      setViewing(await claimService.confirmCashReceived(c.claimId, reviewerName));
      toast.success('নগদ টাকা পাওয়ার কথা নিশ্চিত হয়েছে');
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'নিশ্চিত করা যায়নি');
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

  if (!canView) return <div className="p-8 text-center text-gray-600">এই পেজ দেখার অনুমতি আপনার নেই।</div>;

  const approveBlocked = approving ? approveBlockedReason(approving) : null;

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-emerald-50/30 px-4 py-8">
      <div className="mx-auto max-w-7xl">
        <h1 className="text-3xl font-bold text-gray-900">সদস্যদের ফি দাবি</h1>
        <p className="mt-1 mb-6 text-gray-500">সদস্যরা যে পেমেন্টের কথা জানিয়েছেন, যাচাই করে অনুমোদন দিন।</p>

        {options?.migrationMissing && (
          <div className="mb-4 flex gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600" />
            <p>{CONTRIBUTION_V2_SQL_BANNER_BN} ততক্ষণ দাবি অনুমোদন বন্ধ থাকবে।</p>
          </div>
        )}
        {optionsError && (
          <div className="mb-4 flex gap-3 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">
            <AlertTriangle size={18} className="mt-0.5 shrink-0 text-red-600" />
            <p>Collector/bank তালিকা লোড করা যায়নি: {optionsError}</p>
          </div>
        )}

        <div className="mb-4 flex gap-2 overflow-x-auto" role="tablist">
          {FILTERS.map((f) => (
            <button key={f.id} role="tab" aria-selected={filter === f.id} onClick={() => setFilter(f.id)}
              className={`min-h-[44px] whitespace-nowrap rounded-xl px-5 text-sm font-semibold ${
                filter === f.id ? 'bg-emerald-600 text-white' : 'border border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
              }`}>
              {f.label}
            </button>
          ))}
        </div>

        <div className="overflow-hidden rounded-2xl border bg-white shadow-sm">
          {loading ? (
            <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-emerald-600" /></div>
          ) : claims.length === 0 ? (
            <p className="py-16 text-center text-gray-500">কোনো দাবি নেই।</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm">
                <thead className="border-b bg-gray-50 text-left text-xs font-semibold uppercase text-gray-500">
                  <tr>
                    <th className="px-5 py-3">দাবি</th><th className="px-5 py-3">সদস্য</th><th className="px-5 py-3">মাস</th>
                    <th className="px-5 py-3">পরিমাণ</th><th className="px-5 py-3">পদ্ধতি / রেফারেন্স</th>
                    <th className="px-5 py-3">অবস্থা</th><th className="px-5 py-3 text-center">কাজ</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {claims.map((c) => (
                    <tr key={c.claimId} className="hover:bg-gray-50">
                      <td className="px-5 py-4 font-mono text-xs text-gray-600">{c.claimId}<br />{new Date(c.createdAt).toLocaleDateString('en-GB')}</td>
                      <td className="px-5 py-4"><p className="font-semibold">{c.memberName}</p>{isOwnClaim(c) && <p className="text-xs font-medium text-amber-700">আপনার নিজের দাবি</p>}</td>
                      <td className="px-5 py-4">{c.months.map((m) => `${m.month.slice(0, 3)} ${m.year}`).join(', ')}</td>
                      <td className="px-5 py-4 font-bold">{money(c.totalAmount)}</td>
                      <td className="px-5 py-4">{methodLabel(c.method)}<br /><span className="font-mono text-xs text-gray-500">{c.transactionRef ?? c.collectorName ?? '—'}</span></td>
                      <td className="px-5 py-4">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${CLAIM_STATUS_UI[c.status].cls}`}>{CLAIM_STATUS_UI[c.status].label}</span>
                        {c.rejectReason && <p className="mt-1 max-w-[220px] text-xs text-gray-500">{c.rejectReason}</p>}
                        {c.receiptId && <p className="mt-1 font-mono text-xs text-gray-500">{c.receiptId}</p>}
                        <button onClick={() => setViewing(c)} className="mt-1 block text-xs font-semibold text-emerald-700 underline">বিস্তারিত দেখুন</button>
                        {c.receiptId && <button onClick={() => navigate(`/contributions/receipt/${c.receiptId}`)} className="mt-1 block text-xs font-semibold text-emerald-700 underline">রসিদ খুলুন</button>}
                      </td>
                      <td className="px-5 py-4">
                        {c.status === 'pending' && canAct ? (
                          <div className="flex justify-center gap-2">
                            <button disabled={busyId === c.claimId || !canApproveClaim(c)} onClick={() => openApprove(c)}
                              title={isOwnClaim(c) ? 'নিজের দাবি নিজে অনুমোদন করা যাবে না' : undefined}
                              className="min-h-[40px] rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed">
                              অনুমোদন
                            </button>
                            <button disabled={busyId === c.claimId || isOwnClaim(c)} onClick={() => setRejecting(c)}
                              title={isOwnClaim(c) ? 'নিজের দাবি নিজে প্রত্যাখ্যান করা যাবে না' : undefined}
                              className="min-h-[40px] rounded-lg border border-red-300 bg-white px-4 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed">প্রত্যাখ্যান</button>
                          </div>
                        ) : <span className="block text-center text-gray-400">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {viewing && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="দাবির বিস্তারিত">
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-6 shadow-xl sm:rounded-2xl">
            <h2 className="mb-3 text-lg font-bold">দাবি {viewing.claimId}</h2>
            <dl className="divide-y text-sm">
              {([
                ['সদস্য', viewing.memberName],
                ['মাস', viewing.months.map((m) => `${m.month} ${m.year}: ${money(m.amount)}`).join(', ')],
                ['মোট', money(viewing.totalAmount)],
                ['পদ্ধতি', methodLabel(viewing.method)],
                ['পেমেন্টের তারিখ', viewing.paymentDate],
                ['ট্রানজেকশন / স্লিপ নম্বর', viewing.transactionRef],
                ['প্রেরকের নম্বর', viewing.senderNumber],
                ['ব্যাংক', viewing.bankName],
                ['কালেক্টর', viewing.collectorName],
                ['নগদ নিশ্চিত করেছেন', viewing.collectorConfirmedBy],
                ['প্রমাণের ফাইল', viewing.proofName],
                ['নোট', viewing.note],
                ['জমা দিয়েছেন', new Date(viewing.createdAt).toLocaleString('en-GB')],
                ['রসিদ নম্বর', viewing.receiptId],
                ['প্রত্যাখ্যানের কারণ', viewing.rejectReason],
              ] as [string, string | undefined][]).filter(([, v]) => v).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 py-2"><dt className="text-gray-500">{k}</dt><dd className="break-all text-right font-medium">{v}</dd></div>
              ))}
            </dl>
            {viewing.proofPath ? (
              <button onClick={() => openProof(viewing)}
                className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-5 font-semibold text-emerald-800 hover:bg-emerald-100">
                <ExternalLink size={16} /> প্রমাণের ছবি দেখুন
              </button>
            ) : viewing.proofName ? (
              <p className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                প্রমাণের ফাইলের নাম আছে, কিন্তু ছবিটি upload হয়নি (পুরনো দাবি)। সদস্যের কাছে আবার ছবি চান।
              </p>
            ) : null}
            <div className="mt-4 flex flex-wrap justify-end gap-3">
              <button onClick={() => setViewing(null)} className="min-h-[44px] rounded-xl border border-gray-300 px-5 font-semibold">বন্ধ করুন</button>
              {viewing.status === 'pending' && viewing.method === 'cash' && !viewing.collectorConfirmed && contributionPermissions.canConfirmCashClaims.includes(role) && (
                <button onClick={() => confirmCash(viewing)} className="min-h-[44px] rounded-xl bg-blue-600 px-5 font-semibold text-white">নগদ পেয়েছি — নিশ্চিত করুন</button>
              )}
              {viewing.status === 'pending' && canApproveClaim(viewing) && (
                <button disabled={busyId === viewing.claimId} onClick={() => openApprove(viewing)} className="min-h-[44px] rounded-xl bg-emerald-600 px-5 font-semibold text-white disabled:opacity-50">অনুমোদন</button>
              )}
            </div>
          </div>
        </div>
      )}

      {approving && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="দাবি অনুমোদন">
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-6 shadow-xl sm:rounded-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold">দাবি অনুমোদন করুন</h2>
                <p className="text-sm text-gray-500">
                  {approving.claimId} · {approving.memberName} · {money(approving.totalAmount)} · {methodLabel(approving.method)}
                </p>
                <p className="text-sm text-gray-500">
                  মাস: {approving.months.map((m) => `${m.month} ${m.year}`).join(', ')} · তারিখ: {approving.paymentDate}
                </p>
              </div>
              <button aria-label="বন্ধ করুন" onClick={() => setApproving(null)} className="p-2 text-gray-500 hover:text-gray-800"><X size={18} /></button>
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
                      <p className="mt-1.5 text-sm font-medium text-amber-700">
                        {destination === 'somity_bank'
                          ? 'Settings-এ সমিতির অফিসিয়াল ব্যাংক অ্যাকাউন্ট নেই। আগে Settings থেকে যোগ করুন।'
                          : 'বাছাই করা কালেক্টরের কোনো ব্যাংক অ্যাকাউন্ট Settings-এ নেই।'}
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <p className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700">
                  টাকা যাবে: <span className="font-semibold">{DESTINATION_LABELS[approving.method === 'cash' ? 'collector_cash' : 'mobile_wallet']}</span>
                  {isMobileWallet(approving.method) && approving.transactionRef ? ` · TrxID ${approving.transactionRef}` : ''}
                </p>
              )}

              {approveBlocked && (
                <div className="flex gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600" />
                  <p>{approveBlocked}</p>
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-3">
              <button onClick={() => setApproving(null)} className="min-h-[48px] rounded-xl border border-gray-300 px-5 font-semibold">পিছনে</button>
              <button onClick={approve} disabled={!!approveBlocked || busyId === approving.claimId}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-emerald-600 px-5 font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600">
                {busyId === approving.claimId && <Loader2 size={16} className="animate-spin" />}
                অনুমোদন ও রসিদ তৈরি করুন
              </button>
            </div>
          </div>
        </div>
      )}

      {rejecting && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="দাবি প্রত্যাখ্যান">
          <div className="w-full max-w-md rounded-t-2xl bg-white p-6 shadow-xl sm:rounded-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold">দাবি প্রত্যাখ্যান করুন</h2>
                <p className="text-sm text-gray-500">{rejecting.claimId} · {rejecting.memberName}</p>
              </div>
              <button aria-label="বন্ধ করুন" onClick={() => setRejecting(null)} className="p-2 text-gray-500 hover:text-gray-800"><X size={18} /></button>
            </div>
            <label className="mt-4 block text-sm font-semibold">কারণ (সদস্য দেখতে পাবেন)</label>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3}
              className="mt-1.5 w-full rounded-xl border border-gray-300 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
              placeholder="যেমন: ট্রানজেকশন আইডি মেলেনি" />
            <div className="mt-4 flex justify-end gap-3">
              <button onClick={() => setRejecting(null)} className="min-h-[44px] rounded-xl border border-gray-300 px-5 font-semibold">পিছনে</button>
              <button onClick={reject} disabled={!reason.trim() || busyId === rejecting.claimId}
                className="min-h-[44px] rounded-xl bg-red-600 px-5 font-semibold text-white hover:bg-red-700 disabled:bg-gray-300 disabled:text-gray-600">প্রত্যাখ্যান নিশ্চিত করুন</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ClaimReview;
