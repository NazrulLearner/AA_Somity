// src/app/context/SomitySettingsProvider.tsx
import React, { createContext, useContext, useState, useEffect, type ReactNode } from 'react'
import { useAuth } from '../providers/AuthProvider'
import { supabase } from '../../services/supabase/client'
import { DEFAULT_SOMITY_SETTINGS } from '../../types/settings'
import {
  formatAmountSettings, formatDateSettings, formatMonthBn,
  resolveFormatSettings, setFormatSettings,
} from '../../utils/formatters/formatService'

// ============================================
// TYPES
// ============================================

interface SomitySettingsContextType {
  settings: any
  permissions: any
  loading: boolean
  refresh: () => Promise<void>
  hasPermission: (permission: string) => boolean
  getSetting: (path: string, defaultValue?: any) => any
  getDateFormat: () => string
  getCurrencySymbol: () => string
  getCurrencyCode: () => string
  getCurrencyPosition: () => 'before' | 'after'
  getDecimalPlaces: () => number
  getThousandSeparator: () => string
  getDecimalSeparator: () => string
  formatDate: (date: any) => string
  formatAmount: (amount: any) => string
  formatMonth: (ym: string | null | undefined) => string
}

// ============================================
// CONTEXT
// ============================================

const SomitySettingsContext = createContext<SomitySettingsContextType | null>(null)

export const useSomitySettings = () => {
  const context = useContext(SomitySettingsContext)
  if (!context) {
    throw new Error('useSomitySettings must be used within SomitySettingsProvider')
  }
  return context
}

// ============================================
// PROVIDER
// ============================================

interface SomitySettingsProviderProps {
  children: ReactNode
}

export const SomitySettingsProvider: React.FC<SomitySettingsProviderProps> = ({ children }) => {
  const { userData, currentMember } = useAuth()
  const [settings, setSettings] = useState<any>(DEFAULT_SOMITY_SETTINGS)
  const [permissions, setPermissions] = useState<any>({})
  const [loading, setLoading] = useState(true)

  const userRole = userData?.role ||
                   currentMember?.membership?.role ||
                   'member'

  useEffect(() => {
    let cancelled = false
    // Unique channel names per effect run: supabase.channel(name) returns the
    // existing channel for a reused name, and adding postgres_changes
    // callbacks after subscribe() throws (StrictMode double-effect / role change).
    const suffix = Math.random().toString(36).slice(2, 10)

    const settingsSubscription = supabase
      .channel(`somity_settings_changes_${suffix}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'somity_settings' }, (payload) => {
        if (payload.new) {
          const merged = { ...DEFAULT_SOMITY_SETTINGS, ...payload.new }
          setFormatSettings(merged.financial)
          setSettings(merged)
        }
      })
      .subscribe()

    const permissionsSubscription = supabase
      .channel(`roles_changes_${suffix}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'roles', filter: `id=eq.${userRole}` }, (payload: any) => {
        if (payload.new) {
          setPermissions(Array.isArray(payload.new.permissions) ? Object.fromEntries(payload.new.permissions.map((perm: string) => [perm, true])) : (payload.new.permissions || {}))
        }
      })
      .subscribe()

    const loadSettings = async () => {
      const { data: settingsData } = await supabase
        .from('somity_settings')
        .select('*')
        .eq('id', 'config')
        .maybeSingle()

      if (cancelled) return
      if (settingsData) {
        const merged = { ...DEFAULT_SOMITY_SETTINGS, ...settingsData }
        setFormatSettings(merged.financial)
        setSettings(merged)
      } else {
        setFormatSettings(DEFAULT_SOMITY_SETTINGS.financial)
      }
      setLoading(false)
    }

    const loadPermissions = async () => {
      // roles table: primary key `id` holds the role name (no role_name column)
      const { data: roleData } = await supabase
        .from('roles')
        .select('permissions')
        .eq('id', userRole)
        .maybeSingle()

      if (cancelled) return
      if (roleData) {
        setPermissions(Array.isArray(roleData.permissions) ? Object.fromEntries(roleData.permissions.map((perm: string) => [perm, true])) : (roleData.permissions || {}))
      } else {
        setPermissions({
          viewMembers: false,
          viewFees: true,
          viewLoans: true,
          applyLoan: true,
          viewReports: true,
          viewNotices: true,
        })
      }
    }

    loadSettings()
    loadPermissions()

    return () => {
      cancelled = true
      supabase.removeChannel(settingsSubscription)
      supabase.removeChannel(permissionsSubscription)
    }
  }, [userRole])

  const refresh = async () => {
    setLoading(true)
    setTimeout(() => setLoading(false), 500)
  }

  const hasPermission = (permission: string): boolean => {
    return permissions[permission] === true
  }

  const getSetting = (path: string, defaultValue: any = null): any => {
    const keys = path.split('.')
    let value = settings
    for (const key of keys) {
      if (value === undefined || value === null) return defaultValue
      value = value[key]
    }
    return value !== undefined ? value : defaultValue
  }

  // Format মান সবসময় central formatService দিয়ে (FORMAT.md);
  // settings অনুপস্থিত হলে default: 1,234,567.00 ৳ / 01-Apr-2026
  const fmt = () => resolveFormatSettings(settings?.financial)
  const getDateFormat = () => fmt().dateFormat
  const getCurrencySymbol = () => fmt().currencySymbol
  const getCurrencyCode = () => fmt().currencyCode
  const getCurrencyPosition = () => fmt().currencyPosition
  const getDecimalPlaces = () => fmt().decimalPlaces
  const getThousandSeparator = () => fmt().thousandSeparator
  const getDecimalSeparator = () => fmt().decimalSeparator

  const formatDateHelper = (date: any) => formatDateSettings(date, settings?.financial)
  const formatAmountHelper = (amount: any) => formatAmountSettings(amount, settings?.financial)

  const value: SomitySettingsContextType = {
    settings,
    permissions,
    loading,
    refresh,
    hasPermission,
    getSetting,
    getDateFormat,
    getCurrencySymbol,
    getCurrencyCode,
    getCurrencyPosition,
    getDecimalPlaces,
    getThousandSeparator,
    getDecimalSeparator,
    formatDate: formatDateHelper,
    formatAmount: formatAmountHelper,
    formatMonth: formatMonthBn
  }

  return (
    <SomitySettingsContext.Provider value={value}>
      {children}
    </SomitySettingsContext.Provider>
  )
}