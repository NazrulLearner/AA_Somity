// src/modules/contributions/services/contributionService.ts
// Migrated to Supabase with atomic transaction support

import { supabase } from '../../../services/supabase/client';
import type {
  FeeTransaction,
  FeePaymentRequest,
} from '../../../types';
import {
  sortMonths,
  generateReceiptId,
} from '../../../utils/calculations/contributionCalculator';
import { bankTransactionService } from '../../bank-transactions';
import type { CreateBankTransactionRequest } from '../../../types/bankTransactions';

export { memberDueService } from './memberDueService';
import { getContributionHistory, type ContributionHistoryRow } from './contributionEntryService';

// Real contributions rows (snake_case, one row per fee month) mapped to the
// legacy FeeTransaction shape Overview/Reports/Receipt still consume.
// Previously raw rows were spread as-is, so memberName/receiptId/payType
// were undefined and pages crashed on .toLowerCase().
const mapHistoryRowToFeeTransaction = (r: ContributionHistoryRow): FeeTransaction => {
  const [year, month] = (r.feeMonth ?? '').split('-').map(Number);
  return {
    id: r.id,
    amount: r.amount,
    feeAmount: r.amount,
    balanceDue: 0,
    collectionStatus: 'collected',
    status: r.status === 'completed' ? 'paid' : r.status,
    payType: r.paymentMethod ?? 'cash',
    feeType: 'monthly',
    isAdvancePayment: false,
    isPartialPayment: false,
    remarks: r.notes,
    createdAt: r.createdAt ? new Date(r.createdAt) : new Date(),
    updatedAt: null,
    paymentDate: r.date ? new Date(r.date) : undefined,
    paymentPeriod: r.feeMonth ?? '',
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
    feeMonthFrom: r.feeMonth ?? '',
    feeMonthTo: r.feeMonth ?? '',
    feeYearFrom: year || 0,
    feeYearTo: year || 0,
    month: month || '',
    monthsPaid: 1,
    paidMonths: month ? [month] : [],
    paidYears: year ? [year] : [],
    paidMonthsDetails: month && year ? [{ month, year }] : [],
    advanceMonths: [],
  } as unknown as FeeTransaction;
};
export { summaryService } from './summaryService';

const CONTRIBUTIONS_TABLE = 'contributions';
const FEE_MONTH_LOCKS_TABLE = 'fee_month_locks';
const MEMBERS_TABLE = 'members';

export const feesService = {
  async addFeePayment(
    request: FeePaymentRequest & {
      receiptId?: string;
      receiptFooter?: string;
      receiptPrefix?: string;
      enteredById?: string;
      enteredByName?: string;
      enteredByMemberId?: string;
      collectionStatus?: string;
      bankAccountId?: string;
      bankAccountName?: string;
      bankName?: string;
      bankReference?: string;
      collectorId?: string;
      collectorName?: string;
      collectorMemberId?: string;
      depositDate?: string;
      depositorName?: string;
      depositorId?: string;
      paymentDate?: string;
    }
  ): Promise<{ receiptId: string; transactionId: string; bankTransactionId?: string }> {
    try {
      const receiptPrefix = request.receiptPrefix || 'RCPT-';
      const finalReceiptId = request.receiptId || generateReceiptId(receiptPrefix);
      const now = new Date().toISOString();
      const createdAt = now;
      const paymentDate = request.paymentDate ? new Date(request.paymentDate).toISOString() : createdAt;
      const depositDate = request.depositDate ? new Date(request.depositDate).toISOString() : null;

      const sortedMonths = sortMonths(request.months) as typeof request.months;

      const { data: existingPayments, error: existingError } = await supabase
        .from(CONTRIBUTIONS_TABLE)
        .select('paid_months_details')
        .eq('member_id', request.memberId)
        .eq('status', 'paid');

      if (existingError) throw existingError;

      const existingPaidMonths: { month: string; year: number }[] = [];
      existingPayments?.forEach(doc => {
        if (doc.paid_months_details && Array.isArray(doc.paid_months_details)) {
          existingPaidMonths.push(...doc.paid_months_details);
        }
      });

      const existingSet = new Set(
        existingPaidMonths.map(m => `${m.month}-${m.year}`)
      );
      const duplicates = sortedMonths.filter(m =>
        existingSet.has(`${m.month}-${m.year}`)
      );

      if (duplicates.length > 0) {
        const monthsList = duplicates
          .map(m => `${m.month} ${m.year}`)
          .join(', ');
        throw new Error(`এই মাসগুলো ইতিমধ্যে জমা আছে: ${monthsList}`);
      }

      const firstMonth = sortedMonths[0];
      const lastMonth = sortedMonths[sortedMonths.length - 1];
      const transactionId = crypto.randomUUID();

      const paymentPeriod = sortedMonths.length === 1
        ? `${firstMonth.month} ${firstMonth.year}`
        : `${firstMonth.month} ${firstMonth.year} - ${lastMonth.month} ${lastMonth.year}`;

      const transactionData = {
        id: transactionId,
        amount: request.totalAmount,
        fee_amount: request.totalAmount,
        balance_due: 0,
        collection_status: request.collectionStatus || 'collected',
        status: 'paid',
        pay_type: request.paymentType,
        fee_type: sortedMonths.length > 1 ? 'multiple' : 'monthly',
        is_advance_payment: false,
        is_partial_payment: false,
        remarks: request.remarks || null,
        created_at: createdAt,
        updated_at: null,
        payment_date: paymentDate,
        payment_period: paymentPeriod,
        receipt_id: finalReceiptId,
        receipt_footer: request.receiptFooter || '',
        reference_no: request.referenceNo || null,
        transfer_reference: null,
        member_id: request.memberId,
        member_name: request.memberName,
        member_share: request.memberShare || 0,
        collector_id: request.collectorId || null,
        collector_member_id: request.collectorMemberId || null,
        collector_name: request.collectorName || null,
        entered_by_id: request.enteredById || 'system',
        entered_by_member_id: request.enteredByMemberId || 'SYS',
        entered_by_name: request.enteredByName || 'System',
        payment_method: request.paymentType,
        payment_reference_no: request.referenceNo || null,
        deposit_bank_name: request.bankName || null,
        deposit_bank_account_id: request.bankAccountId || null,
        deposit_bank_account_name: request.bankAccountName || null,
        deposit_date: depositDate,
        depositor_name: request.depositorName || null,
        depositor_id: request.depositorId || null,
        deposit_reference: request.bankReference || null,
        deposit_status: request.collectionStatus === 'deposited' ? 'deposited' : 'pending',
        fee_month_from: firstMonth.month,
        fee_month_to: lastMonth.month,
        fee_year_from: firstMonth.year,
        fee_year_to: lastMonth.year,
        month: `${firstMonth.month} ${firstMonth.year}`,
        months_paid: sortedMonths.length,
        paid_months: sortedMonths.map(m => m.month),
        paid_years: [...new Set(sortedMonths.map(m => m.year))],
        paid_months_details: sortedMonths,
        advance_months: [],
        linked_bank_transaction_id: null,
      };

      for (const m of sortedMonths) {
        const { data: lock } = await supabase
          .from(FEE_MONTH_LOCKS_TABLE)
          .select('id')
          .eq('id', `${request.memberId}_${m.year}_${m.month}`)
          .maybeSingle();

        if (lock) {
          throw new Error(`এই মাসটি ইতিমধ্যে জমা আছে: ${m.month} ${m.year}`);
        }
      }

      const locks = sortedMonths.map(m => ({
        id: `${request.memberId}_${m.year}_${m.month}`,
        member_id: request.memberId,
        year: m.year,
        month: m.month,
        contribution_id: transactionId,
      }));

      const { error: locksError } = await supabase
        .from(FEE_MONTH_LOCKS_TABLE)
        .insert(locks);

      if (locksError) throw locksError;

      const { error: contribError } = await supabase
        .from(CONTRIBUTIONS_TABLE)
        .insert(transactionData);

      if (contribError) {
        await supabase
          .from(FEE_MONTH_LOCKS_TABLE)
          .delete()
          .in('id', locks.map(l => l.id));
        throw contribError;
      }

      const { data: member, error: memberFetchError } = await supabase
        .from(MEMBERS_TABLE)
        .select('id')
        .eq('id', request.memberId)
        .single();

      if (memberFetchError) {
        await supabase.from(FEE_MONTH_LOCKS_TABLE).delete().in('id', locks.map(l => l.id));
        await supabase.from(CONTRIBUTIONS_TABLE).delete().eq('id', transactionId);
        throw memberFetchError;
      }

      const { data: currentMember, error: finError } = await supabase
        .from(MEMBERS_TABLE)
        .select('financials')
        .eq('id', request.memberId)
        .single();

      if (finError && finError.code !== 'PGRST116') throw finError;

      const currentFinancials = (currentMember?.financials as Record<string, any>) || {};
      const newTotalFeesPaid = (currentFinancials.total_fees_paid || 0) + request.totalAmount;

      const { error: memberUpdateError } = await supabase
        .from(MEMBERS_TABLE)
        .update({
          financials: {
            ...currentFinancials,
            total_fees_paid: newTotalFeesPaid,
            last_fee_paid_month: lastMonth.month,
            last_fee_paid_year: lastMonth.year,
            last_fee_receipt_id: finalReceiptId,
          },
          updated_at: now,
        })
        .eq('id', request.memberId);

      if (memberUpdateError) {
        await supabase.from(FEE_MONTH_LOCKS_TABLE).delete().in('id', locks.map(l => l.id));
        await supabase.from(CONTRIBUTIONS_TABLE).delete().eq('id', transactionId);
        throw memberUpdateError;
      }

      let bankTransactionId: string | undefined;

      const holdingType = (request.collectionStatus === 'deposited' && request.bankAccountId)
        ? 'somity_bank'
        : 'collector';

      let destinationType: 'somity_bank' | 'collector_cash' | 'collector_bank' | 'mobile_wallet' | 'member_account' | 'expense_payment' = 'collector_cash';
      let handlerType: 'collector' | 'cashier' | 'member' | 'admin' = 'cashier';
      let handlerId = request.enteredById || 'system';
      let handlerName = request.enteredByName || 'System';
      let destinationBankAccountId: string | undefined = undefined;

      if (request.collectorId && request.collectorName) {
        handlerType = 'collector';
        handlerId = request.collectorId;
        handlerName = request.collectorName;
      }

      if (request.collectionStatus === 'deposited' && request.bankAccountId) {
        destinationType = 'somity_bank';
        destinationBankAccountId = request.bankAccountId;
      } else if (request.paymentType === 'cash') {
        destinationType = 'collector_cash';
      } else if (['bikash', 'nogod', 'rocket'].includes(request.paymentType)) {
        destinationType = 'mobile_wallet';
      } else if (request.paymentType === 'bank' && request.collectionStatus === 'collected') {
        destinationType = 'collector_bank';
        destinationBankAccountId = request.bankAccountId;
      }

      const paymentReference = request.referenceNo || undefined;
      const depositReference = request.bankReference || (request.collectionStatus === 'deposited' ? request.referenceNo : undefined);

      const createBankTxRequest: CreateBankTransactionRequest = {
        transactionType: 'contribution',
        sourceCollection: 'contributions',
        sourceId: transactionId,
        sourceReceiptId: finalReceiptId,
        amount: request.totalAmount,
        direction: 'in',
        paymentMethod: request.paymentType as any,
        paymentReference: paymentReference,
        depositReference: depositReference,
        paymentDate: new Date(paymentDate),
        handlerId: handlerId,
        handlerName: handlerName,
        handlerType: handlerType,
        holdingType: holdingType as any,
        destinationType: destinationType as any,
        memberId: request.memberId,
        memberName: request.memberName,
        remarks: request.remarks,
      };

      if (destinationBankAccountId) {
        createBankTxRequest.destinationBankAccountId = destinationBankAccountId;
      }

      try {
        bankTransactionId = await bankTransactionService.createBankTransaction(createBankTxRequest);
        await supabase
          .from(CONTRIBUTIONS_TABLE)
          .update({ linked_bank_transaction_id: bankTransactionId })
          .eq('id', transactionId);
      } catch (e) {
        console.error('Bank transaction failed:', e);
        await supabase
          .from(CONTRIBUTIONS_TABLE)
          .update({ bank_sync_failed: true })
          .eq('id', transactionId);
      }

      console.log(`✅ Fee payment recorded: ${finalReceiptId} for ${request.memberName}`);
      console.log(`✅ Bank transaction recorded: ${bankTransactionId} (holdingType: ${holdingType})`);

      return {
        receiptId: finalReceiptId,
        transactionId,
        bankTransactionId
      };
    } catch (error) {
      console.error('Error adding fee payment:', error);
      throw error;
    }
  },

  async getAllTransactions(limitCount: number = 100): Promise<FeeTransaction[]> {
    try {
      const { rows } = await getContributionHistory(limitCount);
      return rows.map(mapHistoryRowToFeeTransaction);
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
      return found ? mapHistoryRowToFeeTransaction(found) : null;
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

      console.log(`✅ Transaction ${transactionId} deleted`);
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
      console.log(`✅ Transaction ${transactionId} updated`);
    } catch (error) {
      console.error('Error updating transaction:', error);
      throw error;
    }
  },
};

export const feeTransactionService = {
  getAllTransactions: feesService.getAllTransactions,
  getTransactionByReceiptId: feesService.getTransactionByReceiptId,
  addTransaction: feesService.addFeePayment,
};

export const contributionService = feesService;

export default feesService;