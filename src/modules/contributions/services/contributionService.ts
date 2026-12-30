// src/modules/contributions/services/contributionService.ts
// Migrated to Supabase with atomic transaction support

import { supabase } from '../../../services/supabase/client';
import type { FeeTransaction } from '../../../types';
import { bankTransactionService } from '../../bank-transactions';

import { getContributionHistory, type ContributionHistoryRow } from './contributionEntryService';

// Real contributions rows (snake_case, one row per fee month) mapped to the
// legacy FeeTransaction shape Overview/Reports/Receipt still consume.
// Previously raw rows were spread as-is, so memberName/receiptId/payType
// were undefined and pages crashed on .toLowerCase().
const BN_MONTH_NAMES = ['জানুয়ারি','ফেব্রুয়ারি','ফেব্রুয়ারি','মার্চ','এপ্রিল','মে','জুন','জুলাই','আগস্ট','সেপ্টেম্বর','অক্টোবর','নভেম্বর','ডিসেম্বর'];
const monthBn = (ym: string): string => {
  const [y, m] = ym.split('-').map(Number);
  return m >= 1 && m <= 12 ? `${BN_MONTH_NAMES[m - 1]} ${y}` : ym;
};

// এক entry (batch) = এক FeeTransaction: 3 মাসের জমা screen-এ একটাই
// record দেখাবে (Oct–Dec · 3 মাস · মোট টাকা), আলাদা আলাদা নয়।
// batch_id না থাকলে (legacy) প্রতিটা row আলাদা entry।
const mapGroupToFeeTransaction = (rows: ContributionHistoryRow[]): FeeTransaction => {
  const sorted = [...rows].sort((a, b) => (a.feeMonth ?? '').localeCompare(b.feeMonth ?? ''));
  const r = sorted[0];
  const months = sorted.map((x) => x.feeMonth).filter(Boolean) as string[];
  const total = sorted.reduce((sum, x) => sum + x.amount, 0);
  const period = months.length > 1
    ? `${monthBn(months[0])} – ${monthBn(months[months.length - 1])} · ${months.length} মাস`
    : months.length === 1 ? monthBn(months[0]) : '';
  const [fromYear, fromMonth] = (months[0] ?? '').split('-').map(Number);
  const [toYear, toMonth] = (months[months.length - 1] ?? '').split('-').map(Number);
  return {
    id: r.batchId ?? r.id,
    amount: total,
    feeAmount: total,
    balanceDue: 0,
    collectionStatus: 'collected',
    status: r.status === 'completed' ? 'paid' : r.status,
    payType: r.paymentMethod ?? 'cash',
    feeType: months.length > 1 ? 'multiple' : 'monthly',
    isAdvancePayment: false,
    isPartialPayment: false,
    remarks: r.notes,
    createdAt: r.createdAt ? new Date(r.createdAt) : new Date(),
    updatedAt: null,
    paymentDate: r.date ? new Date(r.date) : undefined,
    paymentPeriod: period,
    receiptId: r.receiptNumber ?? r.id,
    receiptFooter: '',
    referenceNo: r.paymentReference,
    transferReference: r.paymentReference,
    memberId: r.memberNumber || r.memberId,
    memberName: r.memberName,
    memberShare: 0,
    collectorId: null,
    collectorMemberId: r.collectorMemberNumber,
    collectorName: r.collectorName,
    enteredById: r.enteredById ?? '',
    enteredByMemberId: '',
    enteredByName: '',
    paymentMethod: r.paymentMethod ?? 'cash',
    paymentReferenceNo: r.paymentReference,
    depositBankName: r.destinationBankLabel,
    depositDate: null,
    depositorName: r.collectorName,
    depositorId: r.collectorMemberNumber,
    depositReference: r.paymentReference,
    depositStatus: r.destinationType ?? 'collector_cash',
    feeMonthFrom: months[0] ?? '',
    feeMonthTo: months[months.length - 1] ?? '',
    feeYearFrom: fromYear || 0,
    feeYearTo: toYear || 0,
    month: fromMonth || '',
    monthsPaid: months.length || 1,
    paidMonths: months.map((m) => Number(m.split('-')[1])).filter(Boolean),
    paidYears: [...new Set(months.map((m) => Number(m.split('-')[0])).filter(Boolean))],
    paidMonthsDetails: months.map((m) => {
      const [year, month] = m.split('-').map(Number);
      return { month, year };
    }),
    advanceMonths: [],
  } as unknown as FeeTransaction;
};

const groupHistoryRows = (rows: ContributionHistoryRow[]): FeeTransaction[] => {
  const groups = new Map<string, ContributionHistoryRow[]>();
  const order: string[] = [];
  rows.forEach((r) => {
    const key = r.batchId ?? r.id;
    if (!groups.has(key)) { groups.set(key, []); order.push(key); }
    groups.get(key)!.push(r);
  });
  return order.map((key) => mapGroupToFeeTransaction(groups.get(key)!));
};
export { summaryService } from './summaryService';

const CONTRIBUTIONS_TABLE = 'contributions';
const FEE_MONTH_LOCKS_TABLE = 'fee_month_locks';
const MEMBERS_TABLE = 'members';

export const feesService = {
  async getAllTransactions(limitCount: number = 100): Promise<FeeTransaction[]> {
    try {
      // batch group করলে entry সংখ্যা row-এর চেয়ে কমে; ছোট limit-এ
      // (Overview recent) বেশি row এনে group করে limit পর্যন্ত কাটা হয়
      const fetchCount = limitCount <= 20 ? limitCount * 6 : limitCount;
      const { rows } = await getContributionHistory(fetchCount);
      return groupHistoryRows(rows).slice(0, limitCount);
    } catch (error) {
      console.error('Error getting transactions:', error);
      return [];
    }
  },

  async getTransactionByReceiptId(receiptId: string): Promise<FeeTransaction | null> {
    try {
      const { rows } = await getContributionHistory(500);
      const found = rows.find(
        (r) => r.receiptNumber === receiptId || r.id === receiptId || r.batchId === receiptId,
      );
      if (!found) return null;
      const group = found.batchId ? rows.filter((r) => r.batchId === found.batchId) : [found];
      return mapGroupToFeeTransaction(group);
    } catch (error) {
      console.error('Error getting transaction by receipt ID:', error);
      return null;
    }
  },

  async deleteTransaction(transactionId: string, memberId: string, amount: number): Promise<void> {
    try {
      const { data: transaction, error: fetchError } = await supabase
        .from(CONTRIBUTIONS_TABLE)
        .select('linked_bank_transaction_id, paid_months_details')
        .eq('id', transactionId)
        .maybeSingle();

      if (fetchError) throw fetchError;
      if (!transaction) throw new Error('Transaction not found.');

      if (transaction.linked_bank_transaction_id) {
        await bankTransactionService.reverseBankTransaction(
          transaction.linked_bank_transaction_id,
          'system',
          'Contribution deleted'
        );
        await supabase
          .from(CONTRIBUTIONS_TABLE)
          .update({ linked_bank_transaction_id: null })
          .eq('id', transactionId);
      }

      const { error: deleteError } = await supabase
        .from(CONTRIBUTIONS_TABLE)
        .delete()
        .eq('id', transactionId);

      if (deleteError) throw deleteError;

      const locksToDelete = (transaction.paid_months_details || []).map((m: { month: string; year: number }) =>
        `${memberId}_${m.year}_${m.month}`
      );

      if (locksToDelete.length > 0) {
        const { error: locksError } = await supabase
          .from(FEE_MONTH_LOCKS_TABLE)
          .delete()
          .in('id', locksToDelete);

        if (locksError) console.error('Error deleting locks:', locksError);
      }

      const { data: currentMember, error: finError } = await supabase
        .from(MEMBERS_TABLE)
        .select('financials')
        .eq('id', memberId)
        .single();

      if (finError && finError.code !== 'PGRST116') throw finError;

      const currentFinancials = (currentMember?.financials as Record<string, any>) || {};
      const newTotalFeesPaid = Math.max(0, (currentFinancials.total_fees_paid || 0) - amount);

      const { error: memberUpdateError } = await supabase
        .from(MEMBERS_TABLE)
        .update({
          financials: {
            ...currentFinancials,
            total_fees_paid: newTotalFeesPaid,
          },
          updated_at: new Date().toISOString(),
        })
        .eq('id', memberId);

      if (memberUpdateError) throw memberUpdateError;

    } catch (error) {
      console.error('Error deleting transaction:', error);
      throw error;
    }
  },

  async updateTransaction(
    transactionId: string,
    updates: {
      remarks?: string;
      referenceNo?: string;
      collectionStatus?: string;
      depositBankName?: string;
      depositReference?: string;
      depositorName?: string;
    }
  ): Promise<void> {
    try {
      const dbUpdates: Record<string, any> = {
        updated_at: new Date().toISOString(),
      };

      if (updates.remarks !== undefined) dbUpdates.remarks = updates.remarks;
      if (updates.referenceNo !== undefined) dbUpdates.reference_no = updates.referenceNo;
      if (updates.collectionStatus !== undefined) dbUpdates.collection_status = updates.collectionStatus;
      if (updates.depositBankName !== undefined) dbUpdates.deposit_bank_name = updates.depositBankName;
      if (updates.depositReference !== undefined) dbUpdates.deposit_reference = updates.depositReference;
      if (updates.depositorName !== undefined) dbUpdates.depositor_name = updates.depositorName;

      const { error } = await supabase
        .from(CONTRIBUTIONS_TABLE)
        .update(dbUpdates)
        .eq('id', transactionId);

      if (error) throw error;
    } catch (error) {
      console.error('Error updating transaction:', error);
      throw error;
    }
  },
};

export const feeTransactionService = {
  getAllTransactions: feesService.getAllTransactions,
  getTransactionByReceiptId: feesService.getTransactionByReceiptId,
};

export const contributionService = feesService;

export default feesService;