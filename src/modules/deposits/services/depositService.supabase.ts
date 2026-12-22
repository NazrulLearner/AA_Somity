// src/modules/deposits/services/depositService.supabase.ts
// Deposits module — Supabase service layer
// Pattern: শুধু আসল error হলেই dataUnavailable = true (UI-তে honest banner)।
// Table খালি থাকা error নয় — তখন data = [] আর dataUnavailable = false। কোনো sample/mock data দেখানো হয় না।

import { supabase } from '../../../services/supabase/client';
import type { Deposit, DepositFetchResult, DepositSummary } from '../types/deposit.types';

// ============================================================
// HELPERS — Supabase row → Deposit type mapping
// ============================================================

function mapRowToDeposit(row: any): Deposit {
  return {
    id: row.id,
    depositNo: row.deposit_no,
    date: row.date,
    source: row.source,
    collectorId: row.collector_id,
    collectorName: row.collector_name,
    memberIds: row.member_ids || [],
    amount: row.amount,
    bankAccountId: row.bank_account_id,
    bankAccountName: row.bank_account_name,
    reference: row.reference,
    contributionIds: row.contribution_ids || [],
    status: row.status,
    verifiedBy: row.verified_by,
    verifiedAt: row.verified_at,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    createdBy: row.created_by,
  };
}

// ============================================================
// FETCH — Supabase-র data না পেলে unavailable flag
// ============================================================

export async function fetchDeposits(page = 0, pageSize = 50): Promise<DepositFetchResult> {
  try {
    const from = page * pageSize;
    const to = from + pageSize - 1;

    const { data, error } = await supabase
      .from('deposits')
      .select('*')
      .order('date', { ascending: false })
      .range(from, to);

    if (error) {
      console.error('[Deposits] Supabase fetch failed:', error);
      return {
        data: [],
        dataUnavailable: true,
        error: error.message,
      };
    }

    if (!data || data.length === 0) {
      // Table খালি = এখনো কোনো জমা নেই; এটা error নয়।
      return { data: [], dataUnavailable: false };
    }

    const deposits: Deposit[] = data.map(mapRowToDeposit);

    return { data: deposits, dataUnavailable: false };
  } catch (err) {
    console.error('[Deposits] Supabase fetch exception:', err);
    return {
      data: [],
      dataUnavailable: true,
      error: err instanceof Error ? err.message : 'Unknown error',
    };
  }
}

export async function fetchDepositSummary(): Promise<DepositSummary> {
  const { data, dataUnavailable } = await fetchDeposits(0, 100);

  if (dataUnavailable || data.length === 0) {
    return { totalDeposits: 0, totalAmount: 0, todayAmount: 0, pendingVerification: 0 };
  }

  const today = new Date().toISOString().slice(0, 10);
  return {
    totalDeposits: data.length,
    totalAmount: data.reduce((s, d) => s + (d.amount || 0), 0),
    todayAmount: data
      .filter((d) => (d.date || '').slice(0, 10) === today)
      .reduce((s, d) => s + (d.amount || 0), 0),
    pendingVerification: data.filter((d) => d.status === 'pending_verification').length,
  };
}

// ============================================================
// CREATE — Deposit create (atomic with bank_accounts balance update)
// ============================================================

export interface CreateDepositInput {
  depositNo: string;
  date: string;
  source: 'cashier' | 'collector' | 'member_direct' | 'office';
  collectorId?: string | null;
  collectorName?: string | null;
  memberIds?: string[];
  amount: number;
  bankAccountId?: string | null;
  bankAccountName?: string | null;
  reference?: string | null;
  contributionIds?: string[];
  status?: 'pending_verification' | 'verified' | 'rejected';
  notes?: string | null;
  createdBy: string;
}

export async function createDeposit(input: CreateDepositInput): Promise<{ success: boolean; data?: Deposit; error?: string }> {
  try {
    const now = new Date().toISOString();

    // Insert deposit
    const { data: depositData, error: depositError } = await supabase
      .from('deposits')
      .insert({
        deposit_no: input.depositNo,
        date: input.date,
        source: input.source,
        collector_id: input.collectorId,
        collector_name: input.collectorName,
        member_ids: input.memberIds || [],
        amount: input.amount,
        bank_account_id: input.bankAccountId,
        bank_account_name: input.bankAccountName,
        reference: input.reference,
        contribution_ids: input.contributionIds || [],
        status: input.status || 'pending_verification',
        notes: input.notes,
        created_by: input.createdBy,
        created_at: now,
        updated_at: now,
      })
      .select()
      .single();

    if (depositError) {
      console.error('[Deposits] Create deposit failed:', depositError);
      return { success: false, error: depositError.message };
    }

    // If bank_account_id provided and affects balance, update bank_accounts.current_balance
    if (input.bankAccountId && input.amount > 0) {
      const { data: accountData, error: accountError } = await supabase
        .from('bank_accounts')
        .select('current_balance')
        .eq('id', input.bankAccountId)
        .single();

      if (accountError) {
        console.error('[Deposits] Failed to fetch bank account for balance update:', accountError);
        // Rollback deposit
        await supabase.from('deposits').delete().eq('id', depositData.id);
        return { success: false, error: `Bank account fetch failed: ${accountError.message}` };
      }

      const newBalance = (accountData.current_balance || 0) + input.amount;

      const { error: updateError } = await supabase
        .from('bank_accounts')
        .update({ current_balance: newBalance, updated_at: now })
        .eq('id', input.bankAccountId);

      if (updateError) {
        console.error('[Deposits] Bank account balance update failed:', updateError);
        // Rollback deposit
        await supabase.from('deposits').delete().eq('id', depositData.id);
        return { success: false, error: `Balance update failed: ${updateError.message}` };
      }
    }

    return { success: true, data: mapRowToDeposit(depositData) };
  } catch (err) {
    console.error('[Deposits] Create deposit exception:', err);
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ============================================================
// VERIFY — Deposit verification (update status + balance if needed)
// ============================================================

export async function verifyDeposit(
  depositId: string,
  verifiedBy: string,
  status: 'verified' | 'rejected'
): Promise<{ success: boolean; data?: Deposit; error?: string }> {
  try {
    const now = new Date().toISOString();

    // Get deposit first
    const { data: deposit, error: fetchError } = await supabase
      .from('deposits')
      .select('*')
      .eq('id', depositId)
      .single();

    if (fetchError || !deposit) {
      return { success: false, error: 'Deposit not found' };
    }

    // If already verified, no action needed
    if (deposit.status === 'verified' || deposit.status === 'rejected') {
      return { success: false, error: `Deposit already ${deposit.status}` };
    }

    // Update deposit status
    const { data: updatedDeposit, error: updateError } = await supabase
      .from('deposits')
      .update({
        status,
        verified_by: verifiedBy,
        verified_at: now,
        updated_at: now,
      })
      .eq('id', depositId)
      .select()
      .single();

    if (updateError) {
      console.error('[Deposits] Verify deposit failed:', updateError);
      return { success: false, error: updateError.message };
    }

    // If verified and bank_account_id exists, update bank balance
    if (status === 'verified' && deposit.bank_account_id && deposit.amount > 0) {
      const { data: accountData, error: accountError } = await supabase
        .from('bank_accounts')
        .select('current_balance')
        .eq('id', deposit.bank_account_id)
        .single();

      if (accountError) {
        console.error('[Deposits] Failed to fetch bank account for balance update:', accountError);
        // Rollback deposit status
        await supabase
          .from('deposits')
          .update({ status: 'pending_verification', verified_by: null, verified_at: null, updated_at: now })
          .eq('id', depositId);
        return { success: false, error: `Bank account fetch failed: ${accountError.message}` };
      }

      const newBalance = (accountData.current_balance || 0) + deposit.amount;

      const { error: updateError2 } = await supabase
        .from('bank_accounts')
        .update({ current_balance: newBalance, updated_at: now })
        .eq('id', deposit.bank_account_id);

      if (updateError2) {
        console.error('[Deposits] Bank account balance update failed:', updateError2);
        // Rollback deposit status
        await supabase
          .from('deposits')
          .update({ status: 'pending_verification', verified_by: null, verified_at: null, updated_at: now })
          .eq('id', depositId);
        return { success: false, error: `Balance update failed: ${updateError2.message}` };
      }
    }

    return { success: true, data: mapRowToDeposit(updatedDeposit) };
  } catch (err) {
    console.error('[Deposits] Verify deposit exception:', err);
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ============================================================
// DELETE — Delete deposit (with balance rollback if verified)
// ============================================================

export async function deleteDeposit(depositId: string): Promise<{ success: boolean; error?: string }> {
  try {
    // Get deposit first
    const { data: deposit, error: fetchError } = await supabase
      .from('deposits')
      .select('*')
      .eq('id', depositId)
      .single();

    if (fetchError || !deposit) {
      return { success: false, error: 'Deposit not found' };
    }

    // If verified and has bank_account_id, rollback balance
    if (deposit.status === 'verified' && deposit.bank_account_id && deposit.amount > 0) {
      const { data: accountData, error: accountError } = await supabase
        .from('bank_accounts')
        .select('current_balance')
        .eq('id', deposit.bank_account_id)
        .single();

      if (!accountError && accountData) {
        const newBalance = Math.max(0, (accountData.current_balance || 0) - deposit.amount);
        await supabase
          .from('bank_accounts')
          .update({ current_balance: newBalance, updated_at: new Date().toISOString() })
          .eq('id', deposit.bank_account_id);
      }
    }

    // Delete deposit
    const { error: deleteError } = await supabase.from('deposits').delete().eq('id', depositId);

    if (deleteError) {
      console.error('[Deposits] Delete deposit failed:', deleteError);
      return { success: false, error: deleteError.message };
    }

    return { success: true };
  } catch (err) {
    console.error('[Deposits] Delete deposit exception:', err);
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

export default {
  fetchDeposits,
  fetchDepositSummary,
  createDeposit,
  verifyDeposit,
  deleteDeposit,
};
