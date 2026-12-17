// সমিতি সম্পর্কে — settings-এর তথ্য থাকলে তা, সঙ্গে জানা ইতিহাস।
import React, { useEffect, useState } from 'react';
import { PageShell, Loading, LinkCard, StatCard, StatGrid } from '../../../components/BasicPage';
import { fetchSomityGeneral } from '../../../services/basicPagesService';

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

const About: React.FC = () => {
  const [general, setGeneral] = useState<Record<string, unknown> | null>(null);
  useEffect(() => { fetchSomityGeneral().then((r) => setGeneral(r.general)); }, []);
  if (!general) return <Loading />;

  const name = str(general.somityName);
  const slogan = str(general.slogan);
  const phone = str(general.somityPhone);
  const email = str(general.somityEmail);
  const address = str(general.somityAddress);
  const established = general.establishedYear;

  return (
    <PageShell title="সমিতি সম্পর্কে" subtitle={name ?? 'আল-আমিন সমিতি'}>
      <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm md:p-6">
        <p className="text-lg font-semibold text-gray-800">{name ?? 'আল-আমিন সমিতি'}</p>
        {slogan && <p className="mt-1 text-sm text-gray-500">{slogan}</p>}
        {(phone || email || address || established) && (
          <div className="mt-3 space-y-1 text-sm text-gray-600">
            {established ? <p>প্রতিষ্ঠা: {String(established)}</p> : null}
            {phone && <p>ফোন: {phone}</p>}
            {email && <p>ইমেইল: {email}</p>}
            {address && <p>ঠিকানা: {address}</p>}
          </div>
        )}
        <p className="mt-4 text-sm leading-relaxed text-gray-600">
          এই অ্যাপটি সমিতির সদস্য, মাসিক ফি, ঋণ, বিনিয়োগ ও হিসাব রাখার জন্য।
          সদস্যরা বিভিন্ন দেশে থাকলেও সবাই একই হিসাব দেখতে পারেন।
        </p>
      </div>
      <StatGrid>
        <StatCard title="শুরু" value="জুলাই ২০২১" />
        <StatCard title="মেয়াদ (সাইকেল)" value="৫ বছর" sub="প্রতি ৫ বছরে নবায়ন" />
        <StatCard title="সর্বশেষ নবায়ন" value="জুন ২০২৬" sub="ওপেনিং ৫০,০০০ টাকা/সদস্য" />
        <StatCard title="সদস্য" value="২০ জন" sub="মাসিক ফি ১,৫০০ টাকা" />
      </StatGrid>
      <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm md:p-6">
        <h2 className="font-semibold text-gray-800">সংক্ষেপে ইতিহাস</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-gray-600">
          <li>সমিতি শুরু জুলাই ২০২১-এ, প্রতি মেয়াদ ৫ বছর।</li>
          <li>জুন ২০২৬-এ দ্বিতীয় মেয়াদের জন্য নবায়ন হয়েছে।</li>
          <li>নবায়নে প্রতি সদস্যের ৫০,০০০ টাকা ওপেনিং ব্যালেন্স হিসেবে রাখা হয়েছে (পরিমাণ প্রতি নবায়নে সমিতি ঠিক করে)।</li>
          <li>নতুন মেয়াদের মাসিক ফি জুলাই ২০২৬ থেকে আবার শুরু হয়েছে।</li>
        </ul>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <LinkCard to="/support/faq" title="সাধারণ প্রশ্ন (FAQ)" hint="নিয়মকানুনের উত্তর" />
        <LinkCard to="/support" title="সাহায্য কেন্দ্র" hint="যোগাযোগ ও সাধারণ কাজ" />
      </div>
    </PageShell>
  );
};

export default About;
