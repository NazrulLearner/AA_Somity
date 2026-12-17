// src/services/basicPagesService.ts
// Placeholder পেজগুলোর basic সংস্করণের shared data layer (2026-12-17)।
// শুধু verified schema table/column (supabase/AA_Somity-SQL-FINAL-29-tables.sql
// + fee-cycles.sql): bank_accounts, bank_transactions, fund_transactions,
// fee_claims, loan_disbursements, investment_projects, investments, users,
// members, somity_settings। cash_balances/daily_closings schema-তে নেই —
// তাই এখানে ব্যবহার হয়নি। Table/RLS না মিললে dataUnavailable=true,
// UI banner দেখাবে — ভুয়া ডেটা নয় (financeInsightsService-এর একই pattern)।
import { supabase } from './supabase/client';
import type { ListData } from './remainingService';

export type { ListData };

async function fetchList<T>(
  table: string,
  columns: string,
  orderBy: string,
  ascending = false,
): Promise<ListData<T>> {
  try {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .order(orderBy, { ascending })
      .limit(1000);
    if (error) return { rows: [], dataUnavailable: true, errorMessage: error.message };
    return { rows: (data ?? []) as T[], dataUnavailable: false };
  } catch (e) {
    return {
      rows: [],
      dataUnavailable: true,
      errorMessage: e instanceof Error ? e.message : 'Unknown error',
    };
  }
}

const num = <T extends Record<string, unknown>>(rows: T[], keys: string[]): T[] =>
  rows.map((r) => {
    const out: Record<string, unknown> = { ...r };
    for (const k of keys) out[k] = Number(r[k] ?? 0);
    return out as T;
  });

// ---------- ব্যাংক হিসাব ও লেনদেন ----------
export interface BankAccountRow {
  id: string; name: string; bank_name: string; account_number: string;
  branch_name: string | null; type: string | null; current_balance: number;
  is_active: boolean; is_default: boolean;
}
export interface BankTxRow {
  id: string; bank_account_id: string; transaction_id: string; type: string;
  amount: number; balance_after: number; status: string | null;
  description: string | null; transaction_date: string; is_reconciled: boolean;
}
export interface FundTxRow {
  id: string; type: string; from_account_id: string | null;
  to_account_id: string | null; amount: number; description: string | null;
  reference_number: string | null; status: string | null; transaction_date: string;
}
export const fetchBankAccounts = async (): Promise<ListData<BankAccountRow>> => {
  const r = await fetchList<BankAccountRow>(
    'bank_accounts',
    'id,name,bank_name,account_number,branch_name,type,current_balance,is_active,is_default',
    'name', true,
  );
  return { ...r, rows: num(r.rows as unknown as Record<string, unknown>[], ['current_balance']) as unknown as BankAccountRow[] };
};
export const fetchBankTransactions = async (): Promise<ListData<BankTxRow>> => {
  const r = await fetchList<BankTxRow>(
    'bank_transactions',
    'id,bank_account_id,transaction_id,type,amount,balance_after,status,description,transaction_date,is_reconciled',
    'transaction_date',
  );
  return { ...r, rows: num(r.rows as unknown as Record<string, unknown>[], ['amount', 'balance_after']) as unknown as BankTxRow[] };
};
export const fetchFundTransactions = async (): Promise<ListData<FundTxRow>> => {
  const r = await fetchList<FundTxRow>(
    'fund_transactions',
    'id,type,from_account_id,to_account_id,amount,description,reference_number,status,transaction_date',
    'transaction_date',
  );
  return { ...r, rows: num(r.rows as unknown as Record<string, unknown>[], ['amount']) as unknown as FundTxRow[] };
};

// ---------- ফি দাবি (fee_claims) ----------
export interface FeeClaimRow {
  id: string; member_id: string; claim_id: string; member_name: string;
  total_amount: number; method: string; status: string; payment_date: string;
  collector_name: string | null; created_at: string;
}
export const fetchFeeClaims = async (): Promise<ListData<FeeClaimRow>> => {
  const r = await fetchList<FeeClaimRow>(
    'fee_claims',
    'id,member_id,claim_id,member_name,total_amount,method,status,payment_date,collector_name,created_at',
    'created_at',
  );
  return { ...r, rows: num(r.rows as unknown as Record<string, unknown>[], ['total_amount']) as unknown as FeeClaimRow[] };
};

// ---------- ঋণ বিতরণ (loan_disbursements) ----------
export interface DisbursementRow {
  id: string; loan_id: string; member_id: string; amount: number;
  method: string; reference_number: string | null; disbursed_at: string;
  notes: string | null;
}
export const fetchDisbursements = async (): Promise<ListData<DisbursementRow>> => {
  const r = await fetchList<DisbursementRow>(
    'loan_disbursements',
    'id,loan_id,member_id,amount,method,reference_number,disbursed_at,notes',
    'disbursed_at',
  );
  return { ...r, rows: num(r.rows as unknown as Record<string, unknown>[], ['amount']) as unknown as DisbursementRow[] };
};

// ---------- ব্যবসা/প্রকল্প (investment_projects — Business module-এর আসল table) ----------
export interface BusinessProjectRow {
  id: string; name: string; description: string | null; type: string;
  status: string; start_date: string; end_date: string | null;
  budget: number; spent: number; created_at: string; updated_at: string;
}
const PROJECT_COLS =
  'id,name,description,type,status,start_date,end_date,budget,spent,created_at,updated_at';
export const fetchBusinessProjects = async (): Promise<ListData<BusinessProjectRow>> => {
  const r = await fetchList<BusinessProjectRow>('investment_projects', PROJECT_COLS, 'created_at');
  return { ...r, rows: num(r.rows as unknown as Record<string, unknown>[], ['budget', 'spent']) as unknown as BusinessProjectRow[] };
};
export async function fetchBusinessProject(
  id: string,
): Promise<{ row: BusinessProjectRow | null; dataUnavailable: boolean; errorMessage?: string }> {
  const { data, error } = await supabase
    .from('investment_projects').select(PROJECT_COLS).eq('id', id).maybeSingle();
  if (error) return { row: null, dataUnavailable: true, errorMessage: error.message };
  if (!data) return { row: null, dataUnavailable: false };
  const row = { ...data, budget: Number(data.budget), spent: Number(data.spent) } as BusinessProjectRow;
  return { row, dataUnavailable: false };
}
export interface BusinessProjectInput {
  name: string; description: string | null; type: string; status: string;
  start_date: string; end_date: string | null; budget: number; spent: number;
}
// RLS: insert/update super_admin/admin/cashier (investment_projects_* policy)।
export async function createBusinessProject(
  input: BusinessProjectInput,
): Promise<{ ok: boolean; id?: string; errorMessage?: string }> {
  const { data, error } = await supabase
    .from('investment_projects').insert(input).select('id').single();
  return error
    ? { ok: false, errorMessage: error.message }
    : { ok: true, id: data.id as string };
}
export async function updateBusinessProject(
  id: string,
  input: BusinessProjectInput,
): Promise<{ ok: boolean; errorMessage?: string }> {
  const { error } = await supabase
    .from('investment_projects')
    .update({ ...input, updated_at: new Date().toISOString() })
    .eq('id', id);
  return error ? { ok: false, errorMessage: error.message } : { ok: true };
}

// ---------- বিনিয়োগ (investments — assets/wealth derived view-এর জন্য) ----------
export interface InvestmentRow {
  id: string; project_id: string; name: string; type: string; status: string;
  total_amount: number; current_funded: number; expected_return_rate: number;
  start_date: string; maturity_date: string | null; created_at: string;
}
export const fetchInvestments = async (): Promise<ListData<InvestmentRow>> => {
  const r = await fetchList<InvestmentRow>(
    'investments',
    'id,project_id,name,type,status,total_amount,current_funded,expected_return_rate,start_date,maturity_date,created_at',
    'created_at',
  );
  return {
    ...r,
    rows: num(r.rows as unknown as Record<string, unknown>[],
      ['total_amount', 'current_funded', 'expected_return_rate']) as unknown as InvestmentRow[],
  };
};

// ---------- ব্যবহারকারী (users + যুক্ত member) ----------
export interface AppUserRow {
  id: string; email: string; role: string; is_active: boolean;
  created_at: string; last_login_at: string | null;
  member_number: string | null; member_name: string | null;
  member_phone: string | null; member_status: string | null;
  member_join_date: string | null;
}
const USER_SELECT =
  'id,email,role,is_active,created_at,last_login_at,' +
  'members!members_user_id_fkey(member_number,name,phone,status,join_date)';
function mapUser(row: Record<string, unknown>): AppUserRow {
  const m = (row.members as Record<string, unknown>[] | null)?.[0];
  return {
    id: row.id as string,
    email: row.email as string,
    role: row.role as string,
    is_active: row.is_active !== false,
    created_at: row.created_at as string,
    last_login_at: (row.last_login_at as string | null) ?? null,
    member_number: (m?.member_number as string | null) ?? null,
    member_name: (m?.name as string | null) ?? null,
    member_phone: (m?.phone as string | null) ?? null,
    member_status: (m?.status as string | null) ?? null,
    member_join_date: (m?.join_date as string | null) ?? null,
  };
}
export async function fetchAppUsers(): Promise<ListData<AppUserRow>> {
  const { data, error } = await supabase.from('users').select(USER_SELECT).limit(1000);
  if (error) return { rows: [], dataUnavailable: true, errorMessage: error.message };
  return {
    rows: ((data ?? []) as unknown as Record<string, unknown>[]).map(mapUser),
    dataUnavailable: false,
  };
}
export async function fetchAppUser(
  id: string,
): Promise<{ row: AppUserRow | null; dataUnavailable: boolean; errorMessage?: string }> {
  const { data, error } = await supabase
    .from('users').select(USER_SELECT).eq('id', id).maybeSingle();
  if (error) return { row: null, dataUnavailable: true, errorMessage: error.message };
  return {
    row: data ? mapUser(data as unknown as Record<string, unknown>) : null,
    dataUnavailable: false,
  };
}

// ---------- সমিতির সাধারণ তথ্য (somity_settings.general) ----------
export async function fetchSomityGeneral(): Promise<{
  general: Record<string, unknown>; dataUnavailable: boolean; errorMessage?: string;
}> {
  const { data, error } = await supabase
    .from('somity_settings').select('general,financial,fee').eq('id', 'config').maybeSingle();
  if (error) return { general: {}, dataUnavailable: true, errorMessage: error.message };
  return {
    general: {
      ...((data?.general as Record<string, unknown> | null) ?? {}),
      _financial: (data?.financial as Record<string, unknown> | null) ?? {},
      _fee: (data?.fee as Record<string, unknown> | null) ?? {},
    },
    dataUnavailable: false,
  };
}

// ---------- CSV export (Excel-এ খোলার জন্য BOM সহ) ----------
export function downloadCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) =>
    `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('en-GB') : '—';
