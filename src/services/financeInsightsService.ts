// src/services/financeInsightsService.ts
// মাসিক ক্লোজিং, বকেয়া তালিকা ও সদস্য লেজারের জন্য shared data layer।
// Source of truth: supabase/schema.sql (members, contributions, deposits,
// loans, loan_repayments)। SQL এখনো live Supabase-এ run না হলে query fail
// করবে — তখন dataUnavailable=true ফেরত যাবে, UI banner দেখাবে (ভুয়া ডেটা নয়)।
import { supabase } from './supabase/client';

export interface MemberRow {
  id: string;
  member_number: string | null;
  name: string;
  phone: string | null;
  join_date: string | null;
  status: string | null;
}
export interface ContributionRow {
  id: string; member_id: string; amount: number; month: number; year: number;
  date: string; type: string | null; status: string | null; receipt_number: string | null;
}
export interface DepositRow {
  id: string; amount: number; date: string; status: string | null;
  member_ids: string[] | null; bank_account_name: string | null; deposit_no: string | null;
}
export interface LoanRow {
  id: string; member_id: string; principal_amount: number; total_payable: number;
  outstanding_amount: number; status: string | null; disbursed_at: string | null; created_at: string;
}
export interface RepaymentRow {
  id: string; loan_id: string; member_id: string; amount: number;
  paid_at: string; receipt_number: string | null; status: string | null;
}
export interface FinanceData {
  members: MemberRow[]; contributions: ContributionRow[]; deposits: DepositRow[];
  loans: LoanRow[]; repayments: RepaymentRow[];
  monthlyFee: number; dataUnavailable: boolean; errorMessage?: string;
}

export const DEFAULT_MONTHLY_FEE = 1500; // owner context: ২০ সদস্য × ৳১,৫০০
const PAID_STATUSES = ['completed', 'paid'];

export async function fetchFinanceData(): Promise<FinanceData> {
  const empty: FinanceData = {
    members: [], contributions: [], deposits: [], loans: [], repayments: [],
    monthlyFee: DEFAULT_MONTHLY_FEE, dataUnavailable: true,
  };
  try {
    const [m, c, d, l, r, s] = await Promise.all([
      supabase.from('members').select('id,member_number,name,phone,join_date,status').order('member_number'),
      supabase.from('contributions').select('id,member_id,amount,month,year,date,type,status,receipt_number').in('status', PAID_STATUSES),
      supabase.from('deposits').select('id,amount,date,status,member_ids,bank_account_name,deposit_no'),
      supabase.from('loans').select('id,member_id,principal_amount,total_payable,outstanding_amount,status,disbursed_at,created_at'),
      supabase.from('loan_repayments').select('id,loan_id,member_id,amount,paid_at,receipt_number,status'),
      supabase.from('somity_settings').select('fee').eq('id', 'config').maybeSingle(),
    ]);
    const firstError = m.error || c.error || d.error || l.error || r.error;
    if (firstError) return { ...empty, errorMessage: firstError.message };
    const fee = Number((s.data?.fee as { amountPerShare?: number } | null)?.amountPerShare);
    return {
      members: (m.data ?? []) as MemberRow[],
      contributions: (c.data ?? []).map((x) => ({ ...x, amount: Number(x.amount) })) as ContributionRow[],
      deposits: (d.data ?? []).map((x) => ({ ...x, amount: Number(x.amount) })) as DepositRow[],
      loans: (l.data ?? []).map((x) => ({
        ...x, principal_amount: Number(x.principal_amount),
        total_payable: Number(x.total_payable), outstanding_amount: Number(x.outstanding_amount),
      })) as LoanRow[],
      repayments: (r.data ?? []).map((x) => ({ ...x, amount: Number(x.amount) })) as RepaymentRow[],
      monthlyFee: fee > 0 ? fee : DEFAULT_MONTHLY_FEE,
      dataUnavailable: false,
    };
  } catch (e) {
    return { ...empty, errorMessage: e instanceof Error ? e.message : 'Unknown error' };
  }
}

export const BN_MONTHS = ['জানুয়ারি','ফেব্রুয়ারি','মার্চ','এপ্রিল','মে','জুন','জুলাই','আগস্ট','সেপ্টেম্বর','অক্টোবর','নভেম্বর','ডিসেম্বর'];
export const fmtBDT = (n: number) => `৳${Math.round(n).toLocaleString('en-IN')}`;
