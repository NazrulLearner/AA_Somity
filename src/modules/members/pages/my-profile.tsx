import React, { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../../app/providers/AuthProvider';

const MyProfile: React.FC = () => {
  const { userData, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (loading) return;
    if (!userData) {
      navigate('/login');
    } else if (userData.memberId) {
      // userData.memberId is the members.id UUID; profile service accepts it.
      navigate(`/members/profile/${userData.memberId}`, { replace: true });
    }
    // No linked member row: stay and explain instead of bouncing to the
    // members list (which looked like "My Profile is broken", e.g. a
    // super_admin account not linked to any member record yet).
  }, [userData, loading, navigate]);

  if (loading || !userData || userData.memberId) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-500 mx-auto mb-4"></div>
          <p className="text-gray-600">Redirecting to your profile...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="max-w-md w-full bg-white rounded-xl border border-slate-200 p-6 text-center space-y-3">
        <h1 className="text-lg font-bold text-slate-900">আপনার অ্যাকাউন্টের সঙ্গে সদস্য প্রোফাইল যুক্ত নেই</h1>
        <p className="text-sm text-slate-500 leading-relaxed">
          এই login অ্যাকাউন্টটি এখনো কোনো সদস্য রেকর্ডের সঙ্গে link করা হয়নি,
          তাই My Profile খোলার মতো প্রোফাইল নেই। Admin হিসেবে সদস্য তালিকা থেকে
          যেকোনো সদস্যের প্রোফাইল দেখতে পারবেন, অথবা নিজের সদস্য রেকর্ডের সঙ্গে
          এই অ্যাকাউন্ট link করতে হবে।
        </p>
        <Link
          to="/members"
          className="inline-block px-5 py-2.5 rounded-lg bg-[hsl(160,84%,19%)] text-white text-sm font-semibold"
        >
          সদস্য তালিকায় যান
        </Link>
      </div>
    </div>
  );
};

export default MyProfile;
