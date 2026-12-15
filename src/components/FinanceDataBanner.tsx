import React from 'react';
import { AlertTriangle } from 'lucide-react';

/** Supabase থেকে ডেটা না পেলে (SQL run বাকি/RLS) সৎ banner — ভুয়া ডেটা দেখানো হয় না। */
const FinanceDataBanner: React.FC<{ errorMessage?: string }> = ({ errorMessage }) => (
  <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4">
    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
    <div className="text-sm text-amber-800">
      <p className="font-semibold">ডেটা পাওয়া যাচ্ছে না</p>
      <p>Supabase-এ schema SQL run ও login/RLS ঠিক হলে এখানে আসল হিসাব দেখাবে।{errorMessage ? ` (${errorMessage})` : ''}</p>
    </div>
  </div>
);
export default FinanceDataBanner;
