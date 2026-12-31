// src/modules/contributions/services/summaryService.ts
// ✅ REAL (Supabase). Table: `contributions` — id = contributionId
// ✅ Table: `members` — member_id = memberId
// ✅ Table: `somity_settings` — financial.fiscalYearStart
// ⚠️ RLS: Supabase policies for contributions and members

import { supabase } from '../../../services/supabase/client';
import { calculateCollectionRate } from '../../../utils/calculations/contributionCalculator';
import { getActiveCycle, getAllMembersCycleWealth } from './feeCycleService';
import type { FeeSummary, FeeTransaction } from '../../../types';

/** Supabase undefined সহ্য করে না */
const clean = <T,>(o: T): T => JSON.parse(JSON.stringify(o));

// আসল contributions কলাম: amount / payment_method / destination_type /
// date / fee_month / receipt_number। পুরনো fee_amount/pay_type/member_name
// কলাম নতুন entry ভরে না — ওগুলো পড়লে সবসময় 0/খালি আসত (BROKEN ছিল)।
const mapTransaction = (data: any): FeeTransaction => ({
  id: data.id,
  amount: Number(data.amount ?? 0),
  feeAmount: Number(data.amount ?? 0),
  balanceDue: data.balance_due || 0,
  collectionStatus: data.collection_status || 'collected',
  status: data.status || 'paid',
  payType: data.payment_method || 'cash',
  feeType: data.type || 'monthly_fee',
  isAdvancePayment: data.is_advance_payment || false,
  isPartialPayment: data.is_partial_payment || false,
  remarks: data.remarks || null,
  createdAt: data.date || data.created_at,
  updatedAt: data.updated_at || null,
  paymentDate: data.date,
  paymentPeriod: data.payment_period || '',
  receiptId: data.receipt_number || '',
  receiptFooter: data.receipt_footer || '',
  referenceNo: data.reference_no || null,
  transferReference: data.transfer_reference || null,
  memberId: data.member_id || '',
  memberName: '',
  memberShare: data.member_share || 0,
  collectorId: data.collector_member_id || data.collector_id || null,
  collectorMemberId: data.collector_member_number || null,
  collectorName: data.collector_name || null,
  enteredById: data.entered_by_id || '',
  enteredByMemberId: data.entered_by_member_id || '',
  enteredByName: data.entered_by_name || '',
  paymentMethod: data.payment_method || 'cash',
  paymentReferenceNo: data.payment_reference || null,
  depositBankName: data.deposit_bank_name || null,
  depositDate: data.deposit_date || null,
  depositorName: data.depositor_name || null,
  depositorId: data.depositor_id || null,
  depositReference: data.deposit_reference || null,
  depositStatus: data.destination_type || 'collector_cash',
  feeMonthFrom: data.fee_month ? String(data.fee_month).slice(0, 7) : '',
  feeMonthTo: data.fee_month ? String(data.fee_month).slice(0, 7) : '',
  feeYearFrom: data.fee_year_from || 0,
  feeYearTo: data.fee_year_to || 0,
  month: data.month || '',
  monthsPaid: 1,
  paidMonths: data.paid_months || [],
  paidYears: data.paid_years || [],
  paidMonthsDetails: data.paid_months_details || [],
  advanceMonths: data.advance_months || [],
});

export const summaryService = {
  // startMonth/startYear আগের API-র জন্য রাখা — বকেয়া এখন cycle হিসাবেই হয়
  async getFeeSummary(_startMonth: string, _startYear: number): Promise<FeeSummary> {
    try {

      // Get active members
      const { data: membersData, error: membersError } = await supabase
        .from('members')
        .select('id')
        .eq('status', 'active');

      if (membersError) throw membersError;
      const activeMembers = (membersData || []).length;

      // Get all transactions (limit 1000)
      const transactions = await this.getAllTransactionsForSummary(1000);

      const completed = transactions.filter(
        (t) => t.status === 'completed' && (!t.feeType || t.feeType === 'monthly_fee' || t.feeType === 'monthly'),
      );
      const totalCollected = completed.reduce((sum, t) => sum + (t.feeAmount || 0), 0);

      const now = new Date();
      const thisMonthTransactions = completed.filter(t => {
        const date = new Date(t.createdAt);
        return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
      });
      const thisMonthCollection = thisMonthTransactions.reduce((sum, t) => sum + (t.feeAmount || 0), 0);

      const lastMonth = new Date(now);
      lastMonth.setMonth(now.getMonth() - 1);
      const lastMonthTransactions = completed.filter(t => {
        const date = new Date(t.createdAt);
        return date.getMonth() === lastMonth.getMonth() && date.getFullYear() === lastMonth.getFullYear();
      });
      const lastMonthCollection = lastMonthTransactions.reduce((sum, t) => sum + (t.feeAmount || 0), 0);

      // বকেয়া: Member Dues-এর একই cycle হিসাব (চলতি cycle-এর শুরু থেকে
      // চলতি মাস পর্যন্ত) — পুরনো 2021-থেকে-গোনা
      // ভুল হিসাব আর নয়।
      const wealthRows = await getAllMembersCycleWealth();
      const totalDue = wealthRows.reduce((sum, w) => sum + w.dueAmount, 0);
      const pendingMembers = wealthRows.filter((w) => w.dueAmount > 0).length;

      const collectionRate = calculateCollectionRate(totalCollected, totalDue);

      return {
        totalCollected,
        totalDue,
        collectionRate,
        thisMonthCollection,
        lastMonthCollection,
        pendingMembers,
        activeMembers,
      };
    } catch (error) {
      console.error('Error getting fee summary:', error);
      return {
        totalCollected: 0,
        totalDue: 0,
        collectionRate: 0,
        thisMonthCollection: 0,
        lastMonthCollection: 0,
        pendingMembers: 0,
        activeMembers: 0,
      };
    }
  },

  /**
   * টাকা কোথায় আছে — চলতি cycle-এর monthly_fee জমা destination অনুযায়ী।
   * পুরনো সংস্করণ fee_amount/collection_status কলাম পড়ত, যেগুলো নতুন
   * entry ভরে না — তাই সবসময় 0 দেখাত (BROKEN ছিল)। এখন আসল কলাম:
   * amount + destination_type, Member Dues-এর cycle হিসাবের সঙ্গে মিলিয়ে
   * (cancelled বাদ, cycle_id মিললে সেই cycle, না হলে fee_month cycle-এর ভিতরে)।
   */
  async getCollectionStatusSummary(): Promise<{
    destinationTotals: Record<string, number>;
    totalCollected: number;
  }> {
    const { cycle, missingTable } = await getActiveCycle();
    if (missingTable || !cycle) {
      throw new Error('কোনো সক্রিয় ফি সাইকেল পাওয়া যায়নি। অ্যাডমিনকে জানান।');
    }
    const { data, error } = await supabase
      .from('contributions')
      .select('amount, destination_type, status, type, cycle_id, fee_month')
      .eq('type', 'monthly_fee')
      .neq('status', 'cancelled');
    if (error) throw error;

    const startKey = cycle.startDate.slice(0, 7);
    const endKey = cycle.endDate.slice(0, 7);
    const destinationTotals: Record<string, number> = {};
    let totalCollected = 0;
    for (const row of data ?? []) {
      const inCycle = row.cycle_id
        ? row.cycle_id === cycle.id
        : !!row.fee_month &&
          String(row.fee_month).slice(0, 7) >= startKey &&
          String(row.fee_month).slice(0, 7) <= endKey;
      if (!inCycle) continue;
      const amount = Number(row.amount ?? 0);
      const key = row.destination_type || 'unknown';
      destinationTotals[key] = (destinationTotals[key] ?? 0) + amount;
      totalCollected += amount;
    }
    return { destinationTotals, totalCollected };
  },

  async getAllTransactionsForSummary(limitCount: number = 1000): Promise<FeeTransaction[]> {
    try {
      const { data, error } = await supabase
        .from('contributions')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limitCount);

      if (error) throw error;
      return (data || []).map(mapTransaction);
    } catch (error) {
      console.error('Error getting transactions for summary:', error);
      return [];
    }
  },

  async getSummaryByCollector(collectorId: string): Promise<{
    totalCollected: number;
    totalDeposited: number;
    totalPending: number;
    transactionCount: number;
  }> {
    try {
      const { data, error } = await supabase
        .from('contributions')
        .select('*')
        .eq('collector_member_id', collectorId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      let totalCollected = 0;
      let totalDeposited = 0;
      let transactionCount = 0;

      (data || []).forEach(doc => {
        const amount = Number(doc.amount ?? 0);
        if (doc.status !== 'completed') return;
        transactionCount++;
        totalCollected += amount;

        if (doc.destination_type === 'somity_bank') {
          totalDeposited += amount;
        }
      });

      return {
        totalCollected,
        totalDeposited,
        totalPending: totalCollected - totalDeposited,
        transactionCount,
      };
    } catch (error) {
      console.error('Error getting collector summary:', error);
      return {
        totalCollected: 0,
        totalDeposited: 0,
        totalPending: 0,
        transactionCount: 0,
      };
    }
  },

  async getSummaryByDateRange(
    startDate: Date,
    endDate: Date
  ): Promise<{
    totalAmount: number;
    transactionCount: number;
    byPaymentMethod: Record<string, { count: number; amount: number }>;
  }> {
    try {
      // local তারিখ (toISOString UTC-তে দিন বদলে দিতে পারে);
      // শুধু সম্পন্ন মাসিক চাঁদা — Overview-র "এই মাসে জমা"।
      // error হলে শূন্য ফেরত না দিয়ে throw: শূন্য আসল হিসাব বলে
      // ভুল বোঝা যেত (আগের আচরণ)।
      const ymd = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const { data, error } = await supabase
        .from('contributions')
        .select('*')
        .eq('type', 'monthly_fee')
        .gte('date', ymd(startDate))
        .lte('date', ymd(endDate))
        .order('date', { ascending: false });

      if (error) throw error;

      let totalAmount = 0;
      let transactionCount = 0;
      const byPaymentMethod: Record<string, { count: number; amount: number }> = {};

      (data || []).forEach(doc => {
        const amount = Number(doc.amount ?? 0);
        const payType = doc.payment_method || 'cash';
        if (doc.status !== 'completed') return;

        transactionCount++;
        totalAmount += amount;

        if (!byPaymentMethod[payType]) {
          byPaymentMethod[payType] = { count: 0, amount: 0 };
        }
        byPaymentMethod[payType].count++;
        byPaymentMethod[payType].amount += amount;
      });

      return {
        totalAmount,
        transactionCount,
        byPaymentMethod,
      };
    } catch (error) {
      console.error('Error getting date range summary:', error);
      throw error;
    }
  },
};

export default summaryService;