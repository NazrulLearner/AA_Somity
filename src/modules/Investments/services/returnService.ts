// ==========================================
// Return Service — Supabase CRUD
// ==========================================

import { supabase } from '../../../services/supabase/client';
import type { ReturnRecord, ReturnCreateInput, ReturnUpdateInput } from '../types';

const TABLE = 'return_records';

const fromSupabase = (data: any): ReturnRecord => {
  return {
    ...data,
    id: data.id,
    created_date: data.created_at,
  } as ReturnRecord;
};

export const returnService = {
  async create(input: ReturnCreateInput): Promise<ReturnRecord> {
    const { data, error } = await supabase
      .from(TABLE)
      .insert(input)
      .select()
      .single();

    if (error) throw error;
    return fromSupabase(data);
  },

  async listByInvestment(investmentId: string): Promise<ReturnRecord[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('investment_id', investmentId)
      .order('returned_at', { ascending: false });

    if (error) throw error;
    return (data || []).map(fromSupabase);
  },

  async listAll(): Promise<ReturnRecord[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .order('returned_at', { ascending: false });

    if (error) throw error;
    return (data || []).map(fromSupabase);
  },

  async update(id: string, input: ReturnUpdateInput): Promise<void> {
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