// src/modules/contributions/services/feeCycleService.ts
//
// Fee cycles (5-year renewal cycles) for AA_Somity.
//
// Owner facts: established Jul 2021; Cycle 1 Jul 2021-Jun 2026 closed
// (savings 60,000 + profit 25,000 = 85,000/member, 50,000 retained as
// opening, 35,000 returned); Cycle 2 Jul 2026-Jun 2031 active, monthly
// fee 1,500, 20 members. Opening/retained amount is flexible per renewal.
// Old-cycle data is never deleted.
//
// Requires supabase/fee-cycles.sql to have been run once in the Supabase
// SQL Editor. Until then getActiveCycle() reports missingTable=true and
// the UI should show CYCLE_SQL_BANNER_BN instead of fake/zero numbers.

import { supabase } from '../../../services/supabase/client';

export const CYCLE_SQL_BANNER_BN =
  'ফি সাইকেলের টেবিল এখনো তৈরি হয়নি। Supabase SQL Editor-এ supabase/fee-cycles.sql ফাইলটি একবার রান করুন, তারপর এই পেজ আবার খুলুন।';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface FeeCycle {
  id: string;
  cycleNumber: number;
  startDate: string; // 'YYYY-MM-DD'
  endDate: string; // 'YYYY-MM-DD'
  status: 'active' | 'closed';
  monthlyFee: number;
  openingAmount: number;
  renewedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface MemberCycleAccount {
  id: string;
  memberId: string;
  cycleId: string;
  openingBalance: number;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface CycleWealth {
  memberId: string;
  memberName: string | null;
  memberNumber: string | null;
  /** Opening (retained) balance for the active cycle. 0 when no account row. */
  openingBalance: number;
  /** True when member_cycle_accounts has no row: opening is unknown, NOT
   *  silently assumed to be the settings opening_amount. */
  openingMissing: boolean;
  /** Sum of monthly_fee contributions inside the active cycle. */
  cycleSavings: number;
  /** Sum of type='profit' contributions inside the active cycle (0 if none). */
  cycleProfit: number;
  /** openingBalance + cycleSavings + cycleProfit */
  totalWealth: number;
  /** 'YYYY-MM' months with a monthly_fee payment in the active cycle. */
  paidMonths: string[];
  /** Cycle months up to the current month with no payment. */
  dueMonths: string[];
  dueAmount: number;
  monthlyFee: number;
  cycle: FeeCycle;
}

export interface RecentContribution {
  id: string;
  memberId: string;
  memberName: string | null;
  memberNumber: string | null;
  amount: number;
  type: string;
  feeMonth: string | null; // 'YYYY-MM'
  date: string | null;
  status: string;
  notes: string | null;
  collectorId: string | null;
  createdAt: string | null;
  batchId: string | null;
  receiptNumber: string | null;
}

export interface RenewalPreviewRow {
  memberId: string;
  memberName: string | null;
  memberNumber: string | null;
  openingBalance: number;
  openingMissing: boolean;
  cycleSavings: number;
  cycleProfit: number;
  /** opening + cycle savings: total savings carried into the settlement. */
  previousSavings: number;
  previousProfit: number;
  previousWealth: number;
  retainedAmount: number;
  /** Wealth above retained -> returned to the member. */
  refundAmount: number;
  /** Shortfall below retained -> still to collect from the member. */
  collectionAmount: number;
  dueMonths: string[];
  dueAmount: number;
}

export interface FinalizeRenewalResult {
  oldCycle: FeeCycle;
  newCycle: FeeCycle;
  retainedAmount: number;
  memberCount: number;
  totalRefund: number;
  totalCollection: number;
  rows: RenewalPreviewRow[];
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** True when the error means fee-cycles.sql has not been run yet
 *  (missing table/column), as opposed to a real query failure. */
export function isMissingCycleTableError(err: unknown): boolean {
  if (!err) return false;
  const e = err as { code?: string; message?: string; details?: string; hint?: string };
  const text = `${e.message ?? ''} ${e.details ?? ''} ${e.hint ?? ''}`.toLowerCase();
  const mentionsCycleObject =
    text.includes('fee_cycles') ||
    text.includes('member_cycle_accounts') ||
    text.includes('renewal_settlements') ||
    text.includes('cycle_id') ||
    text.includes('fee_month');
  if (!mentionsCycleObject) return false;
  return (
    e.code === '42P01' || // undefined_table
    e.code === '42703' || // undefined_column
    e.code === 'PGRST204' || // column not in schema cache
    e.code === 'PGRST205' || // table not in schema cache
    text.includes('does not exist') ||
    text.includes('could not find') ||
    text.includes('schema cache')
  );
}

function mapCycle(row: any): FeeCycle {
  return {
    id: row.id,
    cycleNumber: Number(row.cycle_number),
    startDate: row.start_date,
    endDate: row.end_date,
    status: row.status === 'closed' ? 'closed' : 'active',
    monthlyFee: Number(row.monthly_fee ?? 0),
    openingAmount: Number(row.opening_amount ?? 0),
    renewedAt: row.renewed_at ?? null,
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null,
  };
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** 'YYYY-MM' for a Date, in local time. */
function monthKeyOfDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

/** Parse 'YYYY-MM' or 'YYYY-MM-DD' into {year, month} (month 1-12). */
function parseYearMonth(value: string): { year: number; month: number } | null {
  const m = /^(\d{4})-(\d{1,2})/.exec(String(value ?? '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  return { year, month };
}

/**
 * Inclusive list of 'YYYY-MM' months from startISO's month to endDate's
 * month. endDate may be a Date or an ISO date/month string.
 * monthsBetween('2026-07-01', new Date(2026, 11, 17))
 *   -> ['2026-07', '2026-08', ..., '2026-12']
 */
export function monthsBetween(startISO: string, endDate: Date | string): string[] {
  const start = parseYearMonth(startISO);
  if (!start) return [];
  const end =
    endDate instanceof Date
      ? { year: endDate.getFullYear(), month: endDate.getMonth() + 1 }
      : parseYearMonth(endDate);
  if (!end) return [];

  const out: string[] = [];
  let { year, month } = start;
  while (year < end.year || (year === end.year && month <= end.month)) {
    out.push(`${year}-${pad2(month)}`);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return out;
}

/**
 * Months of a cycle that have started by `upTo` (default: today), capped
 * at the cycle end. E.g. Cycle 2 in Dec 2026 -> Jul..Dec 2026 (6 months).
 */
export function cycleMonthList(cycle: FeeCycle, upTo: Date = new Date()): string[] {
  const upToKey = monthKeyOfDate(upTo);
  const endKey = cycle.endDate.slice(0, 7);
  const cap = upToKey < endKey ? upToKey : endKey;
  if (cap < cycle.startDate.slice(0, 7)) return [];
  return monthsBetween(cycle.startDate, cap);
}

/** 'YYYY-MM' a contribution belongs to (fee_month, else year/month ints). */
function contributionMonthKey(row: any): string | null {
  if (row.fee_month) return String(row.fee_month).slice(0, 7);
  if (row.year && row.month) return `${row.year}-${pad2(Number(row.month))}`;
  return null;
}

/**
 * Does a contribution belong to this cycle? cycle_id match wins; legacy
 * rows with cycle_id NULL count when their fee month falls inside the
 * cycle range (the SQL backfill normally attaches them, this is a belt-
 * and-braces fallback so savings are never silently dropped).
 */
function belongsToCycle(row: any, cycle: FeeCycle): boolean {
  if (row.cycle_id) return row.cycle_id === cycle.id;
  const key = contributionMonthKey(row);
  if (!key) return false;
  return key >= cycle.startDate.slice(0, 7) && key <= cycle.endDate.slice(0, 7);
}

function computeWealth(
  cycle: FeeCycle,
  member: { id: string; name?: string | null; member_number?: string | null },
  openingBalance: number,
  openingMissing: boolean,
  contributionRows: any[],
): CycleWealth {
  let cycleSavings = 0;
  let cycleProfit = 0;
  const paid = new Set<string>();

  for (const row of contributionRows) {
    if (row.status === 'cancelled') continue;
    if (!belongsToCycle(row, cycle)) continue;
    const amount = Number(row.amount ?? 0);
    if (row.type === 'monthly_fee') {
      cycleSavings += amount;
      const key = contributionMonthKey(row);
      if (key) paid.add(key);
    } else if (row.type === 'profit') {
      cycleProfit += amount;
    }
  }

  const paidMonths = [...paid].sort();
  const dueMonths = cycleMonthList(cycle).filter((m) => !paid.has(m));

  return {
    memberId: member.id,
    memberName: member.name ?? null,
    memberNumber: member.member_number ?? null,
    openingBalance,
    openingMissing,
    cycleSavings,
    cycleProfit,
    totalWealth: openingBalance + cycleSavings + cycleProfit,
    paidMonths,
    dueMonths,
    dueAmount: dueMonths.length * cycle.monthlyFee,
    monthlyFee: cycle.monthlyFee,
    cycle,
  };
}

async function requireActiveCycle(): Promise<FeeCycle> {
  const { cycle, missingTable } = await getActiveCycle();
  if (missingTable) throw new Error(CYCLE_SQL_BANNER_BN);
  if (!cycle) {
    throw new Error('কোনো সক্রিয় ফি সাইকেল পাওয়া যায়নি। অ্যাডমিনকে জানান।');
  }
  return cycle;
}

// ---------------------------------------------------------------------------
// Cycles
// ---------------------------------------------------------------------------

export async function getActiveCycle(): Promise<{
  cycle: FeeCycle | null;
  missingTable: boolean;
}> {
  const { data, error } = await supabase
    .from('fee_cycles')
    .select('*')
    .eq('status', 'active')
    .maybeSingle();
  if (error) {
    if (isMissingCycleTableError(error)) return { cycle: null, missingTable: true };
    throw error;
  }
  return { cycle: data ? mapCycle(data) : null, missingTable: false };
}

/** All cycles, oldest first. Returns [] before fee-cycles.sql is run
 *  (use getActiveCycle().missingTable to decide the banner). */
export async function getCycles(): Promise<FeeCycle[]> {
  const { data, error } = await supabase
    .from('fee_cycles')
    .select('*')
    .order('cycle_number', { ascending: true });
  if (error) {
    if (isMissingCycleTableError(error)) return [];
    throw error;
  }
  return (data ?? []).map(mapCycle);
}

// ---------------------------------------------------------------------------
// Member wealth
// ---------------------------------------------------------------------------

const CONTRIBUTION_SELECT =
  'id, member_id, type, amount, month, year, fee_month, cycle_id, status';

export async function getMemberCycleWealth(memberUuid: string): Promise<CycleWealth> {
  const cycle = await requireActiveCycle();

  const [memberRes, accountRes, contribRes] = await Promise.all([
    supabase
      .from('members')
      .select('id, name, member_number')
      .eq('id', memberUuid)
      .maybeSingle(),
    supabase
      .from('member_cycle_accounts')
      .select('*')
      .eq('member_id', memberUuid)
      .eq('cycle_id', cycle.id)
      .maybeSingle(),
    supabase
      .from('contributions')
      .select(CONTRIBUTION_SELECT)
      .eq('member_id', memberUuid)
      .in('type', ['monthly_fee', 'profit'])
      .neq('status', 'cancelled'),
  ]);

  for (const res of [memberRes, accountRes, contribRes]) {
    if (res.error) {
      if (isMissingCycleTableError(res.error)) throw new Error(CYCLE_SQL_BANNER_BN);
      throw res.error;
    }
  }
  if (!memberRes.data) throw new Error('সদস্য পাওয়া যায়নি।');

  // No account row -> opening 0 + flag. Never substitute the settings
  // opening_amount: that would invent money for a mid-cycle joiner.
  const openingMissing = !accountRes.data;
  const openingBalance = accountRes.data
    ? Number(accountRes.data.opening_balance ?? 0)
    : 0;

  return computeWealth(
    cycle,
    memberRes.data,
    openingBalance,
    openingMissing,
    contribRes.data ?? [],
  );
}

/**
 * Wealth for every active member in the active cycle (renewal preview,
 * due list). Batched: members + accounts + contributions = 3 queries,
 * grouped in memory - no N+1.
 */
export async function getAllMembersCycleWealth(): Promise<CycleWealth[]> {
  const cycle = await requireActiveCycle();

  const membersRes = await supabase
    .from('members')
    .select('id, name, member_number, status')
    .eq('status', 'active')
    .order('member_number', { ascending: true });
  if (membersRes.error) throw membersRes.error;
  const members = membersRes.data ?? [];
  if (members.length === 0) return [];

  const memberIds = members.map((m: any) => m.id);
  const [accountsRes, contribRes] = await Promise.all([
    supabase
      .from('member_cycle_accounts')
      .select('*')
      .eq('cycle_id', cycle.id)
      .in('member_id', memberIds),
    supabase
      .from('contributions')
      .select(CONTRIBUTION_SELECT)
      .in('member_id', memberIds)
      .in('type', ['monthly_fee', 'profit'])
      .neq('status', 'cancelled'),
  ]);
  for (const res of [accountsRes, contribRes]) {
    if (res.error) {
      if (isMissingCycleTableError(res.error)) throw new Error(CYCLE_SQL_BANNER_BN);
      throw res.error;
    }
  }

  const openingByMember = new Map<string, number>();
  for (const a of accountsRes.data ?? []) {
    openingByMember.set(a.member_id, Number(a.opening_balance ?? 0));
  }
  const rowsByMember = new Map<string, any[]>();
  for (const row of contribRes.data ?? []) {
    const list = rowsByMember.get(row.member_id) ?? [];
    list.push(row);
    rowsByMember.set(row.member_id, list);
  }

  return members.map((m: any) =>
    computeWealth(
      cycle,
      m,
      openingByMember.get(m.id) ?? 0,
      !openingByMember.has(m.id),
      rowsByMember.get(m.id) ?? [],
    ),
  );
}

/** Renewal preview: per-member wealth vs a proposed retained amount. */
export async function previewRenewal(
  retainedAmount: number,
): Promise<RenewalPreviewRow[]> {
  const wealth = await getAllMembersCycleWealth();
  return wealth.map((w) => {
    const previousSavings = w.openingBalance + w.cycleSavings;
    return {
      memberId: w.memberId,
      memberName: w.memberName,
      memberNumber: w.memberNumber,
      openingBalance: w.openingBalance,
      openingMissing: w.openingMissing,
      cycleSavings: w.cycleSavings,
      cycleProfit: w.cycleProfit,
      previousSavings,
      previousProfit: w.cycleProfit,
      previousWealth: w.totalWealth,
      retainedAmount,
      refundAmount: Math.max(w.totalWealth - retainedAmount, 0),
      collectionAmount: Math.max(retainedAmount - w.totalWealth, 0),
      dueMonths: w.dueMonths,
      dueAmount: w.dueAmount,
    };
  });
}

// ---------------------------------------------------------------------------
// Recording a monthly fee
// ---------------------------------------------------------------------------

export interface RecordContributionInput {
  memberId: string;
  /** 'YYYY-MM' the fee is for. Must be inside the active cycle and not
   *  later than the current month (current month is allowed). */
  feeMonth: string;
  amount: number;
  collectorId: string | null;
  createdBy: string;
  notes?: string;
  /** 'YYYY-MM-DD' payment date; defaults to today (local). */
  paymentDate?: string;
}

const DUPLICATE_FEE_BN =
  'এই সদস্যের এই মাসের ফি আগেই জমা হয়েছে। একই মাসের ফি দুইবার নেওয়া যাবে না।';

export async function recordContribution(
  input: RecordContributionInput,
): Promise<RecentContribution> {
  const parsed = parseYearMonth(input.feeMonth);
  if (!parsed || !/^\d{4}-\d{2}$/.test(input.feeMonth)) {
    throw new Error('ফির মাস ঠিকমতো দিন (YYYY-MM)।');
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('টাকার পরিমাণ ০-এর বেশি হতে হবে।');
  }

  const cycle = await requireActiveCycle();
  const feeMonthKey = input.feeMonth;
  if (
    feeMonthKey < cycle.startDate.slice(0, 7) ||
    feeMonthKey > cycle.endDate.slice(0, 7)
  ) {
    throw new Error(
      `এই মাস (${feeMonthKey}) বর্তমান সাইকেলের (${cycle.startDate} থেকে ${cycle.endDate}) বাইরে।`,
    );
  }
  if (feeMonthKey > monthKeyOfDate(new Date())) {
    throw new Error('ভবিষ্যতের মাসের ফি এখন নেওয়া যাবে না।');
  }

  const feeMonthDate = `${feeMonthKey}-01`;

  // Duplicate pre-check (the partial unique index is the real guard;
  // this gives a friendly Bangla error before inserting). month/year
  // match also catches legacy rows whose fee_month is still NULL.
  const dupRes = await supabase
    .from('contributions')
    .select('id, fee_month, cycle_id')
    .eq('member_id', input.memberId)
    .eq('type', 'monthly_fee')
    .eq('month', parsed.month)
    .eq('year', parsed.year)
    .neq('status', 'cancelled');
  if (dupRes.error) {
    if (isMissingCycleTableError(dupRes.error)) throw new Error(CYCLE_SQL_BANNER_BN);
    throw dupRes.error;
  }
  const isDuplicate = (dupRes.data ?? []).some(
    (r: any) => !r.fee_month || String(r.fee_month).slice(0, 7) === feeMonthKey,
  );
  if (isDuplicate) throw new Error(DUPLICATE_FEE_BN);

  const today = new Date();
  const paymentDate =
    input.paymentDate ??
    `${today.getFullYear()}-${pad2(today.getMonth() + 1)}-${pad2(today.getDate())}`;

  const { data, error } = await supabase
    .from('contributions')
    .insert({
      member_id: input.memberId,
      type: 'monthly_fee',
      amount: input.amount,
      month: parsed.month,
      year: parsed.year,
      fee_month: feeMonthDate,
      cycle_id: cycle.id,
      date: paymentDate,
      collector_id: input.collectorId,
      status: 'completed',
      notes: input.notes ?? null,
      created_by: input.createdBy,
    })
    .select('id, member_id, type, amount, month, year, fee_month, date, status, notes, collector_id, created_at')
    .single();

  if (error) {
    if (error.code === '23505') throw new Error(DUPLICATE_FEE_BN);
    if (isMissingCycleTableError(error)) throw new Error(CYCLE_SQL_BANNER_BN);
    throw error;
  }

  return {
    id: data.id,
    memberId: data.member_id,
    memberName: null,
    memberNumber: null,
    amount: Number(data.amount ?? 0),
    type: data.type,
    feeMonth: contributionMonthKey(data),
    date: data.date ?? null,
    status: data.status,
    notes: data.notes ?? null,
    collectorId: data.collector_id ?? null,
    createdAt: data.created_at ?? null,
    batchId: null,
    receiptNumber: null,
  };
}

// ---------------------------------------------------------------------------
// Recent contributions (with member name/number)
// ---------------------------------------------------------------------------

function mapRecent(row: any): RecentContribution {
  const member = Array.isArray(row.members) ? row.members[0] : row.members;
  return {
    id: row.id,
    memberId: row.member_id,
    memberName: member?.name ?? null,
    memberNumber: member?.member_number ?? null,
    amount: Number(row.amount ?? 0),
    type: row.type,
    feeMonth: contributionMonthKey(row),
    date: row.date ?? null,
    status: row.status,
    notes: row.notes ?? null,
    collectorId: row.collector_id ?? null,
    createdAt: row.created_at ?? null,
    batchId: row.batch_id ?? null,
    receiptNumber: row.receipt_number ?? null,
  };
}

export async function getRecentContributions(
  limit = 20,
): Promise<RecentContribution[]> {
  const withCycleCols = await supabase
    .from('contributions')
    .select(
      'id, member_id, type, amount, month, year, fee_month, cycle_id, date, status, notes, collector_id, created_at, batch_id, receipt_number, members!contributions_member_id_fkey(name, member_number)',
    )
    .order('date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit * 6);

  if (!withCycleCols.error) return (withCycleCols.data ?? []).map(mapRecent);
  if (!isMissingCycleTableError(withCycleCols.error)) throw withCycleCols.error;

  // fee-cycles.sql not run yet: fall back to the pre-cycle columns so the
  // history list still works (feeMonth derived from month/year ints).
  const legacy = await supabase
    .from('contributions')
    .select(
      'id, member_id, type, amount, month, year, date, status, notes, collector_id, created_at, members!contributions_member_id_fkey(name, member_number)',
    )
    .order('date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit);
  if (legacy.error) throw legacy.error;
  return (legacy.data ?? []).map(mapRecent);
}

// ---------------------------------------------------------------------------
// Renewal finalization (skeleton - admin only, enforced by caller + RLS)
//
// Client-side steps are NOT atomic. Order is chosen so a failure leaves a
// detectable partial state rather than silent corruption:
//   1. Insert renewal_settlements as 'pending' (unique per old cycle +
//      member, so a second finalize cannot double-settle).
//   2. Close the old cycle.
//   3. Create the next cycle (active; the one-active index requires the
//      old cycle to be closed first).
//   4. Insert member_cycle_accounts with opening = retainedAmount.
//   5. Mark settlements 'completed' with new_cycle_id + approver.
//   6. Update somity_settings.financial current-cycle fields.
// If any step after 1 fails, the thrown message lists exactly which steps
// completed. A later finalizeRenewal call refuses to run while 'pending'
// settlements exist, so a half-finished renewal is never compounded -
// it must be checked/finished manually (or via a future RPC).
// ---------------------------------------------------------------------------

function addDaysISO(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function addYearsISO(isoDate: string, years: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y + years, m - 1, d));
  return dt.toISOString().slice(0, 10);
}

export async function finalizeRenewal(input: {
  retainedAmount: number;
  approvedBy: string;
  /** Monthly fee for the new cycle; defaults to the old cycle's fee. */
  monthlyFee?: number;
}): Promise<FinalizeRenewalResult> {
  const { retainedAmount, approvedBy } = input;
  if (!Number.isFinite(retainedAmount) || retainedAmount < 0) {
    throw new Error('রেখে দেওয়ার (retained) টাকার পরিমাণ ঠিকমতো দিন।');
  }
  if (!approvedBy) throw new Error('অনুমোদনকারী অ্যাডমিনের তথ্য পাওয়া যায়নি।');

  const oldCycle = await requireActiveCycle();

  // Safety (2026-12-31 audit): renewal must never run before the cycle ends.
  // The finalize steps below are separate client writes (not one atomic RPC),
  // so the UI keeps the button disabled until an atomic RPC exists; this
  // guard is defence-in-depth if finalizeRenewal is called from elsewhere.
  const todayISO = new Date().toISOString().slice(0, 10);
  if (todayISO <= oldCycle.endDate) {
    throw new Error(
      `সাইকেল ${oldCycle.cycleNumber} এখনো শেষ হয়নি (শেষ তারিখ ${oldCycle.endDate})। ` +
        'সাইকেল শেষ হওয়ার আগে নবায়ন করা যাবে না।',
    );
  }

  // Refuse to compound a half-finished earlier renewal.
  const pendingRes = await supabase
    .from('renewal_settlements')
    .select('id, old_cycle_id')
    .eq('status', 'pending')
    .limit(1);
  if (pendingRes.error) {
    if (isMissingCycleTableError(pendingRes.error)) {
      throw new Error(CYCLE_SQL_BANNER_BN);
    }
    throw pendingRes.error;
  }
  if ((pendingRes.data ?? []).length > 0) {
    throw new Error(
      'আগের একটি রিনিউয়াল অর্ধেক অবস্থায় (pending settlement) আছে। নতুন রিনিউয়ালের আগে সেটি যাচাই করে শেষ করুন।',
    );
  }

  const existingRes = await supabase
    .from('renewal_settlements')
    .select('id, status')
    .eq('old_cycle_id', oldCycle.id)
    .limit(1);
  if (existingRes.error) throw existingRes.error;
  if ((existingRes.data ?? []).length > 0) {
    throw new Error(
      `সাইকেল ${oldCycle.cycleNumber}-এর রিনিউয়াল সেটেলমেন্ট আগেই করা হয়েছে। দুইবার রিনিউয়াল করা যাবে না।`,
    );
  }

  const rows = await previewRenewal(retainedAmount);
  if (rows.length === 0) throw new Error('কোনো সক্রিয় সদস্য পাওয়া যায়নি।');

  const newStart = addDaysISO(oldCycle.endDate, 1);
  const newEnd = addDaysISO(addYearsISO(newStart, 5), -1);
  const newMonthlyFee = input.monthlyFee ?? oldCycle.monthlyFee;
  const nowISO = new Date().toISOString();
  const completedSteps: string[] = [];

  try {
    // 1) Pending settlements (single batch insert = all or nothing).
    const settlementsRes = await supabase.from('renewal_settlements').insert(
      rows.map((r) => ({
        member_id: r.memberId,
        old_cycle_id: oldCycle.id,
        new_cycle_id: null,
        previous_savings: r.previousSavings,
        previous_profit: r.previousProfit,
        previous_wealth: r.previousWealth,
        retained_amount: retainedAmount,
        refund_amount: r.refundAmount,
        collection_amount: r.collectionAmount,
        status: 'pending',
        approved_by: approvedBy,
      })),
    );
    if (settlementsRes.error) {
      if (settlementsRes.error.code === '23505') {
        throw new Error(
          `সাইকেল ${oldCycle.cycleNumber}-এর রিনিউয়াল সেটেলমেন্ট আগেই করা হয়েছে। দুইবার রিনিউয়াল করা যাবে না।`,
        );
      }
      throw settlementsRes.error;
    }
    completedSteps.push('pending settlements তৈরি');

    // 2) Close the old cycle (data kept, never deleted).
    const closeRes = await supabase
      .from('fee_cycles')
      .update({ status: 'closed', renewed_at: nowISO, updated_at: nowISO })
      .eq('id', oldCycle.id)
      .eq('status', 'active');
    if (closeRes.error) throw closeRes.error;
    completedSteps.push(`সাইকেল ${oldCycle.cycleNumber} বন্ধ`);

    // 3) Create the next cycle as active.
    const newCycleRes = await supabase
      .from('fee_cycles')
      .insert({
        cycle_number: oldCycle.cycleNumber + 1,
        start_date: newStart,
        end_date: newEnd,
        status: 'active',
        monthly_fee: newMonthlyFee,
        opening_amount: retainedAmount,
      })
      .select('*')
      .single();
    if (newCycleRes.error) throw newCycleRes.error;
    const newCycle = mapCycle(newCycleRes.data);
    completedSteps.push(`সাইকেল ${newCycle.cycleNumber} চালু`);

    // 4) Opening balances for the new cycle.
    const accountsRes = await supabase.from('member_cycle_accounts').insert(
      rows.map((r) => ({
        member_id: r.memberId,
        cycle_id: newCycle.id,
        opening_balance: retainedAmount,
      })),
    );
    if (accountsRes.error) throw accountsRes.error;
    completedSteps.push('নতুন সাইকেলের opening balance বসানো');

    // 5) Complete the settlements.
    const completeRes = await supabase
      .from('renewal_settlements')
      .update({
        new_cycle_id: newCycle.id,
        status: 'completed',
        approved_by: approvedBy,
        approved_at: nowISO,
        updated_at: nowISO,
      })
      .eq('old_cycle_id', oldCycle.id)
      .eq('status', 'pending');
    if (completeRes.error) throw completeRes.error;
    completedSteps.push('settlement completed করা');

    // 6) Settings: current-cycle fields (merge, keep other keys).
    const settingsRes = await supabase
      .from('somity_settings')
      .select('id, financial')
      .eq('id', 'config')
      .maybeSingle();
    if (settingsRes.error) throw settingsRes.error;
    const financial = {
      ...((settingsRes.data?.financial as Record<string, unknown>) ?? {}),
      current_cycle_start: newStart,
      current_cycle_number: newCycle.cycleNumber,
      opening_amount: retainedAmount,
      monthly_fee: newMonthlyFee,
    };
    const settingsWrite = settingsRes.data
      ? await supabase
          .from('somity_settings')
          .update({ financial, updated_by: approvedBy, updated_at: nowISO })
          .eq('id', 'config')
      : await supabase
          .from('somity_settings')
          .insert({ id: 'config', financial, updated_by: approvedBy });
    if (settingsWrite.error) throw settingsWrite.error;
    completedSteps.push('settings আপডেট');

    return {
      oldCycle: { ...oldCycle, status: 'closed', renewedAt: nowISO },
      newCycle,
      retainedAmount,
      memberCount: rows.length,
      totalRefund: rows.reduce((s, r) => s + r.refundAmount, 0),
      totalCollection: rows.reduce((s, r) => s + r.collectionAmount, 0),
      rows,
    };
  } catch (err) {
    if (completedSteps.length === 0) throw err;
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(
      `রিনিউয়াল অর্ধেক অবস্থায় থেমেছে। সম্পন্ন ধাপ: ${completedSteps.join(', ')}। ` +
        `ব্যর্থতার কারণ: ${message}। ডাটা যাচাই না করে আবার রিনিউয়াল চালাবেন না।`,
    );
  }
}
