// src/modules/users/pages/AddUser.tsx
// নিরাপত্তা সীমানা: সরাসরি অ্যাডমিন/স্টাফ অ্যাকাউন্ট তৈরি এখানে হয় না —
// তার জন্য সার্ভার-পক্ষের (server-side) provisioning লাগবে, নাহলে বাইরের
// কেউ public signup দিয়ে অ্যাকাউন্ট বানানোর ঝুঁকি থাকে। এই পেজে কোনো
// অ্যাকাউন্ট-তৈরির ফর্ম নেই; বদলে নিরাপদ বর্তমান পথ ও হিসাব দেখানো হয়।
import React, { useEffect, useMemo, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import {
  PageShell, Loading, StatCard, StatGrid, LinkCard, DataGate,
} from '../../../components/BasicPage';
import { fetchAppUsers, type AppUserRow, type ListData } from '../../../services/basicPagesService';
import { fetchFinanceData, type FinanceData } from '../../../services/financeInsightsService';

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'সুপার অ্যাডমিন', admin: 'অ্যাডমিন', cashier: 'ক্যাশিয়ার',
  collector: 'কালেক্টর', member: 'সদস্য',
};

const AddUser: React.FC = () => {
  const [users, setUsers] = useState<ListData<AppUserRow> | null>(null);
  const [finance, setFinance] = useState<FinanceData | null>(null);

  useEffect(() => {
    fetchAppUsers().then(setUsers);
    fetchFinanceData().then(setFinance);
  }, []);

  const roleCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const u of users?.rows ?? []) counts.set(u.role, (counts.get(u.role) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [users]);

  // আনুমানিক হিসাব: সদস্য আইডি (member_number) দিয়ে মিলিয়ে দেখা —
  // যে সদস্যের আইডি কোনো লগইন অ্যাকাউন্টে যুক্ত নেই, তার অ্যাকাউন্ট নেই ধরা হয়েছে।
  const membersWithoutAccount = useMemo(() => {
    if (!users || !finance || finance.dataUnavailable) return null;
    const linked = new Set(users.rows.map((u) => u.member_number).filter(Boolean));
    return finance.members.filter((m) => !m.member_number || !linked.has(m.member_number)).length;
  }, [users, finance]);

  if (!users || !finance) return <Loading />;

  return (
    <PageShell title="ব্যবহারকারী যোগ" subtitle="নিরাপদ উপায়ে অ্যাকাউন্ট তৈরি করুন">
      <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        <ShieldCheck className="h-5 w-5 shrink-0" />
        <p>
          সরাসরি অ্যাডমিন/স্টাফ অ্যাকাউন্ট তৈরি এখনো চালু হয়নি — এর জন্য
          সার্ভার-পক্ষের নিরাপদ ব্যবস্থা (server-side provisioning) তৈরি করতে হবে,
          যাতে বাইরের কেউ নিজে অ্যাকাউন্ট বানাতে না পারে। ততদিন নিচের নিরাপদ
          পথগুলো ব্যবহার করুন: সদস্যের অ্যাকাউন্ট তৈরি করে প্রয়োজনে ব্যবহারকারী
          তালিকা থেকে ভূমিকা (role) বদলে দিন।
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <LinkCard to="/users/create-member-account" title="সদস্যের অ্যাকাউন্ট তৈরি করুন"
          hint="আগে সদস্য প্রোফাইল থাকতে হবে; অস্থায়ী পাসওয়ার্ড দেওয়া হয়" />
        <LinkCard to="/users" title="ব্যবহারকারী তালিকা"
          hint="ভূমিকা বদলানো ও অ্যাকাউন্টের অবস্থা দেখুন" />
      </div>
      <DataGate unavailable={users.dataUnavailable} errorMessage={users.errorMessage}>
        <StatGrid>
          <StatCard title="মোট অ্যাকাউন্ট" value={String(users.rows.length)} />
          <StatCard title="সক্রিয় অ্যাকাউন্ট" value={String(users.rows.filter((u) => u.is_active).length)} />
          <StatCard
            title="অ্যাকাউন্ট ছাড়া সদস্য (আনুমানিক)"
            value={membersWithoutAccount === null ? '—' : String(membersWithoutAccount)}
            sub="সদস্য আইডি মিলিয়ে হিসাব করা"
          />
          <StatCard title="মোট সদস্য" value={finance.dataUnavailable ? '—' : String(finance.members.length)} />
        </StatGrid>
        <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm md:p-6">
          <h2 className="font-semibold text-gray-800">ভূমিকা অনুযায়ী অ্যাকাউন্ট</h2>
          {roleCounts.length === 0 ? (
            <p className="mt-2 text-sm text-gray-500">কোনো অ্যাকাউন্ট পাওয়া যায়নি।</p>
          ) : (
            <ul className="mt-2 divide-y divide-gray-100 text-sm">
              {roleCounts.map(([role, count]) => (
                <li key={role} className="flex justify-between py-2">
                  <span className="text-gray-700">{ROLE_LABELS[role] ?? role}</span>
                  <b className="text-gray-800">{count}টি</b>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DataGate>
    </PageShell>
  );
};

export default AddUser;
