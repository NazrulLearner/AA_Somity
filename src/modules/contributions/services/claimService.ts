// src/modules/contributions/services/claimService.ts
//
// ✅ REAL (Supabase). Table: `fee_claims`
//    • id = UUID PK (DB default) — client কখনো id পাঠায় না
//    • claim_id = 'CL-2026-001' (system_counters 'feeClaims-<year>' থেকে sequential)
// • বকেয়া মাস -> memberDueService.getMemberFeeStatus() (Contribution Entry এর হিসাবের সাথে হুবহু এক)
//   ভবিষ্যতের মাস claim করা যায় না — approve RPC (record_contribution_batch) ভবিষ্যৎ মাস reject করে।
// • approve -> contributionEntryService.recordContributionBatch() (RPC record_contribution_batch,
//   collector/payment-method/destination-bank সহ, batch_id দিয়ে idempotent)।
//   supabase/contribution-entry-v2.sql run না হলে approve বন্ধ + Bangla banner।
// • proof ছবি -> private Storage bucket 'fee-claim-proofs' (supabase/claim-proof-storage.sql)।
//   Upload ব্যর্থ হলে submit বন্ধ — প্রমাণ চুপচাপ বাদ যায় না।
// • সব update snake_case + .eq('status','pending') + row-count যাচাই (0 row = স্পষ্ট Bangla error)।

import { supabase } from '../../../services/supabase/client';
import { MONTHS, MONTHS_BN, parseFiscalYearStart } from '../../../utils/calculations/contributionCalculator';
import type {
  ClaimableMonth, ClaimListFilter, ClaimStats, FeeClaim, FeeSnapshot, FeeStripItem, NewFeeClaimInput,
} from '../types/claims';
import { isMobileWallet, monthKey, shiftMonth } from '../utils/claimHelpers';
import { memberDueService } from './memberDueService';
import {
  CONTRIBUTION_V2_SQL_BANNER_BN,
  loadContributionEntryOptions,
  recordContributionBatch,
  type DestinationType,
  type EntryBankAccount,
} from './contributionEntryService';

export const CLAIM_PROOF_BUCKET = 'fee-claim-proofs';
export const CLAIM_PROOF_SQL_BN =
  'প্রমাণের ছবি upload করা যায়নি। Supabase-এ supabase/claim-proof-storage.sql ফাইলটি run করা হয়েছে কিনা admin-কে দেখতে বলুন, তারপর আবার চেষ্টা করুন। দাবি জমা হয়নি।';

const byNewest = (a: FeeClaim, b: FeeClaim) => b.createdAt.localeCompare(a.createdAt);

const mapFeeClaim = (data: any): FeeClaim => ({
  id: data.id,
  claimId: data.claim_id,
  memberId: data.member_id,
  memberName: data.member_name,
  months: Array.isArray(data.months) ? data.months : [],
  totalAmount: Number(data.total_amount ?? 0),
  method: data.method,
  transactionRef: data.transaction_ref ?? undefined,
  senderNumber: data.sender_number ?? undefined,
  bankName: data.bank_name ?? undefined,
  proofName: data.proof_name ?? undefined,
  proofPath: data.proof_path ?? undefined,
  collectorName: data.collector_name ?? undefined,
  collectorConfirmed: data.collector_confirmed ?? undefined,
  collectorConfirmedBy: data.collector_confirmed_by ?? undefined,
  collectorConfirmedAt: data.collector_confirmed_at ?? undefined,
  paymentDate: data.payment_date,
  note: data.note ?? undefined,
  status: data.status,
  receiptId: data.receipt_id ?? undefined,
  reviewedBy: data.reviewed_by ?? undefined,
  reviewedAt: data.reviewed_at ?? undefined,
  rejectReason: data.reject_reason ?? undefined,
  createdAt: data.created_at,
  createdBy: data.created_by ?? undefined,
});

const readClaims = async (constraints: { column: string; value: unknown }[] = []): Promise<FeeClaim[]> => {
  let query = supabase.from('fee_claims').select('*');
  for (const { column, value } of constraints) {
    query = query.eq(column, value);
  }
  const { data, error } = await query;
  if (error) throw error;
  return (data || []).map(mapFeeClaim);
};

const fetchClaim = async (claimId: string): Promise<FeeClaim> => {
  const { data, error } = await supabase
    .from('fee_claims')
    .select('*')
    .eq('claim_id', claimId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('দাবিটি পাওয়া যায়নি।');
  return mapFeeClaim(data);
};

/** reviewed_by / created_by-তে auth uid (users.id) বসে — নাম নয় */
const requireAuthUid = async (): Promise<string> => {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error('লগইন করা নেই। আবার লগইন করুন।');
  return data.user.id;
};

/**
 * Pending claim-এই শুধু update; 0 row মানে হয় ইতিমধ্যে যাচাই হয়ে গেছে,
 * নয়তো RLS policy update আটকেছে — দুটোই স্পষ্ট করে বলা হয়, চুপচাপ সফল দেখানো হয় না।
 */
const updatePendingClaim = async (
  claimId: string,
  patch: Record<string, unknown>,
  zeroRowMessage: string,
): Promise<FeeClaim> => {
  const { data, error } = await supabase
    .from('fee_claims')
    .update(patch)
    .eq('claim_id', claimId)
    .eq('status', 'pending')
    .select('*');
  if (error) throw new Error(error.message || 'দাবি হালনাগাদ করা যায়নি।');
  if (!data || data.length === 0) throw new Error(zeroRowMessage);
  return mapFeeClaim(data[0]);
};

const ALREADY_REVIEWED_BN =
  'দাবিটি আর pending নেই — হয়তো ইতিমধ্যে যাচাই হয়ে গেছে। পেজটি আবার লোড করে দেখুন।';

/** Somity র ফি শুরুর মাস (Contribution Entry এর মতো) */
const getSomityStart = async () => {
  try {
    const { data } = await supabase.from('somity_settings').select('financial').eq('id', 'config').maybeSingle();
    const fiscalYearStart = data?.financial?.fiscalYearStart || 'July-2021';
    return parseFiscalYearStart(fiscalYearStart);
  } catch {
    return parseFiscalYearStart('July-2021');
  }
};

const nextClaimId = async (): Promise<string> => {
  const year = new Date().getFullYear();
  const counterName = `feeClaims-${year}`;

  const { data, error } = await supabase.rpc('increment_counter', { counter_name: counterName });
  if (error) throw error;

  return `CL-${year}-${String(data).padStart(3, '0')}`;
};

type YM = { month: string; year: number };
/** MONTHS literal-union tuple; তাই string নিয়ে indexOf করতে widen করা হয় */
const monthIdx = (name: string): number => (MONTHS as readonly string[]).indexOf(name);
const keyOf = (m: YM) => monthKey(m.year, monthIdx(m.month));

/** Claim-এর UUID থেকে deterministic batch_id (SHA-256 -> UUID আকারে) — re-approve idempotent */
const deterministicBatchId = async (claimUuid: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(claimUuid));
  const bytes = new Uint8Array(digest).slice(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50; // version 5
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

export interface ClaimCollectorOption {
  /** Settings-এ বসানো হুবহু নাম — fee_claims.collector_name-এ এটাই যায় */
  name: string;
  /** Somity member_number (Settings collector list-এর key) */
  memberNumber: string;
}

export interface ClaimPayInfo {
  walletAccounts: { bikash: string; nogod: string; rocket: string };
  /** সমিতির অফিসিয়াল ব্যাংক (bank_accounts থেকে; member role-এ RLS-এ লুকানো থাকতে পারে) */
  somityBank: EntryBankAccount | null;
  collectors: ClaimCollectorOption[];
}

export interface ApproveClaimInput {
  /** members.id (UUID) — Settings-এর সক্রিয় কালেক্টরদের একজন */
  collectorMemberUuid: string;
  /** bank claim-এর জন্য বাধ্যতামূলক; cash/wallet-এ method অনুযায়ী service ঠিক করে দেয় */
  destinationType?: DestinationType;
  destinationBankAccountId?: string | null;
}

export const claimService = {
  async getMemberFeeInfo(memberId: string): Promise<{ memberName: string; monthlyFee: number }> {
    const [{ data: memberData }, monthlyFee] = await Promise.all([
      supabase.from('members').select('name').eq('id', memberId).maybeSingle(),
      memberDueService.getMemberMonthlyFee(memberId),
    ]);
    const memberName = memberData ? (memberData.name || '') : '';
    return { memberName, monthlyFee };
  },

  /**
   * Member-কে দেখানোর pay-to তথ্য — কোনো placeholder নয়।
   * • wallet নম্বর + collector তালিকা: somity_settings.collection থেকে
   *   (সব authenticated পড়তে পারে; member role-এ members/bank_accounts RLS-এ লুকানো,
   *   তাই collector নাম Settings JSON থেকেই নেওয়া হয় — হুবহু একই তালিকা)।
   * • অফিসিয়াল ব্যাংক: loadContributionEntryOptions().somityBanks[0]।
   */
  async getClaimPayInfo(): Promise<ClaimPayInfo> {
    const [settingsRes, options] = await Promise.all([
      supabase.from('somity_settings').select('collection').eq('id', 'config').maybeSingle(),
      loadContributionEntryOptions().catch(() => null),
    ]);
    const collection = (settingsRes.data?.collection ?? {}) as Record<string, any>;
    const wallet = collection.walletAccounts ?? {};
    const settingsCollectors: any[] = Array.isArray(collection.collectorSettings?.collectors)
      ? collection.collectorSettings.collectors
      : [];

    const collectors: ClaimCollectorOption[] = settingsCollectors
      .filter((c) => c && c.isActive !== false && String(c.memberName ?? '').trim())
      .map((c) => ({ name: String(c.memberName).trim(), memberNumber: String(c.memberId ?? '') }));
    // Options থেকে পাওয়া collector (staff role-এ) তালিকায় না থাকলে যোগ করুন
    for (const c of options?.collectors ?? []) {
      if (!collectors.some((x) => x.memberNumber === c.memberNumber)) {
        collectors.push({ name: c.name, memberNumber: c.memberNumber });
      }
    }

    return {
      walletAccounts: {
        bikash: String(wallet.bikash ?? '').trim(),
        nogod: String(wallet.nogod ?? '').trim(),
        rocket: String(wallet.rocket ?? '').trim(),
      },
      somityBank: options?.somityBanks[0] ?? null,
      collectors,
    };
  },

  async listMemberClaims(memberId: string): Promise<FeeClaim[]> {
    return (await readClaims([{ column: 'member_id', value: memberId }])).sort(byNewest);
  },

  /** Admin/staff view — সব member */
  async listClaims(filter: ClaimListFilter = {}): Promise<FeeClaim[]> {
    const constraints: { column: string; value: unknown }[] = [];
    if (filter.status) { constraints.push({ column: 'status', value: filter.status }); }
    if (filter.collectorName) { constraints.push({ column: 'collector_name', value: filter.collectorName }); }
    const list = constraints.length ? await readClaims(constraints) : await readClaims();
    return list.sort(byNewest);
  },

  /**
   * কোন মাসগুলোর জন্য claim করা যাবে:
   *  • শুধু বকেয়া/চলতি মাস (পরিশোধিত নয়) — ভবিষ্যতের মাস নয়,
   *    কারণ approve RPC ভবিষ্যৎ মাস reject করে।
   *  • pending claim থাকলে kind = 'claimed'
   */
  async getClaimableMonths(memberId: string, monthlyFee?: number): Promise<ClaimableMonth[]> {
    const { startMonth, startYear } = await getSomityStart();
    const [status, claims] = await Promise.all([
      memberDueService.getMemberFeeStatus(memberId, startMonth, startYear),
      readClaims([{ column: 'member_id', value: memberId }]),
    ]);
    const fee = monthlyFee ?? status.monthlyFee;

    const pending = new Map<string, string>();
    claims.filter((c) => c.status === 'pending').forEach((c) => c.months.forEach((m) => pending.set(keyOf(m), c.claimId)));

    return status.dueMonths.map((m: YM) => {
      const idx = monthIdx(m.month);
      const key = monthKey(m.year, idx);
      const claimId = pending.get(key);
      return {
        key, year: m.year, month: MONTHS[idx], monthBn: MONTHS_BN[idx], amount: fee,
        kind: claimId ? 'claimed' as const : 'due' as const, claimId,
      };
    });
  },

  /** Profile এর ১২ মাসের strip + বকেয়ার হিসাব */
  async getFeeSnapshot(memberId: string, monthlyFee?: number): Promise<FeeSnapshot> {
    const { startMonth, startYear } = await getSomityStart();
    const [status, claims] = await Promise.all([
      memberDueService.getMemberFeeStatus(memberId, startMonth, startYear),
      readClaims([{ column: 'member_id', value: memberId }]),
    ]);
    const fee = monthlyFee ?? status.monthlyFee;

    const paid = new Set(status.paidMonths.map(keyOf));
    const due = new Set(status.dueMonths.map(keyOf));
    const review = new Set<string>();
    claims.filter((c) => c.status === 'pending').forEach((c) => c.months.forEach((m) => review.add(keyOf(m))));

    const now = new Date();
    const strip: FeeStripItem[] = [];
    for (let i = 11; i >= 0; i--) {
      const { year, monthIndex } = shiftMonth(now.getFullYear(), now.getMonth(), -i);
      const key = monthKey(year, monthIndex);
      const st = paid.has(key) ? 'paid' : review.has(key) ? 'review' : due.has(key) ? 'due' : 'none';
      strip.push({ key, label: MONTHS_BN[monthIndex], status: st });
    }

    const dueMonths: ClaimableMonth[] = status.dueMonths
      .filter((m: YM) => !review.has(keyOf(m)))
      .map((m: YM) => {
        const idx = monthIdx(m.month);
        return { key: keyOf(m), year: m.year, month: m.month, monthBn: MONTHS_BN[idx], amount: fee, kind: 'due' as const };
      });
    const reviewAmount = claims.filter((c) => c.status === 'pending').reduce((s, c) => s + c.totalAmount, 0);

    return { monthlyFee: fee, strip, dueMonths, dueAmount: dueMonths.reduce((s, c) => s + c.amount, 0), reviewAmount };
  },

  async submitClaim(input: NewFeeClaimInput): Promise<FeeClaim> {
    if (!input.months.length) throw new Error('অন্তত একটি মাস বাছাই করুন।');
    if (!input.paymentDate) throw new Error('পেমেন্টের তারিখ দিন।');

    const existing = await readClaims([{ column: 'member_id', value: input.memberId }]);
    const clash = existing.some(
      (c) => c.status === 'pending' && c.months.some((m) => input.months.some((n) => n.month === m.month && n.year === m.year)),
    );
    if (clash) throw new Error('এই মাসের জন্য আগেই একটি দাবি যাচাইয়ের অপেক্ষায় আছে।');

    const [claimId, authUid] = await Promise.all([nextClaimId(), requireAuthUid()]);

    // প্রমাণ থাকলে আগে upload — ব্যর্থ হলে submit বন্ধ, প্রমাণ চুপচাপ বাদ যাবে না
    let proofPath: string | null = null;
    let proofName: string | null = null;
    if (input.proofFile) {
      const safeName = input.proofFile.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80) || 'proof';
      proofPath = `${input.memberId}/${claimId}-${Date.now()}-${safeName}`;
      const { error: uploadError } = await supabase.storage
        .from(CLAIM_PROOF_BUCKET)
        .upload(proofPath, input.proofFile, { contentType: input.proofFile.type || undefined, upsert: false });
      if (uploadError) throw new Error(CLAIM_PROOF_SQL_BN);
      proofName = input.proofFile.name;
    }

    const row: Record<string, unknown> = {
      // id পাঠানো হয় না — UUID PK, DB default বসায়
      claim_id: claimId,
      member_id: input.memberId,
      member_name: input.memberName,
      months: input.months,
      total_amount: input.totalAmount,
      method: input.method,
      transaction_ref: input.transactionRef?.trim() || null,
      sender_number: input.senderNumber?.trim() || null,
      bank_name: input.bankName?.trim() || null,
      collector_name: input.collectorName?.trim() || null,
      collector_confirmed: false,
      proof_name: proofName,
      payment_date: input.paymentDate,
      note: input.note?.trim() || null,
      status: 'pending',
      created_by: authUid,
    };
    // proof_path কলাম claim-proof-storage.sql-এর আগে থাকে না — upload হলেই শুধু পাঠানো হয়,
    // নইলে প্রমাণ ছাড়া দাবিও ওই SQL-এর আগে জমা দেওয়া যেত না।
    if (proofPath) row.proof_path = proofPath;

    const { data, error } = await supabase
      .from('fee_claims')
      .insert(row)
      .select('*')
      .single();

    if (error) {
      // Insert ব্যর্থ হলে upload করা প্রমাণ অনাথ ফেলে রাখা হয় না (best-effort)
      if (proofPath) {
        await supabase.storage.from(CLAIM_PROOF_BUCKET).remove([proofPath]).catch(() => undefined);
      }
      if (/proof_path/i.test(error.message ?? '')) throw new Error(CLAIM_PROOF_SQL_BN);
      throw new Error(error.message || 'দাবি জমা দিতে সমস্যা হয়েছে।');
    }
    return mapFeeClaim(data);
  },

  /** Approver-এর জন্য প্রমাণের signed URL (private bucket, ১ ঘণ্টা) */
  async getProofSignedUrl(proofPath: string): Promise<string> {
    const { data, error } = await supabase.storage
      .from(CLAIM_PROOF_BUCKET)
      .createSignedUrl(proofPath, 3600);
    if (error || !data?.signedUrl) {
      throw new Error('প্রমাণের ছবি খোলা যায়নি। supabase/claim-proof-storage.sql run করা হয়েছে কিনা admin-কে দেখতে বলুন।');
    }
    return data.signedUrl;
  },

  /** শুধু pending থাকলে member নিজে প্রত্যাহার করতে পারবে */
  async cancelClaim(claimId: string, memberId: string): Promise<void> {
    const c = await fetchClaim(claimId);
    if (c.memberId !== memberId) throw new Error('দাবিটি পাওয়া যায়নি।');
    if (c.status !== 'pending') throw new Error('দাবিটি ইতিমধ্যে যাচাই হয়ে গেছে, এখন আর প্রত্যাহার করা যাবে না।');

    await updatePendingClaim(
      claimId,
      { status: 'cancelled' },
      'দাবি প্রত্যাহার হয়নি — হয়তো ইতিমধ্যে যাচাই হয়ে গেছে, অথবা প্রত্যাহারের অনুমতি (policy) এখনো চালু হয়নি। Admin-কে জানান (supabase/claim-proof-storage.sql run করা হয়েছে কিনা দেখুন)।',
    );
  },

  /**
   * Approve -> record_contribution_batch RPC দিয়ে আসল চাঁদা জমা
   * (collector + payment method + destination bank সহ)।
   * RPC ব্যর্থ হলে (যেমন মাস আগেই জমা) claim 'pending'ই থাকে।
   * batch_id claim UUID থেকে deterministic — আবার approve চাপলেও দ্বিগুণ জমা হয় না।
   */
  async approveClaim(
    claimId: string,
    input: ApproveClaimInput,
    reviewerMemberId?: string,
  ): Promise<FeeClaim> {
    const c = await fetchClaim(claimId);
    if (c.status !== 'pending') throw new Error(ALREADY_REVIEWED_BN);

    // Self-approval প্রতিরোধ: reviewer নিজেই claim-এর member হলে approve করা যাবে না
    if (reviewerMemberId && reviewerMemberId === c.memberId) {
      throw new Error('নিজের দাবি নিজে অনুমোদন করা যাবে না। অন্য admin-কে অনুমোদন করতে বলুন।');
    }
    if (!input.collectorMemberUuid) throw new Error('কালেক্টর বাছাই করুন।');

    // পরিমাণ যাচাই: সব মাসের পরিমাণ এক হতে হবে এবং মোট = মাসগুলোর যোগফল।
    // (আজকের fee-র সাথে মেলানো হয় না — fee বদলে গেলে পুরনো দাবি আটকে যেত।)
    if (!c.months.length) throw new Error('দাবিতে কোনো মাস নেই। দাবিটি প্রত্যাখ্যান করুন।');
    const amountPerMonth = Number(c.months[0].amount);
    if (!(amountPerMonth > 0) || c.months.some((m) => Number(m.amount) !== amountPerMonth)) {
      throw new Error('দাবির মাসগুলোর পরিমাণ এক নয়। দাবিটি প্রত্যাখ্যান করে আবার জমা দিতে বলুন।');
    }
    const monthsTotal = c.months.reduce((s, m) => s + Number(m.amount), 0);
    if (Math.abs(monthsTotal - c.totalAmount) > 0.01) {
      throw new Error('দাবির মোট পরিমাণ মাসগুলোর যোগফলের সাথে মেলে না। দাবিটি প্রত্যাখ্যান করুন।');
    }
    if (c.method === 'cash' && !c.collectorConfirmed) {
      throw new Error('কালেক্টর এখনো নগদ টাকা পাওয়ার কথা নিশ্চিত করেননি। আগে নিশ্চিত করুন, তারপর অনুমোদন দিন।');
    }

    // Destination method অনুযায়ী নির্দিষ্ট (RPC-ও একই নিয়ম যাচাই করে)
    let destinationType: DestinationType;
    let destinationBankAccountId: string | null = null;
    if (c.method === 'cash') {
      destinationType = 'collector_cash';
    } else if (isMobileWallet(c.method)) {
      destinationType = 'mobile_wallet';
    } else {
      if (input.destinationType !== 'somity_bank' && input.destinationType !== 'collector_bank') {
        throw new Error('টাকা কোথায় জমা হয়েছে বাছাই করুন — সমিতির ব্যাংক নাকি কালেক্টরের ব্যাংক।');
      }
      if (!input.destinationBankAccountId) throw new Error('ব্যাংক অ্যাকাউন্ট বাছাই করুন।');
      destinationType = input.destinationType;
      destinationBankAccountId = input.destinationBankAccountId;
    }

    const feeMonths = c.months.map((m) => {
      const idx = monthIdx(m.month);
      if (idx < 0) throw new Error(`দাবির মাস চেনা যায়নি (${m.month})। দাবিটি প্রত্যাখ্যান করুন।`);
      return monthKey(m.year, idx);
    }).sort();

    const options = await loadContributionEntryOptions();
    if (options.migrationMissing) throw new Error(CONTRIBUTION_V2_SQL_BANNER_BN);
    if (!options.collectors.some((x) => x.memberUuid === input.collectorMemberUuid)) {
      throw new Error('বাছাই করা কালেক্টর Settings-এর সক্রিয় কালেক্টর তালিকায় নেই। Settings > Collectors থেকে যোগ করে Save করুন।');
    }

    const batchId = await deterministicBatchId(c.id);
    const receiptNumber =
      `${options.receiptPrefix}${c.paymentDate.replace(/-/g, '')}-${batchId.slice(0, 6).toUpperCase()}`;

    try {
      await recordContributionBatch({
        memberId: c.memberId,
        feeMonths,
        amountPerMonth,
        paymentDate: c.paymentDate,
        collectorMemberUuid: input.collectorMemberUuid,
        paymentMethod: c.method,
        destinationType,
        destinationBankAccountId,
        paymentReference: c.transactionRef,
        notes: `Member claim ${c.claimId}${c.note ? ` — ${c.note}` : ''}`,
        batchId,
        receiptNumber,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      if (/আগেই জমা আছে/.test(msg)) {
        throw new Error('এই মাসের ফি আগেই জমা আছে — একই মাসে দুইবার জমা হবে না। দাবিটি pending-ই আছে; যাচাই করে প্রত্যাখ্যান করুন।');
      }
      throw e;
    }

    const authUid = await requireAuthUid();
    return updatePendingClaim(
      claimId,
      {
        status: 'approved',
        receipt_id: receiptNumber,
        reviewed_by: authUid,
        reviewed_at: new Date().toISOString(),
      },
      `চাঁদা জমা হয়ে গেছে (রসিদ ${receiptNumber}), কিন্তু দাবির অবস্থা হালনাগাদ হয়নি — হয়তো অন্য কেউ ইতিমধ্যে যাচাই করেছেন। পেজটি আবার লোড করে দেখুন।`,
    );
  },

  async rejectClaim(claimId: string, reason: string, reviewerMemberId?: string): Promise<FeeClaim> {
    if (!reason.trim()) throw new Error('প্রত্যাখ্যানের কারণ লিখুন।');
    const c = await fetchClaim(claimId);
    if (c.status !== 'pending') throw new Error(ALREADY_REVIEWED_BN);
    if (reviewerMemberId && reviewerMemberId === c.memberId) {
      throw new Error('নিজের দাবি নিজে প্রত্যাখ্যান করা যাবে না। অন্য admin-কে যাচাই করতে বলুন।');
    }

    const authUid = await requireAuthUid();
    return updatePendingClaim(
      claimId,
      {
        status: 'rejected',
        reject_reason: reason.trim(),
        reviewed_by: authUid,
        reviewed_at: new Date().toISOString(),
      },
      ALREADY_REVIEWED_BN,
    );
  },

  async getStats(filter: Pick<ClaimListFilter, 'collectorName'> = {}): Promise<ClaimStats> {
    const all = await claimService.listClaims(filter as ClaimListFilter);
    const today = new Date().toISOString().split('T')[0];
    const month = today.slice(0, 7);
    const pending = all.filter((c) => c.status === 'pending');
    const approved = all.filter((c) => c.status === 'approved');
    const at = (c: FeeClaim) => c.reviewedAt ?? c.createdAt;
    return {
      pendingCount: pending.length,
      pendingAmount: pending.reduce((a, c) => a + c.totalAmount, 0),
      approvedTodayCount: approved.filter((c) => at(c).startsWith(today)).length,
      approvedTodayAmount: approved.filter((c) => at(c).startsWith(today)).reduce((a, c) => a + c.totalAmount, 0),
      approvedMonthAmount: approved.filter((c) => at(c).startsWith(month)).reduce((a, c) => a + c.totalAmount, 0),
      cashAwaitingConfirmCount: pending.filter((c) => c.method === 'cash' && !c.collectorConfirmed).length,
    };
  },

  async confirmCashReceived(claimId: string, collectorName: string): Promise<FeeClaim> {
    const c = await fetchClaim(claimId);
    if (c.status !== 'pending') throw new Error(ALREADY_REVIEWED_BN);
    if (c.method !== 'cash') throw new Error('শুধু নগদ (cash) দাবির টাকা পাওয়ার কথা নিশ্চিত করা যায়।');

    return updatePendingClaim(
      claimId,
      {
        collector_confirmed: true,
        // collector_confirmed_by varchar কলাম — নিশ্চিতকারীর নামই বসে
        collector_confirmed_by: collectorName,
        collector_confirmed_at: new Date().toISOString(),
      },
      'নিশ্চিত করা যায়নি — হয়তো দাবিটি ইতিমধ্যে যাচাই হয়ে গেছে, অথবা আপনার অনুমতি নেই। পেজটি আবার লোড করে দেখুন।',
    );
  },
};

export default claimService;
