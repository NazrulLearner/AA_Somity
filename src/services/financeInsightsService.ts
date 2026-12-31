// src/services/financeInsightsService.ts
// মাসিক ক্লোজিং ও Member Dues-এর জন্য shared data layer।
// Source of truth: supabase/schema.sql (members, contributions, deposits,
// loans, loan_repayments)। কোনো table-এর query fail করলে শুধু ওই table-এর
// data খালি থাকবে, বাকিগুলো ঠিকমতো ফেরত যাবে — একটা table-এর error-এ
// পুরো পেজ (সদস্য তালিকাসহ) blank হবে না। failedTables-এ কোন কোন অংশ
// আসেনি তা থাকে, UI সৎ banner দেখাবে (ভুয়া ডেটা নয়)।
import { supabase } from './supabase/client';
import { formatAmountSettings } from '../utils/formatters/formatService';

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
  batch_id: string | null; fee_month: string | null;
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
  monthlyFee: number;
  /** true হলে অন্তত একটা অংশ আসেনি (failedTables দেখুন); যেসব অংশ
   *  এসেছে সেগুলোর data ঠিকই আছে। */
  dataUnavailable: boolean;
  /** যেসব অংশের query fail করেছে, বাংলায় নামসহ। সব ঠিক থাকলে []। */
  failedTables: string[];
  errorMessage?: string;
}

export const DEFAULT_MONTHLY_FEE = 1500; // owner context: মাসিক ফি ৳১,৫০০
// contributions.status হলো transaction_status ENUM
// ('pending','completed','cancelled','reversed') — 'paid' এই enum-এ নেই,
// পাঠালে PostgREST 400 দেয় এবং পুরো query fail করে। পরিশোধিত মানে
// শুধুই 'completed'।
const PAID_STATUSES = ['completed'];

/** একটা table-এর query; error/throw যাই হোক, বাকিদের আটকাবে না। */
async function fetchTable<T>(
  label: string,
  query: PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  failures: string[],
): Promise<T[]> {
  try {
    const { data, error } = await query;
    if (error) {
      failures.push(`${label}: ${error.message}`);
      return [];
    }
    return data ?? [];
  } catch (e) {
    failures.push(`${label}: ${e instanceof Error ? e.message : 'Unknown error'}`);
    return [];
  }
}

export async function fetchFinanceData(): Promise<FinanceData> {
  const failures: string[] = [];
  const [members, contributions, deposits, loans, repayments, fee] = await Promise.all([
    fetchTable<MemberRow>(
      'সদস্য তালিকা',
      supabase.from('members').select('id,member_number,name,phone,join_date,status').order('member_number'),
      failures,
    ),
    fetchTable<ContributionRow>(
      'চাঁদা/জমা',
      supabase.from('contributions').select('id,member_id,amount,month,year,date,type,status,receipt_number,batch_id,fee_month').in('status', PAID_STATUSES),
      failures,
    ),
    fetchTable<DepositRow>(
      'ব্যাংক জমা',
      supabase.from('deposits').select('id,amount,date,status,member_ids,bank_account_name,deposit_no'),
      failures,
    ),
    fetchTable<LoanRow>(
      'ঋণ',
      supabase.from('loans').select('id,member_id,principal_amount,total_payable,outstanding_amount,status,disbursed_at,created_at'),
      failures,
    ),
    fetchTable<RepaymentRow>(
      'ঋণের কিস্তি',
      supabase.from('loan_repayments').select('id,loan_id,member_id,amount,paid_at,receipt_number,status'),
      failures,
    ),
    (async (): Promise<number> => {
      try {
        const { data, error } = await supabase
          .from('somity_settings').select('fee').eq('id', 'config').maybeSingle();
        if (error) failures.push(`সেটিংস: ${error.message}`);
        const amount = Number((data?.fee as { amountPerShare?: number } | null)?.amountPerShare);
        return amount > 0 ? amount : DEFAULT_MONTHLY_FEE;
      } catch (e) {
        failures.push(`সেটিংস: ${e instanceof Error ? e.message : 'Unknown error'}`);
        return DEFAULT_MONTHLY_FEE;
      }
    })(),
  ]);

  return {
    members,
    contributions: contributions.map((x) => ({ ...x, amount: Number(x.amount) })),
    deposits: deposits.map((x) => ({ ...x, amount: Number(x.amount) })),
    loans: loans.map((x) => ({
      ...x, principal_amount: Number(x.principal_amount),
      total_payable: Number(x.total_payable), outstanding_amount: Number(x.outstanding_amount),
    })),
    repayments: repayments.map((x) => ({ ...x, amount: Number(x.amount) })),
    monthlyFee: fee,
    dataUnavailable: failures.length > 0,
    failedTables: failures,
    errorMessage: failures.length > 0 ? failures.join(' | ') : undefined,
  };
}

export const BN_MONTHS = ['জানুয়ারি','ফেব্রুয়ারি','মার্চ','এপ্রিল','মে','জুন','জুলাই','আগস্ট','সেপ্টেম্বর','অক্টোবর','নভেম্বর','ডিসেম্বর'];
// Amount format Settings থেকে (central formatService, FORMAT.md);
// settings লোডের আগে default: 1,234,567.00 ৳
export const fmtBDT = (n: number) => formatAmountSettings(n);
