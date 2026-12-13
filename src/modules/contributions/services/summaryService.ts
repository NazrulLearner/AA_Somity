// src/modules/contributions/services/summaryService.ts
// ✅ REAL (Supabase). Table: `contributions` — id = contributionId
// ✅ Table: `members` — member_id = memberId
// ✅ Table: `somity_settings` — financial.fiscalYearStart
// ⚠️ RLS: Supabase policies for contributions and members

import { supabase } from '../../../services/supabase/client';
import { parseFiscalYearStart, calculateCollectionRate } from '../../../utils/calculations/contributionCalculator';
import { memberDueService } from './memberDueService';
import type { FeeSummary, FeeTransaction } from '../../../types';

/** Supabase undefined সহ্য করে না */
const clean = <T,>(o: T): T => JSON.parse(JSON.stringify(o));

const mapTransaction = (data: any): FeeTransaction => ({
  id: data.id,
  amount: data.amount || 0,
  feeAmount: data.fee_amount || 0,
  balanceDue: data.balance_due || 0,
  collectionStatus: data.collection_status || 'collected',
  status: data.status || 'paid',
  payType: data.pay_type || 'cash',
  feeType: data.fee_type || 'monthly',
  isAdvancePayment: data.is_advance_payment || false,
  isPartialPayment: data.is_partial_payment || false,
  remarks: data.remarks || null,
  createdAt: data.created_at,
  updatedAt: data.updated_at || null,
  paymentDate: data.payment_date,
  paymentPeriod: data.payment_period || '',
  receiptId: data.receipt_id || '',
  receiptFooter: data.receipt_footer || '',
  referenceNo: data.reference_no || null,
  transferReference: data.transfer_reference || null,
  memberId: data.member_id || '',
  memberName: data.member_name || '',
  memberShare: data.member_share || 0,
  collectorId: data.collector_id || null,
  collectorMemberId: data.collector_member_id || null,
  collectorName: data.collector_name || null,
  enteredById: data.entered_by_id || '',
  enteredByMemberId: data.entered_by_member_id || '',
  enteredByName: data.entered_by_name || '',
  paymentMethod: data.payment_method || data.pay_type || 'cash',
  paymentReferenceNo: data.payment_reference_no || null,
  depositBankName: data.deposit_bank_name || null,
  depositDate: data.deposit_date || null,
  depositorName: data.depositor_name || null,
  depositorId: data.depositor_id || null,
  depositReference: data.deposit_reference || null,
  depositStatus: data.deposit_status || 'pending',
  feeMonthFrom: data.fee_month_from || '',
  feeMonthTo: data.fee_month_to || '',
  feeYearFrom: data.fee_year_from || 0,
  feeYearTo: data.fee_year_to || 0,
  month: data.month || '',
  monthsPaid: data.months_paid || 0,
  paidMonths: data.paid_months || [],
  paidYears: data.paid_years || [],
  paidMonthsDetails: data.paid_months_details || [],
  advanceMonths: data.advance_months || [],
});

const somityStart = async (): Promise<{ startMonth: string; startYear: number }> => {
  try {
    const { data } = await supabase.from('somity_settings').select('financial').single();
    const fiscalYearStart = data?.financial?.fiscalYearStart || 'July-2021';
    return parseFiscalYearStart(fiscalYearStart);
  } catch {
    return parseFiscalYearStart('July-2021');
  }
};

export const summaryService = {
  async getFeeSummary(startMonth: string, startYear: number): Promise<FeeSummary> {
    try {
      const { startMonth: sMonth, startYear: sYear } = parseFiscalYearStart(`${startMonth}-${startYear}`);

      // Get active members
      const { data: membersData, error: membersError } = await supabase
        .from('members')
        .select('id')
        .eq('status', 'active');

      if (membersError) throw membersError;
      const activeMembers = (membersData || []).length;

      // Get all transactions (limit 1000)
      const transactions = await this.getAllTransactionsForSummary(1000);

      const totalCollected = transactions.reduce((sum, t) => sum + (t.feeAmount || 0), 0);

      const now = new Date();
      const thisMonthTransactions = transactions.filter(t => {
        const date = new Date(t.createdAt);
        return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
      });
      const thisMonthCollection = thisMonthTransactions.reduce((sum, t) => sum + (t.feeAmount || 0), 0);

      const lastMonth = new Date(now);
      lastMonth.setMonth(now.getMonth() - 1);
      const lastMonthTransactions = transactions.filter(t => {
        const date = new Date(t.createdAt);
        return date.getMonth() === lastMonth.getMonth() && date.getFullYear() === lastMonth.getFullYear();
      });
      const lastMonthCollection = lastMonthTransactions.reduce((sum, t) => sum + (t.feeAmount || 0), 0);

      let totalDue = 0;
      let pendingMembers = 0;

      for (const member of (membersData as { id: string }[]) || []) {
        const status = await memberDueService.getMemberFeeStatus(member.id, sMonth, sYear);
        if (status.totalDue > 0) {
          totalDue += status.totalDue;
          pendingMembers++;
        }
      }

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

  async getCollectionStatusSummary(): Promise<{
    collectedAmount: number;
    depositedAmount: number;
    transferredAmount: number;
    pendingTransactions: FeeTransaction[];
  }> {
    try {
      const transactions = await this.getAllTransactionsForSummary(1000);

      const collectedAmount = transactions
        .filter(t => t.collectionStatus === 'collected')
        .reduce((sum, t) => sum + (t.feeAmount || 0), 0);

      const depositedAmount = transactions
        .filter(t => t.collectionStatus === 'deposited')
        .reduce((sum, t) => sum + (t.feeAmount || 0), 0);

      const transferredAmount = transactions
        .filter(t => t.collectionStatus === 'transferred')
        .reduce((sum, t) => sum + (t.feeAmount || 0), 0);

      const pendingTransactions = transactions.filter(t => t.collectionStatus === 'collected');

      return {
        collectedAmount,
        depositedAmount,
        transferredAmount,
        pendingTransactions,
      };
    } catch (error) {
      console.error('Error getting collection status summary:', error);
      return {
        collectedAmount: 0,
        depositedAmount: 0,
        transferredAmount: 0,
        pendingTransactions: [],
      };
    }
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
        .eq('collector_id', collectorId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      let totalCollected = 0;
      let totalDeposited = 0;
      let transactionCount = 0;

      (data || []).forEach(doc => {
        const amount = doc.fee_amount || 0;
        transactionCount++;
        totalCollected += amount;

        if (doc.collection_status === 'deposited') {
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
      const startISO = startDate.toISOString();
      const endISO = endDate.toISOString();

      const { data, error } = await supabase
        .from('contributions')
        .select('*')
        .gte('created_at', startISO)
        .lte('created_at', endISO)
        .order('created_at', { ascending: false });

      if (error) throw error;

      let totalAmount = 0;
      let transactionCount = 0;
      const byPaymentMethod: Record<string, { count: number; amount: number }> = {};

      (data || []).forEach(doc => {
        const amount = doc.fee_amount || 0;
        const payType = doc.pay_type || 'cash';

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
      return {
        totalAmount: 0,
        transactionCount: 0,
        byPaymentMethod: {},
      };
    }
  },
};

export default summaryService;