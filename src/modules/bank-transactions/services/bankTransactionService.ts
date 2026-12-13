// src/modules/bank-transactions/services/bankTransactionService.ts
// Migrated to Supabase

import { supabase } from '../../../services/supabase/client';
import type {
  BankTransaction,
  CreateBankTransactionRequest,
  TransactionFilters
} from '../../../types/bankTransactions';

const BANK_TRANSACTIONS_TABLE = 'bank_transactions';

export const bankTransactionService = {
  /**
   * Create a new bank transaction
   */
  async createBankTransaction(request: CreateBankTransactionRequest): Promise<string> {
    const transactionId = `BTX-${Date.now()}`;
    const now = new Date().toISOString();
    const paymentDate = request.paymentDate || now;

    const fee = 0;
    const netAmount = request.amount - fee;

    // Determine status and affectsBalance based on holdingType
    const isCompleted = request.holdingType === 'somity_bank';
    const status = isCompleted ? 'completed' : 'pending';
    const affectsBalance = isCompleted;

    const bankTransaction: any = {
      id: transactionId,
      transaction_type: request.transactionType,
      direction: request.direction,
      source_collection: request.sourceCollection,
      source_id: request.sourceId,
      source_receipt_id: request.sourceReceiptId || null,
      amount: request.amount,
      fee: fee,
      net_amount: netAmount,
      payment_method: request.paymentMethod,
      payment_reference: request.paymentReference || null,
      payment_date: paymentDate,
      handler_type: request.handlerType,
      handler_id: request.handlerId,
      handler_name: request.handlerName,
      holding_type: request.holdingType,
      destination_type: request.destinationType,
      status: status,
      affects_balance: affectsBalance,
      created_by: request.handlerId,
      created_by_name: request.handlerName,
      created_at: now,
      is_reconciled: false,
    };

    if (request.depositReference) {
      bankTransaction.deposit_reference = request.depositReference;
    }

    if (request.destinationBankAccountId) {
      bankTransaction.destination_bank_account_id = request.destinationBankAccountId;
    }

    if (request.memberId) {
      bankTransaction.member_id = request.memberId;
    }
    if (request.memberName) {
      bankTransaction.member_name = request.memberName;
    }

    if (request.remarks) {
      bankTransaction.remarks = request.remarks;
    }

    const { error } = await supabase
      .from(BANK_TRANSACTIONS_TABLE)
      .insert(bankTransaction);

    if (error) {
      console.error('❌ Error creating bank transaction in Supabase:', error);
      throw error;
    }

    console.log('✅ Bank transaction created successfully:', transactionId);
    return transactionId;
  },

  async reverseBankTransaction(transactionId: string, userId: string, reason: string): Promise<void> {
    try {
      const { error } = await supabase
        .from(BANK_TRANSACTIONS_TABLE)
        .update({
          status: 'reversed',
          affects_balance: false,
          remarks: `Reversed by ${userId}: ${reason}`,
          updated_at: new Date().toISOString(),
        })
        .eq('id', transactionId);

      if (error) throw error;
      console.log(`✅ Bank transaction ${transactionId} reversed`);
    } catch (error) {
      console.error('❌ Error reversing bank transaction:', error);
      throw error;
    }
  },

  async getAllTransactions(limitCount: number = 100): Promise<BankTransaction[]> {
    try {
      const { data, error } = await supabase
        .from(BANK_TRANSACTIONS_TABLE)
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limitCount);

      if (error) throw error;

      return (data || []).map(doc => ({
        id: doc.id,
        ...doc,
        createdAt: doc.created_at ? new Date(doc.created_at) : new Date(),
        paymentDate: doc.payment_date ? new Date(doc.payment_date) : new Date(),
      })) as unknown as BankTransaction[];
    } catch (error) {
      console.error('❌ Error getting bank transactions:', error);
      return [];
    }
  },

  async getBankTransaction(transactionId: string): Promise<BankTransaction | null> {
    try {
      const { data, error } = await supabase
        .from(BANK_TRANSACTIONS_TABLE)
        .select('*')
        .eq('id', transactionId)
        .maybeSingle();

      if (error) throw error;
      if (!data) return null;

      return {
        id: data.id,
        ...data,
        createdAt: data.created_at ? new Date(data.created_at) : new Date(),
        paymentDate: data.payment_date ? new Date(data.payment_date) : new Date(),
      } as unknown as BankTransaction;
    } catch (error) {
      console.error('❌ Error getting bank transaction:', error);
      return null;
    }
  },

  async markAsDeposited(transactionId: string, depositedBy: string): Promise<void> {
    try {
      const { error } = await supabase
        .from(BANK_TRANSACTIONS_TABLE)
        .update({
          status: 'completed',
          affects_balance: true,
          deposit_date: new Date().toISOString(),
          deposited_by: depositedBy,
          updated_at: new Date().toISOString(),
        })
        .eq('id', transactionId);

      if (error) throw error;
      console.log(`✅ Bank transaction ${transactionId} marked as deposited`);
    } catch (error) {
      console.error('❌ Error marking bank transaction as deposited:', error);
      throw error;
    }
  },

  async markAsReconciled(transactionId: string, reconciledBy: string, bankStatementRef?: string): Promise<void> {
    try {
      const { error } = await supabase
        .from(BANK_TRANSACTIONS_TABLE)
        .update({
          is_reconciled: true,
          reconciled_at: new Date().toISOString(),
          reconciled_by: reconciledBy,
          bank_statement_ref: bankStatementRef || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', transactionId);

      if (error) throw error;
      console.log(`✅ Bank transaction ${transactionId} marked as reconciled`);
    } catch (error) {
      console.error('❌ Error marking bank transaction as reconciled:', error);
      throw error;
    }
  },

  async getTransactionSummary(): Promise<{ totalIn: number; totalOut: number; balance: number }> {
    try {
      const { data, error } = await supabase
        .from(BANK_TRANSACTIONS_TABLE)
        .select('direction, amount, affects_balance')
        .eq('affects_balance', true);

      if (error) throw error;

      let totalIn = 0;
      let totalOut = 0;

      (data || []).forEach(doc => {
        const amount = Number(doc.amount || 0);
        if (doc.direction === 'in') totalIn += amount;
        else totalOut += amount;
      });

      return { totalIn, totalOut, balance: totalIn - totalOut };
    } catch (error) {
      console.error('❌ Error getting transaction summary:', error);
      return { totalIn: 0, totalOut: 0, balance: 0 };
    }
  },

  async getCashInHand(): Promise<number> {
    try {
      const { data, error } = await supabase
        .from(BANK_TRANSACTIONS_TABLE)
        .select('amount, direction')
        .eq('holding_type', 'collector')
        .eq('status', 'completed');

      if (error) throw error;

      let cashIn = 0;
      let cashOut = 0;

      (data || []).forEach(doc => {
        const amount = Number(doc.amount || 0);
        if (doc.direction === 'in') cashIn += amount;
        else cashOut += amount;
      });

      return cashIn - cashOut;
    } catch (error) {
      console.error('❌ Error getting cash in hand:', error);
      return 0;
    }
  },
};

export default bankTransactionService;