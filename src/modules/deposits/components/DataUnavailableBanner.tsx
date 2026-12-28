// src/modules/deposits/components/DataUnavailableBanner.tsx
// শুধু আসল error হলে (Supabase থেকে জমার ডেটা আনা যায়নি) এই banner দেখায়।
// Table খালি থাকলে banner দেখায় না — তখন honest empty state দেখায়।
// কোনো sample/mock data কখনো দেখানো হয় না।

import React from 'react';
import { TriangleAlert } from 'lucide-react';

interface Props {
  message?: string;
}

const DataUnavailableBanner: React.FC<Props> = ({ message }) => (
  <div className="mb-5 flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl p-4">
    <div className="flex-shrink-0 w-9 h-9 bg-amber-100 rounded-lg flex items-center justify-center">
      <TriangleAlert className="w-5 h-5 text-amber-600" />
    </div>
    <div>
      <h3 className="text-sm font-semibold text-amber-800">
        ডেটা পাওয়া যাচ্ছে না (Data Unavailable)
      </h3>
      <p className="text-xs text-amber-700 mt-1">
        {message ||
          'Supabase থেকে জমার ডেটা আনা যায়নি। schema SQL run ও login/RLS ঠিক হলে এখানে আসল হিসাব দেখাবে।'}
      </p>
    </div>
  </div>
);

export default DataUnavailableBanner;
