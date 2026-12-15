// বাকি মডিউলগুলোর data layer (2026-12-15): ডকুমেন্ট ভল্ট, মিটিং খাতা,
// FDR ট্র্যাকিং, অডিট লগ, আমার ঋণ। noticeService-এর একই pattern —
// table না থাকলে (SQL run বাকি) dataUnavailable=true, UI banner দেখাবে,
// ভুয়া ডেটা দেখানো হয় না।
import { supabase } from './supabase/client';

export interface ListData<T> {
  rows: T[];
  dataUnavailable: boolean;
  errorMessage?: string;
}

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
      .limit(500);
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

async function insertRow(
  table: string,
  input: Record<string, unknown>,
): Promise<{ ok: boolean; errorMessage?: string }> {
  const { error } = await supabase.from(table).insert(input);
  return error ? { ok: false, errorMessage: error.message } : { ok: true };
}

async function deleteRow(
  table: string,
  id: string,
): Promise<{ ok: boolean; errorMessage?: string }> {
  const { error } = await supabase.from(table).delete().eq('id', id);
  return error ? { ok: false, errorMessage: error.message } : { ok: true };
}

// ---------- সদস্য তালিকা (ফর্মের dropdown-এর জন্য) ----------
export interface MemberOption {
  id: string;
  member_number: string | null;
  name: string;
}
export const fetchMemberOptions = () =>
  fetchList<MemberOption>('members', 'id,member_number,name', 'member_number', true);

// ---------- ডকুমেন্ট ভল্ট ----------
export interface DocumentRow {
  id: string;
  member_id: string | null;
  member_name: string | null;
  doc_type: string;
  title: string;
  file_url: string;
  note: string | null;
  created_at: string;
}
export const fetchDocuments = () =>
  fetchList<DocumentRow>(
    'member_documents',
    'id,member_id,member_name,doc_type,title,file_url,note,created_at',
    'created_at',
  );
export const createDocument = (input: Record<string, unknown>) =>
  insertRow('member_documents', input);
export const deleteDocument = (id: string) => deleteRow('member_documents', id);

// ---------- মিটিং খাতা ----------
export interface MeetingRow {
  id: string;
  meeting_date: string;
  title: string;
  agenda: string | null;
  decisions: string | null;
  attendees: string | null;
  created_at: string;
}
export const fetchMeetings = () =>
  fetchList<MeetingRow>(
    'meetings',
    'id,meeting_date,title,agenda,decisions,attendees,created_at',
    'meeting_date',
  );
export const createMeeting = (input: Record<string, unknown>) => insertRow('meetings', input);
export const deleteMeeting = (id: string) => deleteRow('meetings', id);

// ---------- FDR ট্র্যাকিং ----------
export interface FdrRow {
  id: string;
  bank_name: string;
  account_no: string | null;
  principal_amount: number;
  interest_rate: number;
  start_date: string;
  maturity_date: string;
  status: string;
  note: string | null;
  created_at: string;
}
export const fetchFdrs = () =>
  fetchList<FdrRow>(
    'fdr_accounts',
    'id,bank_name,account_no,principal_amount,interest_rate,start_date,maturity_date,status,note,created_at',
    'maturity_date',
    true,
  );
export const createFdr = (input: Record<string, unknown>) => insertRow('fdr_accounts', input);
export const deleteFdr = (id: string) => deleteRow('fdr_accounts', id);

/** সরল সুদে প্রত্যাশিত মোট ফেরত (আসল + সুদ)। */
export function fdrExpectedReturn(row: Pick<FdrRow, 'principal_amount' | 'interest_rate' | 'start_date' | 'maturity_date'>): number {
  const days =
    (new Date(row.maturity_date).getTime() - new Date(row.start_date).getTime()) / 86400000;
  const years = Math.max(days, 0) / 365;
  return Math.round(row.principal_amount * (1 + (row.interest_rate / 100) * years));
}

// ---------- অডিট লগ (শুধু পড়া) ----------
export interface AuditLogRow {
  id: string;
  actor_email: string | null;
  action: string;
  entity: string | null;
  entity_id: string | null;
  details: string | null;
  created_at: string;
}
export const fetchAuditLogs = () =>
  fetchList<AuditLogRow>(
    'audit_logs',
    'id,actor_email,action,entity,entity_id,details,created_at',
    'created_at',
  );

// ---------- আমার ঋণ (financing/my-loans) ----------
export interface MyLoanRow {
  id: string;
  principal_amount: number;
  total_payable: number;
  outstanding_amount: number;
  status: string;
  disbursed_at: string | null;
  created_at: string;
}
export async function fetchMyLoans(memberId: string | undefined): Promise<ListData<MyLoanRow>> {
  if (!memberId) {
    return { rows: [], dataUnavailable: true, errorMessage: 'আপনার সদস্য প্রোফাইল যুক্ত নেই' };
  }
  try {
    const { data, error } = await supabase
      .from('loans')
      .select('id,principal_amount,total_payable,outstanding_amount,status,disbursed_at,created_at')
      .eq('member_id', memberId)
      .order('created_at', { ascending: false });
    if (error) return { rows: [], dataUnavailable: true, errorMessage: error.message };
    return { rows: (data ?? []) as MyLoanRow[], dataUnavailable: false };
  } catch (e) {
    return {
      rows: [],
      dataUnavailable: true,
      errorMessage: e instanceof Error ? e.message : 'Unknown error',
    };
  }
}
