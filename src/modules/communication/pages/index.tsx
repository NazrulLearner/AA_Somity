// যোগাযোগ কেন্দ্র — সর্বশেষ নোটিস + মিটিং, আসল ডেটা থেকে।
import React, { useEffect, useState } from 'react';
import { PageShell, Loading, CardList, LinkCard, DataGate } from '../../../components/BasicPage';
import { fetchNotices, type NoticeData } from '../../../services/noticeService';
import { fetchMeetings, type ListData, type MeetingRow } from '../../../services/remainingService';
import { fmtDate } from '../../../services/basicPagesService';

const CommunicationHome: React.FC = () => {
  const [notices, setNotices] = useState<NoticeData | null>(null);
  const [meetings, setMeetings] = useState<ListData<MeetingRow> | null>(null);

  useEffect(() => {
    fetchNotices().then(setNotices); // pinned আগে আসে (service-এর order)
    fetchMeetings().then(setMeetings);
  }, []);

  if (!notices || !meetings) return <Loading />;
  const today = new Date().toISOString().slice(0, 10);
  const upcoming = meetings.rows.filter((m) => m.meeting_date >= today)
    .sort((a, b) => a.meeting_date.localeCompare(b.meeting_date));
  const recent = meetings.rows.filter((m) => m.meeting_date < today);
  const shownMeetings = [...upcoming, ...recent].slice(0, 5);

  return (
    <PageShell title="যোগাযোগ" subtitle="নোটিস, মিটিং ও সদস্যদের সঙ্গে যোগাযোগ">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <LinkCard to="/communication/notices" title="নোটিস বোর্ড" hint="সব নোটিস দেখুন" />
        <LinkCard to="/communication/meetings" title="মিটিং খাতা" hint="মিটিং ও সিদ্ধান্ত" />
        <LinkCard to="/communication/chat" title="সদস্য যোগাযোগ" hint="ফোন / WhatsApp তালিকা" />
        <LinkCard to="/communication/committee-messages" title="কমিটি বার্তা" hint="গুরুত্বপূর্ণ নোটিস ও সিদ্ধান্ত" />
      </div>
      <h2 className="text-base font-semibold text-gray-800">সর্বশেষ নোটিস</h2>
      <DataGate unavailable={notices.dataUnavailable} errorMessage={notices.errorMessage}>
        <CardList
          emptyMessage="এখনো কোনো নোটিস দেওয়া হয়নি।"
          rows={notices.notices.slice(0, 5).map((n) => ({
            key: n.id,
            title: n.title,
            sub: n.body,
            right: fmtDate(n.notice_date),
            badge: n.is_pinned ? 'পিন করা' : n.is_important ? 'গুরুত্বপূর্ণ' : undefined,
            to: '/communication/notices',
          }))}
        />
      </DataGate>
      <h2 className="text-base font-semibold text-gray-800">আসন্ন ও সাম্প্রতিক মিটিং</h2>
      <DataGate unavailable={meetings.dataUnavailable} errorMessage={meetings.errorMessage}>
        <CardList
          emptyMessage="এখনো কোনো মিটিং লেখা হয়নি।"
          rows={shownMeetings.map((m) => ({
            key: m.id,
            title: m.title,
            sub: m.agenda ?? m.decisions ?? undefined,
            right: fmtDate(m.meeting_date),
            badge: m.meeting_date >= today ? 'আসন্ন' : undefined,
            to: '/communication/meetings',
          }))}
        />
      </DataGate>
    </PageShell>
  );
};

export default CommunicationHome;
