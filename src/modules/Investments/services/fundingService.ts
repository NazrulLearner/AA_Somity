// ==========================================
// Funding Service — Supabase CRUD
// ==========================================

import { supabase } from '../../../services/supabase/client';
import type { FundingRecord, FundingCreateInput, FundingUpdateInput } from '../types';

const TABLE = 'funding_records';

const fromSupabase = (data: any): FundingRecord => {
  return {
    ...data,
    id: data.id,
    created_date: data.created_at,
  } as FundingRecord;
};

export const fundingService = {
  async create(input: FundingCreateInput): Promise<FundingRecord> {
    const { data, error } = await supabase
      .from(TABLE)
      .insert({
        ...input,
        status: input.status || 'Confirmed',
      })
      .select()
      .single();

    if (error) throw error;
    return fromSupabase(data);
  },

  async listByInvestment(investmentId: string): Promise<FundingRecord[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('investment_id', investmentId)
      .order('funded_at', { ascending: false });

    if (error) throw error;
    return (data || []).map(fromSupabase);
  },

  async listAll(): Promise<FundingRecord[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .order('funded_at', { ascending: false });

    if (error) throw error;
    return (data || []).map(fromSupabase);
  },

  async update(id: string, input: FundingUpdateInput): Promise<void> {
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