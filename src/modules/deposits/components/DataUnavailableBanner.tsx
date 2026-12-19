// src/modules/deposits/components/DataUnavailableBanner.tsx
// "Data Unavailable" state — Supabase থেকে real data না পাওয়া গেলে
// এই banner + নিচের sample/mock data স্পষ্টভাবে labeled দেখায়

import React from 'react';
import { TriangleAlert, Info } from 'lucide-react';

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
          'Supabase-এ রিয়েল ডেটা নেই অথবা ফিচার এখনো চালু হয়নি।'}{' '}
        নিচে দেখানো ডেটাগুলো শুধুমাত্র <b>নমুনা (Sample Data)</b> — আসল ডেটা যোগ
        হলে এই বার্নারটি স্বয়ংক্রিয়ভাবে লুকিয়ে যাবে।
      </p>
    </div>
  </div>
);

export const SampleDataTag: React.FC = () => (
  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-100 text-amber-700 border border-amber-200">
    <Info size={10} /> নমুনা
  </span>
);

export default DataUnavailableBanner;
