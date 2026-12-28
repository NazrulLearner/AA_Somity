// চলমান Cycle-এ সদস্যের সম্পদ: পূর্বের জমা (opening) + এই Cycle-এর মাসিক চাঁদা সঞ্চয় + মুনাফা = মোট সম্পদ।
// পূর্বের জমা মাসিক চাঁদা নয় — আগের Cycle থেকে আনা টাকা, আলাদা করে দেখানো হয়।
// Cycle table না থাকলে (fee-cycles.sql run বাকি) banner দেখায়, ভুয়া সংখ্যা নয়।
import React, { useEffect, useState } from 'react';
import { AlertTriangle, PiggyBank } from 'lucide-react';
import { BN_MONTHS, fmtBDT } from '../../../services/financeInsightsService';
import {
  getActiveCycle,
  getMemberCycleWealth,
  CYCLE_SQL_BANNER_BN,
  type CycleWealth,
  type FeeCycle,
} from '../../contributions/services/feeCycleService';

/** 'YYYY-MM-DD' → 'জুলাই 2026' */
function bnMonthYear(iso: string): string {
  const [y, m] = iso.split('-').map(Number);
  return m >= 1 && m <= 12 ? `${BN_MONTHS[m - 1]} ${y}` : iso.slice(0, 7);
}

const Row: React.FC<{ label: string; sub?: string; value: number; sign?: string }> = ({ label, sub, value, sign }) => (
  <div className="flex items-start justify-between gap-3 py-2">
    <div className="min-w-0">
      <p className="text-sm font-medium text-gray-800">{label}</p>
      {sub && <p className="mt-0.5 text-xs text-gray-500">{sub}</p>}
    </div>
    <p className="shrink-0 text-sm font-semibold text-gray-800">
      {sign ? <span className="mr-1 text-gray-400">{sign}</span> : null}
      {fmtBDT(value)}
    </p>
  </div>
);

type State =
  | { kind: 'loading' }
  | { kind: 'missing-table' }
  | { kind: 'no-active-cycle' }
  | { kind: 'ok'; wealth: CycleWealth };

const CycleWealthCard: React.FC<{
  memberUuid: string;
  /** Parent আগেই wealth এনে থাকলে সেটা দিন — তাহলে আবার fetch হবে না। */
  wealth?: CycleWealth | null;
}> = ({ memberUuid, wealth: wealthProp }) => {
  const [state, setState] = useState<State>(
    wealthProp ? { kind: 'ok', wealth: wealthProp } : { kind: 'loading' },
  );

  useEffect(() => {
    if (wealthProp) {
      setState({ kind: 'ok', wealth: wealthProp });
      return;
    }
    let cancelled = false;
    setState({ kind: 'loading' });
    (async () => {
      try {
        const active = await getActiveCycle();
        if (cancelled) return;
        if (active.missingTable) return setState({ kind: 'missing-table' });
        if (!active.cycle) return setState({ kind: 'no-active-cycle' });
        const wealth = await getMemberCycleWealth(memberUuid);
        if (!cancelled) setState({ kind: 'ok', wealth });
      } catch {
        // Cycle table/service না পেলে ভুয়া সংখ্যা নয় — SQL banner দেখাও।
        if (!cancelled) setState({ kind: 'missing-table' });
      }
    })();
    return () => { cancelled = true; };
  }, [memberUuid, wealthProp]);

  if (state.kind === 'loading') {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
        <div className="h-5 w-5 animate-spin rounded-full border-b-2 border-emerald-600" />
        <p className="text-sm text-gray-500">Cycle-এর সম্পদের হিসাব লোড হচ্ছে…</p>
      </div>
    );
  }

  if (state.kind !== 'ok') {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <div className="text-sm text-amber-800">
          <p className="font-semibold">Cycle-এর হিসাব এখনো চালু হয়নি</p>
          {state.kind === 'missing-table' ? (
            <p>{CYCLE_SQL_BANNER_BN}</p>
          ) : (
            <p>কোনো active Cycle পাওয়া যায়নি। Admin Cycle চালু করলে এখানে পূর্বের জমা, চলমান Cycle সঞ্চয় ও মোট সম্পদ দেখাবে।</p>
          )}
        </div>
      </div>
    );
  }

  const { wealth } = state;
  const cycle: FeeCycle = wealth.cycle;
  const paidCount = wealth.paidMonths.length;
  const dueCount = wealth.dueMonths.length;
  const hasDue = dueCount > 0 || wealth.dueAmount > 0;

  return (
    <section className="rounded-xl border border-emerald-100 bg-white p-4 shadow-sm md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-bold text-gray-800">
          <PiggyBank className="h-5 w-5 text-emerald-600" /> চলমান Cycle-এ সম্পদ
        </h2>
        <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
          Cycle {cycle.cycleNumber} • {bnMonthYear(cycle.startDate)} – {bnMonthYear(cycle.endDate)}
        </span>
      </div>

      <div className="mt-2 divide-y divide-gray-100">
        <Row
          label="পূর্বের জমা (Opening balance)"
          sub="আগের Cycle থেকে আনা টাকা — মাসিক চাঁদা হিসেবে গণনা হয় না"
          value={wealth.openingBalance}
        />
        <Row
          label="চলমান Cycle সঞ্চয়"
          sub={`এই Cycle-এ মাসিক চাঁদা জমা — ${paidCount} মাস পরিশোধিত${wealth.monthlyFee ? ` (মাসে ${fmtBDT(wealth.monthlyFee)})` : ''}`}
          value={wealth.cycleSavings}
          sign="+"
        />
        <Row label="মুনাফা (এই Cycle)" value={wealth.cycleProfit} sign="+" />
      </div>

      {wealth.openingMissing && (
        <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <p>এই সদস্যের পূর্বের জমা (opening balance) এখনো সেট করা হয়নি, তাই মোট সম্পদে ধরা হয়নি। Admin সেট করলেই এখানে যোগ হয়ে দেখাবে।</p>
        </div>
      )}

      <div className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-emerald-600 px-4 py-3 text-white">
        <p className="text-sm font-semibold">মোট সম্পদ</p>
        <p className="text-xl font-bold">{fmtBDT(wealth.totalWealth)}</p>
      </div>
      <p className="mt-1.5 text-xs text-gray-500">মোট সম্পদ = পূর্বের জমা + চলমান Cycle সঞ্চয় + মুনাফা।</p>

      <div className="mt-4 grid grid-cols-3 gap-3">
        <div className="rounded-lg bg-gray-50 p-3 text-center">
          <p className="text-xs text-gray-500">পরিশোধিত মাস</p>
          <p className="mt-1 text-lg font-bold text-emerald-700">{paidCount}</p>
        </div>
        <div className="rounded-lg bg-gray-50 p-3 text-center">
          <p className="text-xs text-gray-500">বকেয়া মাস</p>
          <p className={`mt-1 text-lg font-bold ${hasDue ? 'text-red-600' : 'text-emerald-700'}`}>{dueCount}</p>
        </div>
        <div className="rounded-lg bg-gray-50 p-3 text-center">
          <p className="text-xs text-gray-500">বকেয়া টাকা</p>
          <p className={`mt-1 text-base font-bold sm:text-lg ${hasDue ? 'text-red-600' : 'text-emerald-700'}`}>
            {hasDue ? fmtBDT(wealth.dueAmount) : 'বকেয়া নেই'}
          </p>
        </div>
      </div>
      {dueCount > 0 && (
        <p className="mt-2 text-xs text-red-600">
          বকেয়া মাস: {wealth.dueMonths.map((m) => bnMonthYear(m)).join(', ')}
        </p>
      )}
    </section>
  );
};

export default CycleWealthCard;
