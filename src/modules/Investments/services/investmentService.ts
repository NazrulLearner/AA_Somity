// ==========================================
// Investment Service — Supabase CRUD
// ==========================================

import { supabase } from '../../../services/supabase/client';
import type {
  Investment,
  InvestmentCreateInput,
  InvestmentUpdateInput,
  InvestmentFilters,
} from '../types';

const TABLE = 'investments';

// ===== Helpers =====

const fromSupabase = (data: any): Investment => {
  return {
    ...data,
    id: data.id,
    is_deleted: data.is_deleted || false,
    created_date: data.created_at,
    updated_date: data.updated_at,
  } as Investment;
};

// ===== CRUD Operations =====

export const investmentService = {
  /**
   * Create new investment
   */
  async create(input: InvestmentCreateInput): Promise<Investment> {
    const { data, error } = await supabase
      .from(TABLE)
      .insert({
        ...input,
        actual_return_amount: input.actual_return_amount || 0,
      })
      .select()
      .single();

    if (error) throw error;
    return fromSupabase(data);
  },

  /**
   * For the list page: newest first, soft-deleted removed, ONE query.
   * Supabase filters by `is_deleted` directly.
   */
  async listForTable(max = 100): Promise<{ items: Investment[]; capped: boolean }> {
    const { data, error, count } = await supabase
      .from(TABLE)
      .select('*', { count: 'exact' })
      .eq('is_deleted', false)
      .order('created_at', { ascending: false })
      .limit(max);

    if (error) throw error;
    const items = (data || []).map(fromSupabase);
    return { items, capped: (data?.length || 0) >= max };
  },

  /**
   * Is this reference number already used?
   */
  async referenceExists(reference: string): Promise<boolean> {
    const ref = reference.trim();
    if (!ref) return false;
    const { data, error } = await supabase
      .from(TABLE)
      .select('id')
      .eq('reference_number', ref)
      .limit(1);

    if (error) throw error;
    return (data?.length || 0) > 0;
  },

  /**
   * Get investment by ID
   */
  async getById(id: string): Promise<Investment | null> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
        if (error.code === 'PGRST116') return null;
        throw error;
    }
    return fromSupabase(data);
  },

  /**
   * List all investments with optional filters
   */
  async list(filters?: InvestmentFilters): Promise<Investment[]> {
    let query = supabase.from(TABLE).select('*').eq('is_deleted', false);

    if (filters?.status) query = query.eq('status', filters.status);
    if (filters?.category) query = query.eq('category', filters.category);

    query = query.order('created_at', { ascending: false });

    const { data, error } = await query;
    if (error) throw error;

    let results = (data || []).map(fromSupabase);

    // Client-side filter for search (Supabase full-text search would be better, but this matches original logic)
    if (filters?.search) {
      const s = filters.search.toLowerCase();
      results = results.filter(
        (inv) =>
          inv.investment_name?.toLowerCase().includes(s) ||
          inv.reference_number?.toLowerCase().includes(s) ||
          inv.opportunity?.toLowerCase().includes(s) ||
          inv.lead_investor_name?.toLowerCase().includes(s)
      );
    }

    if (filters?.structure) results = results.filter((i) => i.investment_structure === filters.structure);
    if (filters?.role) results = results.filter((i) => i.somity_role === filters.role);
    if (filters?.risk) results = results.filter((i) => i.risk_level === filters.risk);

    return results;
  },

  /**
   * Update investment
   */
  async update(id: string, input: InvestmentUpdateInput): Promise<void> {
    const { error } = await supabase
      .from(TABLE)
      .update({
        ...input,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);

    if (error) throw error;
  },

  /**
   * Delete investment (Soft Delete per project conventions)
   */
  async remove(id: string): Promise<void> {
    const { error } = await supabase
      .from(TABLE)
      .update({ is_deleted: true, deleted_at: new Date().toISOString() })
      .eq('id', id);

    if (error) throw error;
  },

  /**
   * Update status only
   */
  async updateStatus(id: string, status: Investment['status']): Promise<void> {
    const { error } = await supabase
      .from(TABLE)
      .update({
        status,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);

    if (error) throw error;
  },
};
