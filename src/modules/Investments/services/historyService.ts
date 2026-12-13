// ==========================================
// History Service — Supabase CRUD
// ==========================================

import { supabase } from '../../../services/supabase/client';
import type { InvestmentHistory, HistoryCreateInput } from '../types';

const TABLE = 'investment_history';

const fromSupabase = (data: any): InvestmentHistory => {
  return {
    ...data,
    id: data.id,
    created_date: data.created_at,
  } as InvestmentHistory;
};

export const historyService = {
  async create(input: HistoryCreateInput): Promise<InvestmentHistory> {
    const clean = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
    const { data, error } = await supabase
      .from(TABLE)
      .insert(clean)
      .select()
      .single();

    if (error) throw error;
    return fromSupabase(data);
  },

  async listByInvestment(investmentId: string): Promise<InvestmentHistory[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('investment_id', investmentId)
      .order('event_date', { ascending: false });

    if (error) throw error;
    return (data || []).map(fromSupabase);
  },

  async listAll(): Promise<InvestmentHistory[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .order('event_date', { ascending: false });

    if (error) throw error;
    return (data || []).map(fromSupabase);
  },
};