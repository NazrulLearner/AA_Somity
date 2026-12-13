// src/modules/treasury/services/bank.service.ts

import { supabase } from '../../../services/supabase/client';
import { generateId } from '../../../utils/generators/systemCounter';
import type { BankAccount, CreateBankAccountDto, UpdateBankAccountDto } from '../types';

// ✅ Canonical balance field = `balance` (Settings hook-এর schema-র সাথে converged).
// Legacy docs-এ `currentBalance`/`openingBalance` থাকতে পারে — fallback chain দিয়ে normalize।
export const readBankBalance = (data: any): number =>
  typeof data?.balance === 'number'
    ? data.balance
    : typeof data?.current_balance === 'number'
      ? data.current_balance
      : Number(data?.opening_balance) || 0;

// Convert Supabase snake_case row to BankAccount camelCase interface
const mapRowToBankAccount = (row: any): BankAccount => {
  const openingBalance = Number(row?.opening_balance) || 0;
  const balance = readBankBalance(row);

  return {
    id: row.id,
    accountId: row.account_id || row.id,
    accountName: row.name || '',
    accountNumber: row.account_number || '',
    bankName: row.bank_name || '',
    branchName: row.branch_name || '',
    accountType: row.type || 'savings',
    openingBalance,
    balance,
    currentBalance: balance,
    isActive: row.is_active ?? true,
    notes: row.notes || '',
    createdAt: row.created_at ? new Date(row.created_at) : new Date(),
    updatedAt: row.updated_at ? new Date(row.updated_at) : new Date(),
    createdBy: row.created_by || '',
    createdByName: row.created_by_name || ''
  } as BankAccount;
};

export const bankService = {
  async createAccount(data: CreateBankAccountDto): Promise<string> {
    try {
      // ✅ Convergence: Settings hook-এর ঠিক একই doc shape (generateId → SOMITY_BANK_xxx,
      // ownerType/ownerId সহ) — Settings-এ create করলে বা Treasury-তে করলেই same।
      const accountId = await generateId('bank_accounts_somity');
      const now = new Date().toISOString();

      const openingBalance = Number(data.openingBalance) || 0;

      const accountData = {
        id: accountId,
        account_id: accountId,
        name: data.accountName || '',
        account_number: data.accountNumber || '',
        bank_name: data.bankName || '',
        branch_name: data.branchName || '',
        type: data.accountType || 'savings',
        opening_balance: openingBalance,
        current_balance: openingBalance,
        owner_type: 'somity',
        owner_id: 'somity_main',
        is_active: true,
        notes: data.notes || '',
        created_at: now,
        updated_at: now,
        created_by: data.createdBy || '',
        created_by_name: data.createdByName || ''
      };

      const { error } = await supabase.from('bank_accounts').insert(accountData);
      if (error) throw error;

      return accountId;
    } catch (error) {
      console.error('Error creating bank account:', error);
      throw error;
    }
  },

  // ✅ MAIN FIX: data normalize করা হয়েছে
  async getAllAccounts(): Promise<BankAccount[]> {
    try {
      const { data, error } = await supabase
        .from('bank_accounts')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      if (!data) return [];

      return data.map(mapRowToBankAccount);
    } catch (error) {
      console.error('Error getting bank accounts:', error);
      return [];
    }
  },

  // ✅ এটাও normalize করা হয়েছে
  async getAccountById(accountId: string): Promise<BankAccount | null> {
    try {
      const { data, error } = await supabase
        .from('bank_accounts')
        .select('*')
        .eq('id', accountId)
        .single();

      if (error) {
        if (error.code === 'PGRST116') return null; // Not found
        throw error;
      }
      if (!data) return null;

      return mapRowToBankAccount(data);
    } catch (error) {
      console.error('Error getting bank account:', error);
      return null;
    }
  },

  async updateAccount(accountId: string, data: UpdateBankAccountDto): Promise<void> {
    try {
      const updateData: any = {
        ...data,
        updated_at: new Date().toISOString()
      };

      // Map camelCase to snake_case
      if (updateData.accountName !== undefined) updateData.name = updateData.accountName;
      if (updateData.branchName !== undefined) updateData.branch_name = updateData.branchName;
      if (updateData.accountType !== undefined) updateData.type = updateData.accountType;
      if (updateData.isActive !== undefined) updateData.is_active = updateData.isActive;

      // Remove camelCase keys that were mapped
      delete updateData.accountName;
      delete updateData.branchName;
      delete updateData.accountType;
      delete updateData.isActive;

      const { error } = await supabase
        .from('bank_accounts')
        .update(updateData)
        .eq('id', accountId);

      if (error) throw error;
    } catch (error) {
      console.error('Error updating bank account:', error);
      throw error;
    }
  },

  async updateBalance(accountId: string, amount: number, operation: 'add' | 'subtract'): Promise<void> {
    try {
      // First get current balance
      const { data: account, error: fetchError } = await supabase
        .from('bank_accounts')
        .select('current_balance')
        .eq('id', accountId)
        .single();

      if (fetchError) throw fetchError;
      if (!account) throw new Error('Account not found');

      const currentBalance = Number(account.current_balance) || 0;
      const newBalance = operation === 'add' ? currentBalance + amount : currentBalance - amount;

      const { error } = await supabase
        .from('bank_accounts')
        .update({
          current_balance: newBalance,
          updated_at: new Date().toISOString()
        })
        .eq('id', accountId);

      if (error) throw error;
    } catch (error) {
      console.error('Error updating bank balance:', error);
      throw error;
    }
  },

  async toggleStatus(accountId: string, isActive: boolean): Promise<void> {
    try {
      const { error } = await supabase
        .from('bank_accounts')
        .update({
          is_active: isActive,
          updated_at: new Date().toISOString()
        })
        .eq('id', accountId);

      if (error) throw error;
    } catch (error) {
      console.error('Error toggling account status:', error);
      throw error;
    }
  },

  async getTotalBalance(): Promise<number> {
    try {
      const { data, error } = await supabase
        .from('bank_accounts')
        .select('current_balance, is_active')
        .eq('is_active', true);

      if (error) throw error;
      if (!data) return 0;

      return data.reduce((sum, acc) => sum + (Number(acc.current_balance) || 0), 0);
    } catch (error) {
      console.error('Error getting total balance:', error);
      return 0;
    }
  }
};

export default bankService;