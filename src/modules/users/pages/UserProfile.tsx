// ব্যবহারকারীর প্রোফাইল (শুধু পড়া) — users + যুক্ত member।
// ভূমিকা (role) বদলানো ব্যবহারকারী তালিকা থেকেই হয়, এখানে নয়।
import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { PageShell, Loading, DataGate, EmptyState } from '../../../components/BasicPage';
import { fetchAppUser, fmtDate, type AppUserRow } from '../../../services/basicPagesService';

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'সুপার অ্যাডমিন', admin: 'অ্যাডমিন', cashier: 'ক্যাশিয়ার',
  collector: 'কালেক্টর', member: 'সদস্য',
};

const Field: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <div>
    <dt className="text-xs text-gray-500">{label}</dt>
    <dd className="mt-0.5 text-sm font-medium text-gray-800">{value}</dd>
  </div>
);

const UserProfile: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [state, setState] = useState<
    { row: AppUserRow | null; dataUnavailable: boolean; errorMessage?: string } | null
  >(null);
  useEffect(() => { if (id) fetchAppUser(id).then(setState); }, [id]);

  if (!state) return <Loading />;
  if (state.dataUnavailable) {
    return (
      <PageShell title="ব্যবহারকারীর প্রোফাইল">
        <DataGate unavailable errorMessage={state.errorMessage}><span /></DataGate>
      </PageShell>
    );
  }
  const u = state.row;
  if (!u) {
    return (
      <PageShell title="ব্যবহারকারীর প্রোফাইল">
        <EmptyState message="এই ব্যবহারকারীকে পাওয়া যায়নি।" />
        <Link to="/users" className="text-sm font-medium text-emerald-700 hover:underline">← ব্যবহারকারী তালিকায় ফিরুন</Link>
      </PageShell>
    );
  }

  return (
    <PageShell
      title={u.member_name ?? u.email}
      subtitle={ROLE_LABELS[u.role] ?? u.role}
      actions={
        <Link to="/users" className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
          ব্যবহারকারী তালিকা
        </Link>
      }
    >
      <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm md:p-6">
        <h2 className="font-semibold text-gray-800">লগইন অ্যাকাউন্ট</h2>
        <dl className="mt-3 grid grid-cols-2 gap-4 md:grid-cols-3">
          <Field label="ইমেইল" value={u.email} />
          <Field label="ভূমিকা (role)" value={ROLE_LABELS[u.role] ?? u.role} />
          <Field label="অবস্থা" value={u.is_active ? 'সক্রিয়' : 'বন্ধ'} />
          <Field label="অ্যাকাউন্ট তৈরি" value={fmtDate(u.created_at)} />
          <Field label="সর্বশেষ লগইন" value={u.last_login_at ? fmtDate(u.last_login_at) : 'এখনো লগইন করেননি'} />
        </dl>
        <p className="mt-3 text-xs text-gray-500">ভূমিকা বদলাতে হলে ব্যবহারকারী তালিকা থেকে করুন।</p>
      </div>
      <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm md:p-6">
        <h2 className="font-semibold text-gray-800">যুক্ত সদস্য</h2>
        {u.member_number || u.member_name ? (
          <>
            <dl className="mt-3 grid grid-cols-2 gap-4 md:grid-cols-3">
              <Field label="সদস্য আইডি" value={u.member_number ?? '—'} />
              <Field label="নাম" value={u.member_name ?? '—'} />
              <Field label="ফোন" value={u.member_phone ?? '—'} />
              <Field label="সদস্য অবস্থা" value={u.member_status ?? '—'} />
              <Field label="যোগদানের তারিখ" value={fmtDate(u.member_join_date)} />
            </dl>
            {u.member_number && (
              <Link to={`/members/profile/${u.member_number}`}
                className="mt-4 inline-block rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700">
                সদস্য প্রোফাইল দেখুন
              </Link>
            )}
          </>
        ) : (
          <p className="mt-2 text-sm text-gray-500">
            এই অ্যাকাউন্টের সঙ্গে কোনো সদস্য প্রোফাইল যুক্ত নেই।
          </p>
        )}
      </div>
    </PageShell>
  );
};

export default UserProfile;
