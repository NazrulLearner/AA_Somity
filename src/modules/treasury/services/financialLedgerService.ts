// Financial Engine Ledger service (branch: financial-engine).
// VITE_FINANCIAL_ENGINE=true হলেই এই service test Supabase-এর
// financial_transactions / financial_accounts / v_account_balances পড়ে
// এবং Engine RPC দিয়ে লেখে। Flag বন্ধ থাকলে পেজ এই service ডাকেই না —
// আসল app-এর আচরণ অপরিবর্তিত থাকে।
// টাকার table-এ client থেকে সরাসরি লেখা নেই: সব লেখা RPC দিয়ে
// (post_financial_transaction / verify / reject / reverse), atomic।

import { supabase } from '../../../services/supabase/client';

export const FINANCIAL_ENGINE_ENABLED =
  import.meta.env.VITE_FINANCIAL_ENGINE === 'true';

export type LedgerTxnStatus =
  | 'pending_verification'
  | 'verified'
  | 'rejected'
  | 'reversed';

export type LedgerDirection = 'in' | 'out' | 'transfer';

export interface LedgerAccount {
  id: string;
  accountCode: string;
  name: string;
  type: string;
  ownerType: string;
  bankName: string | null;
  accountNumber: string | null;
  currentBalance: number;
  pendingIn: number;
  pendingOut: number;
  availableBalance: number;
  requiresVerification: boolean;
  isDefault: boolean;
  isActive: boolean;
}

export interface LedgerTransaction {
  id: string;
  txnNo: string;
  type: string;
  txnDate: string;
  amount: number;
  fromAccountId: string | null;
  toAccountId: string | null;
  memberId: string | null;
  memberName: string | null;
  memberNumber: string | null;
  method: string | null;
  referenceNo: string | null;
  status: LedgerTxnStatus;
  entryBy: string | null;
  entryByName: string | null;
  verifiedByName: string | null;
  verifiedAt: string | null;
  rejectReason: string | null;
  reversalOf: string | null;
  reason: string | null;
  sourceModule: string | null;
  createdAt: string;
  direction: LedgerDirection;
}

export interface CounterLedgerAccount {
  code: string;
  name: string;
  type: 'income' | 'expense';
}

export interface LedgerData {
  accounts: LedgerAccount[];
  transactions: LedgerTransaction[];
  counterAccounts: CounterLedgerAccount[];
}

export const TXN_TYPE_LABELS: Record<string, string> = {
  contribution: 'মাসিক ফি জমা',
  claim: 'ফি দাবি',
  transfer: 'টাকা সরানো',
  deposit_collection: 'কালেক্টরের জমা',
  loan_disbursement: 'ঋণ দেওয়া',
  loan_repayment: 'ঋণের কিস্তি',
  investment_out: 'বিনিয়োগে পাঠানো',
  investment_return: 'বিনিয়োগ থেকে ফেরত',
  fdr_open: 'FDR খোলা',
  fdr_maturity: 'FDR মেয়াদ শেষ',
  fdr_profit: 'FDR লাভ',
  other_income: 'অন্য আয়',
  expense: 'খরচ',
  member_exit: 'সদস্য বিদায়',
  reversal: 'ভুল সংশোধন (Reverse)',
  opening_balance: 'শুরুর ব্যালেন্স',
  other: 'অন্যান্য',
};

export const STATUS_LABELS: Record<LedgerTxnStatus, string> = {
  pending_verification: 'যাচাই বাকি',
  verified: 'যাচাই হয়েছে',
  rejected: 'বাতিল (Reject)',
  reversed: 'সংশোধিত (Reversed)',
};

export const METHOD_LABELS: Record<string, string> = {
  cash: 'নগদ',
  bank: 'ব্যাংক',
  mobile_wallet: 'মোবাইল ওয়ালেট',
  cheque: 'চেক',
  other: 'অন্যান্য',
};

export const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  somity_bank: 'অফিসিয়াল ব্যাংক',
  collector_bank: 'কালেক্টরের ব্যাংক',
  cash: 'হাতে নগদ',
  mobile_wallet: 'মোবাইল ওয়ালেট',
  fdr: 'FDR',
  investment: 'বিনিয়োগ',
  other: 'অন্যান্য',
};

function directionOf(fromId: string | null, toId: string | null): LedgerDirection {
  if (fromId && toId) return 'transfer';
  return toId ? 'in' : 'out';
}

/** Engine-এর English error-কে সহজ বাংলায় বদলে দেয়। */
export function ledgerErrorBn(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  const map: Array<[string, string]> = [
    ['cannot verify your own', 'নিজের entry নিজে যাচাই করা যাবে না। অন্য Admin/Super Admin-কে যাচাই করতে বলুন।'],
    ['Only pending transaction can be verified', 'শুধু যাচাই-বাকি লেনদেনই যাচাই করা যায়। পেজ refresh করে আবার দেখুন।'],
    ['Only pending transaction can be rejected', 'শুধু যাচাই-বাকি লেনদেনই বাতিল করা যায়। পেজ refresh করে আবার দেখুন।'],
    ['Only verified transaction can be reversed', 'শুধু যাচাই-হওয়া লেনদেনই Reverse করা যায়।'],
    ['cannot be reversed again', 'Reverse করা লেনদেন আবার Reverse করা যাবে না।'],
    ['Insufficient available balance', 'অ্যাকাউন্টে যথেষ্ট টাকা নেই (যাচাই-বাকি টাকা আটকে ধরা আছে)।'],
    ['reason is required', 'কারণ লেখা বাধ্যতামূলক।'],
    ['Amount must be positive', 'টাকার পরিমাণ শূন্যের বেশি হতে হবে।'],
    ['not found or inactive', 'অ্যাকাউন্ট পাওয়া যায়নি বা নিষ্ক্রিয় আছে।'],
    ['Counter ledger account not found', 'আয়/খরচের খাত পাওয়া যায়নি। আগে chart of accounts seed করা আছে কিনা দেখুন।'],
    ['permission', 'এই কাজের অনুমতি আপনার নেই।'],
    ['role', 'এই কাজের অনুমতি আপনার role-এর নেই।'],
  ];
  for (const [needle, bn] of map) {
    if (msg.toLowerCase().includes(needle.toLowerCase())) return bn;
  }
  return msg ? `সমস্যা হয়েছে: ${msg}` : 'সমস্যা হয়েছে। আবার চেষ্টা করুন।';
}

export async function loadLedgerData(): Promise<LedgerData> {
  const [balancesRes, accountsRes, txnsRes, membersRes, usersRes, counterRes] =
    await Promise.all([
      supabase.from('v_account_balances').select('*'),
      supabase
        .from('financial_accounts')
        .select('id, bank_name, account_number')
        .eq('is_active', true),
      supabase
        .from('financial_transactions')
        .select(
          'id, txn_no, type, txn_date, amount, from_account_id, to_account_id, member_id, method, reference_no, status, entry_by, verified_by, verified_at, reject_reason, reversal_of, reason, source_module, created_at',
        )
        .order('txn_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(500),
      supabase.from('members').select('id, member_number, full_name'),
      supabase.from('app_users').select('id, full_name'),
      supabase
        .from('ledger_accounts')
        .select('code, name, type')
        .in('type', ['income', 'expense'])
        .eq('is_active', true)
        .order('name'),
    ]);

  for (const res of [balancesRes, accountsRes, txnsRes]) {
    if (res.error) throw new Error(ledgerErrorBn(res.error));
  }

  const bankInfo = new Map<string, { bankName: string | null; accountNumber: string | null }>();
  for (const a of accountsRes.data ?? []) {
    bankInfo.set(a.id, { bankName: a.bank_name, accountNumber: a.account_number });
  }

  const accounts: LedgerAccount[] = (balancesRes.data ?? [])
    .map((a: Record<string, unknown>) => ({
      id: String(a.id),
      accountCode: String(a.account_code ?? ''),
      name: String(a.name ?? ''),
      type: String(a.type ?? 'other'),
      ownerType: String(a.owner_type ?? 'somity'),
      bankName: bankInfo.get(String(a.id))?.bankName ?? null,
      accountNumber: bankInfo.get(String(a.id))?.accountNumber ?? null,
      currentBalance: Number(a.current_balance ?? 0),
      pendingIn: Number(a.pending_in ?? 0),
      pendingOut: Number(a.pending_out ?? 0),
      availableBalance: Number(a.available_balance ?? 0),
      requiresVerification: Boolean(a.requires_verification),
      isDefault: Boolean(a.is_default),
      isActive: Boolean(a.is_active),
    }))
    .sort((x, y) => Number(y.isDefault) - Number(x.isDefault) || x.name.localeCompare(y.name));

  const memberMap = new Map<string, { name: string; number: string }>();
  for (const m of membersRes.data ?? []) {
    memberMap.set(m.id, { name: m.full_name, number: m.member_number });
  }
  const userMap = new Map<string, string>();
  for (const u of usersRes.data ?? []) userMap.set(u.id, u.full_name);

  const transactions: LedgerTransaction[] = (txnsRes.data ?? []).map(
    (t: Record<string, unknown>) => {
      const member = t.member_id ? memberMap.get(String(t.member_id)) : undefined;
      return {
        id: String(t.id),
        txnNo: String(t.txn_no ?? ''),
        type: String(t.type ?? 'other'),
        txnDate: String(t.txn_date ?? ''),
        amount: Number(t.amount ?? 0),
        fromAccountId: (t.from_account_id as string | null) ?? null,
        toAccountId: (t.to_account_id as string | null) ?? null,
        memberId: (t.member_id as string | null) ?? null,
        memberName: member?.name ?? null,
        memberNumber: member?.number ?? null,
        method: (t.method as string | null) ?? null,
        referenceNo: (t.reference_no as string | null) ?? null,
        status: (t.status as LedgerTxnStatus) ?? 'pending_verification',
        entryBy: (t.entry_by as string | null) ?? null,
        entryByName: t.entry_by ? userMap.get(String(t.entry_by)) ?? null : null,
        verifiedByName: t.verified_by ? userMap.get(String(t.verified_by)) ?? null : null,
        verifiedAt: (t.verified_at as string | null) ?? null,
        rejectReason: (t.reject_reason as string | null) ?? null,
        reversalOf: (t.reversal_of as string | null) ?? null,
        reason: (t.reason as string | null) ?? null,
        sourceModule: (t.source_module as string | null) ?? null,
        createdAt: String(t.created_at ?? ''),
        direction: directionOf(
          (t.from_account_id as string | null) ?? null,
          (t.to_account_id as string | null) ?? null,
        ),
      };
    },
  );

  const counterAccounts: CounterLedgerAccount[] = (counterRes.data ?? []).map(
    (c: Record<string, unknown>) => ({
      code: String(c.code),
      name: String(c.name),
      type: c.type as 'income' | 'expense',
    }),
  );

  return { accounts, transactions, counterAccounts };
}

async function rpc(name: string, args: Record<string, unknown>): Promise<void> {
  const { error } = await supabase.rpc(name, args);
  if (error) throw new Error(ledgerErrorBn(error));
}

export function verifyTransaction(txnId: string): Promise<void> {
  return rpc('verify_transaction', { p_txn_id: txnId });
}

export function rejectTransaction(txnId: string, reason: string): Promise<void> {
  return rpc('reject_transaction', { p_txn_id: txnId, p_reason: reason });
}

export function reverseTransaction(txnId: string, reason: string): Promise<void> {
  return rpc('reverse_transaction', { p_txn_id: txnId, p_reason: reason });
}

export interface ManualEntryInput {
  kind: 'income' | 'expense';
  accountId: string;
  amount: number;
  txnDate: string;
  method: string;
  referenceNo: string;
  reason: string;
  counterLedgerCode: string;
}

/** Manual আয়/খরচ — Engine RPC দিয়ে atomic; official account হলে pending যাচাই। */
export function postManualEntry(input: ManualEntryInput): Promise<void> {
  const isIncome = input.kind === 'income';
  return rpc('post_financial_transaction', {
    p_type: isIncome ? 'other_income' : 'expense',
    p_amount: input.amount,
    p_from_account_id: isIncome ? null : input.accountId,
    p_to_account_id: isIncome ? input.accountId : null,
    p_method: input.method || null,
    p_reference_no: input.referenceNo.trim() || null,
    p_txn_date: input.txnDate,
    p_reason: input.reason.trim() || null,
    p_source_module: 'manual_ledger',
    p_idempotency_key: `manual:${crypto.randomUUID()}`,
    p_counter_ledger_code: input.counterLedgerCode,
  });
}
