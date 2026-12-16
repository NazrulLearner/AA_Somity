// src/modules/contributions/pages/Renewal.tsx
// Cycle নবায়ন (renewal settlement) — ৫ বছর পর হিসাব মিলিয়ে নতুন cycle শুরু।
// নিয়ম: পুরোনো data delete হবে না; নবায়নের আগে Excel (CSV) backup নেওয়া বাধ্যতামূলক ধাপ।
// Retained (রেখে দেওয়া) টাকা flexible — সভায় ঠিক হয় (এবার ৳৫০,০০০), fixed নয়।
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Download, Loader2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../../app/providers/AuthProvider';
import {
  CYCLE_SQL_BANNER_BN,
  finalizeRenewal,
  getActiveCycle,
  getAllMembersCycleWealth,
  type CycleWealth,
  type FeeCycle,
} from '../services/feeCycleService';

interface MemberWealthRow {
  member: { id: string; member_number: string; name: string };
  wealth: CycleWealth;
}

const fmtBDT = (n: number) => `৳${Math.round(n || 0).toLocaleString('en-US')}`;
const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** getAllMembersCycleWealth flat CycleWealth[] দেয় (member তথ্য wealth-এর ভেতরেই);
 *  {member, wealth} shape এলেও চলবে এমনভাবে পড়া। */
const normalizeRows = (raw: unknown): MemberWealthRow[] => {
  if (!Array.isArray(raw)) return [];
  return raw.map((item: any) => {
    const wealth = (item?.wealth ?? item ?? {}) as CycleWealth & Record<string, any>;
    const member = item?.member ?? {};
    return {
      member: {
        id: String(member.id ?? wealth.memberId ?? ''),
        member_number: String(member.member_number ?? member.memberNumber ?? wealth.memberNumber ?? ''),
        name: String(member.name ?? wealth.memberName ?? ''),
      },
      wealth,
    };
  }).filter((r) => r.member.id);
};

const csvCell = (v: string | number) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const Renewal: React.FC = () => {
  const { user, userData, loading: authLoading } = useAuth();
  const role = userData?.role ?? user?.role ?? '';
  const canFinalize = role === 'super_admin' || role === 'admin';

  const [cycle, setCycle] = useState<FeeCycle | null>(null);
  const [missingTable, setMissingTable] = useState(false);
  const [rows, setRows] = useState<MemberWealthRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [retained, setRetained] = useState('50000');
  const [approved, setApproved] = useState(false);
  const [backupDone, setBackupDone] = useState(false);
  const [typedConfirm, setTypedConfirm] = useState('');
  const [finalizing, setFinalizing] = useState(false);
  const [resultMsg, setResultMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await getActiveCycle();
      setCycle(res.cycle ?? null);
      setMissingTable(Boolean(res.missingTable));
      const opening = num(res.cycle?.openingAmount ?? (res.cycle as any)?.opening_amount);
      if (opening > 0) setRetained(String(opening));
      if (res.missingTable) {
        setRows([]);
        return;
      }
      setRows(normalizeRows(await getAllMembersCycleWealth()));
    } catch (err: any) {
      console.error('Renewal load failed:', err);
      setLoadError(err?.message ?? 'তথ্য লোড করতে ব্যর্থ হয়েছে।');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const retainedAmount = Math.max(0, num(retained));

  const preview = useMemo(
    () =>
      rows.map((r) => {
        const opening = num(r.wealth.openingBalance);
        const savings = num(r.wealth.cycleSavings);
        const profit = num(r.wealth.cycleProfit);
        const wealth = num(r.wealth.totalWealth) || opening + savings + profit;
        return {
          ...r,
          opening,
          savings,
          profit,
          total: wealth,
          refund: Math.max(wealth - retainedAmount, 0),
          collect: Math.max(retainedAmount - wealth, 0),
        };
      }),
    [rows, retainedAmount],
  );

  const totals = useMemo(
    () =>
      preview.reduce(
        (acc, r) => ({
          opening: acc.opening + r.opening,
          savings: acc.savings + r.savings,
          profit: acc.profit + r.profit,
          wealth: acc.wealth + r.total,
          refund: acc.refund + r.refund,
          collect: acc.collect + r.collect,
        }),
        { opening: 0, savings: 0, profit: 0, wealth: 0, refund: 0, collect: 0 },
      ),
    [preview],
  );

  const downloadCsv = () => {
    const header = [
      'সদস্য নং (Member No)', 'নাম (Name)', 'আগের জমা (Opening)',
      'এই cycle-এর সঞ্চয় (Cycle Savings)', 'লাভ (Profit)', 'মোট সম্পদ (Total Wealth)',
      'রেখে দেওয়া হবে (Retained)', 'ফেরত পাবেন (Refund)', 'আরও দিতে হবে (Collect)',
    ];
    const lines = [header.map(csvCell).join(',')];
    for (const r of preview) {
      lines.push(
        [
          r.member.member_number, r.member.name, r.opening, r.savings, r.profit,
          r.total, retainedAmount, r.refund, r.collect,
        ].map(csvCell).join(','),
      );
    }
    lines.push(
      ['মোট (Total)', `${preview.length} জন`, totals.opening, totals.savings, totals.profit,
       totals.wealth, retainedAmount * preview.length, totals.refund, totals.collect]
        .map(csvCell).join(','),
    );
    // BOM দিলে Excel-এ Bangla ঠিকমতো খোলে
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `renewal-settlement-backup-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setBackupDone(true);
    toast.success('✅ Excel backup (CSV) download হয়েছে। ফাইলটি নিরাপদ জায়গায় রাখুন।');
  };

  const handleFinalize = async () => {
    setResultMsg('');
    setErrorMsg('');
    if (missingTable) {
      setErrorMsg(CYCLE_SQL_BANNER_BN);
      return;
    }
    if (!canFinalize) {
      setErrorMsg('নবায়ন finalize করার অনুমতি শুধু super admin ও admin-এর আছে।');
      return;
    }
    if (!approved) {
      setErrorMsg('আগে “সভায় অনুমোদিত” checkbox-এ টিক দিন।');
      return;
    }
    if (!backupDone) {
      setErrorMsg('আগে Excel backup (CSV) download করুন।');
      return;
    }
    if (typedConfirm.trim() !== 'নবায়ন') {
      setErrorMsg('নিশ্চিত করতে বাক্সে ঠিক “নবায়ন” লিখুন।');
      return;
    }
    if (!user?.id) {
      setErrorMsg('লগইন তথ্য পাওয়া যাচ্ছে না, আবার লগইন করুন।');
      return;
    }
    const ok = window.confirm(
      `সত্যিই নবায়ন finalize করবেন?\n\n` +
      `• প্রতি সদস্যের রেখে দেওয়া হবে: ${fmtBDT(retainedAmount)}\n` +
      `• মোট ফেরত: ${fmtBDT(totals.refund)} · মোট আদায়: ${fmtBDT(totals.collect)}\n` +
      `• পুরোনো data delete হবে না।\n\n` +
      `এটা একবারই করা যাবে — একই cycle দুইবার settle হবে না।`,
    );
    if (!ok) return;

    setFinalizing(true);
    try {
      const result: any = await finalizeRenewal({
        retainedAmount,
        approvedBy: user.id,
      });
      const detail =
        typeof result === 'string'
          ? result
          : result?.message ?? result?.summary ??
            (result
              ? `নতুন cycle ${result.newCycle?.cycleNumber ?? ''} শুরু হয়েছে · ${result.memberCount ?? preview.length} জন সদস্য · মোট ফেরত ${fmtBDT(num(result.totalRefund))} · মোট আদায় ${fmtBDT(num(result.totalCollection))}।`
              : '');
      setResultMsg(
        `✅ নবায়ন সম্পন্ন হয়েছে। প্রতি সদস্যের ${fmtBDT(retainedAmount)} নতুন cycle-এর opening balance হিসেবে রাখা হয়েছে।` +
          (detail ? `\n${detail}` : ''),
      );
      toast.success('✅ নবায়ন সম্পন্ন হয়েছে।');
      setApproved(false);
      setTypedConfirm('');
      await load();
    } catch (err: any) {
      console.error('finalizeRenewal failed:', err);
      const msg = String(err?.message ?? err ?? '');
      if (/already|settled|finali[sz]ed|আগেই করা|দুইবার|pending|অর্ধেক/i.test(msg)) {
        setErrorMsg(`⚠️ ${msg}`);
      } else {
        setErrorMsg(`নবায়ন ব্যর্থ হয়েছে: ${msg || 'অজানা সমস্যা, আবার চেষ্টা করুন।'}`);
      }
      toast.error('নবায়ন ব্যর্থ হয়েছে — নিচের বার্তাটি দেখুন।');
    } finally {
      setFinalizing(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-10 w-10 animate-spin text-emerald-600" />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 p-4 pb-10 sm:p-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900">
          <RefreshCw className="h-6 w-6 text-emerald-600" /> Renewal / নবায়ন
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          ৫ বছরের cycle শেষে হিসাব মিলিয়ে নতুন cycle শুরু করুন। প্রতি সদস্যের কত টাকা রেখে
          দেওয়া হবে (retained) সেটা সভায় ঠিক হয় — এবার যেমন ৳৫০,০০০, পরের বার অন্য অঙ্ক হতে পারে।
        </p>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
        <p>
          <span className="font-semibold">পুরোনো data delete হবে না।</span> নবায়নের আগে অবশ্যই
          নিচের বোতামে Excel backup (CSV) download করে নিরাপদ জায়গায় রাখুন।
        </p>
      </div>

      {missingTable && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">{CYCLE_SQL_BANNER_BN}</p>
            <p className="mt-1">
              Supabase SQL Editor-এ <span className="font-mono font-semibold">supabase/fee-cycles.sql</span>{' '}
              ফাইলটি একবার run করুন। তার আগে নবায়ন বন্ধ থাকবে — কোনো ভুয়া data দেখানো হচ্ছে না।
            </p>
          </div>
        </div>
      )}

      {loadError && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          তথ্য লোড ব্যর্থ: {loadError}{' '}
          <button type="button" onClick={() => void load()} className="font-semibold underline">
            আবার চেষ্টা করুন
          </button>
        </div>
      )}

      {/* Retained amount + backup */}
      <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="w-full sm:max-w-xs">
            <label htmlFor="retained" className="mb-1 block text-sm font-medium text-gray-700">
              প্রতি সদস্যের রেখে দেওয়া টাকা (retained, ৳)
            </label>
            <input
              id="retained"
              type="number"
              inputMode="numeric"
              min={0}
              value={retained}
              onChange={(e) => setRetained(e.target.value)}
              disabled={missingTable}
              className="w-full rounded-xl border border-gray-300 px-3 py-3 text-base focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 disabled:bg-gray-100"
            />
            <p className="mt-1 text-xs text-gray-400">
              সভায় ঠিক করা অঙ্ক বসান — অঙ্ক বদলালে নিচের হিসাব সাথে সাথে বদলে যাবে।
            </p>
          </div>
          <button
            type="button"
            onClick={downloadCsv}
            disabled={missingTable || preview.length === 0}
            className="flex shrink-0 items-center justify-center gap-2 rounded-xl border border-emerald-600 px-5 py-3 font-semibold text-emerald-700 transition hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-5 w-5" /> Excel backup (CSV) download
          </button>
        </div>
        {cycle == null && !missingTable && (
          <p className="text-sm text-gray-500">চলমান cycle পাওয়া যায়নি।</p>
        )}
      </section>

      {/* Settlement preview */}
      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <h2 className="border-b border-gray-100 p-4 font-semibold text-gray-900">
          হিসাবের preview ({preview.length} জন সদস্য)
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-gray-50 text-gray-600">
              <tr>
                <th className="p-3">সদস্য</th>
                <th className="p-3 text-right">আগের জমা</th>
                <th className="p-3 text-right">এই cycle-এর সঞ্চয়</th>
                <th className="p-3 text-right">লাভ</th>
                <th className="p-3 text-right">মোট সম্পদ</th>
                <th className="p-3 text-right">ফেরত পাবেন</th>
                <th className="p-3 text-right">আরও দিতে হবে</th>
              </tr>
            </thead>
            <tbody>
              {preview.map((r) => (
                <tr key={r.member.id} className="border-t border-gray-100">
                  <td className="p-3">
                    <span className="font-medium text-gray-900">{r.member.name}</span>
                    <br />
                    <span className="text-xs text-gray-500">নং {r.member.member_number}</span>
                    {r.wealth.openingMissing && (
                      <span className="ml-1 text-xs font-medium text-amber-600">(opening সেট হয়নি)</span>
                    )}
                  </td>
                  <td className="p-3 text-right">{fmtBDT(r.opening)}</td>
                  <td className="p-3 text-right">{fmtBDT(r.savings)}</td>
                  <td className="p-3 text-right">{fmtBDT(r.profit)}</td>
                  <td className="p-3 text-right font-semibold">{fmtBDT(r.total)}</td>
                  <td className="p-3 text-right font-semibold text-emerald-700">
                    {r.refund > 0 ? fmtBDT(r.refund) : '—'}
                  </td>
                  <td className="p-3 text-right font-semibold text-red-600">
                    {r.collect > 0 ? fmtBDT(r.collect) : '—'}
                  </td>
                </tr>
              ))}
              {preview.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-gray-500">
                    {missingTable ? 'SQL run করার পর হিসাব এখানে দেখা যাবে।' : 'কোনো সদস্যের তথ্য পাওয়া যায়নি।'}
                  </td>
                </tr>
              )}
            </tbody>
            {preview.length > 0 && (
              <tfoot className="border-t-2 border-gray-200 bg-gray-50 font-semibold text-gray-900">
                <tr>
                  <td className="p-3">মোট</td>
                  <td className="p-3 text-right">{fmtBDT(totals.opening)}</td>
                  <td className="p-3 text-right">{fmtBDT(totals.savings)}</td>
                  <td className="p-3 text-right">{fmtBDT(totals.profit)}</td>
                  <td className="p-3 text-right">{fmtBDT(totals.wealth)}</td>
                  <td className="p-3 text-right text-emerald-700">{fmtBDT(totals.refund)}</td>
                  <td className="p-3 text-right text-red-600">{fmtBDT(totals.collect)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <p className="border-t border-gray-100 p-3 text-xs text-gray-400 sm:hidden">
          ← টেবিলটি ডানে-বামে সরিয়ে (scroll) পুরো হিসাব দেখুন →
        </p>
      </section>

      {/* Finalize */}
      <section className="space-y-4 rounded-2xl border border-red-200 bg-white p-4 shadow-sm">
        <h2 className="font-semibold text-gray-900">নবায়ন finalize করুন</h2>

        {!canFinalize && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            নবায়ন finalize করার অনুমতি শুধু super admin ও admin-এর আছে। আপনি হিসাব preview ও
            backup download করতে পারবেন।
          </p>
        )}

        <label className="flex cursor-pointer items-start gap-3 text-sm text-gray-800">
          <input
            type="checkbox"
            checked={approved}
            onChange={(e) => setApproved(e.target.checked)}
            disabled={!canFinalize || missingTable}
            className="mt-0.5 h-5 w-5 shrink-0 accent-emerald-600"
          />
          <span>সভায় অনুমোদিত — এই নবায়ন ও retained অঙ্ক ({fmtBDT(retainedAmount)}) সভায় পাস হয়েছে।</span>
        </label>

        <label className="flex cursor-pointer items-start gap-3 text-sm text-gray-800">
          <input
            type="checkbox"
            checked={backupDone}
            onChange={(e) => setBackupDone(e.target.checked)}
            disabled={!canFinalize || missingTable}
            className="mt-0.5 h-5 w-5 shrink-0 accent-emerald-600"
          />
          <span>Excel backup (CSV) download করে নিরাপদ জায়গায় রেখেছি।</span>
        </label>

        <div>
          <label htmlFor="typed-confirm" className="mb-1 block text-sm font-medium text-gray-700">
            নিশ্চিত করতে লিখুন: <span className="font-bold">নবায়ন</span>
          </label>
          <input
            id="typed-confirm"
            type="text"
            value={typedConfirm}
            onChange={(e) => setTypedConfirm(e.target.value)}
            disabled={!canFinalize || missingTable}
            placeholder="নবায়ন"
            className="w-full rounded-xl border border-gray-300 px-3 py-3 text-base focus:border-red-400 focus:outline-none focus:ring-2 focus:ring-red-100 disabled:bg-gray-100 sm:max-w-xs"
          />
        </div>

        {resultMsg && (
          <p className="whitespace-pre-line rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            {resultMsg}
          </p>
        )}
        {errorMsg && (
          <p className="whitespace-pre-line rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {errorMsg}
          </p>
        )}

        <button
          type="button"
          onClick={() => void handleFinalize()}
          disabled={finalizing || !canFinalize || missingTable || preview.length === 0}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-6 py-3.5 text-base font-semibold text-white shadow-sm transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          {finalizing ? <Loader2 className="h-5 w-5 animate-spin" /> : <RefreshCw className="h-5 w-5" />}
          {finalizing ? 'নবায়ন হচ্ছে…' : missingTable ? 'আগে SQL run করুন' : 'নবায়ন finalize করুন'}
        </button>
        <p className="text-xs text-gray-400">
          পুরোনো data delete হবে না — পুরোনো cycle-এর সব রেকর্ড থেকে যাবে, নতুন cycle নতুন করে শুরু হবে।
        </p>
      </section>
    </div>
  );
};

export default Renewal;
