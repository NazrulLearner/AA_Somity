// সদস্য যোগাযোগ তালিকা (PARTIAL) — schema-তে কোনো chat/messages table নেই,
// তাই অ্যাপের ভিতরে চ্যাট বানানো হয়নি। বদলে আসল সদস্য তালিকা থেকে
// ফোন কল ও নিজের WhatsApp-এ বার্তার লিংক দেওয়া হয়েছে।
// অ্যাপ কারো হয়ে বার্তা পাঠায় না।
import React, { useEffect, useMemo, useState } from 'react';
import { Phone, MessageCircle } from 'lucide-react';
import { PageShell, Loading, SearchBox, DataGate, EmptyState } from '../../../components/BasicPage';
import { fetchFinanceData, type FinanceData } from '../../../services/financeInsightsService';

const digits = (phone: string) => phone.replace(/[^\d]/g, '');

const Chat: React.FC = () => {
  const [data, setData] = useState<FinanceData | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => { fetchFinanceData().then(setData); }, []);

  const members = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.members ?? []).filter((m) =>
      !q || m.name.toLowerCase().includes(q) ||
      (m.member_number ?? '').toLowerCase().includes(q) ||
      (m.phone ?? '').includes(q));
  }, [data, search]);

  if (!data) return <Loading />;

  return (
    <PageShell title="সদস্য যোগাযোগ" subtitle="ফোন বা WhatsApp-এ সরাসরি যোগাযোগ করুন">
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        অ্যাপের ভিতরে চ্যাটের ব্যবস্থা এখনো তৈরি হয়নি। নিচের তালিকা থেকে কল করুন,
        অথবা WhatsApp বোতামে আপনার নিজের WhatsApp থেকে বার্তা পাঠান —
        অ্যাপ কারো হয়ে বার্তা পাঠায় না।
      </div>
      <SearchBox value={search} onChange={setSearch} placeholder="নাম, সদস্য আইডি বা ফোন খুঁজুন…" />
      <DataGate unavailable={data.dataUnavailable} errorMessage={data.errorMessage}>
        {members.length === 0 ? (
          <EmptyState message="কোনো সদস্য পাওয়া যায়নি।" />
        ) : (
          <div className="divide-y divide-gray-100 rounded-xl border border-gray-100 bg-white shadow-sm">
            {members.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-gray-800">
                    {m.name}
                    {m.member_number && (
                      <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                        আইডি {m.member_number}
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-gray-500">{m.phone ?? 'ফোন নম্বর দেওয়া নেই'}</p>
                </div>
                {m.phone && (
                  <div className="flex shrink-0 gap-2">
                    <a href={`tel:${m.phone}`} aria-label={`${m.name}-কে কল করুন`}
                      className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
                      <Phone className="h-4 w-4" /> কল
                    </a>
                    <a href={`https://wa.me/${digits(m.phone)}`} target="_blank" rel="noreferrer"
                      aria-label={`${m.name}-কে WhatsApp করুন`}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700">
                      <MessageCircle className="h-4 w-4" /> WhatsApp
                    </a>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </DataGate>
    </PageShell>
  );
};

export default Chat;
