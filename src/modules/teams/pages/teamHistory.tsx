// কার্যক্রমের ইতিহাস (derived) — ভুয়া timeline সরিয়ে audit_logs +
// নোটিস + মিটিংয়ের আসল তারিখ মিলিয়ে ধারাবাহিক তালিকা।
import React, { useEffect, useMemo, useState } from 'react';
import { PageShell, Loading, SearchBox, CardList } from '../../../components/BasicPage';
import { fetchAuditLogs, fetchMeetings } from '../../../services/remainingService';
import { fetchNotices } from '../../../services/noticeService';
import { fmtDate } from '../../../services/basicPagesService';

interface HistoryRow { key: string; date: string; source: string; title: string; sub?: string }

const TeamHistory: React.FC = () => {
  const [rows, setRows] = useState<HistoryRow[] | null>(null);
  const [failed, setFailed] = useState<string[]>([]);
  const [q, setQ] = useState('');

  useEffect(() => {
    Promise.all([fetchAuditLogs(), fetchNotices(), fetchMeetings()])
      .then(([audit, notices, meetings]) => {
        const f: string[] = [];
        if (audit.dataUnavailable) f.push('অডিট লগ');
        if (notices.dataUnavailable) f.push('নোটিস');
        if (meetings.dataUnavailable) f.push('মিটিং');
        setFailed(f);
        const merged: HistoryRow[] = [
          ...audit.rows.map((a) => ({
            key: `audit-${a.id}`, date: a.created_at, source: 'কার্যক্রম লগ',
            title: a.action,
            sub: [a.entity, a.details, a.actor_email].filter(Boolean).join(' · ') || undefined,
          })),
          ...notices.notices.map((n) => ({
            key: `notice-${n.id}`, date: n.notice_date || n.created_at, source: 'নোটিস',
            title: n.title, sub: n.body,
          })),
          ...meetings.rows.map((m) => ({
            key: `meeting-${m.id}`, date: m.meeting_date || m.created_at, source: 'মিটিং',
            title: m.title, sub: m.decisions || m.agenda || undefined,
          })),
        ];
        merged.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        setRows(merged);
      });
  }, []);

  const filtered = useMemo(() => {
    if (!rows) return [];
    const needle = q.trim().toLowerCase();
    return needle
      ? rows.filter((r) => `${r.title} ${r.sub ?? ''} ${r.source}`.toLowerCase().includes(needle))
      : rows;
  }, [rows, q]);

  return (
    <PageShell title="কার্যক্রমের ইতিহাস" subtitle="অডিট লগ, নোটিস ও মিটিংয়ের আসল রেকর্ড থেকে">
      {!rows ? <Loading /> : (
        <>
          {failed.length > 0 && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              কিছু তথ্য পড়া যায়নি ({failed.join(', ')}) — ইতিহাস অসম্পূর্ণ হতে পারে।
            </p>
          )}
          <div className="mt-4"><SearchBox value={q} onChange={setQ} placeholder="কার্যক্রম খুঁজুন…" /></div>
          <p className="mt-3 text-sm text-gray-500">{filtered.length}টি রেকর্ড</p>
          <div className="mt-2">
            <CardList
              rows={filtered.map((r) => ({
                key: r.key, title: r.title, sub: r.sub, badge: r.source,
                rightSub: fmtDate(r.date),
              }))}
              emptyMessage={rows.length === 0
                ? 'এখনো কোনো কার্যক্রমের রেকর্ড নেই — অডিট লগ, নোটিস বা মিটিং যোগ হলে এখানে দেখা যাবে'
                : 'খোঁজার সাথে মিলে এমন রেকর্ড নেই'}
            />
          </div>
        </>
      )}
    </PageShell>
  );
};

export default TeamHistory;
