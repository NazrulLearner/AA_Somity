// ==========================================
// Participant Service — Supabase CRUD
// ==========================================

import { supabase } from '../../../services/supabase/client';
import type {
  InvestmentParticipant,
  ParticipantCreateInput,
  ParticipantUpdateInput,
} from '../types';

const TABLE = 'investment_participants';

const fromSupabase = (data: any): InvestmentParticipant => {
  return {
    ...data,
    id: data.id,
    created_date: data.created_at,
  } as InvestmentParticipant;
};

export const participantService = {
  async create(input: ParticipantCreateInput): Promise<InvestmentParticipant> {
    const { data, error } = await supabase
      .from(TABLE)
      .insert(input)
      .select()
      .single();

    if (error) throw error;
    return fromSupabase(data);
  },

  async bulkCreate(inputs: ParticipantCreateInput[]): Promise<void> {
    const { error } = await supabase
      .from(TABLE)
      .insert(inputs);

    if (error) throw error;
  },

  async listByInvestment(investmentId: string): Promise<InvestmentParticipant[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('investment_id', investmentId);

    if (error) throw error;
    return (data || []).map(fromSupabase);
  },

  // Only the Somity's own rows (one per investment) — used for the "Funded" column on the list page.
  async listSomity(): Promise<InvestmentParticipant[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('participant_type', 'Somity');

    if (error) throw error;
    return (data || []).map(fromSupabase);
  },

  async listAll(): Promise<InvestmentParticipant[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*');

    if (error) throw error;
    return (data || []).map(fromSupabase);
  },

  async update(id: string, input: ParticipantUpdateInput): Promise<void> {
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

  async removeByInvestment(investmentId: string): Promise<void> {
    const { error } = await supabase
      .from(TABLE)
      .delete()
      .eq('investment_id', investmentId);

    if (error) throw error;
  },
};