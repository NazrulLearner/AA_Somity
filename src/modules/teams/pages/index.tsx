// কমিটি ও দায়িত্বপ্রাপ্তরা (derived) — schema-তে আলাদা teams table নেই, তাই
// users.role অনুযায়ী দল ভাগ করে দেখানো হচ্ছে (mockTeams সরানো হয়েছে)।
import React, { useEffect, useMemo, useState } from 'react';
import { PageShell, Loading, StatCard, StatGrid, SearchBox, CardList, DataGate } from '../../../components/BasicPage';
import { fetchAppUsers, type AppUserRow } from '../../../services/basicPagesService';
import type { ListData } from '../../../services/remainingService';

export const ROLE_BN: Record<string, string> = {
  super_admin: 'সুপার অ্যাডমিন', admin: 'অ্যাডমিন', president: 'সভাপতি',
  manager: 'ম্যানেজার', accountant: 'হিসাবরক্ষক', cashier: 'ক্যাশিয়ার',
  collector: 'কালেক্টর', member: 'সদস্য',
};
const ROLE_ORDER = ['super_admin', 'admin', 'president', 'manager', 'accountant', 'cashier', 'collector', 'member'];

const TeamList: React.FC = () => {
  const [data, setData] = useState<ListData<AppUserRow> | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => { fetchAppUsers().then(setData); }, []);

  const groups = useMemo(() => {
    if (!data) return [];
    const needle = q.trim().toLowerCase();
    const match = (u: AppUserRow) =>
      !needle || `${u.member_name ?? ''} ${u.email} ${u.member_number ?? ''} ${ROLE_BN[u.role] ?? u.role}`.toLowerCase().includes(needle);
    const roles = [...new Set([...ROLE_ORDER, ...data.rows.map((u) => u.role)])];
    return roles
      .map((role) => ({ role, users: data.rows.filter((u) => u.role === role && match(u)), total: data.rows.filter((u) => u.role === role).length }))
      .filter((g) => g.total > 0 && g.users.length > 0);
  }, [data, q]);

  return (
    <PageShell title="কমিটি ও দল" subtitle="দায়িত্ব (role) অনুযায়ী সাজানো আসল ব্যবহারকারীদের তালিকা">
      <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
        আলাদা দল (teams) table এখনো তৈরি হয়নি — বর্তমানে সিস্টেমে দায়িত্ব (role)-ই দলের ভাগ। কাউকে দায়িত্ব দিতে বা বদলাতে ব্যবহারকারী ব্যবস্থাপনা পেজ ব্যবহার করুন।
      </p>
      {!data ? <Loading /> : (
        <DataGate unavailable={data.dataUnavailable} errorMessage={data.errorMessage}>
          <div className="mt-4">
            <StatGrid>
              {ROLE_ORDER.filter((r) => data.rows.some((u) => u.role === r)).map((r) => (
                <StatCard key={r} title={ROLE_BN[r]} value={`${data.rows.filter((u) => u.role === r).length} জন`} />
              ))}
            </StatGrid>
          </div>
          <div className="mt-4"><SearchBox value={q} onChange={setQ} placeholder="নাম, ইমেইল, সদস্য ID বা দায়িত্ব দিয়ে খুঁজুন…" /></div>
          {groups.length === 0 ? (
            <div className="mt-3"><CardList rows={[]} emptyMessage={data.rows.length === 0 ? 'এখনো কোনো ব্যবহারকারী অ্যাকাউন্ট নেই' : 'খোঁজার সাথে মিলে এমন কেউ নেই'} /></div>
          ) : groups.map((g) => (
            <div key={g.role} className="mt-5">
              <h2 className="mb-2 font-semibold text-gray-800">{ROLE_BN[g.role] ?? g.role} <span className="text-sm font-normal text-gray-400">({g.total} জন)</span></h2>
              <CardList
                rows={g.users.map((u) => ({
                  key: u.id,
                  title: u.member_name || u.email,
                  sub: [u.member_number ? `সদস্য ID: ${u.member_number}` : 'সদস্য রেকর্ড যুক্ত নেই', u.member_phone, u.email].filter(Boolean).join(' · '),
                  badge: u.is_active ? undefined : 'নিষ্ক্রিয়',
                  rightSub: u.member_status ?? undefined,
                }))}
                emptyMessage="এই দায়িত্বে কেউ নেই"
              />
            </div>
          ))}
        </DataGate>
      )}
    </PageShell>
  );
};

export default TeamList;
