// কমিটি বার্তা — পড়ার জন্য: গুরুত্বপূর্ণ/পিন করা নোটিস + মিটিংয়ের সিদ্ধান্ত।
// এখানে নতুন বার্তা পোস্ট করা যায় না; নোটিস দিতে নোটিস বোর্ড ব্যবহার করুন।
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageShell, Loading, SearchBox, CardList, DataGate } from '../../../components/BasicPage';
import { fetchNotices, type NoticeData } from '../../../services/noticeService';
import { fetchMeetings, type ListData, type MeetingRow } from '../../../services/remainingService';
import { fmtDate } from '../../../services/basicPagesService';
import { useAuth } from '../../../app/providers/AuthProvider';

const CommitteeMessages: React.FC = () => {
  const { userData } = useAuth();
  const isAdmin = userData?.role === 'admin' || userData?.role === 'super_admin';
  const [notices, setNotices] = useState<NoticeData | null>(null);
  const [meetings, setMeetings] = useState<ListData<MeetingRow> | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    fetchNotices().then(setNotices);
    fetchMeetings().then(setMeetings);
  }, []);

  const q = search.trim().toLowerCase();
  const important = useMemo(
    () => (notices?.notices ?? [])
      .filter((n) => n.is_pinned || n.is_important)
      .filter((n) => !q || n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q)),
    [notices, q],
  );
  const decisions = useMemo(
    () => (meetings?.rows ?? [])
      .filter((m) => m.decisions)
      .filter((m) => !q || m.title.toLowerCase().includes(q) ||
        (m.decisions ?? '').toLowerCase().includes(q)),
    [meetings, q],
  );

  if (!notices || !meetings) return <Loading />;

  return (
    <PageShell
      title="কমিটি বার্তা"
      subtitle="গুরুত্বপূর্ণ নোটিস ও মিটিংয়ের সিদ্ধান্ত এক জায়গায়"
      actions={isAdmin ? (
        <Link to="/communication/notices" className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700">
          নোটিস বোর্ডে নতুন নোটিস দিন
        </Link>
      ) : undefined}
    >
      <SearchBox value={search} onChange={setSearch} placeholder="নোটিস বা সিদ্ধান্ত খুঁজুন…" />
      <h2 className="text-base font-semibold text-gray-800">গুরুত্বপূর্ণ নোটিস</h2>
      <DataGate unavailable={notices.dataUnavailable} errorMessage={notices.errorMessage}>
        <CardList
          emptyMessage="এখনো কোনো গুরুত্বপূর্ণ বা পিন করা নোটিস নেই। সব নোটিস নোটিস বোর্ডে দেখুন।"
          rows={important.map((n) => ({
            key: n.id, title: n.title, sub: n.body, right: fmtDate(n.notice_date),
            badge: n.is_pinned ? 'পিন করা' : 'গুরুত্বপূর্ণ', to: '/communication/notices',
          }))}
        />
      </DataGate>
      <h2 className="text-base font-semibold text-gray-800">মিটিংয়ের সিদ্ধান্ত</h2>
      <DataGate unavailable={meetings.dataUnavailable} errorMessage={meetings.errorMessage}>
        <CardList
          emptyMessage="এখনো কোনো মিটিংয়ের সিদ্ধান্ত লেখা হয়নি।"
          rows={decisions.map((m) => ({
            key: m.id, title: m.title, sub: m.decisions ?? undefined,
            right: fmtDate(m.meeting_date), to: '/communication/meetings',
          }))}
        />
      </DataGate>
    </PageShell>
  );
};

export default CommitteeMessages;
