// ==========================================
// Transaction Service — Supabase CRUD
// ==========================================

import { supabase } from '../../../services/supabase/client';
import type {
  InvestmentTransaction,
  TransactionCreateInput,
  TransactionUpdateInput,
} from '../types';

const TABLE = 'investment_transactions';

const fromSupabase = (data: any): InvestmentTransaction => {
  return {
    ...data,
    id: data.id,
    created_date: data.created_at,
  } as InvestmentTransaction;
};

export const transactionService = {
  async create(input: TransactionCreateInput): Promise<InvestmentTransaction> {
    const clean = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
    const { data, error } = await supabase
      .from(TABLE)
      .insert({
        ...clean,
        status: input.status || 'Completed',
      })
      .select()
      .single();

    if (error) throw error;
    return fromSupabase(data);
  },

  async listByInvestment(investmentId: string): Promise<InvestmentTransaction[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('investment_id', investmentId)
      .order('transaction_date', { ascending: false });

    if (error) throw error;
    return (data || []).map(fromSupabase);
  },

  async listAll(): Promise<InvestmentTransaction[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .order('transaction_date', { ascending: false });

    if (error) throw error;
    return (data || []).map(fromSupabase);
  },

  async update(id: string, input: TransactionUpdateInput): Promise<void> {
    const { error } = await supabase
      .from(TABLE)
      .update(input)
      .eq('id', id);

    if (error) throw error;
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase
      .from(TABLE)
      .delete()
      .eq('id', id);

    if (error) throw error;
  },
};