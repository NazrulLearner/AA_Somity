// src/modules/settings/hooks/useBankAccountsForSettings.ts (Supabase version)

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../../services/supabase/client';
import type { BankAccount } from '../../../types/settings';

export const useBankAccountsForSettings = (ownerType: 'somity' | 'collector', collectorId?: string) => {
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [loading, setLoading] = useState(true);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('bank_accounts')
        .select('*')
        .eq('owner_type', ownerType)
        .eq('is_active', true);

      if (ownerType === 'collector' && collectorId) {
        query = query.or(`collector_member_number.eq.${collectorId},owner_id.eq.${collectorId}`);
      }

      const { data, error } = await query.order('bank_name', { ascending: true });

      if (error) throw error;

      const accountsData: BankAccount[] = (data || []).map((row) => ({
        id: row.id,
        accountId: row.id,
        accountName: row.account_name || row.name || '',
        accountNumber: row.account_number || '',
        bankName: row.bank_name || '',
        branchName: row.branch_name || '',
        accountType: row.account_type || row.type || 'savings',
        isActive: row.is_active === true,
        balance: row.balance ?? row.current_balance ?? row.opening_balance ?? 0,
        openingBalance: row.opening_balance || 0,
        routingNumber: row.routing_number || '',
        swiftCode: row.swift_code || '',
        notes: row.notes || '',
        ownerType: row.owner_type || ownerType,
        ownerId: row.owner_id || '',
        collectorId: row.collector_member_number || row.owner_id,
        collectorName: row.collector_name,
        collectorMemberId: row.collector_member_number || row.owner_id,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      } as BankAccount));

      setAccounts(accountsData);
    } catch (error) {
      console.error('Error loading accounts:', error);
    } finally {
      setLoading(false);
    }
  }, [ownerType, collectorId]);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  return { accounts, loading, loadAccounts };
};

export default useBankAccountsForSettings;
