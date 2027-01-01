// Contribution entry v2: collector separate from entered-by, payment method,
// destination bank (Somity official / collector's own), multi-month batch.
//
// Backend: supabase/contribution-entry-v2.sql must be run once (after
// fee-cycles.sql). Until then loadContributionEntryOptions() reports
// migrationMissing=true and the entry page blocks submit with a clear
// Bangla banner instead of silently dropping collector/payment/bank fields.
// History reads fall back to the pre-v2 columns so the page still opens.

import { supabase } from '../../../services/supabase/client';

/**
 * Financial Engine test mode (branch: financial-engine).
 * VITE_FINANCIAL_ENGINE=true হলে Entry/Claim test Supabase-এর
 * record_contribution_batch_v2 RPC + financial_accounts ব্যবহার করে।
 * Flag বন্ধ (default) থাকলে আসল app আগের মতোই চলে — কোনো বদল নেই।
 * Test-এর জন্য .env.local-এ test project-এর URL/key + এই flag বসাতে হবে
 * (supabase/financial-engine/CONTRIBUTION-GUIDE.md দেখুন)।
 */
export const FINANCIAL_ENGINE_ENABLED =
  import.meta.env.VITE_FINANCIAL_ENGINE === 'true';

export const CONTRIBUTION_V2_SQL_BANNER_BN =
  'Contribution entry-র নতুন অংশ (collector / payment method / bank) এখনো চালু হয়নি। Supabase SQL Editor-এ supabase/contribution-entry-v2.sql ফাইলটি একবার run করুন, তারপর এই পেজ আবার খুলুন।';

export type PaymentMethod = 'cash' | 'bank' | 'bikash' | 'nogod' | 'rocket';
export type DestinationType =
  | 'collector_cash'
  | 'somity_bank'
  | 'collector_bank'
  | 'mobile_wallet';

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'নগদ (Cash)',
  bank: 'ব্যাংক (Bank)',
  bikash: 'বিকাশ (bKash)',
  nogod: 'নগদ অ্যাপ (Nagad)',
  rocket: 'রকেট (Rocket)',
};

export const DESTINATION_LABELS: Record<DestinationType, string> = {
  collector_cash: 'কালেক্টরের কাছে নগদ',
  somity_bank: 'সমিতির অফিসিয়াল ব্যাংক',
  collector_bank: 'কালেক্টরের ব্যাংক অ্যাকাউন্ট',
  mobile_wallet: 'মোবাইল ওয়ালেট',
};

export interface EntryMember {
  id: string;
  memberNumber: string;
  name: string;
  userId: string | null;
}

export interface EntryCollector {
  /** members.id (UUID) — stored in contributions.collector_member_id */
  memberUuid: string;
  /** Somity member_number — the Settings collector list key */
  memberNumber: string;
  name: string;
  phone: string;
  userId: string | null;
}

export interface EntryBankAccount {
  id: string;
  accountName: string;
  accountNumber: string;
  bankName: string;
  branchName: string;
  ownerType: 'somity' | 'collector' | string;
  ownerId: string;
  collectorMemberUuid: string | null;
  collectorMemberNumber: string | null;
  collectorName: string | null;
  isDefault: boolean;
}

export interface ContributionEntryOptions {
  migrationMissing: boolean;
  members: EntryMember[];
  collectors: EntryCollector[];
  collectorSettingsEnabled: boolean;
  somityBanks: EntryBankAccount[];
  collectorBanks: EntryBankAccount[];
  allowedPaymentMethods: PaymentMethod[];
  allowCollectorPersonalAccount: boolean;
  receiptPrefix: string;
}

const ALL_METHODS: PaymentMethod[] = ['cash', 'bank', 'bikash', 'nogod', 'rocket'];

function isMissingV2Error(err: unknown): boolean {
  if (!err) return false;
  const e = err as { code?: string; message?: string; details?: string; hint?: string };
  const text = `${e.message ?? ''} ${e.details ?? ''} ${e.hint ?? ''}`.toLowerCase();
  const mentionsV2 =
    text.includes('payment_method') ||
    text.includes('destination_type') ||
    text.includes('destination_bank_account_id') ||
    text.includes('collector_member_id') ||
    text.includes('batch_id') ||
    text.includes('record_contribution_batch');
  if (!mentionsV2) return false;
  return (
    e.code === '42703' ||
    e.code === '42883' ||
    e.code === 'PGRST202' ||
    e.code === 'PGRST204' ||
    e.code === 'PGRST205' ||
    text.includes('does not exist') ||
    text.includes('could not find') ||
    text.includes('schema cache')
  );
}

function mapBank(row: any): EntryBankAccount {
  return {
    id: row.id,
    accountName: row.name ?? row.account_name ?? '',
    accountNumber: row.account_number ?? '',
    bankName: row.bank_name ?? '',
    branchName: row.branch_name ?? '',
    ownerType: row.owner_type ?? 'somity',
    ownerId: row.owner_id ?? '',
    collectorMemberUuid: row.collector_member_id ?? null,
    collectorMemberNumber: row.collector_member_number ?? null,
    collectorName: row.collector_name ?? null,
    isDefault: row.is_default === true,
  };
}

/** True when this bank account belongs to the given collector. */
export function bankBelongsToCollector(
  bank: EntryBankAccount,
  collector: EntryCollector,
): boolean {
  return (
    bank.ownerType === 'collector' &&
    (bank.collectorMemberUuid === collector.memberUuid ||
      bank.collectorMemberNumber === collector.memberNumber ||
      bank.ownerId === collector.memberNumber)
  );
}

function mapFinancialAccount(row: any, memberById: Map<string, EntryMember>): EntryBankAccount {
  const holder = row.holder_member_id ? memberById.get(row.holder_member_id) : undefined;
  return {
    id: row.id,
    accountName: row.name ?? '',
    accountNumber: row.account_number ?? row.account_code ?? '',
    bankName: row.bank_name ?? row.name ?? '',
    branchName: row.branch_name ?? '',
    ownerType: row.type === 'somity_bank' ? 'somity' : 'collector',
    ownerId: holder?.memberNumber ?? '',
    collectorMemberUuid: row.holder_member_id ?? null,
    collectorMemberNumber: holder?.memberNumber ?? null,
    collectorName: holder?.name ?? null,
    isDefault: row.is_default === true,
  };
}

/**
 * Financial Engine (test) options: members.full_name, collectors app_users
 * role থেকে, destination account financial_accounts থেকে।
 * Cash/wallet account UI-তে বাছতে হয় না — RPC collector ধরে খুঁজে নেয়।
 */
async function loadFinancialEngineOptions(): Promise<ContributionEntryOptions> {
  const [membersRes, usersRes, accountsRes] = await Promise.all([
    supabase
      .from('members')
      .select('id, member_number, full_name')
      .eq('status', 'active')
      .order('member_number', { ascending: true }),
    supabase
      .from('app_users')
      .select('id, role, member_id, full_name')
      .in('role', ['cashier', 'collector'])
      .eq('is_active', true),
    supabase
      .from('financial_accounts')
      .select('*')
      .eq('is_active', true)
      .in('type', ['somity_bank', 'collector_bank'])
      .order('is_default', { ascending: false }),
  ]);
  if (membersRes.error) throw membersRes.error;
  if (accountsRes.error) throw accountsRes.error;

  const members: EntryMember[] = (membersRes.data ?? []).map((m: any) => ({
    id: m.id,
    memberNumber: String(m.member_number ?? ''),
    name: m.full_name ?? '',
    userId: null,
  }));
  const memberById = new Map(members.map((m) => [m.id, m]));

  const collectors: EntryCollector[] = (usersRes.data ?? [])
    .filter((u: any) => u.member_id && memberById.has(u.member_id))
    .map((u: any) => {
      const member = memberById.get(u.member_id)!;
      return {
        memberUuid: member.id,
        memberNumber: member.memberNumber,
        name: u.full_name || member.name,
        phone: '',
        userId: u.id,
      } as EntryCollector;
    });

  const accounts = (accountsRes.data ?? []).map((r: any) =>
    mapFinancialAccount(r, memberById),
  );

  return {
    migrationMissing: false,
    members,
    collectors,
    collectorSettingsEnabled: true,
    somityBanks: accounts.filter((b) => b.ownerType === 'somity'),
    collectorBanks: accounts.filter((b) => b.ownerType === 'collector'),
    allowedPaymentMethods: ALL_METHODS,
    allowCollectorPersonalAccount: true,
    receiptPrefix: 'RCPT-',
  };
}

export async function loadContributionEntryOptions(): Promise<ContributionEntryOptions> {
  if (FINANCIAL_ENGINE_ENABLED) return loadFinancialEngineOptions();
  // Probe the v2 columns first so the page can block with a clear banner
  // instead of accepting an entry whose collector/payment/bank would drop.
  const probe = await supabase
    .from('contributions')
    .select('payment_method, destination_type, collector_member_id, batch_id')
    .limit(1);
  const migrationMissing = Boolean(probe.error && isMissingV2Error(probe.error));
  if (probe.error && !migrationMissing) throw probe.error;

  const [settingsRes, membersRes, banksRes] = await Promise.all([
    supabase.from('somity_settings').select('collection').eq('id', 'config').maybeSingle(),
    supabase
      .from('members')
      .select('id, member_number, name, user_id')
      .eq('status', 'active')
      .order('member_number', { ascending: true }),
    supabase
      .from('bank_accounts')
      .select('*')
      .eq('is_active', true)
      .order('is_default', { ascending: false })
      .order('bank_name', { ascending: true }),
  ]);
  if (membersRes.error) throw membersRes.error;
  // Bank list may be RLS-hidden for some roles before the v2 SQL widens it;
  // treat that as "no banks configured" only when it is a permission error,
  // and let the UI say so. Other errors surface.
  let bankRows: any[] = [];
  if (banksRes.error) {
    const code = (banksRes.error as any).code;
    if (code !== '42501' && code !== 'PGRST301') throw banksRes.error;
  } else {
    bankRows = banksRes.data ?? [];
  }

  const collection = (settingsRes.data?.collection ?? {}) as Record<string, any>;
  const collectorSettings = collection.collectorSettings ?? {};
  const settingsCollectors: any[] = Array.isArray(collectorSettings.collectors)
    ? collectorSettings.collectors
    : [];

  const members: EntryMember[] = (membersRes.data ?? []).map((m: any) => ({
    id: m.id,
    memberNumber: String(m.member_number ?? ''),
    name: m.name ?? '',
    userId: m.user_id ?? null,
  }));
  const memberByNumber = new Map(members.map((m) => [m.memberNumber, m]));

  const collectors: EntryCollector[] = settingsCollectors
    .filter((c) => c && c.isActive !== false)
    .map((c) => {
      const member = memberByNumber.get(String(c.memberId ?? ''));
      if (!member) return null;
      return {
        memberUuid: member.id,
        memberNumber: member.memberNumber,
        name: c.memberName || member.name,
        phone: c.phone ?? '',
        userId: member.userId,
      } as EntryCollector;
    })
    .filter((c): c is EntryCollector => c !== null);

  const banks = bankRows.map(mapBank);
  const allowedRaw: string[] = Array.isArray(collection.allowedPaymentMethods)
    ? collection.allowedPaymentMethods
    : ALL_METHODS;
  const allowedPaymentMethods = ALL_METHODS.filter((m) => allowedRaw.includes(m));

  return {
    migrationMissing,
    members,
    collectors,
    collectorSettingsEnabled: collectorSettings.enabled !== false,
    somityBanks: banks.filter((b) => b.ownerType === 'somity'),
    collectorBanks: banks.filter((b) => b.ownerType === 'collector'),
    allowedPaymentMethods: allowedPaymentMethods.length ? allowedPaymentMethods : ALL_METHODS,
    allowCollectorPersonalAccount: collection.allowCollectorPersonalAccount === true,
    receiptPrefix: collection.receiptPrefix || 'RCPT-',
  };
}

export interface RecordBatchInput {
  memberId: string;
  /** 'YYYY-MM' list */
  feeMonths: string[];
  amountPerMonth: number;
  paymentDate: string;
  collectorMemberUuid: string;
  paymentMethod: PaymentMethod;
  destinationType: DestinationType;
  destinationBankAccountId: string | null;
  paymentReference?: string;
  notes?: string;
  batchId: string;
  receiptNumber: string;
}

export interface RecordedBatchRow {
  id: string;
  feeMonth: string;
  amount: number;
  receiptNumber: string | null;
  batchId: string | null;
  /** Financial Engine mode-এ: Engine transaction id + যাচাই অবস্থা */
  financialTransactionId?: string | null;
  financialStatus?: string | null;
}

export async function recordContributionBatch(
  input: RecordBatchInput,
): Promise<RecordedBatchRow[]> {
  const { data, error } = await supabase.rpc(
    FINANCIAL_ENGINE_ENABLED
      ? 'record_contribution_batch_v2'
      : 'record_contribution_batch',
    {
    p_member_id: input.memberId,
    p_fee_months: input.feeMonths.map((m) => `${m}-01`),
    p_amount_per_month: input.amountPerMonth,
    p_payment_date: input.paymentDate,
    p_collector_member_id: input.collectorMemberUuid,
    p_payment_method: input.paymentMethod,
    p_destination_type: input.destinationType,
    p_destination_bank_account_id: input.destinationBankAccountId,
    p_payment_reference: input.paymentReference?.trim() || null,
    p_notes: input.notes?.trim() || null,
    p_batch_id: input.batchId,
    p_receipt_number: input.receiptNumber,
  });
  if (error) {
    if (isMissingV2Error(error)) throw new Error(CONTRIBUTION_V2_SQL_BANNER_BN);
    throw new Error(error.message || 'চাঁদা জমা ব্যর্থ হয়েছে।');
  }
  return (data ?? []).map((r: any) => ({
    id: r.id,
    feeMonth: String(r.fee_month ?? '').slice(0, 7),
    amount: Number(r.amount ?? 0),
    receiptNumber: r.receipt_number ?? null,
    batchId: r.batch_id ?? null,
    financialTransactionId: r.financial_transaction_id ?? null,
    financialStatus: r.financial_status ?? null,
  }));
}

// ---------------------------------------------------------------------------
// History read-back (opens even before the v2 SQL: legacy-column fallback)
// ---------------------------------------------------------------------------

export interface ContributionHistoryRow {
  id: string;
  memberId: string;
  memberName: string;
  memberNumber: string;
  memberPhone: string | null;
  feeMonth: string | null;
  amount: number;
  date: string | null;
  status: string;
  type: string;
  receiptNumber: string | null;
  collectorName: string | null;
  collectorMemberNumber: string | null;
  enteredById: string | null;
  paymentMethod: PaymentMethod | null;
  destinationType: DestinationType | null;
  destinationBankLabel: string | null;
  paymentReference: string | null;
  batchId: string | null;
  notes: string | null;
  createdAt: string | null;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

function monthKey(row: any): string | null {
  if (row.fee_month) return String(row.fee_month).slice(0, 7);
  if (row.year && row.month) return `${row.year}-${pad2(Number(row.month))}`;
  return null;
}

function mapHistoryRow(row: any): ContributionHistoryRow {
  const member = Array.isArray(row.member) ? row.member[0] : row.member;
  const collectorMember = Array.isArray(row.collector_member)
    ? row.collector_member[0]
    : row.collector_member;
  const bank = Array.isArray(row.destination_bank)
    ? row.destination_bank[0]
    : row.destination_bank;
  return {
    id: row.id,
    memberId: row.member_id,
    memberName: member?.name ?? 'সদস্য',
    memberNumber: member?.member_number ?? '',
    memberPhone: member?.phone ?? null,
    feeMonth: monthKey(row),
    amount: Number(row.amount ?? 0),
    date: row.date ?? null,
    status: row.status ?? '',
    type: row.type ?? '',
    receiptNumber: row.receipt_number ?? null,
    collectorName: row.collector_name ?? collectorMember?.name ?? null,
    collectorMemberNumber:
      row.collector_member_number ?? collectorMember?.member_number ?? null,
    enteredById: row.created_by ?? null,
    paymentMethod: (row.payment_method as PaymentMethod) ?? null,
    destinationType: (row.destination_type as DestinationType) ?? null,
    destinationBankLabel: bank
      ? `${bank.bank_name ?? ''} — ${bank.name ?? ''} (${bank.account_number ?? ''})`.trim()
      : null,
    paymentReference: row.payment_reference ?? null,
    batchId: row.batch_id ?? null,
    notes: row.notes ?? null,
    createdAt: row.created_at ?? null,
  };
}

/** Financial Engine (test) history/receipt: join ছাড়া, নাম আলাদা করে মেলানো। */
async function fetchEngineContributionRows(
  filter?: { column: string; value: string },
  limit = 500,
): Promise<ContributionHistoryRow[]> {
  let query = supabase
    .from('contributions')
    .select(
      'id, member_id, type, amount, month, year, fee_month, date, status, notes, ' +
        'receipt_number, collector_member_id, collector_name, ' +
        'collector_member_number, payment_method, destination_type, ' +
        'destination_bank_account_id, payment_reference, batch_id, created_by, created_at',
    )
    .order('date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit);
  if (filter) query = query.eq(filter.column, filter.value);
  const [rowsRes, membersRes, accountsRes] = await Promise.all([
    query,
    supabase.from('members').select('id, member_number, full_name'),
    supabase
      .from('financial_accounts')
      .select('id, name, bank_name, account_number, account_code'),
  ]);
  if (rowsRes.error) throw rowsRes.error;
  const memberById = new Map(
    (membersRes.data ?? []).map((m: any) => [m.id, m]),
  );
  const accountById = new Map(
    (accountsRes.data ?? []).map((a: any) => [a.id, a]),
  );
  return (rowsRes.data ?? []).map((row: any) => {
    const member = memberById.get(row.member_id);
    const account = row.destination_bank_account_id
      ? accountById.get(row.destination_bank_account_id)
      : null;
    return {
      ...mapHistoryRow(row),
      memberName: member?.full_name ?? 'সদস্য',
      memberNumber: member?.member_number ?? '',
      destinationBankLabel: account
        ? `${account.bank_name ?? account.name ?? ''} — ${account.name ?? ''} (${account.account_number ?? account.account_code ?? ''})`.trim()
        : null,
    };
  });
}

export async function getContributionHistory(
  limit = 500,
): Promise<{ rows: ContributionHistoryRow[]; migrationMissing: boolean }> {
  if (FINANCIAL_ENGINE_ENABLED) {
    return {
      rows: await fetchEngineContributionRows(undefined, limit),
      migrationMissing: false,
    };
  }
  const v2 = await supabase
    .from('contributions')
    .select(
      'id, member_id, type, amount, month, year, fee_month, date, status, notes, ' +
        'receipt_number, collector_id, collector_member_id, collector_name, ' +
        'collector_member_number, payment_method, destination_type, ' +
        'destination_bank_account_id, payment_reference, batch_id, created_by, created_at, ' +
        'member:members!contributions_member_id_fkey(name, member_number), ' +
        'collector_member:members!contributions_collector_member_id_fkey(name, member_number), ' +
        'destination_bank:bank_accounts!contributions_destination_bank_account_id_fkey(name, bank_name, account_number)',
    )
    .order('date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit);

  if (!v2.error) {
    return { rows: (v2.data ?? []).map(mapHistoryRow), migrationMissing: false };
  }
  if (!isMissingV2Error(v2.error)) throw v2.error;

  // Pre-v2 database: read the columns that exist so History still opens.
  const legacy = await supabase
    .from('contributions')
    .select(
      'id, member_id, type, amount, month, year, date, status, notes, ' +
        'receipt_number, collector_id, created_by, created_at, ' +
        'member:members!contributions_member_id_fkey(name, member_number)',
    )
    .order('date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit);
  if (!legacy.error) {
    return { rows: (legacy.data ?? []).map(mapHistoryRow), migrationMissing: true };
  }
  if (!isMissingV2Error(legacy.error) && !String(legacy.error.message).includes('fee_month')) {
    throw legacy.error;
  }
  // fee-cycles.sql not run either: month/year ints only.
  const preCycle = await supabase
    .from('contributions')
    .select(
      'id, member_id, type, amount, month, year, date, status, notes, ' +
        'receipt_number, collector_id, created_by, created_at, ' +
        'member:members!contributions_member_id_fkey(name, member_number)',
    )
    .order('date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit);
  if (preCycle.error) throw preCycle.error;
  return { rows: (preCycle.data ?? []).map(mapHistoryRow), migrationMissing: true };
}

// ---------------------------------------------------------------------------
// Receipt read-back: এক entry-র সব মাস (batch) একসঙ্গে।
// id হতে পারে receipt_number, batch_id (uuid) বা একটা contribution id —
// Entry save-এর পর receipt_number দিয়ে, History/Claim থেকেও একইভাবে খোলে।
// ---------------------------------------------------------------------------

const RECEIPT_SELECT =
  'id, member_id, type, amount, month, year, fee_month, date, status, notes, ' +
  'receipt_number, collector_id, collector_member_id, collector_name, ' +
  'collector_member_number, payment_method, destination_type, ' +
  'destination_bank_account_id, payment_reference, batch_id, created_by, created_at, ' +
  'member:members!contributions_member_id_fkey(name, member_number, phone), ' +
  'collector_member:members!contributions_collector_member_id_fkey(name, member_number), ' +
  'destination_bank:bank_accounts!contributions_destination_bank_account_id_fkey(name, bank_name, account_number)';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getReceiptBatch(id: string): Promise<ContributionHistoryRow[]> {
  if (FINANCIAL_ENGINE_ENABLED) {
    let rows = await fetchEngineContributionRows(
      { column: 'receipt_number', value: id },
      100,
    );
    if (!rows.length && UUID_RE.test(id)) {
      rows = await fetchEngineContributionRows({ column: 'batch_id', value: id }, 100);
      if (!rows.length) {
        rows = await fetchEngineContributionRows({ column: 'id', value: id }, 100);
      }
    }
    return rows.sort((a, b) => (a.feeMonth ?? '').localeCompare(b.feeMonth ?? ''));
  }
  const query = (column: string, value: string) =>
    supabase.from('contributions').select(RECEIPT_SELECT).eq(column, value)
      .order('fee_month', { ascending: true });

  // receipt_number দিয়ে খুঁজলে batch-এর সব row একসঙ্গেই আসে (এক receipt)।
  let res = await query('receipt_number', id);
  if (res.error) throw res.error;
  if (!res.data?.length && UUID_RE.test(id)) {
    res = await query('batch_id', id);
    if (res.error) throw res.error;
    if (!res.data?.length) {
      res = await query('id', id);
      if (res.error) throw res.error;
    }
  }
  const rows = (res.data ?? []).map(mapHistoryRow);
  // receipt_number মিললেও batch-এর বাকি row নিশ্চিত করতে batch দিয়ে আবার আনা
  const batchId = rows[0]?.batchId;
  if (batchId && rows.some((r) => r.batchId !== batchId)) {
    const full = await query('batch_id', batchId);
    if (!full.error && full.data?.length) return full.data.map(mapHistoryRow);
  }
  return rows;
}
