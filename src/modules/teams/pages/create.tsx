// দল তৈরি — schema-তে teams table নেই, তাই ভুয়া save form রাখা হয়নি।
// সৎ বিকল্প: দায়িত্ব (role) দেওয়ার আসল পথ দেখানো + বর্তমান role সংখ্যা।
import React, { useEffect, useState } from 'react';
import { PageShell, Loading, StatCard, StatGrid, LinkCard, DataGate } from '../../../components/BasicPage';
import { fetchAppUsers, type AppUserRow } from '../../../services/basicPagesService';
import type { ListData } from '../../../services/remainingService';
import { ROLE_BN } from './index';

const ROLE_ORDER = ['super_admin', 'admin', 'president', 'manager', 'accountant', 'cashier', 'collector', 'member'];

const CreateTeam: React.FC = () => {
  const [data, setData] = useState<ListData<AppUserRow> | null>(null);
  useEffect(() => { fetchAppUsers().then(setData); }, []);

  return (
    <PageShell title="দল তৈরি" subtitle="এই সুবিধা এখনো চালু হয়নি">
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-4 text-sm text-amber-800">
        <p className="font-semibold">আলাদা দল (team) তৈরির ব্যবস্থা এখনো নেই</p>
        <p className="mt-1">
          ডাটাবেসে teams table তৈরি না হওয়া পর্যন্ত নতুন দল বানিয়ে সংরক্ষণ করা যাবে না — তাই এখানে কোনো ফর্ম রাখা হয়নি, যাতে ভুল করে মনে না হয় দল তৈরি হয়ে গেছে।
          বর্তমানে সিস্টেমে <strong>দায়িত্ব (role)</strong>-ই দলের কাজ করে: ক্যাশিয়ার, কালেক্টর, হিসাবরক্ষক ইত্যাদি।
        </p>
      </div>

      <h2 className="mt-6 font-semibold text-gray-800">এখন যা করা যায়</h2>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-gray-600">
        <li>সদস্যের লগইন অ্যাকাউন্ট না থাকলে আগে অ্যাকাউন্ট তৈরি করুন — তৈরির সময়ই দায়িত্ব বেছে দেওয়া যায়।</li>
        <li>আগে থেকে অ্যাকাউন্ট থাকলে ব্যবহারকারী তালিকা থেকে তার দায়িত্ব বদলে দিন।</li>
        <li>দায়িত্ব অনুযায়ী কে কোন দলে আছেন, তা কমিটি ও দল পেজে দেখা যাবে।</li>
      </ol>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <LinkCard to="/users/create-member-account" title="সদস্যের অ্যাকাউন্ট তৈরি" hint="দায়িত্বসহ নতুন লগইন অ্যাকাউন্ট" />
        <LinkCard to="/users" title="ব্যবহারকারী ব্যবস্থাপনা" hint="দায়িত্ব বদলানো" />
        <LinkCard to="/teams" title="কমিটি ও দল" hint="দায়িত্ব অনুযায়ী তালিকা" />
      </div>

      <h2 className="mt-6 font-semibold text-gray-800">বর্তমান দায়িত্বের সংখ্যা</h2>
      {!data ? <Loading /> : (
        <DataGate unavailable={data.dataUnavailable} errorMessage={data.errorMessage}>
          <div className="mt-3">
            <StatGrid>
              {ROLE_ORDER.filter((r) => data.rows.some((u) => u.role === r)).map((r) => (
                <StatCard key={r} title={ROLE_BN[r]} value={`${data.rows.filter((u) => u.role === r).length} জন`} />
              ))}
              {data.rows.length === 0 && <StatCard title="ব্যবহারকারী" value="০ জন" sub="এখনো কোনো অ্যাকাউন্ট নেই" />}
            </StatGrid>
          </div>
        </DataGate>
      )}
    </PageShell>
  );
};

export default CreateTeam;
