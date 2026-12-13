// ==========================================
// Document Service — Supabase CRUD
// ==========================================

import { supabase } from '../../../services/supabase/client';
import type {
  InvestmentDocument,
  DocumentCreateInput,
  DocumentUpdateInput,
} from '../types';

const TABLE = 'investment_documents';

const fromSupabase = (data: any): InvestmentDocument => {
  return {
    ...data,
    id: data.id,
    created_date: data.created_at,
  } as InvestmentDocument;
};

export const documentService = {
  async create(input: DocumentCreateInput): Promise<InvestmentDocument> {
    // Supabase rejects `undefined` values, so drop them first.
    const clean = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
    const { data, error } = await supabase
      .from(TABLE)
      .insert({
        ...clean,
        status: input.status || 'Active',
      })
      .select()
      .single();

    if (error) throw error;
    return fromSupabase(data);
  },

  async bulkCreate(inputs: DocumentCreateInput[]): Promise<void> {
    const cleanInputs = inputs.map(input => {
      const clean = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
      return {
        ...clean,
        status: input.status || 'Active',
      };
    });
    const { error } = await supabase
      .from(TABLE)
      .insert(cleanInputs);

    if (error) throw error;
  },

  async listByInvestment(investmentId: string): Promise<InvestmentDocument[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('investment_id', investmentId)
      .order('uploaded_at', { ascending: false });

    if (error) throw error;
    return (data || []).map(fromSupabase);
  },

  async listAll(): Promise<InvestmentDocument[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .order('uploaded_at', { ascending: false });

    if (error) throw error;
    return (data || []).map(fromSupabase);
  },

  async update(id: string, input: DocumentUpdateInput): Promise<void> {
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