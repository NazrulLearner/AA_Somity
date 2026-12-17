// সাহায্য কেন্দ্র — সমিতির তথ্য settings থেকে, সাধারণ কাজের লিংক।
import React, { useEffect, useState } from 'react';
import { PageShell, Loading, LinkCard, DataGate } from '../../../components/BasicPage';
import { fetchSomityGeneral } from '../../../services/basicPagesService';

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

const SupportHome: React.FC = () => {
  const [state, setState] = useState<
    { general: Record<string, unknown>; dataUnavailable: boolean; errorMessage?: string } | null
  >(null);
  useEffect(() => { fetchSomityGeneral().then(setState); }, []);
  if (!state) return <Loading />;

  const g = state.general;
  const name = str(g.somityName);
  const phone = str(g.somityPhone);
  const email = str(g.somityEmail);
  const address = str(g.somityAddress);

  return (
    <PageShell title="সাহায্য কেন্দ্র" subtitle="প্রশ্নের উত্তর ও সাধারণ কাজের লিংক">
      <DataGate unavailable={state.dataUnavailable} errorMessage={state.errorMessage}>
        <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm md:p-6">
          <p className="text-lg font-semibold text-gray-800">{name ?? 'আল-আমিন সমিতি'}</p>
          {(phone || email || address) ? (
            <div className="mt-2 space-y-1 text-sm text-gray-600">
              {phone && <p>ফোন: <a className="font-medium text-emerald-700 hover:underline" href={`tel:${phone}`}>{phone}</a></p>}
              {email && <p>ইমেইল: <a className="font-medium text-emerald-700 hover:underline" href={`mailto:${email}`}>{email}</a></p>}
              {address && <p>ঠিকানা: {address}</p>}
            </div>
          ) : (
            <p className="mt-2 text-sm text-gray-500">
              সমিতির যোগাযোগের তথ্য এখনো সেটিংসে দেওয়া হয়নি। দরকার হলে সমিতির
              সভাপতি/ক্যাশিয়ারের সঙ্গে সরাসরি যোগাযোগ করুন।
            </p>
          )}
        </div>
      </DataGate>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <LinkCard to="/support/faq" title="সাধারণ প্রশ্ন (FAQ)" hint="মাসিক ফি, ঋণ, পাসওয়ার্ড ইত্যাদি" />
        <LinkCard to="/support/about" title="সমিতি সম্পর্কে" hint="ইতিহাস ও মেয়াদ (সাইকেল)" />
        <LinkCard to="/communication/notices" title="নোটিস বোর্ড" hint="সর্বশেষ ঘোষণা দেখুন" />
        <LinkCard to="/contributions/entry" title="মাসিক ফি জমা" hint="ফি এন্ট্রি করুন" />
        <LinkCard to="/contributions/due-list" title="বকেয়া তালিকা" hint="কার কোন মাস বাকি" />
        <LinkCard to="/financing/my-loans" title="আমার ঋণ" hint="নিজের ঋণের অবস্থা" />
      </div>
      <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm md:p-6">
        <h2 className="font-semibold text-gray-800">সাহায্য পেতে যা করবেন</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-gray-600">
          <li>আগে সাধারণ প্রশ্ন (FAQ) পেজে উত্তর খুঁজুন।</li>
          <li>ফি/বকেয়া নিয়ে প্রশ্ন হলে বকেয়া তালিকা ও নিজের লেজার দেখে নিন।</li>
          <li>তবু সমাধান না হলে ক্যাশিয়ার বা সভাপতিকে জানান — সদস্য আইডি ও মাসের নাম বললে দ্রুত যাচাই করা যাবে।</li>
          <li>পাসওয়ার্ড ভুলে গেলে অ্যাডমিনকে জানান; কারো সঙ্গে পাসওয়ার্ড বা OTP শেয়ার করবেন না।</li>
        </ol>
      </div>
    </PageShell>
  );
};

export default SupportHome;
