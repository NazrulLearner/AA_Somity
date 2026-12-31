import { createClient } from '@supabase/supabase-js';

// Supabase configuration - uses Vite env variables
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables. Check .env file.');
}

// Create Supabase client with auth persistence
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
  },
});

export interface CreateMemberAccountResult {
  userId: string;
  email: string;
  role: string;
  memberId: string;
}

export class CreateMemberAccountError extends Error {
  code: string;
  status?: number;
  constructor(code: string, messageBn: string, status?: number) {
    super(messageBn);
    this.code = code;
    this.status = status;
  }
}

/**
 * Create a member login account through the `create-member-account`
 * Edge Function (server-side, service_role). The browser never signs
 * up users directly, so public signup can stay OFF in Supabase Auth.
 * If the function is not deployed yet this throws code
 * 'function_not_deployed' with a clear Bangla message — it must NEVER
 * silently fall back to public signup.
 */
export async function createMemberAccountViaEdgeFunction(params: {
  memberId: string;
  email: string;
  password: string;
  role: string;
}): Promise<CreateMemberAccountResult> {
  const { data, error } = await supabase.functions.invoke(
    'create-member-account',
    { body: params },
  );
  if (error) {
    // FunctionsHttpError carries the JSON body in error.context.
    let code = 'function_error';
    let messageBn = 'অ্যাকাউন্ট তৈরি করতে সমস্যা। আবার চেষ্টা করুন।';
    let status: number | undefined;
    const ctx: any = (error as any)?.context;
    if (ctx && typeof ctx.status === 'number') status = ctx.status;
    try {
      const body = ctx && typeof ctx.json === 'function' ? await ctx.json() : null;
      if (body?.code) code = body.code;
      if (body?.message_bn) messageBn = body.message_bn;
    } catch { /* keep defaults */ }
    if (status === 404 || code === 'NOT_FOUND' || /not found/i.test(error.message ?? '')) {
      code = 'function_not_deployed';
      messageBn =
        'নিরাপদ অ্যাকাউন্ট তৈরির Edge Function এখনো deploy করা হয়নি। ' +
        'docs/EDGE_FUNCTION_DEPLOY_BN.md ধরে deploy করে তারপর আবার চেষ্টা করুন।';
    }
    throw new CreateMemberAccountError(code, messageBn, status);
  }
  if (!data?.ok) {
    throw new CreateMemberAccountError(
      data?.code ?? 'function_error',
      data?.message_bn ?? 'অ্যাকাউন্ট তৈরি করতে সমস্যা। আবার চেষ্টা করুন।',
    );
  }
  return data as CreateMemberAccountResult;
}

/**
 * Admin sets a new temporary password for a member (forgot-password
 * replacement). Server-side via the same Edge Function; caller must be
 * admin/super_admin (verified there). Member changes it after login
 * from Settings -> Account.
 */
export async function resetMemberPasswordViaEdgeFunction(params: {
  targetUserId: string;
  newPassword: string;
}): Promise<void> {
  const { data, error } = await supabase.functions.invoke(
    'create-member-account',
    { body: { action: 'reset_password', ...params } },
  );
  if (error) {
    let code = 'function_error';
    let messageBn = 'পাসওয়ার্ড বদলাতে সমস্যা। আবার চেষ্টা করুন।';
    let status: number | undefined;
    const ctx: any = (error as any)?.context;
    if (ctx && typeof ctx.status === 'number') status = ctx.status;
    try {
      const body = ctx && typeof ctx.json === 'function' ? await ctx.json() : null;
      if (body?.code) code = body.code;
      if (body?.message_bn) messageBn = body.message_bn;
    } catch { /* keep defaults */ }
    if (status === 404 || code === 'NOT_FOUND' || /not found/i.test(error.message ?? '')) {
      code = 'function_not_deployed';
      messageBn =
        'Edge Function এখনো deploy করা হয়নি। supabase/AUTH-SECURITY-GUIDE.md ধরে deploy করুন।';
    }
    throw new CreateMemberAccountError(code, messageBn, status);
  }
  if (!data?.ok) {
    throw new CreateMemberAccountError(
      data?.code ?? 'function_error',
      data?.message_bn ?? 'পাসওয়ার্ড বদলাতে সমস্যা। আবার চেষ্টা করুন।',
    );
  }
}

// Database types (generated from Supabase CLI: `supabase gen types typescript --project-id <ref> > src/types/database.ts`)
export type Database = {
  public: {
    Tables: {
      users: {
        Row: UserRow;
        Insert: UserInsert;
        Update: UserUpdate;
      };
      members: {
        Row: MemberRow;
        Insert: MemberInsert;
        Update: MemberUpdate;
      };
      contributions: {
        Row: ContributionRow;
        Insert: ContributionInsert;
        Update: ContributionUpdate;
      };
      fee_claims: {
        Row: FeeClaimRow;
        Insert: FeeClaimInsert;
        Update: FeeClaimUpdate;
      };
      loan_applications: {
        Row: LoanApplicationRow;
        Insert: LoanApplicationInsert;
        Update: LoanApplicationUpdate;
      };
      loans: {
        Row: LoanRow;
        Insert: LoanInsert;
        Update: LoanUpdate;
      };
      loan_repayments: {
        Row: LoanRepaymentRow;
        Insert: LoanRepaymentInsert;
        Update: LoanRepaymentUpdate;
      };
      loan_disbursements: {
        Row: LoanDisbursementRow;
        Insert: LoanDisbursementInsert;
        Update: LoanDisbursementUpdate;
      };
      bank_accounts: {
        Row: BankAccountRow;
        Insert: BankAccountInsert;
        Update: BankAccountUpdate;
      };
      bank_transactions: {
        Row: BankTransactionRow;
        Insert: BankTransactionInsert;
        Update: BankTransactionUpdate;
      };
      fund_transactions: {
        Row: FundTransactionRow;
        Insert: FundTransactionInsert;
        Update: FundTransactionUpdate;
      };
      somity_settings: {
        Row: SomitySettingsRow;
        Insert: SomitySettingsInsert;
        Update: SomitySettingsUpdate;
      };
      roles: {
        Row: RoleRow;
        Insert: RoleInsert;
        Update: RoleUpdate;
      };
      investments: {
        Row: InvestmentRow;
        Insert: InvestmentInsert;
        Update: InvestmentUpdate;
      };
      investment_projects: {
        Row: InvestmentProjectRow;
        Insert: InvestmentProjectInsert;
        Update: InvestmentProjectUpdate;
      };
      investment_participants: {
        Row: InvestmentParticipantRow;
        Insert: InvestmentParticipantInsert;
        Update: InvestmentParticipantUpdate;
      };
      funding_records: {
        Row: FundingRecordRow;
        Insert: FundingRecordInsert;
        Update: FundingRecordUpdate;
      };
      return_records: {
        Row: ReturnRecordRow;
        Insert: ReturnRecordInsert;
        Update: ReturnRecordUpdate;
      };
      investment_transactions: {
        Row: InvestmentTransactionRow;
        Insert: InvestmentTransactionInsert;
        Update: InvestmentTransactionUpdate;
      };
      investment_documents: {
        Row: InvestmentDocumentRow;
        Insert: InvestmentDocumentInsert;
        Update: InvestmentDocumentUpdate;
      };
      investment_history: {
        Row: InvestmentHistoryRow;
        Insert: InvestmentHistoryInsert;
        Update: InvestmentHistoryUpdate;
      };
      system_counters: {
        Row: SystemCounterRow;
        Insert: SystemCounterInsert;
        Update: SystemCounterUpdate;
      };
      member_change_requests: {
        Row: MemberChangeRequestRow;
        Insert: MemberChangeRequestInsert;
        Update: MemberChangeRequestUpdate;
      };
      deposits: {
        Row: DepositRow;
        Insert: DepositInsert;
        Update: DepositUpdate;
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      user_role: 'super_admin' | 'admin' | 'cashier' | 'manager' | 'accountant' | 'collector' | 'member';
      member_status: 'active' | 'inactive' | 'pending' | 'suspended';
      loan_status: 'pending' | 'approved' | 'disbursed' | 'active' | 'completed' | 'defaulted' | 'rejected';
      transaction_status: 'pending' | 'completed' | 'cancelled' | 'reversed';
      investment_status: 'draft' | 'active' | 'funding' | 'matured' | 'completed' | 'cancelled';
      participant_type: 'member' | 'co_investor';
      deposit_source: 'cashier' | 'collector' | 'member_direct' | 'office';
      deposit_status: 'pending_verification' | 'verified' | 'rejected';
    };
  };
};

// Deposit types
interface DepositRow {
  id: string;
  deposit_no: string;
  date: string;
  source: 'cashier' | 'collector' | 'member_direct' | 'office';
  collector_id: string | null;
  collector_name: string | null;
  member_ids: string[];
  amount: number;
  bank_account_id: string | null;
  bank_account_name: string | null;
  reference: string | null;
  contribution_ids: string[];
  status: 'pending_verification' | 'verified' | 'rejected';
  verified_by: string | null;
  verified_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  created_by: string;
}

interface DepositInsert {
  id?: string;
  deposit_no: string;
  date?: string;
  source?: 'cashier' | 'collector' | 'member_direct' | 'office';
  collector_id?: string | null;
  collector_name?: string | null;
  member_ids?: string[];
  amount: number;
  bank_account_id?: string | null;
  bank_account_name?: string | null;
  reference?: string | null;
  contribution_ids?: string[];
  status?: 'pending_verification' | 'verified' | 'rejected';
  verified_by?: string | null;
  verified_at?: string | null;
  notes?: string | null;
  created_at?: string;
  updated_at?: string;
  created_by: string;
}

interface DepositUpdate {
  deposit_no?: string;
  date?: string;
  source?: 'cashier' | 'collector' | 'member_direct' | 'office';
  collector_id?: string | null;
  collector_name?: string | null;
  member_ids?: string[];
  amount?: number;
  bank_account_id?: string | null;
  bank_account_name?: string | null;
  reference?: string | null;
  contribution_ids?: string[];
  status?: 'pending_verification' | 'verified' | 'rejected';
  verified_by?: string | null;
  verified_at?: string | null;
  notes?: string | null;
  updated_at?: string;
}

// Table row types (will be replaced by generated types)
interface UserRow {
  id: string;
  email: string;
  role: 'super_admin' | 'admin' | 'cashier' | 'manager' | 'accountant' | 'collector' | 'member';
  somity_id: string;
  created_at: string;
  updated_at: string;
  last_login_at: string | null;
  is_active: boolean;
}

interface UserInsert {
  id: string;
  email: string;
  role: 'super_admin' | 'admin' | 'cashier' | 'manager' | 'accountant' | 'collector' | 'member';
  somity_id: string;
  created_at?: string;
  updated_at?: string;
  last_login_at?: string | null;
  is_active?: boolean;
}

interface UserUpdate {
  email?: string;
  role?: 'super_admin' | 'admin' | 'cashier' | 'manager' | 'accountant' | 'collector' | 'member';
  somity_id?: string;
  updated_at?: string;
  last_login_at?: string | null;
  is_active?: boolean;
}

// Member types
interface MemberRow {
  id: string;
  user_id: string | null;
  member_number: string;
  name: string;
  name_bn: string | null;
  father_name: string | null;
  mother_name: string | null;
  spouse_name: string | null;
  nid: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  address_bn: string | null;
  occupation: string | null;
  gender: 'male' | 'female' | 'other' | null;
  date_of_birth: string | null;
  blood_group: string | null;
  photo_url: string | null;
  nominee_name: string | null;
  nominee_nid: string | null;
  nominee_relation: string | null;
  nominee_phone: string | null;
  join_date: string;
  status: 'active' | 'inactive' | 'pending' | 'suspended';
  created_at: string;
  updated_at: string;
  created_by: string;
}

interface MemberInsert {
  id?: string;
  user_id?: string | null;
  member_number: string;
  name: string;
  name_bn?: string | null;
  father_name?: string | null;
  mother_name?: string | null;
  spouse_name?: string | null;
  nid?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  address_bn?: string | null;
  occupation?: string | null;
  gender?: 'male' | 'female' | 'other' | null;
  date_of_birth?: string | null;
  blood_group?: string | null;
  photo_url?: string | null;
  nominee_name?: string | null;
  nominee_nid?: string | null;
  nominee_relation?: string | null;
  nominee_phone?: string | null;
  join_date: string;
  status?: 'active' | 'inactive' | 'pending' | 'suspended';
  created_at?: string;
  updated_at?: string;
  created_by: string;
}

interface MemberUpdate {
  user_id?: string | null;
  member_number?: string;
  name?: string;
  name_bn?: string | null;
  father_name?: string | null;
  mother_name?: string | null;
  spouse_name?: string | null;
  nid?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  address_bn?: string | null;
  occupation?: string | null;
  gender?: 'male' | 'female' | 'other' | null;
  date_of_birth?: string | null;
  blood_group?: string | null;
  photo_url?: string | null;
  nominee_name?: string | null;
  nominee_nid?: string | null;
  nominee_relation?: string | null;
  nominee_phone?: string | null;
  join_date?: string;
  status?: 'active' | 'inactive' | 'pending' | 'suspended';
  updated_at?: string;
}

// Contribution types
interface ContributionRow {
  id: string;
  member_id: string;
  type: 'monthly_fee' | 'share' | 'deposit' | 'fine' | 'other';
  amount: number;
  month: number;
  year: number;
  date: string;
  receipt_number: string | null;
  collector_id: string | null;
  status: 'pending' | 'completed' | 'cancelled' | 'reversed';
  notes: string | null;
  created_at: string;
  updated_at: string;
  created_by: string;
}

interface ContributionInsert {
  id?: string;
  member_id: string;
  type: 'monthly_fee' | 'share' | 'deposit' | 'fine' | 'other';
  amount: number;
  month: number;
  year: number;
  date: string;
  receipt_number?: string | null;
  collector_id?: string | null;
  status?: 'pending' | 'completed' | 'cancelled' | 'reversed';
  notes?: string | null;
  created_at?: string;
  updated_at?: string;
  created_by: string;
}

interface ContributionUpdate {
  member_id?: string;
  type?: 'monthly_fee' | 'share' | 'deposit' | 'fine' | 'other';
  amount?: number;
  month?: number;
  year?: number;
  date?: string;
  receipt_number?: string | null;
  collector_id?: string | null;
  status?: 'pending' | 'completed' | 'cancelled' | 'reversed';
  notes?: string | null;
  updated_at?: string;
}

// Fee Claim types
interface FeeClaimRow {
  id: string;
  member_id: string;
  month: number;
  year: number;
  claimed_amount: number;
  status: 'pending' | 'approved' | 'rejected';
  claimed_by: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface FeeClaimInsert {
  id?: string;
  member_id: string;
  month: number;
  year: number;
  claimed_amount: number;
  status?: 'pending' | 'approved' | 'rejected';
  claimed_by: string;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  notes?: string | null;
  created_at?: string;
  updated_at?: string;
}

interface FeeClaimUpdate {
  member_id?: string;
  month?: number;
  year?: number;
  claimed_amount?: number;
  status?: 'pending' | 'approved' | 'rejected';
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  notes?: string | null;
  updated_at?: string;
}

// Loan Application types
interface LoanApplicationRow {
  id: string;
  member_id: string;
  loan_type: 'general' | 'emergency' | 'islamic' | 'business';
  amount: number;
  purpose: string;
  duration_months: number;
  guarantor1_id: string | null;
  guarantor2_id: string | null;
  status: 'pending' | 'approved' | 'rejected';
  applied_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
}

interface LoanApplicationInsert {
  id?: string;
  member_id: string;
  loan_type: 'general' | 'emergency' | 'islamic' | 'business';
  amount: number;
  purpose: string;
  duration_months: number;
  guarantor1_id?: string | null;
  guarantor2_id?: string | null;
  status?: 'pending' | 'approved' | 'rejected';
  applied_at?: string;
  reviewed_at?: string | null;
  reviewed_by?: string | null;
  rejection_reason?: string | null;
  created_at?: string;
  updated_at?: string;
}

interface LoanApplicationUpdate {
  member_id?: string;
  loan_type?: 'general' | 'emergency' | 'islamic' | 'business';
  amount?: number;
  purpose?: string;
  duration_months?: number;
  guarantor1_id?: string | null;
  guarantor2_id?: string | null;
  status?: 'pending' | 'approved' | 'rejected';
  reviewed_at?: string | null;
  reviewed_by?: string | null;
  rejection_reason?: string | null;
  updated_at?: string;
}

// Loan types
interface LoanRow {
  id: string;
  application_id: string;
  member_id: string;
  loan_type: 'general' | 'emergency' | 'islamic' | 'business';
  principal_amount: number;
  interest_rate: number;
  service_charge: number;
  total_payable: number;
  duration_months: number;
  installment_amount: number;
  disbursed_amount: number;
  outstanding_amount: number;
  total_repaid: number;
  status: 'pending' | 'approved' | 'disbursed' | 'active' | 'completed' | 'defaulted' | 'rejected';
  disbursed_at: string | null;
  first_installment_date: string | null;
  maturity_date: string | null;
  created_at: string;
  updated_at: string;
}

interface LoanInsert {
  id?: string;
  application_id: string;
  member_id: string;
  loan_type: 'general' | 'emergency' | 'islamic' | 'business';
  principal_amount: number;
  interest_rate: number;
  service_charge: number;
  total_payable: number;
  duration_months: number;
  installment_amount: number;
  disbursed_amount?: number;
  outstanding_amount?: number;
  total_repaid?: number;
  status?: 'pending' | 'approved' | 'disbursed' | 'active' | 'completed' | 'defaulted' | 'rejected';
  disbursed_at?: string | null;
  first_installment_date?: string | null;
  maturity_date?: string | null;
  created_at?: string;
  updated_at?: string;
}

interface LoanUpdate {
  application_id?: string;
  member_id?: string;
  loan_type?: 'general' | 'emergency' | 'islamic' | 'business';
  principal_amount?: number;
  interest_rate?: number;
  service_charge?: number;
  total_payable?: number;
  duration_months?: number;
  installment_amount?: number;
  disbursed_amount?: number;
  outstanding_amount?: number;
  total_repaid?: number;
  status?: 'pending' | 'approved' | 'disbursed' | 'active' | 'completed' | 'defaulted' | 'rejected';
  disbursed_at?: string | null;
  first_installment_date?: string | null;
  maturity_date?: string | null;
  updated_at?: string;
}

// Loan Repayment types
interface LoanRepaymentRow {
  id: string;
  loan_id: string;
  member_id: string;
  installment_number: number;
  amount: number;
  principal_portion: number;
  interest_portion: number;
  paid_at: string;
  receipt_number: string | null;
  collector_id: string | null;
  status: 'pending' | 'completed' | 'cancelled' | 'reversed';
  notes: string | null;
  created_at: string;
  updated_at: string;
  created_by: string;
}

interface LoanRepaymentInsert {
  id?: string;
  loan_id: string;
  member_id: string;
  installment_number: number;
  amount: number;
  principal_portion: number;
  interest_portion: number;
  paid_at: string;
  receipt_number?: string | null;
  collector_id?: string | null;
  status?: 'pending' | 'completed' | 'cancelled' | 'reversed';
  notes?: string | null;
  created_at?: string;
  updated_at?: string;
  created_by: string;
}

interface LoanRepaymentUpdate {
  loan_id?: string;
  member_id?: string;
  installment_number?: number;
  amount?: number;
  principal_portion?: number;
  interest_portion?: number;
  paid_at?: string;
  receipt_number?: string | null;
  collector_id?: string | null;
  status?: 'pending' | 'completed' | 'cancelled' | 'reversed';
  notes?: string | null;
  updated_at?: string;
}

// Loan Disbursement types
interface LoanDisbursementRow {
  id: string;
  loan_id: string;
  member_id: string;
  amount: number;
  method: 'cash' | 'bank_transfer' | 'mobile_banking';
  bank_account_id: string | null;
  reference_number: string | null;
  disbursed_at: string;
  disbursed_by: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface LoanDisbursementInsert {
  id?: string;
  loan_id: string;
  member_id: string;
  amount: number;
  method: 'cash' | 'bank_transfer' | 'mobile_banking';
  bank_account_id?: string | null;
  reference_number?: string | null;
  disbursed_at: string;
  disbursed_by: string;
  notes?: string | null;
  created_at?: string;
  updated_at?: string;
}

interface LoanDisbursementUpdate {
  loan_id?: string;
  member_id?: string;
  amount?: number;
  method?: 'cash' | 'bank_transfer' | 'mobile_banking';
  bank_account_id?: string | null;
  reference_number?: string | null;
  disbursed_at?: string;
  disbursed_by?: string;
  notes?: string | null;
  updated_at?: string;
}

// Bank Account types
interface BankAccountRow {
  id: string;
  name: string;
  name_bn: string | null;
  account_number: string;
  bank_name: string;
  branch_name: string | null;
  routing_number: string | null;
  swift_code: string | null;
  type: 'somity' | 'collector' | 'investment';
  owner_type: 'somity' | 'collector' | 'investment_project';
  owner_id: string;
  current_balance: number;
  is_active: boolean;
  is_default: boolean;
  created_at: string;
  updated_at: string;
  created_by: string;
}

interface BankAccountInsert {
  id?: string;
  name: string;
  name_bn?: string | null;
  account_number: string;
  bank_name: string;
  branch_name?: string | null;
  routing_number?: string | null;
  swift_code?: string | null;
  type: 'somity' | 'collector' | 'investment';
  owner_type: 'somity' | 'collector' | 'investment_project';
  owner_id: string;
  current_balance?: number;
  is_active?: boolean;
  is_default?: boolean;
  created_at?: string;
  updated_at?: string;
  created_by: string;
}

interface BankAccountUpdate {
  name?: string;
  name_bn?: string | null;
  account_number?: string;
  bank_name?: string;
  branch_name?: string | null;
  routing_number?: string | null;
  swift_code?: string | null;
  type?: 'somity' | 'collector' | 'investment';
  owner_type?: 'somity' | 'collector' | 'investment_project';
  owner_id?: string;
  current_balance?: number;
  is_active?: boolean;
  is_default?: boolean;
  updated_at?: string;
}

// Bank Transaction types
interface BankTransactionRow {
  id: string;
  bank_account_id: string;
  transaction_id: string; // TXN-{timestamp}
  type: 'deposit' | 'withdrawal' | 'transfer_in' | 'transfer_out' | 'fee' | 'interest';
  amount: number;
  balance_after: number;
  holding_type: 'collector' | 'somity_bank';
  affects_balance: boolean;
  status: 'pending' | 'completed' | 'cancelled' | 'reversed';
  source_collection: string | null;
  source_id: string | null;
  source_receipt_id: string | null;
  related_transaction_id: string | null;
  is_reconciled: boolean;
  reconciled_at: string | null;
  reconciled_by: string | null;
  description: string | null;
  transaction_date: string;
  created_at: string;
  updated_at: string;
  created_by: string;
}

interface BankTransactionInsert {
  id?: string;
  bank_account_id: string;
  transaction_id: string;
  type: 'deposit' | 'withdrawal' | 'transfer_in' | 'transfer_out' | 'fee' | 'interest';
  amount: number;
  balance_after: number;
  holding_type: 'collector' | 'somity_bank';
  affects_balance: boolean;
  status?: 'pending' | 'completed' | 'cancelled' | 'reversed';
  source_collection?: string | null;
  source_id?: string | null;
  source_receipt_id?: string | null;
  related_transaction_id?: string | null;
  is_reconciled?: boolean;
  reconciled_at?: string | null;
  reconciled_by?: string | null;
  description?: string | null;
  transaction_date: string;
  created_at?: string;
  updated_at?: string;
  created_by: string;
}

interface BankTransactionUpdate {
  bank_account_id?: string;
  transaction_id?: string;
  type?: 'deposit' | 'withdrawal' | 'transfer_in' | 'transfer_out' | 'fee' | 'interest';
  amount?: number;
  balance_after?: number;
  holding_type?: 'collector' | 'somity_bank';
  affects_balance?: boolean;
  status?: 'pending' | 'completed' | 'cancelled' | 'reversed';
  source_collection?: string | null;
  source_id?: string | null;
  source_receipt_id?: string | null;
  related_transaction_id?: string | null;
  is_reconciled?: boolean;
  reconciled_at?: string | null;
  reconciled_by?: string | null;
  description?: string | null;
  transaction_date?: string;
  updated_at?: string;
}

// Fund Transaction types
interface FundTransactionRow {
  id: string;
  type: 'bank_to_cashier' | 'cashier_to_bank' | 'bank_to_bank' | 'cashier_adjustment';
  from_account_id: string | null;
  to_account_id: string | null;
  amount: number;
  description: string | null;
  reference_number: string | null;
  status: 'pending' | 'completed' | 'cancelled' | 'reversed';
  transaction_date: string;
  created_at: string;
  updated_at: string;
  created_by: string;
}

interface FundTransactionInsert {
  id?: string;
  type: 'bank_to_cashier' | 'cashier_to_bank' | 'bank_to_bank' | 'cashier_adjustment';
  from_account_id?: string | null;
  to_account_id?: string | null;
  amount: number;
  description?: string | null;
  reference_number?: string | null;
  status?: 'pending' | 'completed' | 'cancelled' | 'reversed';
  transaction_date: string;
  created_at?: string;
  updated_at?: string;
  created_by: string;
}

interface FundTransactionUpdate {
  type?: 'bank_to_cashier' | 'cashier_to_bank' | 'bank_to_bank' | 'cashier_adjustment';
  from_account_id?: string | null;
  to_account_id?: string | null;
  amount?: number;
  description?: string | null;
  reference_number?: string | null;
  status?: 'pending' | 'completed' | 'cancelled' | 'reversed';
  transaction_date?: string;
  updated_at?: string;
}

// Somity Settings types
interface SomitySettingsRow {
  id: string; // 'config'
  general: Record<string, unknown>;
  share: Record<string, unknown>;
  fee: Record<string, unknown>;
  member: Record<string, unknown>;
  loan: Record<string, unknown>;
  islamic_loan_config: Record<string, unknown>;
  collection: Record<string, unknown>;
  financial: Record<string, unknown>;
  report: Record<string, unknown>;
  security: Record<string, unknown>;
  investment: Record<string, unknown>;
  updated_at: string;
  updated_by: string;
}

interface SomitySettingsInsert {
  id: string;
  general?: Record<string, unknown>;
  share?: Record<string, unknown>;
  fee?: Record<string, unknown>;
  member?: Record<string, unknown>;
  loan?: Record<string, unknown>;
  islamic_loan_config?: Record<string, unknown>;
  collection?: Record<string, unknown>;
  financial?: Record<string, unknown>;
  report?: Record<string, unknown>;
  security?: Record<string, unknown>;
  investment?: Record<string, unknown>;
  updated_at?: string;
  updated_by: string;
}

interface SomitySettingsUpdate {
  general?: Record<string, unknown>;
  share?: Record<string, unknown>;
  fee?: Record<string, unknown>;
  member?: Record<string, unknown>;
  loan?: Record<string, unknown>;
  islamic_loan_config?: Record<string, unknown>;
  collection?: Record<string, unknown>;
  financial?: Record<string, unknown>;
  report?: Record<string, unknown>;
  security?: Record<string, unknown>;
  investment?: Record<string, unknown>;
  updated_at?: string;
  updated_by?: string;
}

// Role types
interface RoleRow {
  id: string; // role name
  permissions: string[];
  description: string | null;
  created_at: string;
  updated_at: string;
}

interface RoleInsert {
  id: string;
  permissions: string[];
  description?: string | null;
  created_at?: string;
  updated_at?: string;
}

interface RoleUpdate {
  permissions?: string[];
  description?: string | null;
  updated_at?: string;
}

// Investment types
interface InvestmentRow {
  id: string;
  project_id: string;
  name: string;
  description: string | null;
  type: 'gold' | 'land' | 'business' | 'fd' | 'other';
  status: 'draft' | 'active' | 'funding' | 'matured' | 'completed' | 'cancelled';
  total_amount: number;
  min_investment: number;
  max_investment: number | null;
  expected_return_rate: number;
  start_date: string;
  maturity_date: string | null;
  current_funded: number;
  units_total: number;
  units_available: number;
  unit_price: number;
  created_at: string;
  updated_at: string;
  created_by: string;
}

interface InvestmentInsert {
  id?: string;
  project_id: string;
  name: string;
  description?: string | null;
  type: 'gold' | 'land' | 'business' | 'fd' | 'other';
  status?: 'draft' | 'active' | 'funding' | 'matured' | 'completed' | 'cancelled';
  total_amount: number;
  min_investment: number;
  max_investment?: number | null;
  expected_return_rate: number;
  start_date: string;
  maturity_date?: string | null;
  current_funded?: number;
  units_total: number;
  units_available?: number;
  unit_price: number;
  created_at?: string;
  updated_at?: string;
  created_by: string;
}

interface InvestmentUpdate {
  project_id?: string;
  name?: string;
  description?: string | null;
  type?: 'gold' | 'land' | 'business' | 'fd' | 'other';
  status?: 'draft' | 'active' | 'funding' | 'matured' | 'completed' | 'cancelled';
  total_amount?: number;
  min_investment?: number;
  max_investment?: number | null;
  expected_return_rate?: number;
  start_date?: string;
  maturity_date?: string | null;
  current_funded?: number;
  units_total?: number;
  units_available?: number;
  unit_price?: number;
  updated_at?: string;
}

// Investment Project types
interface InvestmentProjectRow {
  id: string;
  name: string;
  description: string | null;
  type: 'gold' | 'land' | 'business' | 'fd' | 'other';
  status: 'planning' | 'active' | 'completed' | 'cancelled';
  start_date: string;
  end_date: string | null;
  budget: number;
  spent: number;
  created_at: string;
  updated_at: string;
  created_by: string;
}

interface InvestmentProjectInsert {
  id?: string;
  name: string;
  description?: string | null;
  type: 'gold' | 'land' | 'business' | 'fd' | 'other';
  status?: 'planning' | 'active' | 'completed' | 'cancelled';
  start_date: string;
  end_date?: string | null;
  budget: number;
  spent?: number;
  created_at?: string;
  updated_at?: string;
  created_by: string;
}

interface InvestmentProjectUpdate {
  name?: string;
  description?: string | null;
  type?: 'gold' | 'land' | 'business' | 'fd' | 'other';
  status?: 'planning' | 'active' | 'completed' | 'cancelled';
  start_date?: string;
  end_date?: string | null;
  budget?: number;
  spent?: number;
  updated_at?: string;
}

// Investment Participant types
interface InvestmentParticipantRow {
  id: string;
  investment_id: string;
  participant_type: 'member' | 'co_investor';
  participant_id: string; // member_id or external investor id
  participant_name: string;
  units: number;
  amount: number;
  status: 'pending' | 'confirmed' | 'cancelled';
  joined_at: string;
  created_at: string;
  updated_at: string;
}

interface InvestmentParticipantInsert {
  id?: string;
  investment_id: string;
  participant_type: 'member' | 'co_investor';
  participant_id: string;
  participant_name: string;
  units: number;
  amount: number;
  status?: 'pending' | 'confirmed' | 'cancelled';
  joined_at?: string;
  created_at?: string;
  updated_at?: string;
}

interface InvestmentParticipantUpdate {
  investment_id?: string;
  participant_type?: 'member' | 'co_investor';
  participant_id?: string;
  participant_name?: string;
  units?: number;
  amount?: number;
  status?: 'pending' | 'confirmed' | 'cancelled';
  joined_at?: string;
  updated_at?: string;
}

// Funding Record types
interface FundingRecordRow {
  id: string;
  investment_id: string;
  participant_id: string;
  units: number;
  amount: number;
  payment_method: 'cash' | 'bank_transfer' | 'mobile_banking';
  reference_number: string | null;
  funded_at: string;
  status: 'pending' | 'confirmed' | 'cancelled' | 'refunded';
  created_at: string;
  updated_at: string;
}

interface FundingRecordInsert {
  id?: string;
  investment_id: string;
  participant_id: string;
  units: number;
  amount: number;
  payment_method: 'cash' | 'bank_transfer' | 'mobile_banking';
  reference_number?: string | null;
  funded_at: string;
  status?: 'pending' | 'confirmed' | 'cancelled' | 'refunded';
  created_at?: string;
  updated_at?: string;
}

interface FundingRecordUpdate {
  investment_id?: string;
  participant_id?: string;
  units?: number;
  amount?: number;
  payment_method?: 'cash' | 'bank_transfer' | 'mobile_banking';
  reference_number?: string | null;
  funded_at?: string;
  status?: 'pending' | 'confirmed' | 'cancelled' | 'refunded';
  updated_at?: string;
}

// Return Record types
interface ReturnRecordRow {
  id: string;
  investment_id: string;
  participant_id: string;
  units: number;
  principal_returned: number;
  profit_returned: number;
  total_returned: number;
  returned_at: string;
  status: 'pending' | 'paid' | 'failed';
  created_at: string;
  updated_at: string;
}

interface ReturnRecordInsert {
  id?: string;
  investment_id: string;
  participant_id: string;
  units: number;
  principal_returned: number;
  profit_returned: number;
  total_returned: number;
  returned_at: string;
  status?: 'pending' | 'paid' | 'failed';
  created_at?: string;
  updated_at?: string;
}

interface ReturnRecordUpdate {
  investment_id?: string;
  participant_id?: string;
  units?: number;
  principal_returned?: number;
  profit_returned?: number;
  total_returned?: number;
  returned_at?: string;
  status?: 'pending' | 'paid' | 'failed';
  updated_at?: string;
}

// Investment Transaction types
interface InvestmentTransactionRow {
  id: string;
  investment_id: string;
  type: 'funding' | 'return' | 'fee' | 'adjustment';
  participant_id: string | null;
  amount: number;
  units: number | null;
  description: string | null;
  transaction_date: string;
  created_at: string;
  updated_at: string;
  created_by: string;
}

interface InvestmentTransactionInsert {
  id?: string;
  investment_id: string;
  type: 'funding' | 'return' | 'fee' | 'adjustment';
  participant_id?: string | null;
  amount: number;
  units?: number | null;
  description?: string | null;
  transaction_date: string;
  created_at?: string;
  updated_at?: string;
  created_by: string;
}

interface InvestmentTransactionUpdate {
  investment_id?: string;
  type?: 'funding' | 'return' | 'fee' | 'adjustment';
  participant_id?: string | null;
  amount?: number;
  units?: number | null;
  description?: string | null;
  transaction_date?: string;
  updated_at?: string;
}

// Investment Document types
interface InvestmentDocumentRow {
  id: string;
  investment_id: string;
  document_type: 'contract' | 'deed' | 'certificate' | 'receipt' | 'other';
  file_name: string;
  file_path: string; // Supabase Storage path
  file_size: number;
  mime_type: string;
  uploaded_at: string;
  uploaded_by: string;
  created_at: string;
  updated_at: string;
}

interface InvestmentDocumentInsert {
  id?: string;
  investment_id: string;
  document_type: 'contract' | 'deed' | 'certificate' | 'receipt' | 'other';
  file_name: string;
  file_path: string;
  file_size: number;
  mime_type: string;
  uploaded_at: string;
  uploaded_by: string;
  created_at?: string;
  updated_at?: string;
}

interface InvestmentDocumentUpdate {
  investment_id?: string;
  document_type?: 'contract' | 'deed' | 'certificate' | 'receipt' | 'other';
  file_name?: string;
  file_path?: string;
  file_size?: number;
  mime_type?: string;
  uploaded_at?: string;
  uploaded_by?: string;
  updated_at?: string;
}

// Investment History types
interface InvestmentHistoryRow {
  id: string;
  investment_id: string;
  action: 'created' | 'status_changed' | 'funded' | 'return_paid' | 'document_uploaded' | 'updated';
  actor_id: string;
  actor_name: string;
  details: Record<string, unknown> | null;
  created_at: string;
}

interface InvestmentHistoryInsert {
  id?: string;
  investment_id: string;
  action: 'created' | 'status_changed' | 'funded' | 'return_paid' | 'document_uploaded' | 'updated';
  actor_id: string;
  actor_name: string;
  details?: Record<string, unknown> | null;
  created_at?: string;
}

interface InvestmentHistoryUpdate {
  investment_id?: string;
  action?: 'created' | 'status_changed' | 'funded' | 'return_paid' | 'document_uploaded' | 'updated';
  actor_id?: string;
  actor_name?: string;
  details?: Record<string, unknown> | null;
  created_at?: string;
}

// System Counter types
interface SystemCounterRow {
  id: string; // counter name
  prefix: string;
  current_value: number;
  updated_at: string;
}

interface SystemCounterInsert {
  id: string;
  prefix: string;
  current_value: number;
  updated_at?: string;
}

interface SystemCounterUpdate {
  prefix?: string;
  current_value?: number;
  updated_at?: string;
}

// Member Change Request types
interface MemberChangeRequestRow {
  id: string;
  member_id: string;
  requested_by: string;
  field_changes: Record<string, { old: unknown; new: unknown }>;
  status: 'pending' | 'approved' | 'rejected';
  reviewed_by: string | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
}

interface MemberChangeRequestInsert {
  id?: string;
  member_id: string;
  requested_by: string;
  field_changes: Record<string, { old: unknown; new: unknown }>;
  status?: 'pending' | 'approved' | 'rejected';
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  rejection_reason?: string | null;
  created_at?: string;
  updated_at?: string;
}

interface MemberChangeRequestUpdate {
  member_id?: string;
  requested_by?: string;
  field_changes?: Record<string, { old: unknown; new: unknown }>;
  status?: 'pending' | 'approved' | 'rejected';
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  rejection_reason?: string | null;
  updated_at?: string;
}