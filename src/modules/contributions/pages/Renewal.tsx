// src/modules/contributions/pages/Renewal.tsx
// Cycle নবায়ন (renewal settlement) — ৫ বছর পর হিসাব মিলিয়ে নতুন cycle শুরু।
// নিয়ম: পুরোনো data delete হবে না; নবায়নের আগে Excel backup নেওয়া বাধ্যতামূলক ধাপ।
// Retained (রেখে দেওয়া) টাকা flexible — সভায় ঠিক হয়, fixed নয়।
// Access: শুধু admin + super_admin (route guard + menu, Nazrul 2026-12-31)।
//
// ⚠️ FINALIZE DISABLED (2026-12-31 safety audit): finalizeRenewal() এখন
// আলাদা আলাদা client write দিয়ে ৬ ধাপে চলে — একটা atomic RPC নয়, মাঝপথে
// ব্যর্থ হলে অর্ধেক অবস্থা (pending settlement) থেকে যেতে পারে। Cycle শেষ
// (জুন ২০৩১) হতে অনেক বাকি, তাই atomic RPC তৈরি না হওয়া পর্যন্ত finalize
// button বন্ধ রাখা হয়েছে। Preview + Excel backup পুরোপুরি কাজ করে।
// Service-এও cycle-end guard আছে (feeCycleService.finalizeRenewal)।
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Download, Loader2, Lock, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useSomitySettings } from '../../../app/context/SomitySettingsProvider';
import { buildXlsx, downloadXlsx, type XlsxColumn } from '../../../shared/export/xlsxWriter';
import {
  CYCLE_SQL_BANNER_BN,
  getActiveCycle,
  getAllMembersCycleWealth,
  type CycleWealth,
  type FeeCycle,
} from '../services/feeCycleService';

const FINALIZE_ENABLED = false;

interface MemberWealthRow {
  member: { id: string; member_number: string; name: string };
  wealth: CycleWealth;
}

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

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

const subCls = 'mt-0.5 block whitespace-nowrap text-xs text-somity-muted';
const thCls = 'whitespace-nowrap p-3 text-left font-semibold';
const tdCls = 'whitespace-nowrap p-3 text-left align-top';

const Renewal: React.FC = () => {
  const { user, userData, loading: authLoading } = useAuth();
  const { formatAmount: fmtBDT, formatDate: dateLabel, getDecimalPlaces, getDateFormat } = useSomitySettings();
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

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await getActiveCycle();
      setCycle(res.cycle ?? null);
      setMissingTable(Boolean(res.missingTable));
      const opening = num(res.cycle?.openingAmount);
      if (opening > 0) setRetained(String(opening));
      if (res.missingTable) {
        setRows([]);
        return;
      }
      setRows(normalizeRows(await getAllMembersCycleWealth()));
    } catch (err) {
      console.error('Renewal load failed:', err);
      setLoadError(err instanceof Error ? err.message : 'তথ্য লোড করতে ব্যর্থ হয়েছে।');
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
        const total = num(r.wealth.totalWealth) || opening + savings + profit;
        return {
          ...r, opening, savings, profit, total,
          refund: Math.max(total - retainedAmount, 0),
          collect: Math.max(retainedAmount - total, 0),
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

  const downloadBackup = () => {
    type Row = (typeof preview)[number];
    const columns: XlsxColumn<Row>[] = [
      { header: 'সদস্য নং', width: 14, value: (r) => r.member.member_number },
      { header: 'নাম', width: 26, value: (r) => r.member.name },
      { header: 'আগের জমা', width: 16, kind: 'money', value: (r) => r.opening },
      { header: 'এই cycle-এর সঞ্চয়', width: 18, kind: 'money', value: (r) => r.savings },
      { header: 'লাভ', width: 16, kind: 'money', value: (r) => r.profit },
      { header: 'মোট সম্পদ', width: 16, kind: 'money', value: (r) => r.total },
      { header: 'রেখে দেওয়া হবে', width: 16, kind: 'money', value: () => retainedAmount },
      { header: 'ফেরত পাবেন', width: 16, kind: 'money', value: (r) => r.refund },
      { header: 'আরও দিতে হবে', width: 16, kind: 'money', value: (r) => r.collect },
    ];
    downloadXlsx(
      `renewal-settlement-backup-${new Date().toISOString().slice(0, 10)}.xlsx`,
      buildXlsx('Renewal Settlement', columns, preview, {
        decimalPlaces: getDecimalPlaces(),
        dateFormat: getDateFormat(),
      }),
    );
    setBackupDone(true);
    toast.success('Excel backup download হয়েছে। ফাইলটি নিরাপদ জায়গায় রাখুন।');
  };

  if (authLoading || loading) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-3 bg-somity-bg">
        <Loader2 className="h-10 w-10 animate-spin text-somity-primary" />
        <p className="text-sm text-somity-muted">নবায়নের হিসাব লোড হচ্ছে…</p>
      </div>
    );
  }

  const stats = [
    {
      label: 'চলমান cycle',
      value: cycle ? `Cycle ${cycle.cycleNumber}` : '—',
      sub: cycle ? `${dateLabel(cycle.startDate)} – ${dateLabel(cycle.endDate)}` : 'cycle পাওয়া যায়নি',
      cls: 'border-t-somity-primary-accent bg-somity-primary-soft', valueCls: 'text-somity-primary',
    },
    {
      label: 'মোট সদস্য',
      value: `${preview.length} জন`,
      sub: cycle ? `মাসিক চাঁদা ${fmtBDT(cycle.monthlyFee)}` : '',
      cls: 'border-t-somity-info bg-somity-info-soft', valueCls: 'text-somity-info',
    },
    {
      label: 'মোট সম্পদ',
      value: fmtBDT(totals.wealth),
      sub: 'সব সদস্যের যোগফল',
      cls: 'border-t-somity-warning-border-strong bg-somity-warning-soft', valueCls: 'text-somity-warning-text',
    },
    {
      label: 'মোট ফেরত / আদায়',
      value: fmtBDT(totals.refund),
      sub: `আদায় ${fmtBDT(totals.collect)} · retained ${fmtBDT(retainedAmount)}/জন`,
      cls: 'border-t-somity-primary bg-white', valueCls: 'text-somity-primary',
    },
  ];

  return (
    <div className="min-h-full bg-somity-bg">
      <div className="mx-auto w-full max-w-6xl space-y-4 p-4 pb-10 sm:p-6">
        {/* Header — History ধাঁচে */}
        <div className="flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-2xl border-l-8 border-l-somity-warning-border-strong bg-gradient-to-br from-somity-primary-dark via-somity-primary to-somity-primary-light p-5 text-white shadow-sm">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold">
              <RefreshCw className="h-6 w-6" /> Renewal / নবায়ন
            </h1>
            <p className="mt-1 text-sm text-somity-primary-soft-strong">
              ৫ বছরের cycle শেষে হিসাব মিলিয়ে নতুন cycle শুরু। Retained অঙ্ক সভায় ঠিক হয় — fixed নয়।
            </p>
          </div>
          <button
            type="button"
            onClick={downloadBackup}
            disabled={missingTable || preview.length === 0}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-white px-4 text-sm font-semibold text-somity-text-secondary shadow-sm transition hover:bg-somity-surface disabled:opacity-50"
          >
            <Download className="h-4 w-4" /> Excel backup
          </button>
        </div>

        <div className="flex items-start gap-2 rounded-2xl border border-somity-warning-border border-t-4 border-t-somity-warning bg-somity-warning-soft p-4 text-sm text-somity-warning-text">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>
            <span className="font-semibold">পুরোনো data delete হবে না।</span> নবায়নের আগে অবশ্যই
            Excel backup download করে নিরাপদ জায়গায় রাখুন। পুরোনো cycle-এর সব রেকর্ড থেকে যাবে।
          </p>
        </div>

        {missingTable && (
          <div className="flex items-start gap-2 rounded-2xl border border-somity-due-border border-t-4 border-t-somity-due bg-somity-due-soft p-4 text-sm text-somity-due-dark">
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
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-somity-due-border border-t-4 border-t-somity-due bg-somity-due-soft p-4 text-sm text-somity-due-dark">
            <span>তথ্য লোড ব্যর্থ: {loadError}</span>
            <button
              type="button"
              onClick={() => void load()}
              className="flex min-h-[44px] items-center gap-1.5 rounded-lg bg-white px-3 font-semibold text-somity-due-dark"
            >
              আবার চেষ্টা করুন
            </button>
          </div>
        )}

        {/* Stat cards */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className={`rounded-2xl border border-somity-border border-t-4 p-4 shadow-sm ${s.cls}`}>
              <p className="text-xs font-semibold text-somity-text-tertiary">{s.label}</p>
              <p className={`mt-1 truncate text-xl font-bold ${s.valueCls}`}>{s.value}</p>
              <p className="mt-0.5 text-xs text-somity-muted">{s.sub}</p>
            </div>
          ))}
        </div>

        {/* Retained amount */}
        <section className="rounded-2xl border border-somity-border border-t-4 border-t-somity-primary bg-white p-4 shadow-sm">
          <div className="w-full sm:max-w-xs">
            <label htmlFor="retained" className="mb-1.5 block text-xs font-semibold text-somity-primary">
              প্রতি সদস্যের রেখে দেওয়া টাকা (retained)
            </label>
            <input
              id="retained"
              type="number"
              inputMode="numeric"
              min={0}
              value={retained}
              onChange={(e) => setRetained(e.target.value)}
              disabled={missingTable}
              className="min-h-[44px] w-full rounded-xl border border-somity-border-strong bg-white px-3 py-2.5 text-base text-somity-text focus:border-somity-primary-accent focus:outline-none focus:ring-2 focus:ring-somity-primary-border disabled:bg-somity-surface-muted"
            />
            <p className="mt-1 text-xs text-somity-muted">
              সভায় ঠিক করা অঙ্ক বসান — অঙ্ক বদলালে নিচের হিসাব সাথে সাথে বদলে যাবে।
            </p>
          </div>
        </section>

        {/* Settlement preview — desktop table */}
        <section className="hidden overflow-hidden rounded-2xl border border-somity-border bg-white shadow-sm md:block">
          <div className="flex items-center justify-between bg-somity-warning-soft px-4 py-3">
            <h2 className="font-semibold text-somity-warning-text">হিসাবের preview</h2>
            <span className="text-sm text-somity-text-tertiary">{preview.length} জন সদস্য</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-sm">
              <thead className="bg-somity-primary text-white">
                <tr>
                  <th className={thCls}>সদস্য</th>
                  <th className={thCls}>আগের জমা</th>
                  <th className={thCls}>এই cycle-এর সঞ্চয়</th>
                  <th className={thCls}>লাভ</th>
                  <th className={thCls}>মোট সম্পদ</th>
                  <th className={thCls}>ফেরত পাবেন</th>
                  <th className={thCls}>আরও দিতে হবে</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-somity-border-soft">
                {preview.map((r, i) => (
                  <tr key={r.member.id} className={i % 2 ? 'bg-somity-surface' : 'bg-white'}>
                    <td className={tdCls}>
                      <span className="font-semibold text-somity-text">{r.member.name}</span>
                      <span className={subCls}>{r.member.member_number}</span>
                      {r.wealth.openingMissing && (
                        <span className="mt-0.5 block whitespace-nowrap text-xs font-medium text-somity-warning">
                          opening সেট হয়নি
                        </span>
                      )}
                    </td>
                    <td className={tdCls}>{fmtBDT(r.opening)}</td>
                    <td className={tdCls}>{fmtBDT(r.savings)}</td>
                    <td className={tdCls}>{fmtBDT(r.profit)}</td>
                    <td className={`${tdCls} font-semibold text-somity-text`}>{fmtBDT(r.total)}</td>
                    <td className={`${tdCls} font-semibold text-somity-primary`}>
                      {r.refund > 0 ? fmtBDT(r.refund) : '—'}
                    </td>
                    <td className={`${tdCls} font-semibold text-somity-due-dark`}>
                      {r.collect > 0 ? fmtBDT(r.collect) : '—'}
                    </td>
                  </tr>
                ))}
                {preview.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-somity-muted">
                      {missingTable ? 'SQL run করার পর হিসাব এখানে দেখা যাবে।' : 'কোনো সদস্যের তথ্য পাওয়া যায়নি।'}
                    </td>
                  </tr>
                )}
              </tbody>
              {preview.length > 0 && (
                <tfoot className="border-t-2 border-somity-border bg-somity-surface font-semibold text-somity-text">
                  <tr>
                    <td className={tdCls}>মোট ({preview.length} জন)</td>
                    <td className={tdCls}>{fmtBDT(totals.opening)}</td>
                    <td className={tdCls}>{fmtBDT(totals.savings)}</td>
                    <td className={tdCls}>{fmtBDT(totals.profit)}</td>
                    <td className={tdCls}>{fmtBDT(totals.wealth)}</td>
                    <td className={`${tdCls} text-somity-primary`}>{fmtBDT(totals.refund)}</td>
                    <td className={`${tdCls} text-somity-due-dark`}>{fmtBDT(totals.collect)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>

        {/* Settlement preview — mobile cards */}
        <section className="space-y-3 md:hidden">
          <h2 className="font-semibold text-somity-text">হিসাবের preview ({preview.length} জন)</h2>
          {preview.map((r) => (
            <div key={r.member.id} className="rounded-2xl border border-somity-border border-t-4 border-t-somity-primary bg-white p-4 shadow-sm">
              <p className="font-semibold text-somity-text">{r.member.name}</p>
              <p className="text-xs text-somity-muted">{r.member.member_number}</p>
              {r.wealth.openingMissing && (
                <p className="mt-0.5 text-xs font-medium text-somity-warning">opening সেট হয়নি</p>
              )}
              <dl className="mt-3 space-y-1.5 text-sm">
                <div className="flex justify-between"><dt className="text-somity-muted">আগের জমা</dt><dd>{fmtBDT(r.opening)}</dd></div>
                <div className="flex justify-between"><dt className="text-somity-muted">এই cycle-এর সঞ্চয়</dt><dd>{fmtBDT(r.savings)}</dd></div>
                <div className="flex justify-between"><dt className="text-somity-muted">লাভ</dt><dd>{fmtBDT(r.profit)}</dd></div>
                <div className="flex justify-between font-semibold"><dt>মোট সম্পদ</dt><dd>{fmtBDT(r.total)}</dd></div>
                <div className="flex justify-between font-semibold text-somity-primary">
                  <dt>ফেরত পাবেন</dt><dd>{r.refund > 0 ? fmtBDT(r.refund) : '—'}</dd>
                </div>
                <div className="flex justify-between font-semibold text-somity-due-dark">
                  <dt>আরও দিতে হবে</dt><dd>{r.collect > 0 ? fmtBDT(r.collect) : '—'}</dd>
                </div>
              </dl>
            </div>
          ))}
          {preview.length === 0 && (
            <p className="rounded-2xl border border-somity-border bg-white p-6 text-center text-sm text-somity-muted">
              {missingTable ? 'SQL run করার পর হিসাব এখানে দেখা যাবে।' : 'কোনো সদস্যের তথ্য পাওয়া যায়নি।'}
            </p>
          )}
        </section>

        {/* Finalize — safety disabled */}
        <section className="space-y-4 rounded-2xl border border-somity-due-border border-t-4 border-t-somity-due bg-white p-4 shadow-sm">
          <h2 className="font-semibold text-somity-text">নবায়ন finalize করুন</h2>

          <div className="flex items-start gap-2 rounded-xl border border-somity-warning-border bg-somity-warning-soft p-3 text-sm text-somity-warning-text">
            <Lock className="mt-0.5 h-5 w-5 shrink-0" />
            <p>
              <span className="font-semibold">নিরাপত্তার জন্য finalize এখন বন্ধ রাখা হয়েছে।</span>{' '}
              {cycle ? `Cycle ${cycle.cycleNumber} শেষ হবে ${dateLabel(cycle.endDate)}। ` : ''}
              Finalize-এর কাজগুলো একসঙ্গে (atomic) সম্পন্ন হওয়ার ব্যবস্থা তৈরি হলেই cycle শেষের
              আগে এটি চালু করা হবে। Preview ও Excel backup এখনই ব্যবহার করা যাবে।
            </p>
          </div>

          {!canFinalize && (
            <p className="rounded-xl border border-somity-warning-border bg-somity-warning-soft p-3 text-sm text-somity-warning-text">
              নবায়ন finalize করার অনুমতি শুধু super admin ও admin-এর আছে।
            </p>
          )}

          <label className="flex cursor-pointer items-start gap-3 text-sm text-somity-text-secondary">
            <input
              type="checkbox"
              checked={approved}
              onChange={(e) => setApproved(e.target.checked)}
              disabled
              className="mt-0.5 h-5 w-5 shrink-0 accent-somity-primary"
            />
            <span>সভায় অনুমোদিত — এই নবায়ন ও retained অঙ্ক ({fmtBDT(retainedAmount)}) সভায় পাস হয়েছে।</span>
          </label>

          <label className="flex cursor-pointer items-start gap-3 text-sm text-somity-text-secondary">
            <input
              type="checkbox"
              checked={backupDone}
              onChange={(e) => setBackupDone(e.target.checked)}
              disabled
              className="mt-0.5 h-5 w-5 shrink-0 accent-somity-primary"
            />
            <span>Excel backup download করে নিরাপদ জায়গায় রেখেছি।</span>
          </label>

          <div>
            <label htmlFor="typed-confirm" className="mb-1.5 block text-xs font-semibold text-somity-primary">
              নিশ্চিত করতে লিখুন: নবায়ন
            </label>
            <input
              id="typed-confirm"
              type="text"
              value={typedConfirm}
              onChange={(e) => setTypedConfirm(e.target.value)}
              disabled
              placeholder="নবায়ন"
              className="min-h-[44px] w-full rounded-xl border border-somity-border-strong bg-somity-surface-muted px-3 py-2.5 text-base text-somity-text sm:max-w-xs"
            />
          </div>

          <button
            type="button"
            disabled={!FINALIZE_ENABLED}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-somity-due px-6 py-3.5 text-base font-semibold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            <Lock className="h-5 w-5" /> নবায়ন finalize (এখন বন্ধ)
          </button>
          <p className="text-xs text-somity-muted">
            পুরোনো data delete হবে না — পুরোনো cycle-এর সব রেকর্ড থেকে যাবে, নতুন cycle নতুন করে শুরু হবে।
            একই cycle দুইবার settle করা যাবে না।
          </p>
        </section>
      </div>
    </div>
  );
};

export default Renewal;
