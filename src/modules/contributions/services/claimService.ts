// src/modules/contributions/services/claimService.ts
//
// ✅ REAL (Supabase). Table: `fee_claims` — claim_id = claimId (যেমন CL-2026-001)
//    counter: `system_counters` with counter_name = 'feeClaims-<year>' (sequential claimId)
// • বকেয়া/পরিশোধিত মাস -> memberDueService.getMemberFeeStatus() (Contribution Entry এর হিসাবের সাথে হুবহু এক)
// • approve -> contributionService.addFeePayment(toFeePaymentRequest(claim)) → receipt/bank-transaction/financials সব auto
// • proof ছবি এখনো Storage এ যায় না (proofName শুধু নাম) — পরে Storage যোগ করুন
// ⚠️ RLS: Supabase policies for fee_claims (member নিজের claim 'pending' দিয়ে create; approve শুধু admin)

import { supabase } from '../../../services/supabase/client';
import { MONTHS, MONTHS_BN, parseFiscalYearStart } from '../../../utils/calculations/contributionCalculator';
import type { FeePaymentRequest } from '../../../types';
import type {
  ClaimableMonth, ClaimListFilter, ClaimStats, FeeClaim, FeeSnapshot, FeeStripItem, NewFeeClaimInput,
} from '../types/claims';
import { monthKey, shiftMonth } from '../utils/claimHelpers';
import { memberDueService } from './memberDueService';
import { contributionService } from './contributionService';

/** Supabase undefined সহ্য করে না */
const clean = <T,>(o: T): T => JSON.parse(JSON.stringify(o));
const byNewest = (a: FeeClaim, b: FeeClaim) => b.createdAt.localeCompare(a.createdAt);

const readClaims = async (constraints: { column: string; value: unknown }[] = []): Promise<FeeClaim[]> => {
  let query = supabase.from('fee_claims').select('*');
  for (const { column, value } of constraints) {
    query = query.eq(column, value);
  }
  const { data, error } = await query;
  if (error) throw error;
  return (data || []).map(mapFeeClaim);
};

const mapFeeClaim = (data: any): FeeClaim => ({
  id: data.id,
  claimId: data.claim_id,
  memberId: data.member_id,
  memberName: data.member_name,
  months: data.months,
  totalAmount: data.total_amount,
  method: data.method,
  transactionRef: data.transaction_ref,
  proofName: data.proof_name,
  collectorName: data.collector_name,
  collectorConfirmed: data.collector_confirmed,
  collectorConfirmedBy: data.collector_confirmed_by,
  collectorConfirmedAt: data.collector_confirmed_at,
  paymentDate: data.payment_date,
  note: data.note,
  status: data.status,
  receiptId: data.receipt_id,
  reviewedBy: data.reviewed_by,
  reviewedAt: data.reviewed_at,
  rejectReason: data.reject_reason,
  createdAt: data.created_at,
  createdBy: data.created_by,
});

/** Somity র ফি শুরুর মাস (Contribution Entry এর মতো) */
const getSomityStart = async () => {
  try {
    const { data } = await supabase.from('somity_settings').select('financial').single();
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

export const claimService = {
  async getMemberFeeInfo(memberId: string): Promise<{ memberName: string; monthlyFee: number }> {
    const [{ data: memberData }, monthlyFee] = await Promise.all([
      supabase.from('members').select('first_name, middle_name, last_name').eq('id', memberId).maybeSingle(),
      memberDueService.getMemberMonthlyFee(memberId),
    ]);
    const memberName = memberData ? [memberData.first_name, memberData.middle_name, memberData.last_name].filter(Boolean).join(' ') : '';
    return { memberName, monthlyFee };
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
   *  • বকেয়া মাস (somity শুরু থেকে এখন পর্যন্ত, যেগুলো পরিশোধিত নয়)
   *  • পরের ২ মাস অগ্রিম
   *  • pending claim থাকলে kind = 'claimed'
   */
  async getClaimableMonths(memberId: string, monthlyFee?: number): Promise<ClaimableMonth[]> {
    const { startMonth, startYear } = await getSomityStart();
    const [status, claims] = await Promise.all([
      memberDueService.getMemberFeeStatus(memberId, startMonth, startYear),
      readClaims([{ column: 'member_id', value: memberId }]),
    ]);
    const fee = monthlyFee ?? status.monthlyFee;

    const paid = new Set(status.paidMonths.map(keyOf));
    const pending = new Map<string, string>();
    claims.filter((c) => c.status === 'pending').forEach((c) => c.months.forEach((m) => pending.set(keyOf(m), c.claimId)));

    const make = (year: number, monthIndex: number, kind: 'due' | 'advance'): ClaimableMonth => {
      const key = monthKey(year, monthIndex);
      const claimId = pending.get(key);
      return { key, year, month: MONTHS[monthIndex], monthBn: MONTHS_BN[monthIndex], amount: fee, kind: claimId ? 'claimed' : kind, claimId };
    };

    const out: ClaimableMonth[] = status.dueMonths.map((m: YM) => make(m.year, monthIdx(m.month), 'due'));
    const now = new Date();
    for (const offset of [1, 2]) {
      const { year, monthIndex } = shiftMonth(now.getFullYear(), now.getMonth(), offset);
      if (!paid.has(monthKey(year, monthIndex))) out.push(make(year, monthIndex, 'advance'));
    }
    return out;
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
    const existing = await readClaims([{ column: 'member_id', value: input.memberId }]);
    const clash = existing.some(
      (c) => c.status === 'pending' && c.months.some((m) => input.months.some((n) => n.month === m.month && n.year === m.year)),
    );
    if (clash) throw new Error('A claim for this month is already submitted.');

    const claimId = await nextClaimId();
    const claim: FeeClaim = { ...input, id: claimId, claimId, status: 'pending', createdAt: new Date().toISOString() };

    const { error } = await supabase
      .from('fee_claims')
      .insert(clean({
        id: claim.id,
        claim_id: claim.claimId,
        member_id: claim.memberId,
        member_name: claim.memberName,
        months: claim.months,
        total_amount: claim.totalAmount,
        method: claim.method,
        transaction_ref: claim.transactionRef,
        proof_name: claim.proofName,
        collector_name: claim.collectorName,
        collector_confirmed: claim.collectorConfirmed,
        collector_confirmed_by: claim.collectorConfirmedBy,
        collector_confirmed_at: claim.collectorConfirmedAt,
        note: claim.note,
        status: claim.status,
        receipt_id: claim.receiptId,
        reviewed_by: claim.reviewedBy,
        reviewed_at: claim.reviewedAt,
        reject_reason: claim.rejectReason,
        created_at: claim.createdAt,
        created_by: claim.createdBy,
      }));

    if (error) throw error;
    return claim;
  },

  /** শুধু pending থাকলে member নিজে প্রত্যাহার করতে পারবে */
  async cancelClaim(claimId: string, memberId: string): Promise<void> {
    const { data, error } = await supabase
      .from('fee_claims')
      .select('*')
      .eq('claim_id', claimId)
      .single();

    if (error || !data) throw new Error('Claim not found.');
    const c = mapFeeClaim(data);
    if (c.memberId !== memberId) throw new Error('Claim not found.');
    if (c.status !== 'pending') throw new Error('This claim is already reviewed and cannot be cancelled.');

    const { error: updateError } = await supabase
      .from('fee_claims')
      .update({ status: 'cancelled' })
      .eq('claim_id', claimId);

    if (updateError) throw updateError;
  },

  /**
   * Approve → real fee payment তৈরি (receipt + bank transaction + member financials)।
   * addFeePayment নিজেই duplicate মাস আটকায়; ব্যর্থ হলে claim 'pending'ই থাকে।
   */
  async approveClaim(
    claimId: string,
    reviewerName: string,
    reviewer?: { id?: string; memberId?: string },
  ): Promise<FeeClaim> {
    const { data, error } = await supabase
      .from('fee_claims')
      .select('*')
      .eq('claim_id', claimId)
      .single();

    if (error || !data) throw new Error('This claim is no longer pending.');
    const c = mapFeeClaim(data);
    if (c.status !== 'pending') throw new Error('This claim is no longer pending.');

    // Self-approval প্রতিরোধ: reviewer নিজেই claim-er member হলে (কেউ না হোক) approve করা যাবে না
    if (reviewer?.memberId && reviewer.memberId === c.memberId) {
      throw new Error('You cannot approve your own claim. Another admin must approve it.');
    }

    // Same receipt/transaction ID format as Contribution Entry (from Settings → Collection)
    const { data: settingsData } = await supabase.from('somity_settings').select('collection').single();
    const cfg = settingsData?.collection;

    // Amount is typed by the client, so verify it against Settings
    const fee = await memberDueService.getMemberMonthlyFee(c.memberId);
    if (c.totalAmount !== fee * c.months.length || c.months.some((m) => m.amount !== fee)) {
      throw new Error(`Amount mismatch: expected ${fee * c.months.length}. Reject this claim.`);
    }
    if (c.method === 'cash' && !c.collectorConfirmed) {
      throw new Error('The collector has not confirmed this cash yet.');
    }
    const name = c.collectorName?.trim();
    const collector = cfg?.collectorSettings?.collectors?.find(
      (x: any) => x.memberName?.trim().toLowerCase() === name?.toLowerCase());

    const res = await contributionService.addFeePayment({
      ...toFeePaymentRequest(c),
      receiptPrefix: cfg?.receiptPrefix || 'RCPT-',
      receiptFooter: cfg?.receiptFooter || '',
      collectorId: c.method === 'cash' ? collector?.id || name : undefined,
      collectorName: c.method === 'cash' ? collector?.memberName || name : undefined,
      collectorMemberId: c.method === 'cash' ? collector?.memberId : undefined,
      enteredById: reviewer?.id,
      enteredByMemberId: reviewer?.memberId,
      enteredByName: reviewerName,
    });

    const patch = { status: 'approved' as const, receiptId: res.receiptId, reviewedBy: reviewerName, reviewedAt: new Date().toISOString() };

    const { error: updateError } = await supabase
      .from('fee_claims')
      .update(patch)
      .eq('claim_id', claimId);

    if (updateError) throw updateError;
    return { ...c, ...patch };
  },

  async rejectClaim(claimId: string, reason: string, reviewerName: string): Promise<FeeClaim> {
    if (!reason.trim()) throw new Error('Enter a rejection reason.');
    const { data, error } = await supabase
      .from('fee_claims')
      .select('*')
      .eq('claim_id', claimId)
      .single();

    if (error || !data) throw new Error('This claim is no longer pending.');
    const c = mapFeeClaim(data);
    if (c.status !== 'pending') throw new Error('This claim is no longer pending.');

    const patch = { status: 'rejected' as const, rejectReason: reason.trim(), reviewedBy: reviewerName, reviewedAt: new Date().toISOString() };

    const { error: updateError } = await supabase
      .from('fee_claims')
      .update(patch)
      .eq('claim_id', claimId);

    if (updateError) throw updateError;
    return { ...c, ...patch };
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
    const { data, error } = await supabase
      .from('fee_claims')
      .select('*')
      .eq('claim_id', claimId)
      .single();

    if (error || !data) throw new Error('This claim is no longer pending.');
    const c = mapFeeClaim(data);
    if (c.status !== 'pending') throw new Error('This claim is no longer pending.');
    if (c.method !== 'cash') throw new Error('Only cash claims can be confirmed.');

    const patch = {
      collectorConfirmed: true,
      collectorConfirmedBy: collectorName,
      collectorConfirmedAt: new Date().toISOString()
    };

    const { error: updateError } = await supabase
      .from('fee_claims')
      .update(patch)
      .eq('claim_id', claimId);

    if (updateError) throw updateError;
    return { ...c, ...patch };
  },
};

/** Approve এর সময় existing contributionService.addFeePayment() এর input বানায়। */
export const toFeePaymentRequest = (c: FeeClaim): FeePaymentRequest => ({
  memberId: c.memberId,
  memberName: c.memberName,
  months: c.months as FeePaymentRequest['months'],
  totalAmount: c.totalAmount,
  paymentType: c.method as FeePaymentRequest['paymentType'],
  paymentDate: c.paymentDate,
  referenceNo: c.transactionRef,
  remarks: `Member claim ${c.claimId}${c.note ? ` — ${c.note}` : ''}`,
  depositorName: c.memberName,
  depositorId: c.memberId,
});

export default claimService;