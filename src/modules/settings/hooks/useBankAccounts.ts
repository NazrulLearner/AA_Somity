// src/modules/settings/hooks/useBankAccounts.ts (Supabase version)

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../../services/supabase/client';
import { toast } from 'sonner';

export interface BankAccount {
  id?: string;
  accountId: string;
  accountName: string;
  accountNumber: string;
  bankName: string;
  branchName?: string;
  accountType: string;
  isActive: boolean;
  isDefault?: boolean;
  balance: number;
  openingBalance?: number;
  routingNumber?: string;
  swiftCode?: string;
  notes?: string;
  ownerType: 'somity' | 'collector';
  ownerId: string;
  collectorId?: string;
  collectorName?: string;
  collectorMemberId?: string;
  createdAt?: any;
  updatedAt?: any;
  updatedBy?: string;
  deletedAt?: any;
  deletedBy?: string;
}

// Map from Supabase row to BankAccount interface
const fromSupabase = (row: any): BankAccount => ({
  id: row.id,
  accountId: row.id,
  accountName: row.account_name || row.name || '',
  accountNumber: row.account_number || '',
  bankName: row.bank_name || '',
  branchName: row.branch_name || '',
  accountType: row.account_type || row.type || 'savings',
  isActive: row.is_active === true,
  isDefault: row.is_default === true,
  // Balance-এর একমাত্র source current_balance (transaction দিয়ে বদলায়)
  balance: Number(row.current_balance ?? 0),
  openingBalance: row.opening_balance || 0,
  routingNumber: row.routing_number || '',
  swiftCode: row.swift_code || '',
  notes: row.notes || '',
  ownerType: row.owner_type || 'somity',
  ownerId: row.owner_id || '',
  collectorId: row.collector_member_number || row.owner_id,
  collectorName: row.collector_name,
  collectorMemberId: row.collector_member_number || row.owner_id,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  updatedBy: row.updated_by
});

// ✅ Check if account has any transactions
const checkAccountHasTransactions = async (accountId: string): Promise<boolean> => {
  try {
    // Check in bank_transactions table
    const { count: txCount } = await supabase
      .from('bank_transactions')
      .select('id', { count: 'exact', head: true })
      .eq('bank_account_id', accountId);

    if (txCount && txCount > 0) return true;

    // Check in fund_transactions (transfers from/to)
    const { count: fundFromCount } = await supabase
      .from('fund_transactions')
      .select('id', { count: 'exact', head: true })
      .or(`from_account_id.eq.${accountId},to_account_id.eq.${accountId}`);

    if (fundFromCount && fundFromCount > 0) return true;

    return false;
  } catch (error) {
    console.error('Error checking transactions:', error);
    return false;
  }
};

// ✅ Check if account has any pending balance
const checkAccountHasBalance = async (accountId: string): Promise<boolean> => {
  try {
    const { data } = await supabase
      .from('bank_accounts')
      .select('current_balance')
      .eq('id', accountId)
      .single();

    if (data) {
      const balance = data.current_balance ?? 0;
      return balance > 0;
    }
    return false;
  } catch (error) {
    console.error('Error checking balance:', error);
    return false;
  }
};

const checkDuplicateAccountNumber = async (accountNumber: string, excludeId?: string): Promise<boolean> => {
  try {
    let query = supabase
      .from('bank_accounts')
      .select('id')
      .eq('account_number', accountNumber)
      .eq('is_active', true);

    if (excludeId) {
      query = query.neq('id', excludeId);
    }

    const { data } = await query;
    return !!(data && data.length > 0);
  } catch (error) {
    console.error('Error checking duplicate:', error);
    return false;
  }
};

export const useBankAccounts = (ownerType: 'somity' | 'collector', collectorId?: string) => {
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const getCurrentUserId = async (): Promise<string | null> =>
    (await supabase.auth.getUser()).data.user?.id ?? null;

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('bank_accounts')
        .select('*')
        .eq('owner_type', ownerType);

      if (ownerType === 'collector' && collectorId) {
        query = query.or(`collector_member_number.eq.${collectorId},owner_id.eq.${collectorId}`);
      }

      const { data, error } = await query.order('id', { ascending: true });

      if (error) throw error;
      setAccounts((data || []).map(fromSupabase));
    } catch (error) {
      console.error('Error loading accounts:', error);
      toast.error('অ্যাকাউন্ট লোড করতে ব্যর্থ হয়েছে');
    } finally {
      setLoading(false);
    }
  }, [ownerType, collectorId]);

  const addAccount = async (data: Omit<BankAccount, 'id' | 'accountId' | 'createdAt' | 'updatedAt'>) => {
    const isDuplicate = await checkDuplicateAccountNumber(data.accountNumber);
    if (isDuplicate) {
      toast.error('এই অ্যাকাউন্ট নম্বর ইতিমধ্যে বিদ্যমান!');
      throw new Error('Duplicate account number');
    }

    try {
      const accountId = crypto.randomUUID();
      const now = new Date().toISOString();
      const uid = await getCurrentUserId();
      // Collector linkage: Settings keys collectors by member_number;
      // resolve to members.id for the FK column (v2 SQL).
      let collectorMemberUuid: string | null = null;
      const collectorNumber = data.collectorMemberId || data.collectorId || null;
      if (data.ownerType === 'collector' && collectorNumber) {
        const { data: member } = await supabase
          .from('members').select('id').eq('member_number', collectorNumber).maybeSingle();
        collectorMemberUuid = member?.id ?? null;
      }

      const newAccount = {
        id: accountId,
        name: data.accountName,
        account_number: data.accountNumber,
        bank_name: data.bankName,
        branch_name: data.branchName || null,
        type: data.ownerType,
        account_type: data.accountType,
        is_active: true,
        // Opening balance-ই শুরুর current balance; দুটো column-এই একই অঙ্ক
        current_balance: data.openingBalance ?? data.balance ?? 0,
        opening_balance: data.openingBalance ?? data.balance ?? 0,
        is_default: data.isDefault === true,
        routing_number: data.routingNumber || null,
        swift_code: data.swiftCode || null,
        notes: data.notes || null,
        owner_type: data.ownerType,
        owner_id: data.ownerId,
        collector_member_id: collectorMemberUuid,
        collector_name: data.collectorName || null,
        collector_member_number: collectorNumber,
        created_at: now,
        updated_at: now,
        created_by: uid
      };

      const { error } = await supabase
        .from('bank_accounts')
        .insert(newAccount);

      if (error) throw error;

      await loadAccounts();
      toast.success('ব্যাংক অ্যাকাউন্ট যোগ করা হয়েছে!');
      return accountId;
    } catch (error) {
      console.error('Error adding account:', error);
      toast.error('অ্যাকাউন্ট যোগ করতে ব্যর্থ হয়েছে');
      throw error;
    }
  };

  const updateAccount = async (accountId: string, data: Partial<BankAccount>) => {
    try {
      if (data.accountNumber) {
        const oldAccount = accounts.find(a => a.accountId === accountId);
        if (oldAccount && oldAccount.accountNumber !== data.accountNumber) {
          const isDuplicate = await checkDuplicateAccountNumber(data.accountNumber, accountId);
          if (isDuplicate) {
            toast.error('এই অ্যাকাউন্ট নম্বর ইতিমধ্যে বিদ্যমান!');
            throw new Error('Duplicate account number');
          }
        }
      }

      const updateData: any = {
        updated_at: new Date().toISOString(),
        updated_by: await getCurrentUserId()
      };

      if (data.accountName !== undefined) updateData.name = data.accountName;
      if (data.accountNumber !== undefined) updateData.account_number = data.accountNumber;
      if (data.bankName !== undefined) updateData.bank_name = data.bankName;
      if (data.branchName !== undefined) updateData.branch_name = data.branchName;
      if (data.accountType !== undefined) updateData.account_type = data.accountType;
      if (data.routingNumber !== undefined) updateData.routing_number = data.routingNumber;
      if (data.swiftCode !== undefined) updateData.swift_code = data.swiftCode;
      if (data.notes !== undefined) updateData.notes = data.notes;
      // Balance সরাসরি edit করা যাবে না — শুধু transaction/opening দিয়ে বদলাবে
      if (data.isActive !== undefined) updateData.is_active = data.isActive;

      const { error } = await supabase
        .from('bank_accounts')
        .update(updateData)
        .eq('id', accountId);

      if (error) throw error;

      await loadAccounts();
      toast.success('অ্যাকাউন্ট আপডেট করা হয়েছে!');
    } catch (error) {
      console.error('Error updating account:', error);
      toast.error('অ্যাকাউন্ট আপডেট করতে ব্যর্থ হয়েছে');
      throw error;
    }
  };

  // ✅ Toggle active status (Temporary block/enable)
  const toggleAccountStatus = async (accountId: string) => {
    const account = accounts.find(a => a.accountId === accountId);
    if (!account) return;

    try {
      const { error } = await supabase
        .from('bank_accounts')
        .update({
          is_active: !account.isActive,
          updated_at: new Date().toISOString(),
          updated_by: await getCurrentUserId()
        })
        .eq('id', accountId);

      if (error) throw error;

      await loadAccounts();
      const newStatus = !account.isActive ? 'activated' : 'deactivated';
      toast.success(`Account ${newStatus} successfully!`);
    } catch (error) {
      console.error('Error toggling account status:', error);
      toast.error('Failed to change account status');
      throw error;
    }
  };

  // ✅ Permanent delete with validation
  const permanentDeleteAccount = async (accountId: string) => {
    const account = accounts.find(a => a.accountId === accountId);
    if (!account) {
      toast.error('Account not found');
      return;
    }

    // ✅ Check if account has any transactions
    const hasTransactions = await checkAccountHasTransactions(accountId);
    if (hasTransactions) {
      toast.error(`Cannot delete account "${account.bankName}" because it has transaction history!`, {
        description: 'Please transfer all funds and archive transactions first.',
        duration: 5000
      });
      throw new Error('Account has transaction history');
    }

    // ✅ Check if account has balance
    const hasBalance = await checkAccountHasBalance(accountId);
    if (hasBalance) {
      toast.error(`Cannot delete account "${account.bankName}" because it has remaining balance!`, {
        description: `Current balance: ৳ ${account.balance.toLocaleString()}. Please withdraw/transfer first.`,
        duration: 5000
      });
      throw new Error('Account has remaining balance');
    }

    // ✅ Show confirmation dialog
    const confirmed = window.confirm(
      `⚠️ PERMANENT DELETE WARNING!\n\n` +
      `Account: ${account.bankName} (${account.accountId})\n` +
      `Account Name: ${account.accountName}\n` +
      `Account Number: ${account.accountNumber}\n\n` +
      `This action is IRREVERSIBLE!\n` +
      `All data will be permanently removed.\n\n` +
      `Are you absolutely sure?`
    );

    if (!confirmed) return;

    // ✅ Double confirmation for safety
    const finalConfirm = window.prompt(
      `Type "DELETE ${account.accountId}" to permanently delete this account:`
    );

    if (finalConfirm !== `DELETE ${account.accountId}`) {
      toast.error('Verification failed. Account not deleted.');
      return;
    }

    try {
      const { error } = await supabase
        .from('bank_accounts')
        .delete()
        .eq('id', accountId);

      if (error) throw error;

      await loadAccounts();
      toast.success(`Account "${account.bankName}" permanently deleted!`);
    } catch (error) {
      console.error('Error deleting account:', error);
      toast.error('Failed to delete account');
      throw error;
    }
  };

  // ✅ প্রধান (default) account সেট — একই owner_type-এ একটাই default
  const setDefaultAccount = async (accountId: string) => {
    try {
      const { error: clearError } = await supabase
        .from('bank_accounts')
        .update({ is_default: false, updated_at: new Date().toISOString() })
        .eq('owner_type', ownerType)
        .eq('is_default', true);
      if (clearError) throw clearError;
      const { error } = await supabase
        .from('bank_accounts')
        .update({ is_default: true, is_active: true, updated_at: new Date().toISOString(), updated_by: await getCurrentUserId() })
        .eq('id', accountId);
      if (error) throw error;
      await loadAccounts();
      toast.success('প্রধান অ্যাকাউন্ট সেট করা হয়েছে');
    } catch (error) {
      console.error('Error setting default account:', error);
      toast.error('প্রধান অ্যাকাউন্ট সেট করা যায়নি');
      throw error;
    }
  };

  const getAccountById = useCallback(async (accountId: string): Promise<BankAccount | null> => {
    try {
      const { data, error } = await supabase
        .from('bank_accounts')
        .select('*')
        .eq('id', accountId)
        .single();

      if (error || !data) return null;
      return fromSupabase(data);
    } catch (error) {
      console.error('Error fetching account:', error);
      return null;
    }
  }, []);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  return {
    accounts,
    loading,
    loadAccounts,
    addAccount,
    updateAccount,
    toggleAccountStatus,
    permanentDeleteAccount,
    setDefaultAccount,
    getAccountById
  };
};
