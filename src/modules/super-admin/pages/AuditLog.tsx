// অডিট লগ — কে কখন কী বদলাল, শুধু পড়ার জন্য (read-only)।
// Data: public.audit_logs (supabase/audit_log.sql run করা লাগবে)।
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollText, Search } from 'lucide-react';
import {
  fetchAuditLogs, type ListData, type AuditLogRow,
} from '../../../services/remainingService';
import FinanceDataBanner from '../../../components/FinanceDataBanner';

const AuditLog: React.FC = () => {
  const [data, setData] = useState<ListData<AuditLogRow> | null>(null);
  const [query, setQuery] = useState('');

  const load = useCallback(() => { fetchAuditLogs().then(setData); }, []);
  useEffect(load, [load]);

  if (!data) return (
    <div className="flex h-96 items-center justify-center">
      <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-emerald-600" />
    </div>
  );

  const q = query.trim().toLowerCase();
  const rows = q
    ? data.rows.filter((r) =>
        [r.actor_email, r.action, r.entity, r.details]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q)))
    : data.rows;

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-800">
          <ScrollText className="h-6 w-6 text-emerald-600" /> অডিট লগ
        </h1>
        <p className="mt-1 text-gray-500">কে কখন কী বদলাল · মোট {data.rows.length}টি রেকর্ড · শুধু দেখা যাবে</p>
      </div>

      {data.dataUnavailable && <FinanceDataBanner errorMessage={data.errorMessage} />}

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
        <input value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="খুঁজুন (ইমেইল, কাজ, টেবিল…)"
          className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-3" />
      </div>

      <div className="overflow-x-auto rounded-xl border border-gray-100 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-gray-50 text-gray-500">
            <tr>
              <th className="px-4 py-3">সময়</th><th className="px-4 py-3">কে</th>
              <th className="px-4 py-3">কাজ</th><th className="px-4 py-3">কোথায়</th>
              <th className="px-4 py-3">বিস্তারিত</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-gray-50">
                <td className="whitespace-nowrap px-4 py-3">{r.created_at?.replace('T', ' ').slice(0, 19)}</td>
                <td className="px-4 py-3">{r.actor_email ?? '—'}</td>
                <td className="px-4 py-3 font-medium text-gray-800">{r.action}</td>
                <td className="px-4 py-3">{r.entity ?? '—'}{r.entity_id ? ` · ${r.entity_id}` : ''}</td>
                <td className="px-4 py-3 text-gray-600">{r.details ?? '—'}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-6 text-center text-gray-400">কোনো অডিট রেকর্ড নেই</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default AuditLog;
