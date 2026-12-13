// src/modules/treasury/services/cash.service.ts

import { supabase } from '../../../services/supabase/client';
import { bankService } from './bank.service';
import { financeService } from './financeService';

export const cashService = {
  // ✅ GUARD: empty cashierId হলে null return
  async getCashBalance(cashierId: string): Promise<any | null> {
    try {
      if (!cashierId) {
        console.warn('⚠️ getCashBalance called with empty cashierId');
        return null;
      }

      const { data, error } = await supabase
        .from('cash_balances') // Assuming table name based on context
        .select('*')
        .eq('cashier_id', cashierId)
        .single();

      if (data) {
        return {
          id: data.id,
          cashierId: data.cashier_id,
          cashierName: data.cashier_name || '',
          cashierMemberId: data.cashier_member_id || cashierId,
          openingBalance: Number(data.opening_balance) || 0,
          currentBalance: Number(data.current_balance) || 0,
          totalCollection: Number(data.total_collection) || 0,
          totalDeposit: Number(data.total_deposit) || 0,
          totalDisbursement: Number(data.total_disbursement) || 0,
          lastTransactionDate: data.last_transaction_date ? new Date(data.last_transaction_date) : new Date(),
          status: data.status || 'open',
          shiftStartTime: data.shift_start_time ? new Date(data.shift_start_time) : new Date(),
          createdAt: data.created_at ? new Date(data.created_at) : new Date(),
          updatedAt: data.updated_at ? new Date(data.updated_at) : new Date()
        };
      }

      // Initialize if not exists
      const initialData = {
        cashier_id: cashierId,
        cashier_name: '',
        cashier_member_id: cashierId,
        opening_balance: 0,
        current_balance: 0,
        total_collection: 0,
        total_deposit: 0,
        total_disbursement: 0,
        last_transaction_date: new Date().toISOString(),
        status: 'open',
        shift_start_time: new Date().toISOString(),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      const { data: inserted, error: insertError } = await supabase
        .from('cash_balances')
        .insert(initialData)
        .select()
        .single();

      if (insertError) throw insertError;

      return { id: inserted.id, ...initialData };
    } catch (error) {
      console.error('Error getting cash balance:', error);
      return null;
    }
  },

  async depositToBank(data: {
    amount: number;
    bankId: string;
    cashierId: string;
    cashierName: string;
    note?: string;
    createdBy: string;
    createdByName: string;
  }): Promise<void> {
    try {
      if (!data.cashierId) throw new Error('cashierId required');
      if (!data.bankId) throw new Error('bankId required');
      if (!data.amount || data.amount <= 0) throw new Error('Invalid amount');

      // Get current balance
      const { data: balanceData, error: fetchError } = await supabase
        .from('cash_balances')
        .select('current_balance, total_deposit')
        .eq('cashier_id', data.cashierId)
        .single();

      if (fetchError) throw fetchError;

      const currentBalance = Number(balanceData.current_balance) || 0;
      const totalDeposit = Number(balanceData.total_deposit) || 0;

      // Update cashier balance (subtract)
      const { error: updateError } = await supabase
        .from('cash_balances')
        .update({
          current_balance: currentBalance - data.amount,
          total_deposit: totalDeposit + data.amount,
          last_transaction_date: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq('cashier_id', data.cashierId);

      if (updateError) throw updateError;

      // Update bank balance (add)
      await bankService.updateBalance(data.bankId, data.amount, 'add');

      // Create transaction record
      await financeService.transferFunds({
        amount: data.amount,
        fromType: 'cashier',
        fromId: data.cashierId,
        toType: 'bank',
        toId: data.bankId,
        paymentMethod: 'bank',
        referenceNo: `DEPOSIT-${Date.now()}`,
        note: data.note,
        createdBy: data.createdBy,
        createdByName: data.createdByName
      });
    } catch (error) {
      console.error('Error depositing to bank:', error);
      throw error;
    }
  }
};

export default cashService;