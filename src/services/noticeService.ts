// src/services/noticeService.ts
// নোটিস বোর্ডের data layer। Table: public.notices (supabase/notices.sql)।
// SQL run না হলে / table না থাকলে dataUnavailable=true — UI banner দেখাবে,
// ভুয়া নোটিস দেখানো হয় না (financeInsightsService-এর একই pattern)।
import { supabase } from './supabase/client';

export interface NoticeRow {
  id: string;
  title: string;
  body: string;
  notice_date: string;
  is_pinned: boolean;
  is_important: boolean;
  created_at: string;
}

export interface NoticeData {
  notices: NoticeRow[];
  dataUnavailable: boolean;
  errorMessage?: string;
}

export async function fetchNotices(): Promise<NoticeData> {
  try {
    const { data, error } = await supabase
      .from('notices')
      .select('id,title,body,notice_date,is_pinned,is_important,created_at')
      .order('is_pinned', { ascending: false })
      .order('notice_date', { ascending: false })
      .order('created_at', { ascending: false });
    if (error) return { notices: [], dataUnavailable: true, errorMessage: error.message };
    return { notices: (data ?? []) as NoticeRow[], dataUnavailable: false };
  } catch (e) {
    return {
      notices: [],
      dataUnavailable: true,
      errorMessage: e instanceof Error ? e.message : 'Unknown error',
    };
  }
}

export async function createNotice(input: {
  title: string;
  body: string;
  notice_date: string;
  is_pinned: boolean;
  is_important: boolean;
}): Promise<{ ok: boolean; errorMessage?: string }> {
  const { error } = await supabase.from('notices').insert(input);
  return error ? { ok: false, errorMessage: error.message } : { ok: true };
}

export async function deleteNotice(id: string): Promise<{ ok: boolean; errorMessage?: string }> {
  const { error } = await supabase.from('notices').delete().eq('id', id);
  return error ? { ok: false, errorMessage: error.message } : { ok: true };
}
