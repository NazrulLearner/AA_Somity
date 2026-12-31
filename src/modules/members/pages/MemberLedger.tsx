// সদস্য লেজার — মূল উদ্দেশ্য: সদস্যদের pending (বকেয়া) চাঁদার হিসাব
// এক নজরে দেখা, আর সেই হিসাব সুন্দর format-এ export/share করা।
// একই হিসাব বারবার নয়: বকেয়া শুধু বকেয়া card-এ, সম্পদ শুধু সম্পদ
// card-এ, নোটিশ চাপ দিলে তবেই খোলে।
//
// Tab ১ একক সদস্য: সদস্য card + search → বকেয়া card (Cycle-এর সব মাসের
//   ছোট ঘরসহ) → মোট সম্পদ | লেনদেন table।
// Tab ২ সবার বকেয়া: সারাংশ card → filter/search → table।
// শেয়ার রিপোর্ট (LedgerCards) ছবি/PDF-এর format; রিপোর্টে ফোন নম্বর নেই,
// সবার রিপোর্টে filter/search যাই হোক সব সদস্য থাকে।
//
// মাস গণনার নিয়ম (মালিকের সিদ্ধান্ত): Cycle শুরুর মাস থেকে চলতি মাসসহ।
// Cycle 2 জুলাই 2026 শুরু হলে ডিসেম্বর 2026-এ অতিবাহিত ৬ মাস; কিছুই
// জমা না থাকলে বকেয়া ৬ × ৳১,৫০০ = ৳৯,০০০।
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, BookOpen, Copy, Eye, FileDown, FileImage,
  FileSpreadsheet, FileText, MessageCircle, Printer, RefreshCw, Search, Share2,
} from 'lucide-react';
import {
  fetchFinanceData, BN_MONTHS, fmtBDT, type FinanceData,
} from '../../../services/financeInsightsService';
import { supabase } from '../../../services/supabase/client';
import { downloadCsv } from '../../../services/basicPagesService';
import {
  cycleMonthList, getAllMembersCycleWealth, getMemberCycleWealth,
  type CycleWealth,
} from '../../contributions/services/feeCycleService';
import { AllDueCard, NoticeCard } from '../components/LedgerCards';
import {
  ExportMenu, LedgerButton, MemberAvatar, MemberSearchBox,
} from '../components/LedgerWidgets';
import {
  bnMonthYear, buildAllDueText, buildNoticeText, copyText,
  downloadNodePdf, downloadNodePng, periodLabel, safeFilePart,
  shareNotice, whatsappUrl,
} from '../components/ledgerExport';

interface Entry {
  date: string; label: string; debit: number; credit: number; ref?: string | null;
}

const CONTRIBUTION_TYPE_LABELS: Record<string, string> = {
  monthly_fee: 'মাসিক চাঁদা',
  profit: 'মুনাফা',
  share: 'শেয়ার',
  deposit: 'জমা',
  fine: 'জরিমানা',
  other: 'অন্যান্য জমা',
};

const MEMBER_STATUS_LABELS: Record<string, string> = {
  active: 'সক্রিয়',
  inactive: 'নিষ্ক্রিয়',
  pending: 'অপেক্ষমাণ',
  exited: 'বের হয়ে গেছেন',
  suspended: 'স্থগিত',
};

const currentMonthKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

type Tab = 'single' | 'all';
type WealthLoad =
  | { kind: 'loading' }
  | { kind: 'ok'; rows: CycleWealth[] }
  | { kind: 'error'; message: string };

const CARD = 'rounded-xl border border-somity-border bg-white shadow-sm';

const MemberLedger: React.FC = () => {
  const [tab, setTab] = useState<Tab>('single');
  const [data, setData] = useState<FinanceData | null>(null);
  const [memberId, setMemberId] = useState('');
  const [wealthLoad, setWealthLoad] = useState<WealthLoad>({ kind: 'loading' });
  const [extraWealth, setExtraWealth] = useState<CycleWealth | null>(null);
  const [somityName, setSomityName] = useState('আমাদের সমিতি');
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showNotice, setShowNotice] = useState(false);
  const [showAllReport, setShowAllReport] = useState(false);
  const [allFilter, setAllFilter] = useState<'all' | 'due'>('all');
  const [allSearch, setAllSearch] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const noticeCardRef = useRef<HTMLDivElement>(null);
  const allCardRef = useRef<HTMLDivElement>(null);
  const noticeTimer = useRef<number | undefined>(undefined);

  const reload = useCallback(() => setReloadTick((t) => t + 1), []);
  const flash = useCallback((msg: string) => {
    setNotice(msg);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 4000);
  }, []);

  // data fetch অপরিবর্তিত: সদস্য/লেনদেন + সবার cycle হিসাব একসঙ্গে
  useEffect(() => {
    let cancelled = false;
    setData(null);
    setWealthLoad({ kind: 'loading' });
    fetchFinanceData().then((d) => {
      if (cancelled) return;
      setData(d);
      setMemberId((prev) =>
        prev && d.members.some((m) => m.id === prev) ? prev : (d.members[0]?.id ?? ''),
      );
    });
    getAllMembersCycleWealth()
      .then((rows) => { if (!cancelled) setWealthLoad({ kind: 'ok', rows }); })
      .catch((e) => {
        if (!cancelled) {
          setWealthLoad({
            kind: 'error',
            message: e instanceof Error ? e.message : 'Cycle-এর হিসাব আনা যায়নি।',
          });
        }
      });
    supabase
      .from('somity_settings')
      .select('general')
      .eq('id', 'config')
      .maybeSingle()
      .then(({ data: row }) => {
        if (cancelled) return;
        const name = (row?.general as { somityName?: string } | null)?.somityName?.trim();
        if (name) setSomityName(name);
      });
    return () => { cancelled = true; };
  }, [reloadTick]);

  const wealthByMember = useMemo(() => {
    const map = new Map<string, CycleWealth>();
    if (wealthLoad.kind === 'ok') wealthLoad.rows.forEach((r) => map.set(r.memberId, r));
    return map;
  }, [wealthLoad]);

  // বাছাই করা সদস্য active তালিকায় না থাকলে আলাদা করে আনা
  useEffect(() => {
    setExtraWealth(null);
    if (!memberId || wealthLoad.kind !== 'ok' || wealthByMember.has(memberId)) return;
    let cancelled = false;
    getMemberCycleWealth(memberId)
      .then((w) => { if (!cancelled) setExtraWealth(w); })
      .catch(() => { /* banner-এ মূল error-ই যথেষ্ট */ });
    return () => { cancelled = true; };
  }, [memberId, wealthLoad, wealthByMember]);

  const member = data?.members.find((m) => m.id === memberId);
  const wealth = wealthByMember.get(memberId) ?? extraWealth;
  const elapsedMonths = wealth ? cycleMonthList(wealth.cycle) : [];
  const paidSet = new Set(wealth?.paidMonths ?? []);
  const thisMonth = currentMonthKey();

  const allRows = useMemo(() => {
    if (wealthLoad.kind !== 'ok') return [];
    return [...wealthLoad.rows].sort(
      (a, b) => b.dueAmount - a.dueAmount || (a.memberName ?? '').localeCompare(b.memberName ?? ''),
    );
  }, [wealthLoad]);
  const allElapsed = allRows[0] ? cycleMonthList(allRows[0].cycle) : [];
  const totalDueAll = allRows.reduce((a, r) => a + r.dueAmount, 0);
  const membersWithDue = allRows.filter((r) => r.dueMonths.length > 0).length;

  // filter/search শুধু পর্দার table-এর জন্য — রিপোর্ট/export-এ সব সদস্য
  const visibleRows = useMemo(() => {
    const q = allSearch.trim().toLowerCase();
    return allRows.filter((r) => {
      if (allFilter === 'due' && r.dueMonths.length === 0) return false;
      if (!q) return true;
      return (r.memberName ?? '').toLowerCase().includes(q)
        || (r.memberNumber ?? '').toLowerCase().includes(q);
    });
  }, [allRows, allFilter, allSearch]);

  const { entries, totals } = useMemo(() => {
    const emptyTotals = { contrib: 0, loan: 0, repaid: 0, outstanding: 0 };
    if (!data || !memberId) return { entries: [] as Entry[], totals: emptyTotals };
    const list: Entry[] = [];
    // এক entry (batch) এক লাইনে: "মাসিক চাঁদা — অক্টোবর 2026 – ডিসেম্বর 2026 (3 মাস)"
    const contribGroups = new Map<string, typeof data.contributions>();
    data.contributions.filter((c) => c.member_id === memberId).forEach((c) => {
      const key = c.batch_id ?? c.id;
      if (!contribGroups.has(key)) contribGroups.set(key, []);
      contribGroups.get(key)!.push(c);
    });
    contribGroups.forEach((rows) => {
      const sorted = [...rows].sort((a, b) =>
        String(a.fee_month ?? `${a.year}-${String(a.month).padStart(2, '0')}`)
          .localeCompare(String(b.fee_month ?? `${b.year}-${String(b.month).padStart(2, '0')}`)));
      const first = sorted[0];
      const last = sorted[sorted.length - 1];
      const typeLabel = CONTRIBUTION_TYPE_LABELS[first.type ?? ''] ?? 'চাঁদা/জমা';
      const labelOf = (c: typeof first) =>
        c.month >= 1 && c.month <= 12 ? `${BN_MONTHS[c.month - 1]} ${c.year}` : '';
      const period = sorted.length > 1
        ? ` — ${labelOf(first)} – ${labelOf(last)} (${sorted.length} মাস)`
        : labelOf(first) ? ` — ${labelOf(first)}` : '';
      list.push({
        date: first.date,
        label: `${typeLabel}${period}`,
        debit: 0,
        credit: sorted.reduce((sum, c) => sum + c.amount, 0),
        ref: first.receipt_number,
      });
    });
    data.loans.filter((l) => l.member_id === memberId).forEach((l) =>
      list.push({ date: (l.disbursed_at ?? l.created_at).slice(0, 10), label: 'ঋণ গ্রহণ', debit: l.principal_amount, credit: 0 }));
    data.repayments.filter((r) => r.member_id === memberId).forEach((r) =>
      list.push({ date: r.paid_at.slice(0, 10), label: 'ঋণের কিস্তি পরিশোধ', debit: 0, credit: r.amount, ref: r.receipt_number }));
    data.deposits.filter((d) => d.member_ids?.includes(memberId)).forEach((d) =>
      list.push({ date: d.date.slice(0, 10), label: `ব্যাংকে জমা${d.bank_account_name ? ` (${d.bank_account_name})` : ''}`, debit: 0, credit: 0, ref: d.deposit_no }));
    list.sort((a, b) => b.date.localeCompare(a.date)); // নতুনটা আগে
    const memberLoans = data.loans.filter((l) => l.member_id === memberId);
    return { entries: list, totals: {
      contrib: data.contributions.filter((c) => c.member_id === memberId).reduce((a, c) => a + c.amount, 0),
      loan: memberLoans.reduce((a, l) => a + l.principal_amount, 0),
      repaid: data.repayments.filter((r) => r.member_id === memberId).reduce((a, r) => a + r.amount, 0),
      outstanding: memberLoans.reduce((a, l) => a + l.outstanding_amount, 0),
    } };
  }, [data, memberId]);

  // --- Export / share actions -------------------------------------------------

  const runBusy = async (key: string, fn: () => Promise<void>, okMsg: string) => {
    setBusy(key);
    try {
      await fn();
      if (okMsg) flash(okMsg);
    } catch {
      flash('দুঃখিত, কাজটি হয়নি। আবার চেষ্টা করুন।');
    } finally {
      setBusy(null);
    }
  };

  const noticeText = member && wealth
    ? buildNoticeText({
        somityName,
        memberName: member.name,
        memberNumber: member.member_number,
        wealth,
        elapsedMonths,
      })
    : '';
  const noticeFileBase = member
    ? `bokeya-notice-${safeFilePart(member.member_number ?? member.name)}`
    : 'bokeya-notice';

  const shareSingle = () =>
    runBusy('share-single', async () => {
      const result = await shareNotice({
        title: 'বকেয়া চাঁদার নোটিশ',
        text: noticeText,
        node: noticeCardRef.current,
        filename: `${noticeFileBase}.png`,
      });
      if (result === 'unsupported') {
        const ok = await copyText(noticeText);
        flash(ok
          ? 'এই browser-এ সরাসরি share নেই — নোটিশের লেখা copy হয়েছে, যেকোনো app-এ paste করুন।'
          : 'Share করা যায়নি। Export মেনু থেকে ছবি download করে পাঠান।');
        return;
      }
      if (result === 'shared') flash('Share করা হয়েছে ✓');
    }, '');

  const allText = buildAllDueText(somityName, allRows, allElapsed);

  const shareAll = () =>
    runBusy('share-all', async () => {
      const result = await shareNotice({
        title: 'সবার বকেয়া রিপোর্ট',
        text: allText,
        node: allCardRef.current,
        filename: 'sobar-bokeya-report.png',
      });
      if (result === 'unsupported') {
        const ok = await copyText(allText);
        flash(ok
          ? 'এই browser-এ সরাসরি share নেই — সারাংশের লেখা copy হয়েছে, যেকোনো app-এ paste করুন।'
          : 'Share করা যায়নি। Export মেনু থেকে ছবি download করে পাঠান।');
        return;
      }
      if (result === 'shared') flash('Share করা হয়েছে ✓');
    }, '');

  const exportAllCsv = () => {
    downloadCsv(
      'sobar-bokeya.csv',
      ['সদস্য নম্বর', 'নাম', 'জমা মাস', 'বকেয়া মাস', 'বকেয়া মাসসমূহ', 'বকেয়া টাকা (৳)', 'অবস্থা'],
      allRows.map((r) => [
        r.memberNumber ?? '',
        r.memberName ?? '',
        allElapsed.filter((m) => r.paidMonths.includes(m)).length,
        r.dueMonths.length,
        r.dueMonths.map(bnMonthYear).join(', '),
        r.dueAmount,
        r.dueMonths.length > 0 ? 'বকেয়া আছে' : 'বকেয়া নেই',
      ]),
    );
    flash('Excel/CSV ফাইল download হয়েছে ✓');
  };

  const printSingle = () => {
    setShowNotice(true);
    window.setTimeout(() => window.print(), 150);
  };
  const printAll = () => {
    setShowAllReport(true);
    window.setTimeout(() => window.print(), 150);
  };

  const openMember = (id: string, withNotice: boolean) => {
    setMemberId(id);
    setTab('single');
    setShowNotice(withNotice);
  };

  // --- Render -----------------------------------------------------------------

  if (!data) {
    return (
      <div className="flex h-96 flex-col items-center justify-center gap-3 bg-somity-bg p-4">
        <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-somity-primary" />
        <p className="text-sm text-somity-text-secondary">Member Dues লোড হচ্ছে…</p>
      </div>
    );
  }

  const wealthError = wealthLoad.kind === 'error' ? wealthLoad.message : null;
  const hasDue = (wealth?.dueMonths.length ?? 0) > 0;

  return (
    <div className="min-h-full bg-somity-bg p-4 md:p-6">
      <div className="mx-auto max-w-6xl space-y-4">
        {/* Header: বামে শিরোনাম, ডানে tab */}
        <header className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <h1 className="flex items-center gap-2 text-2xl font-bold text-somity-text">
            <BookOpen className="h-6 w-6 text-somity-primary" /> Member Dues
          </h1>
          <div
            role="tablist"
            aria-label="লেজার দেখার ধরন"
            className="flex rounded-lg border border-somity-border-strong bg-white p-1"
          >
            {([
              { key: 'single' as Tab, label: 'একক সদস্য' },
              { key: 'all' as Tab, label: `সবার বকেয়া · ${membersWithDue} জন` },
            ]).map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => setTab(t.key)}
                className={`min-h-[44px] rounded-md px-4 py-2 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-somity-primary-light ${
                  tab === t.key
                    ? 'bg-somity-primary text-white'
                    : 'text-somity-text-secondary hover:bg-somity-surface-muted'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </header>

        {/* আংশিক ডেটা banner */}
        {data.failedTables.length > 0 && (
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-somity-warning-border-strong bg-somity-warning-soft p-4 print:hidden">
            <div className="flex items-start gap-2 text-sm text-somity-warning-deep">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-somity-warning-dark" />
              <div>
                <p className="font-semibold">কিছু তথ্য আনা যায়নি</p>
                <p>
                  {data.failedTables.map((f) => f.split(':')[0]).join(', ')} — এই অংশগুলো
                  খালি দেখাতে পারে। বাকি হিসাব ঠিক আছে।
                </p>
                <p className="mt-1 break-words text-xs text-somity-warning-text">{data.errorMessage}</p>
              </div>
            </div>
            <LedgerButton onClick={reload}>
              <RefreshCw className="h-4 w-4" /> আবার চেষ্টা করুন
            </LedgerButton>
          </div>
        )}

        {wealthError && (
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-somity-warning-border-strong bg-somity-warning-soft p-4 print:hidden">
            <div className="flex items-start gap-2 text-sm text-somity-warning-deep">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-somity-warning-dark" />
              <div>
                <p className="font-semibold">Cycle-এর বকেয়া হিসাব আনা যায়নি</p>
                <p>{wealthError}</p>
              </div>
            </div>
            <LedgerButton onClick={reload}>
              <RefreshCw className="h-4 w-4" /> আবার চেষ্টা করুন
            </LedgerButton>
          </div>
        )}

        {data.members.length === 0 && (
          <div className={`${CARD} p-6 text-center`}>
            <p className="font-semibold text-somity-text">কোনো সদস্য পাওয়া যায়নি</p>
            <p className="mt-1 text-sm text-somity-text-secondary">
              সদস্য যোগ করা থাকলে এখানে তালিকা আসবে। নেটওয়ার্ক বা login-এর
              সমস্যা হলে আবার চেষ্টা করুন।
            </p>
            <div className="mt-4 flex justify-center">
              <LedgerButton variant="primary" onClick={reload}>
                <RefreshCw className="h-4 w-4" /> আবার লোড করুন
              </LedgerButton>
            </div>
          </div>
        )}

        {/* ================= Tab ১: একক সদস্য ================= */}
        {tab === 'single' && data.members.length > 0 && (
          <div className="space-y-4">
            {/* 1. সদস্য card + search */}
            <section className={`${CARD} flex flex-wrap items-end justify-between gap-4 p-4 print:hidden`}>
              {member ? (
                <div className="flex min-w-0 items-center gap-3">
                  <MemberAvatar name={member.name} size="lg" />
                  <div className="min-w-0">
                    <p className="truncate text-lg font-bold text-somity-text">{member.name}</p>
                    <p className="text-sm text-somity-text-secondary">
                      সদস্য নম্বর: {member.member_number ?? '—'}
                      {member.status
                        ? ` • ${MEMBER_STATUS_LABELS[member.status] ?? member.status}`
                        : ''}
                      {` • মোবাইল ${member.phone ? 'আছে' : 'নেই'}`}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-somity-text-secondary">সদস্য বাছুন</p>
              )}
              <MemberSearchBox
                members={data.members}
                memberId={memberId}
                onChange={(id) => { setMemberId(id); setShowNotice(false); }}
              />
            </section>

            {wealthLoad.kind === 'loading' && !wealth && (
              <div className={`${CARD} flex items-center gap-3 p-4`}>
                <div className="h-5 w-5 animate-spin rounded-full border-b-2 border-somity-primary" />
                <p className="text-sm text-somity-text-secondary">বকেয়া হিসাব লোড হচ্ছে…</p>
              </div>
            )}

            {member && wealth && (
              <>
                {/* 2. বকেয়া card */}
                <section
                  className={`${CARD} border-t-4 p-4 md:p-5 print:hidden ${
                    hasDue ? 'border-t-somity-due' : 'border-t-somity-primary'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h2 className="text-base font-bold text-somity-text">
                        বকেয়া চাঁদা — Cycle {wealth.cycle.cycleNumber}
                      </h2>
                      <p className="mt-1 text-sm text-somity-text-secondary">
                        {periodLabel(wealth, elapsedMonths)} (চলতি মাসসহ) •
                        মাসে {fmtBDT(wealth.monthlyFee)}
                      </p>
                      {hasDue ? (
                        <>
                          <p className="mt-3 text-sm text-somity-text-soft">
                            বকেয়া মাস: {wealth.dueMonths.map(bnMonthYear).join(', ')}
                          </p>
                          <p className="mt-1 text-3xl font-extrabold text-somity-due-dark">
                            {fmtBDT(wealth.dueAmount)}
                            <span className="ml-2 align-middle text-sm font-semibold text-somity-text-secondary">
                              ({wealth.dueMonths.length} মাস)
                            </span>
                          </p>
                        </>
                      ) : (
                        <p className="mt-3 text-2xl font-extrabold text-somity-primary">
                          কোনো বকেয়া নেই ✓
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <LedgerButton
                        variant="whatsapp"
                        onClick={() => window.open(whatsappUrl(member.phone, noticeText), '_blank', 'noopener')}
                      >
                        <MessageCircle className="h-4 w-4" /> WhatsApp-এ নোটিশ পাঠান
                      </LedgerButton>
                      <LedgerButton
                        aria-expanded={showNotice}
                        onClick={() => setShowNotice((s) => !s)}
                      >
                        <Eye className="h-4 w-4" /> {showNotice ? 'নোটিশ লুকান' : 'নোটিশ দেখুন'}
                      </LedgerButton>
                      <ExportMenu
                        label="Export"
                        disabled={busy !== null}
                        items={[
                          {
                            key: 'share',
                            label: 'শেয়ার করুন',
                            sub: 'Messengerসহ অন্য app-এ ছবিসহ পাঠান',
                            icon: <Share2 className="h-5 w-5" />,
                            onClick: shareSingle,
                          },
                          {
                            key: 'png',
                            label: 'ছবি download (PNG)',
                            sub: 'নোটিশের ছবি',
                            icon: <FileImage className="h-5 w-5" />,
                            onClick: () => noticeCardRef.current && runBusy(
                              'png-single',
                              () => downloadNodePng(noticeCardRef.current!, `${noticeFileBase}.png`),
                              'নোটিশের ছবি download হয়েছে ✓',
                            ),
                          },
                          {
                            key: 'pdf',
                            label: 'PDF download',
                            icon: <FileDown className="h-5 w-5" />,
                            onClick: () => noticeCardRef.current && runBusy(
                              'pdf-single',
                              () => downloadNodePdf(noticeCardRef.current!, `${noticeFileBase}.pdf`),
                              'নোটিশের PDF download হয়েছে ✓',
                            ),
                          },
                          {
                            key: 'copy',
                            label: 'নোটিশের লেখা copy',
                            sub: 'যেকোনো app-এ paste করুন',
                            icon: <Copy className="h-5 w-5" />,
                            onClick: async () => {
                              const ok = await copyText(noticeText);
                              flash(ok ? 'নোটিশের লেখা copy হয়েছে ✓' : 'Copy করা যায়নি।');
                            },
                          },
                          {
                            key: 'print',
                            label: 'প্রিন্ট করুন',
                            icon: <Printer className="h-5 w-5" />,
                            onClick: printSingle,
                          },
                        ]}
                      />
                    </div>
                  </div>
                  {!member.phone && (
                    <p className="mt-2 text-xs text-somity-text-tertiary">
                      এই সদস্যের মোবাইল নম্বর সেভ নেই — WhatsApp বাটনে চাপলে
                      কাকে পাঠাবেন তা WhatsApp-এ বাছতে হবে।
                    </p>
                  )}

                  {/* অতিবাহিত মাস এক সারিতে ছোট ঘরে — সামনের মাস দেখানো হয় না */}
                  <div className="mt-4 overflow-x-auto pb-1">
                    <div className="flex min-w-max items-end gap-1" role="list" aria-label="Cycle-এর মাসভিত্তিক অবস্থা">
                      {elapsedMonths.map((key) => {
                        const paid = paidSet.has(key);
                        const isCurrent = key === thisMonth;
                        const monthNum = Number(key.slice(5, 7));
                        return (
                          <div key={key} role="listitem" className="flex w-7 flex-col items-center gap-1">
                            <span
                              title={`${bnMonthYear(key)} — ${paid ? 'জমা' : 'বকেয়া'}${isCurrent ? ' (চলতি মাস)' : ''}`}
                              className={`flex h-7 w-7 items-center justify-center rounded text-[11px] font-bold ${
                                paid
                                  ? 'bg-somity-primary text-white'
                                  : 'bg-somity-due-soft-strong text-somity-due-dark ring-1 ring-inset ring-somity-due-ring'
                              } ${isCurrent ? 'ring-2 ring-somity-primary ring-offset-1' : ''}`}
                            >
                              {monthNum}
                            </span>
                            <span className="h-3 text-[9px] leading-3 text-somity-text-tertiary">
                              {monthNum === 1 || key === elapsedMonths[0] ? key.slice(0, 4) : ''}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-somity-text-secondary">
                    <span className="flex items-center gap-1.5">
                      <span className="inline-block h-3 w-3 rounded-sm bg-somity-primary" /> জমা
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="inline-block h-3 w-3 rounded-sm bg-somity-due-soft-strong ring-1 ring-inset ring-somity-due-ring" /> বকেয়া
                    </span>
                    <span>চলতি মাস: {bnMonthYear(thisMonth)} (ঘরে গাঢ় দাগ)</span>
                    <span>Cycle {wealth.cycle.cycleNumber} শেষ: {bnMonthYear(wealth.cycle.endDate.slice(0, 7))}</span>
                  </div>
                </section>

                {/* নোটিশ preview — চাপ দিলে তবেই খোলে */}
                {showNotice && (
                  <section className={`${CARD} p-4 md:p-5`}>
                    <NoticeCard
                      somityName={somityName}
                      memberName={member.name}
                      memberNumber={member.member_number}
                      wealth={wealth}
                      elapsedMonths={elapsedMonths}
                    />
                  </section>
                )}
                {/* Export node: preview বন্ধ থাকলেও ছবি/PDF/share কাজ করে */}
                <div aria-hidden className="pointer-events-none absolute -left-[9999px] top-0 w-[420px]">
                  <NoticeCard
                    ref={noticeCardRef}
                    somityName={somityName}
                    memberName={member.name}
                    memberNumber={member.member_number}
                    wealth={wealth}
                    elapsedMonths={elapsedMonths}
                  />
                </div>

                {/* 3. মোট সম্পদ | লেনদেন */}
                <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] print:hidden">
                  <section className={`${CARD} p-4 md:p-5`}>
                    <h2 className="text-base font-bold text-somity-text">মোট সম্পদ</h2>
                    <dl className="mt-3 space-y-2 text-sm">
                      <div className="flex justify-between gap-3">
                        <dt className="text-somity-text-secondary">পূর্বের জমা (opening)</dt>
                        <dd className="font-semibold text-somity-text">{fmtBDT(wealth.openingBalance)}</dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-somity-text-secondary">এই Cycle-এর সঞ্চয়</dt>
                        <dd className="font-semibold text-somity-text">{fmtBDT(wealth.cycleSavings)}</dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-somity-text-secondary">মুনাফা</dt>
                        <dd className="font-semibold text-somity-text">{fmtBDT(wealth.cycleProfit)}</dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-3 border-t-2 border-somity-primary pt-2">
                        <dt className="font-bold text-somity-text">মোট সম্পদ</dt>
                        <dd className="text-xl font-extrabold text-somity-primary">{fmtBDT(wealth.totalWealth)}</dd>
                      </div>
                    </dl>
                    {wealth.openingMissing && (
                      <p className="mt-3 flex items-start gap-2 rounded-lg border border-somity-warning-border-strong bg-somity-warning-soft p-3 text-xs text-somity-warning-deep">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-somity-warning-dark" />
                        এই সদস্যের পূর্বের জমা (opening) এখনো সেট করা হয়নি, তাই
                        মোট সম্পদে ধরা হয়নি। Admin সেট করলেই যোগ হয়ে দেখাবে।
                      </p>
                    )}
                    {totals.loan > 0 && (
                      <div className="mt-4 border-t border-somity-border pt-3 text-sm">
                        <h3 className="font-bold text-somity-text">ঋণের সারাংশ</h3>
                        <dl className="mt-2 space-y-1.5">
                          <div className="flex justify-between gap-3">
                            <dt className="text-somity-text-secondary">মোট ঋণ</dt>
                            <dd className="font-semibold text-somity-text">{fmtBDT(totals.loan)}</dd>
                          </div>
                          <div className="flex justify-between gap-3">
                            <dt className="text-somity-text-secondary">কিস্তি পরিশোধ</dt>
                            <dd className="font-semibold text-somity-text">{fmtBDT(totals.repaid)}</dd>
                          </div>
                          <div className="flex justify-between gap-3">
                            <dt className="text-somity-text-secondary">ঋণ বকেয়া</dt>
                            <dd className="font-semibold text-somity-due-dark">{fmtBDT(totals.outstanding)}</dd>
                          </div>
                        </dl>
                      </div>
                    )}
                  </section>

                  <section className={`${CARD} overflow-hidden`}>
                    <h2 className="p-4 pb-2 text-base font-bold text-somity-text md:px-5">
                      লেনদেন
                      <span className="ml-2 text-xs font-medium text-somity-text-tertiary">
                        {entries.length}টি • নতুনটা আগে
                      </span>
                    </h2>
                    {entries.length === 0 ? (
                      <p className="px-4 pb-5 text-sm text-somity-text-secondary md:px-5">
                        এই সদস্যের এখনো কোনো লেনদেন নেই। চাঁদা জমা, ঋণ বা কিস্তি
                        এন্ট্রি হলেই এখানে তারিখসহ দেখাবে।
                      </p>
                    ) : (
                      <div className="max-h-[480px] overflow-auto">
                        <table className="w-full min-w-[520px] text-left text-sm">
                          <thead className="sticky top-0 bg-somity-surface-muted text-somity-text-secondary">
                            <tr>
                              <th className="px-4 py-2.5 font-semibold">তারিখ</th>
                              <th className="px-4 py-2.5 font-semibold">বিবরণ</th>
                              <th className="px-4 py-2.5 font-semibold">রসিদ</th>
                              <th className="px-4 py-2.5 text-right font-semibold">টাকা</th>
                            </tr>
                          </thead>
                          <tbody>
                            {entries.map((e, i) => (
                              <tr key={i} className="border-t border-somity-border-soft">
                                <td className="whitespace-nowrap px-4 py-2.5 text-somity-text-secondary">{e.date}</td>
                                <td className="px-4 py-2.5 text-somity-text">{e.label}</td>
                                <td className="px-4 py-2.5 text-somity-text-tertiary">{e.ref ?? '—'}</td>
                                <td className={`whitespace-nowrap px-4 py-2.5 text-right font-bold ${
                                  e.credit ? 'text-somity-primary' : e.debit ? 'text-somity-due-dark' : 'text-somity-muted'
                                }`}>
                                  {e.credit ? `+${fmtBDT(e.credit)}` : e.debit ? `−${fmtBDT(e.debit)}` : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                </div>
              </>
            )}
          </div>
        )}

        {/* ================= Tab ২: সবার বকেয়া ================= */}
        {tab === 'all' && (
          <div className="space-y-4">
            {wealthLoad.kind === 'loading' && (
              <div className={`${CARD} flex items-center gap-3 p-4`}>
                <div className="h-5 w-5 animate-spin rounded-full border-b-2 border-somity-primary" />
                <p className="text-sm text-somity-text-secondary">সবার বকেয়া হিসাব লোড হচ্ছে…</p>
              </div>
            )}

            {wealthLoad.kind === 'ok' && (
              <>
                {/* 1. সারাংশ card */}
                <section className={`${CARD} flex flex-wrap items-start justify-between gap-4 p-4 md:p-5 print:hidden`}>
                  <div>
                    <h2 className="text-base font-bold text-somity-text">সবার বকেয়া সারাংশ</h2>
                    <p className="mt-1 text-sm text-somity-text-secondary">
                      {allRows[0]
                        ? `Cycle ${allRows[0].cycle.cycleNumber} • ${periodLabel(allRows[0], allElapsed)} (চলতি মাসসহ)`
                        : 'কোনো সক্রিয় সদস্য নেই'}
                    </p>
                    <p className="mt-3 text-3xl font-extrabold text-somity-due-dark">
                      {totalDueAll > 0 ? fmtBDT(totalDueAll) : 'বকেয়া নেই ✓'}
                    </p>
                    <p className="mt-1 text-sm font-medium text-somity-text-soft">
                      {allRows.length} জনের মধ্যে {membersWithDue} জনের বকেয়া আছে
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <LedgerButton
                      variant="primary"
                      disabled={busy !== null || allRows.length === 0}
                      onClick={shareAll}
                    >
                      <Share2 className="h-4 w-4" />
                      {busy === 'share-all' ? 'তৈরি হচ্ছে…' : 'গ্রুপে সারাংশ শেয়ার করুন'}
                    </LedgerButton>
                    <ExportMenu
                      label="Export"
                      disabled={busy !== null || allRows.length === 0}
                      items={[
                        {
                          key: 'png',
                          label: 'ছবি download (PNG)',
                          sub: 'সবার রিপোর্টের ছবি (সব সদস্য)',
                          icon: <FileImage className="h-5 w-5" />,
                          onClick: () => allCardRef.current && runBusy(
                            'png-all',
                            () => downloadNodePng(allCardRef.current!, 'sobar-bokeya-report.png'),
                            'রিপোর্টের ছবি download হয়েছে ✓',
                          ),
                        },
                        {
                          key: 'pdf',
                          label: 'PDF download',
                          sub: 'সারি না কেটে পৃষ্ঠা ভাগ হবে',
                          icon: <FileDown className="h-5 w-5" />,
                          onClick: () => allCardRef.current && runBusy(
                            'pdf-all',
                            () => downloadNodePdf(allCardRef.current!, 'sobar-bokeya-report.pdf'),
                            'রিপোর্টের PDF download হয়েছে ✓',
                          ),
                        },
                        {
                          key: 'csv',
                          label: 'Excel / CSV download',
                          sub: 'বাংলা ঠিকমতো খুলবে (UTF-8 BOM)',
                          icon: <FileSpreadsheet className="h-5 w-5" />,
                          onClick: exportAllCsv,
                        },
                        {
                          key: 'copy',
                          label: 'সারাংশের লেখা copy',
                          sub: 'WhatsApp গ্রুপে paste করুন',
                          icon: <FileText className="h-5 w-5" />,
                          onClick: async () => {
                            const ok = await copyText(allText);
                            flash(ok ? 'সারাংশের লেখা copy হয়েছে ✓' : 'Copy করা যায়নি।');
                          },
                        },
                        {
                          key: 'whatsapp',
                          label: 'WhatsApp-এ পাঠান',
                          sub: 'কাকে/কোন গ্রুপে পাঠাবেন বাছুন',
                          icon: <MessageCircle className="h-5 w-5" />,
                          onClick: () => window.open(whatsappUrl(null, allText), '_blank', 'noopener'),
                        },
                        {
                          key: 'print',
                          label: 'প্রিন্ট করুন',
                          icon: <Printer className="h-5 w-5" />,
                          onClick: printAll,
                        },
                      ]}
                    />
                  </div>
                </section>

                {/* 2. filter + search (শুধু পর্দার table; রিপোর্টে সবাই) */}
                <section className={`${CARD} flex flex-wrap items-center justify-between gap-3 p-4 print:hidden`}>
                  <div className="flex rounded-lg border border-somity-border-strong bg-white p-1" role="group" aria-label="বকেয়া filter">
                    {([
                      { key: 'all' as const, label: 'সবাই' },
                      { key: 'due' as const, label: 'বকেয়া আছে' },
                    ]).map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        aria-pressed={allFilter === f.key}
                        onClick={() => setAllFilter(f.key)}
                        className={`min-h-[44px] rounded-md px-4 py-2 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-somity-primary-light ${
                          allFilter === f.key
                            ? 'bg-somity-primary text-white'
                            : 'text-somity-text-secondary hover:bg-somity-surface-muted'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <div className="relative w-full sm:w-80">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-somity-muted" />
                    <input
                      value={allSearch}
                      onChange={(e) => setAllSearch(e.target.value)}
                      placeholder="ID বা নাম দিয়ে খুঁজুন…"
                      aria-label="ID বা নাম দিয়ে খুঁজুন"
                      className="min-h-[44px] w-full rounded-lg border border-somity-border-strong bg-white py-2 pl-9 pr-3 text-sm text-somity-text placeholder:text-somity-muted focus:border-somity-primary-light focus:outline-none focus:ring-2 focus:ring-somity-primary-light/30"
                    />
                  </div>
                </section>

                {/* 3. table */}
                <section className={`${CARD} overflow-hidden print:hidden`}>
                  {visibleRows.length === 0 ? (
                    <p className="p-6 text-center text-sm text-somity-text-secondary">
                      {allRows.length === 0
                        ? 'কোনো সক্রিয় সদস্য পাওয়া যায়নি।'
                        : 'এই filter/search-এ কোনো সদস্য নেই। (রিপোর্ট/export-এ সব সদস্যই থাকবে।)'}
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[720px] text-left text-sm">
                        <thead className="bg-somity-surface-muted text-somity-text-secondary">
                          <tr>
                            <th className="px-4 py-3 font-semibold">সদস্য</th>
                            <th className="px-4 py-3 font-semibold">মাসের অবস্থা</th>
                            <th className="px-4 py-3 text-center font-semibold">বকেয়া মাস</th>
                            <th className="px-4 py-3 text-right font-semibold">টাকা</th>
                            <th className="px-4 py-3 text-center font-semibold">বাটন</th>
                          </tr>
                        </thead>
                        <tbody>
                          {visibleRows.map((r) => {
                            const paid = new Set(r.paidMonths);
                            const hasRowDue = r.dueMonths.length > 0;
                            return (
                              <tr key={r.memberId} className="border-t border-somity-border-soft">
                                <td className="px-4 py-3">
                                  <span className="flex items-center gap-2.5">
                                    <MemberAvatar name={r.memberName ?? '?'} size="sm" />
                                    <span className="min-w-0">
                                      <span className="block truncate font-semibold text-somity-text">
                                        {r.memberName ?? '—'}
                                      </span>
                                      <span className="block text-xs text-somity-text-tertiary">
                                        {r.memberNumber ?? '—'}
                                      </span>
                                    </span>
                                  </span>
                                </td>
                                <td className="px-4 py-3">
                                  <span className="flex gap-1" aria-label={allElapsed.map((k) => `${bnMonthYear(k)} ${paid.has(k) ? 'জমা' : 'বকেয়া'}`).join(', ')}>
                                    {allElapsed.map((key) => (
                                      <span
                                        key={key}
                                        title={`${bnMonthYear(key)} — ${paid.has(key) ? 'জমা' : 'বকেয়া'}`}
                                        className={`h-4 w-4 rounded-sm ${
                                          paid.has(key)
                                            ? 'bg-somity-primary'
                                            : 'bg-somity-due-soft ring-1 ring-inset ring-somity-due-ring'
                                        }`}
                                      />
                                    ))}
                                  </span>
                                </td>
                                <td className={`px-4 py-3 text-center font-bold ${hasRowDue ? 'text-somity-due-dark' : 'text-somity-primary'}`}>
                                  {r.dueMonths.length}
                                </td>
                                <td className={`whitespace-nowrap px-4 py-3 text-right font-bold ${hasRowDue ? 'text-somity-due-dark' : 'text-somity-muted'}`}>
                                  {hasRowDue ? fmtBDT(r.dueAmount) : '—'}
                                </td>
                                <td className="px-4 py-3">
                                  <span className="flex justify-center gap-2">
                                    <LedgerButton onClick={() => openMember(r.memberId, true)}>
                                      নোটিশ
                                    </LedgerButton>
                                    <LedgerButton onClick={() => openMember(r.memberId, false)}>
                                      লেজার
                                    </LedgerButton>
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                {/* রিপোর্ট preview — প্রিন্টের সময় খোলে */}
                {showAllReport && (
                  <section className={`${CARD} p-4 md:p-5`}>
                    <AllDueCard
                      somityName={somityName}
                      rows={allRows}
                      elapsedMonths={allElapsed}
                    />
                  </section>
                )}
                {/* Export node: সব সদস্য, filter/search-এর বাইরে */}
                <div aria-hidden className="pointer-events-none absolute -left-[9999px] top-0 w-[720px]">
                  <AllDueCard
                    ref={allCardRef}
                    somityName={somityName}
                    rows={allRows}
                    elapsedMonths={allElapsed}
                  />
                </div>
              </>
            )}
          </div>
        )}

        {/* ছোট সফল/ব্যর্থ বার্তা */}
        {notice && (
          <div
            role="status"
            aria-live="polite"
            className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-xl bg-somity-ink px-4 py-3 text-center text-sm font-medium text-white shadow-xl print:hidden"
          >
            {notice}
          </div>
        )}
      </div>
    </div>
  );
};
export default MemberLedger;
