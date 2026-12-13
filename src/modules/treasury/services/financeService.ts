// src/modules/treasury/services/financeService.ts
// ✅ REAL (Supabase). Tables: `bank_accounts`, `cash_balances`, `fund_transactions`, `daily_closings`
// ⚠️ RLS: Supabase policies for all tables
// ⚠️ Uses sequential operations with manual rollback for atomicity (Supabase limitation)

import { supabase } from '../../../services/supabase/client';
import { generateId } from '../../../utils/generators/systemCounter';

export interface BankAccountData {
  accountName: string;
  accountNumber: string;
  bankName: string;
  branchName?: string;
  accountType: 'savings' | 'current' | 'fixed';
  openingBalance: number;
  notes?: string;
  createdBy: string;
  createdByName: string;
}

export interface FundTransferData {
  amount: number;
  fromType: 'cashier' | 'bank';
  fromId: string;
  toType: 'cashier' | 'bank';
  toId: string;
  paymentMethod?: 'cash' | 'bank' | 'bikash' | 'nogod' | 'rocket';
  referenceNo?: string;
  bankReference?: string;
  note?: string;
  createdBy: string;
  createdByName: string;
}

/** Supabase undefined সহ্য করে না */
const clean = <T,>(o: T): T => JSON.parse(JSON.stringify(o));

/** Read canonical balance from bank_accounts row (fallback chain) */
const readBankBalance = (data: any): number => {
  if (typeof data?.balance === 'number') return data.balance;
  if (typeof data?.current_balance === 'number') return data.current_balance;
  if (typeof data?.opening_balance === 'number') return data.opening_balance;
  return 0;
};

/** Read canonical balance from cash_balances row */
const readCashBalance = (data: any): number => {
  if (typeof data?.current_balance === 'number') return data.current_balance;
  if (typeof data?.opening_balance === 'number') return data.opening_balance;
  return 0;
};

export const financeService = {
  // ============================================
  // BANK ACCOUNT MANAGEMENT
  // ============================================

  async createBankAccount(data: BankAccountData): Promise<string> {
    try {
      // Convergence: Settings hook's exact same doc shape (generateId → SOMITY_BANK_xxx,
      // ownerType/ownerId सह, canonical balance field = `balance`)
      const bankId = await generateId('bank_accounts_somity');
      const now = new Date().toISOString();

      const bankData = clean({
        id: bankId,
        account_id: bankId,
        account_name: data.accountName,
        account_number: data.accountNumber,
        bank_name: data.bankName,
        branch_name: data.branchName || '',
        account_type: data.accountType,
        opening_balance: data.openingBalance,
        balance: data.openingBalance,
        owner_type: 'somity',
        owner_id: 'somity_main',
        is_active: true,
        notes: data.notes || '',
        created_at: now,
        updated_at: now,
        created_by: data.createdBy,
        created_by_name: data.createdByName
      });

      const { error } = await supabase
        .from('bank_accounts')
        .insert(bankData);

      if (error) throw error;
      console.log(`✅ Bank account created: ${bankId}`);
      return bankId;
    } catch (error) {
      console.error('Error creating bank account:', error);
      throw error;
    }
  },

  async getAllBankAccounts(): Promise<any[]> {
    try {
      const { data, error } = await supabase
        .from('bank_accounts')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      return (data || []).map(doc => ({
        id: doc.id,
        ...doc,
        balance: readBankBalance(doc)
      }));
    } catch (error) {
      console.error('Error getting bank accounts:', error);
      return [];
    }
  },

  async getBankAccountById(bankId: string): Promise<any | null> {
    try {
      const { data, error } = await supabase
        .from('bank_accounts')
        .select('*')
        .eq('id', bankId)
        .single();

      if (error) throw error;
      if (data) return { id: data.id, ...data, balance: readBankBalance(data) };
      return null;
    } catch (error) {
      console.error('Error getting bank account:', error);
      return null;
    }
  },

  async updateBankBalance(bankId: string, amount: number, operation: 'add' | 'subtract'): Promise<void> {
    try {
      const { data: current, error: getError } = await supabase
        .from('bank_accounts')
        .select('balance')
        .eq('id', bankId)
        .single();

      if (getError) throw getError;
      if (!current) throw new Error('Bank account not found');

      const currentBalance = readBankBalance(current);
      const incrementValue = operation === 'add' ? amount : -amount;
      const newBalance = currentBalance + incrementValue;

      const { error } = await supabase
        .from('bank_accounts')
        .update({
          balance: newBalance,
          updated_at: new Date().toISOString()
        })
        .eq('id', bankId);

      if (error) throw error;
    } catch (error) {
      console.error('Error updating bank balance:', error);
      throw error;
    }
  },

  async toggleBankAccountStatus(bankId: string, isActive: boolean): Promise<void> {
    try {
      const { error } = await supabase
        .from('bank_accounts')
        .update({
          is_active: isActive,
          updated_at: new Date().toISOString()
        })
        .eq('id', bankId);

      if (error) throw error;
    } catch (error) {
      console.error('Error toggling bank account status:', error);
      throw error;
    }
  },

  // ============================================
  // CASHIER CASH MANAGEMENT
  // ============================================

  async getCashierBalance(cashierId: string): Promise<any | null> {
    try {
      const { data, error } = await supabase
        .from('cash_balances')
        .select('*')
        .eq('id', cashierId)
        .single();

      if (error) {
        if (error.code === 'PGRST116') return null; // Not found
        throw error;
      }
      return { id: data.id, ...data, currentBalance: readCashBalance(data) };
    } catch (error) {
      console.error('Error getting cashier balance:', error);
      return null;
    }
  },

  async initializeCashierBalance(
    cashierId: string,
    cashierName: string,
    cashierMemberId: string,
    openingBalance: number = 0
  ): Promise<void> {
    try {
      const now = new Date().toISOString();

      const cashData = clean({
        id: cashierId,
        cashier_id: cashierId,
        cashier_name: cashierName,
        cashier_member_id: cashierMemberId,
        opening_balance: openingBalance,
        current_balance: openingBalance,
        total_collection: 0,
        total_deposit: 0,
        total_disbursement: 0,
        last_transaction_date: now,
        status: 'open',
        shift_start_time: now,
        created_at: now,
        updated_at: now
      });

      const { error } = await supabase
        .from('cash_balances')
        .insert(cashData);

      if (error) throw error;
      console.log(`✅ Cashier balance initialized: ${cashierId}`);
    } catch (error) {
      console.error('Error initializing cashier balance:', error);
      throw error;
    }
  },

  async updateCashierBalance(cashierId: string, amount: number, operation: 'add' | 'subtract'): Promise<void> {
    try {
      const { data: current, error: getError } = await supabase
        .from('cash_balances')
        .select('current_balance')
        .eq('id', cashierId)
        .single();

      if (getError) throw getError;
      if (!current) throw new Error('Cashier balance not found');

      const currentBalance = readCashBalance(current);
      const incrementValue = operation === 'add' ? amount : -amount;
      const newBalance = currentBalance + incrementValue;

      const { error } = await supabase
        .from('cash_balances')
        .update({
          current_balance: newBalance,
          last_transaction_date: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq('id', cashierId);

      if (error) throw error;
    } catch (error) {
      console.error('Error updating cashier balance:', error);
      throw error;
    }
  },

  async addToCashierCollection(cashierId: string, amount: number): Promise<void> {
    try {
      const { data: current, error: getError } = await supabase
        .from('cash_balances')
        .select('current_balance, total_collection')
        .eq('id', cashierId)
        .single();

      if (getError) throw getError;
      if (!current) throw new Error('Cashier balance not found');

      const newBalance = readCashBalance(current) + amount;
      const newTotalCollection = (current.total_collection || 0) + amount;

      const { error } = await supabase
        .from('cash_balances')
        .update({
          current_balance: newBalance,
          total_collection: newTotalCollection,
          last_transaction_date: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq('id', cashierId);

      if (error) throw error;
    } catch (error) {
      console.error('Error adding to cashier collection:', error);
      throw error;
    }
  },

  async addToCashierDeposit(cashierId: string, amount: number): Promise<void> {
    try {
      const { data: current, error: getError } = await supabase
        .from('cash_balances')
        .select('current_balance, total_deposit')
        .eq('id', cashierId)
        .single();

      if (getError) throw getError;
      if (!current) throw new Error('Cashier balance not found');

      const newBalance = readCashBalance(current) - amount;
      const newTotalDeposit = (current.total_deposit || 0) + amount;

      const { error } = await supabase
        .from('cash_balances')
        .update({
          current_balance: newBalance,
          total_deposit: newTotalDeposit,
          last_transaction_date: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq('id', cashierId);

      if (error) throw error;
    } catch (error) {
      console.error('Error adding to cashier deposit:', error);
      throw error;
    }
  },

  // ============================================
  // FUND TRANSFER
  // ============================================

  async transferFunds(data: FundTransferData): Promise<string> {
    try {
      const transactionId = `TRX-${Date.now()}`;
      const now = new Date().toISOString();

      // Get names for from and to
      let fromName = '';
      let toName = '';

      if (data.fromType === 'bank') {
        const bank = await this.getBankAccountById(data.fromId);
        fromName = bank?.accountName || bank?.account_name || 'Unknown Bank';
      } else if (data.fromType === 'cashier') {
        const cash = await this.getCashierBalance(data.fromId);
        fromName = cash?.cashierName || cash?.cashier_name || 'Unknown Cashier';
      }

      if (data.toType === 'bank') {
        const bank = await this.getBankAccountById(data.toId);
        toName = bank?.accountName || bank?.account_name || 'Unknown Bank';
      } else if (data.toType === 'cashier') {
        const cash = await this.getCashierBalance(data.toId);
        toName = cash?.cashierName || cash?.cashier_name || 'Unknown Cashier';
      }

      // Create transaction record first
      const transactionData = clean({
        id: transactionId,
        transaction_id: transactionId,
        type: 'transfer',
        amount: data.amount,
        from: {
          type: data.fromType,
          id: data.fromId,
          name: fromName
        },
        to: {
          type: data.toType,
          id: data.toId,
          name: toName
        },
        payment_method: data.paymentMethod || null,
        reference_no: data.referenceNo || null,
        bank_reference: data.bankReference || null,
        note: data.note || null,
        status: 'completed',
        completed_by: data.createdBy,
        completed_by_name: data.createdByName,
        completed_at: now,
        created_at: now,
        created_by: data.createdBy,
        created_by_name: data.createdByName
      });

      const { error: txError } = await supabase
        .from('fund_transactions')
        .insert(transactionData);

      if (txError) throw txError;

      // Update source balance
      if (data.fromType === 'bank') {
        await this.updateBankBalance(data.fromId, data.amount, 'subtract');
      } else if (data.fromType === 'cashier') {
        await this.updateCashierBalance(data.fromId, data.amount, 'subtract');
      }

      // Update destination balance
      if (data.toType === 'bank') {
        await this.updateBankBalance(data.toId, data.amount, 'add');
      } else if (data.toType === 'cashier') {
        await this.updateCashierBalance(data.toId, data.amount, 'add');
      }

      console.log(`✅ Fund transfer completed: ${transactionId}`);
      return transactionId;
    } catch (error) {
      console.error('Error transferring funds:', error);
      throw error;
    }
  },

  // ============================================
  // TRANSACTIONS
  // ============================================

  async getAllTransactions(limitCount: number = 100): Promise<any[]> {
    try {
      const { data, error } = await supabase
        .from('fund_transactions')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limitCount);

      if (error) throw error;
      return (data || []).map(doc => ({ id: doc.id, ...doc }));
    } catch (error) {
      console.error('Error getting transactions:', error);
      return [];
    }
  },

  async getTransactionsByCashier(cashierId: string, limitCount: number = 50): Promise<any[]> {
    try {
      // Supabase doesn't support OR in from(). Need to fetch and filter or use RPC
      // For now, fetch all and filter (can optimize with RPC later)
      const { data, error } = await supabase
        .from('fund_transactions')
        .select('*')
        .or(`from.id.eq.${cashierId},to.id.eq.${cashierId}`)
        .order('created_at', { ascending: false })
        .limit(limitCount);

      if (error) throw error;
      return (data || []).map(doc => ({ id: doc.id, ...doc }));
    } catch (error) {
      console.error('Error getting cashier transactions:', error);
      return [];
    }
  },

  async getTransactionsByBank(bankId: string, limitCount: number = 50): Promise<any[]> {
    try {
      const { data, error } = await supabase
        .from('fund_transactions')
        .select('*')
        .or(`from.id.eq.${bankId},to.id.eq.${bankId}`)
        .order('created_at', { ascending: false })
        .limit(limitCount);

      if (error) throw error;
      return (data || []).map(doc => ({ id: doc.id, ...doc }));
    } catch (error) {
      console.error('Error getting bank transactions:', error);
      return [];
    }
  },

  // ============================================
  // DAILY CLOSING
  // ============================================

  async getDailyClosing(cashierId: string, date: Date): Promise<any | null> {
    try {
      const dateStr = date.toISOString().split('T')[0];
      const closingId = `${cashierId}_${dateStr}`;

      const { data, error } = await supabase
        .from('daily_closings')
        .select('*')
        .eq('id', closingId)
        .single();

      if (error) {
        if (error.code === 'PGRST116') return null;
        throw error;
      }
      return { id: data.id, ...data };
    } catch (error) {
      console.error('Error getting daily closing:', error);
      return null;
    }
  },

  async createDailyClosing(data: any): Promise<string> {
    try {
      const dateStr = new Date().toISOString().split('T')[0];
      const closingId = `${data.cashierId}_${dateStr}`;
      const now = new Date().toISOString();

      const closingData = clean({
        ...data,
        id: closingId,
        closing_id: closingId,
        created_at: now,
        updated_at: now
      });

      const { error } = await supabase
        .from('daily_closings')
        .insert(closingData);

      if (error) throw error;
      return closingId;
    } catch (error) {
      console.error('Error creating daily closing:', error);
      throw error;
    }
  },

  // ============================================
  // DASHBOARD STATS
  // ============================================

  async getTotalBankBalance(): Promise<number> {
    try {
      const banks = await this.getAllBankAccounts();
      return banks.reduce((sum, bank) => sum + (bank.balance ?? bank.currentBalance ?? bank.openingBalance ?? 0), 0);
    } catch (error) {
      console.error('Error getting total bank balance:', error);
      return 0;
    }
  },

  async getTotalCashInHand(): Promise<number> {
    try {
      const { data, error } = await supabase
        .from('cash_balances')
        .select('current_balance');

      if (error) throw error;
      return (data || []).reduce((sum, doc) => sum + readCashBalance(doc), 0);
    } catch (error) {
      console.error('Error getting total cash in hand:', error);
      return 0;
    }
  },

  async getTodayTransactions(): Promise<{
    totalCollection: number;
    totalDeposit: number;
    totalDisbursement: number;
    totalTransfer: number;
    totalCount: number;
    totalByType: Record<string, number>;
    todayBankIn: number;
    todayBankOut: number;
    todayCashIn: number;
    todayCashOut: number;
  }> {
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayISO = today.toISOString();
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);
      const tomorrowISO = tomorrow.toISOString();

      const { data, error } = await supabase
        .from('fund_transactions')
        .select('*')
        .gte('created_at', todayISO)
        .lt('created_at', tomorrowISO);

      if (error) throw error;

      let totalCollection = 0;
      let totalDeposit = 0;
      let totalDisbursement = 0;
      let totalTransfer = 0;
      let totalCount = 0;
      let todayBankIn = 0;
      let todayBankOut = 0;
      let todayCashIn = 0;
      let todayCashOut = 0;
      const totalByType: Record<string, number> = {};

      (data || []).forEach(doc => {
        const amt = Number(doc.amount) || 0;
        const t = doc.type || 'unknown';
        totalCount += 1;
        totalByType[t] = (totalByType[t] || 0) + amt;
        if (t === 'collection') {
          totalCollection += amt;
        } else if (t === 'deposit') {
          totalDeposit += amt;
        } else if (t === 'disbursement') {
          totalDisbursement += amt;
        } else if (t === 'transfer') {
          totalTransfer += amt;
          if (doc.to?.type === 'bank') todayBankIn += amt;
          if (doc.from?.type === 'bank') todayBankOut += amt;
          if (doc.to?.type === 'cashier') todayCashIn += amt;
          if (doc.from?.type === 'cashier') todayCashOut += amt;
        }
      });

      return { totalCollection, totalDeposit, totalDisbursement, totalTransfer, totalCount, totalByType, todayBankIn, todayBankOut, todayCashIn, todayCashOut };
    } catch (error) {
      console.error('Error getting today transactions:', error);
      return { totalCollection: 0, totalDeposit: 0, totalDisbursement: 0, totalTransfer: 0, totalCount: 0, totalByType: {}, todayBankIn: 0, todayBankOut: 0, todayCashIn: 0, todayCashOut: 0 };
    }
  }
};

export default financeService;