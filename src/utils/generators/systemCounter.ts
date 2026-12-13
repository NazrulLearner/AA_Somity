// src/utils/generators/systemCounter.ts (Supabase version)

import { supabase } from '../../services/supabase/client';

export type CounterName =
  | 'bank_accounts_somity'
  | 'bank_accounts_collector'
  | 'members'
  | 'loans'
  | 'loan_applications'
  | 'contributions'
  | 'receipts'
  | 'transactions'
  | 'investments'
  | 'businesses';

export interface CounterConfig {
  prefix: string;
  padLength: number;
  separator?: string;
}

export const COUNTER_CONFIGS: Record<CounterName, CounterConfig> = {
  bank_accounts_somity: { prefix: 'SOMITY_BANK', padLength: 3, separator: '_' },
  bank_accounts_collector: { prefix: 'COLLECTOR_BANK', padLength: 3, separator: '_' },
  members: { prefix: 'MBR', padLength: 4, separator: '_' },
  loans: { prefix: 'LN', padLength: 4, separator: '_' },
  loan_applications: { prefix: 'APP', padLength: 5, separator: '_' },
  contributions: { prefix: 'CTRB', padLength: 6, separator: '_' },
  receipts: { prefix: 'RCPT', padLength: 6, separator: '_' },
  transactions: { prefix: 'TRX', padLength: 8, separator: '_' },
  investments: { prefix: 'INV', padLength: 4, separator: '_' },
  businesses: { prefix: 'BSN', padLength: 4, separator: '_' }
};

/**
 * Generates a unique system ID using Supabase atomic RPC `increment_counter`.
 * Falls back to timestamp+random on error.
 */
export const generateId = async (
  counterName: CounterName,
  customPrefix?: string,
  customPadLength?: number
): Promise<string> => {
  const config = COUNTER_CONFIGS[counterName];
  const prefix = customPrefix || config.prefix;
  const padLength = customPadLength || config.padLength;
  const separator = config.separator || '_';

  try {
    // Use atomic PostgreSQL RPC to avoid race conditions
    const { data, error } = await supabase.rpc('increment_counter', {
      counter_name: counterName,
      prefix_val: prefix,
      pad_len: padLength,
      sep_val: separator
    });

    if (error || !data) {
      throw error || new Error('No data returned from increment_counter');
    }

    return data; // Returns formatted ID like "MBR_0001"
  } catch (error) {
    console.error(`Error generating ID for ${counterName}:`, error);
    const timestamp = Date.now();
    const random = Math.random().toString(36).substring(2, 6);
    return `${prefix}${separator}${timestamp}_${random}`;
  }
};

export const resetCounter = async (
  counterName: CounterName,
  newCount: number = 0
): Promise<void> => {
  try {
    await supabase
      .from('system_counters')
      .upsert({
        id: counterName,
        count: newCount,
        updated_at: new Date().toISOString()
      });
  } catch (error) {
    console.error('Error resetting counter:', error);
  }
};

export const getCurrentCount = async (counterName: CounterName): Promise<number> => {
  try {
    const { data, error } = await supabase
      .from('system_counters')
      .select('count')
      .eq('id', counterName)
      .single();

    if (error) return 0;
    return data?.count || 0;
  } catch (error) {
    console.error('Error getting counter:', error);
    return 0;
  }
};

export const previewNextId = async (counterName: CounterName): Promise<string> => {
  const config = COUNTER_CONFIGS[counterName];
  const currentCount = await getCurrentCount(counterName);
  const nextCount = currentCount + 1;
  return `${config.prefix}${config.separator || '_'}${String(nextCount).padStart(config.padLength, '0')}`;
};

export const isValidId = (id: string, counterName: CounterName): boolean => {
  const config = COUNTER_CONFIGS[counterName];
  const pattern = new RegExp(`^${config.prefix}${config.separator || '_'}\\d{${config.padLength}}$`);
  return pattern.test(id);
};
