// হিসাব মিলানো (reconciliation) — শুধু দেখা।
// হিসাবের নিয়ম: deposit/transfer_in = +, withdrawal/transfer_out = −।
// প্রতিটি হিসাবের লেনদেনের যোগফলের সঙ্গে current_balance তুলনা করা হয়।
import React, { useEffect, useMemo, useState } from 'react';
import { fetchFinanceData, fmtBDT, type FinanceData } from '../../../services/financeInsightsService';
import { fetchBankAccounts, fetchBankTransactions, fmtDate,
  type BankAccountRow, type BankTxRow } from '../../../services/basicPagesService';
import { PageShell, Loading, StatCard, StatGrid, CardList, DataGate } from '../../../components/BasicPage';

const sign = (type: string) =>
  ['withdrawal', 'transfer_out'].includes(type) ? -1 : 1;

const Reconciliation: React.FC = () => {
  const [data, setData] = useState<FinanceData | null>(null);
  const [accounts, setAccounts] = useState<BankAccountRow[] | null>(null);
  const [bankTx, setBankTx] = useState<BankTxRow[]>([]);
  useEffect(() => {
    fetchFinanceData().then(setData);
    fetchBankAccounts().then((r) => setAccounts(r.rows));
    fetchBankTransactions().then((r) => setBankTx(r.rows));
  }, []);
  const view = useMemo(() => {
    if (!data || !accounts) return null;
    const perAccount = accounts.map((a) => {
      const txs = bankTx.filter((t) => t.bank_account_id === a.id);
      const txSum = txs.reduce((sum, t) => sum + sign(t.type) * t.amount, 0);
      return { account: a, txCount: txs.length, txSum, diff: a.current_balance - txSum,
        unreconciled: txs.filter((t) => !t.is_reconciled).length };
    });
    const verified = data.deposits.filter((d) => d.status === 'verified' || d.status === 'completed' || d.status === 'approved');
    const pending = data.deposits.filter((d) => !verified.includes(d) && d.status !== 'rejected');
    return { perAccount, verified, pending,
      unreconciledTotal: bankTx.filter((t) => !t.is_reconciled).length };
  }, [data, accounts, bankTx]);
  if (!data || !accounts || !view) return <Loading />;
  return (
    <PageShell title="হিসাব মিলানো" subtitle="ব্যাংক ব্যালেন্সের সঙ্গে লেনদেনের যোগফল মিলিয়ে দেখা — শুধু দেখার জন্য।">
      <DataGate unavailable={data.dataUnavailable} errorMessage={data.errorMessage}>
        <div className="rounded-xl border border-gray-100 bg-white p-4 text-sm text-gray-600 shadow-sm">
          হিসাবের নিয়ম: জমা (deposit / transfer_in) যোগ (+), উত্তোলন (withdrawal / transfer_out) বিয়োগ (−)।
          পার্থক্য শূন্য না হলে বুঝতে হবে কিছু লেনদেন রেকর্ড হয়নি বা opening balance আলাদা ছিল।
        </div>
        <StatGrid>
          <StatCard title="মিলানো হয়নি এমন লেনদেন" value={String(view.unreconciledTotal)} sub="is_reconciled = false" />
          <StatCard title="যাচাইকৃত ডিপোজিট" value={String(view.verified.length)}
            sub={fmtBDT(view.verified.reduce((a, d) => a + d.amount, 0))} />
          <StatCard title="অপেক্ষমাণ ডিপোজিট" value={String(view.pending.length)}
            sub={fmtBDT(view.pending.reduce((a, d) => a + d.amount, 0))} />
        </StatGrid>
        <h2 className="text-base font-semibold text-gray-800">হিসাব অনুযায়ী মিল</h2>
        <CardList emptyMessage="কোনো ব্যাংক হিসাব পাওয়া যায়নি।"
          rows={view.perAccount.map((p) => ({ key: p.account.id, title: p.account.name,
            sub: `ব্যালেন্স ${fmtBDT(p.account.current_balance)} · লেনদেনের যোগফল ${fmtBDT(p.txSum)} (${p.txCount}টি) · মিলানো বাকি ${p.unreconciled}টি`,
            right: fmtBDT(p.diff), rightSub: 'পার্থক্য',
            badge: p.diff === 0 ? 'মিলেছে' : 'পার্থক্য আছে' }))} />
        {view.pending.length > 0 && (
          <>
            <h2 className="text-base font-semibold text-gray-800">অপেক্ষমাণ ডিপোজিট</h2>
            <CardList emptyMessage=""
              rows={view.pending.map((d) => ({ key: d.id,
                title: d.bank_account_name ?? 'ব্যাংক জমা',
                sub: `${fmtDate(d.date)} · অবস্থা: ${d.status ?? '—'}`,
                right: fmtBDT(d.amount) }))} />
          </>
        )}
      </DataGate>
    </PageShell>
  );
};
export default Reconciliation;
