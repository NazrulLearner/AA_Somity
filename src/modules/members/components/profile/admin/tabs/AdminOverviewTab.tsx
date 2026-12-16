// src/modules/members/components/profile/admin/tabs/AdminOverviewTab.tsx
import React, { useMemo } from 'react';
import { BarChart3, CreditCard, DollarSign, FileText, HandCoins, PhoneCall, UserCheck, Users } from 'lucide-react';
import type { MemberProfileFullData } from '../../../../types/profile';
import type { FeeSnapshot, FeeStripStatus } from '../../../../../contributions/types/claims';
import { formatDateBD, formatCurrency, getStatusBadge } from '../../helpers';
import { EmptyNote, Pill, SelfCard } from '../../self/SelfUi';

const money = (n?: number) => (n ?? 0).toLocaleString('en-US');

type StripUIEntry = { label: string; cls: string };
const STRIP_UI: Record<FeeStripStatus, StripUIEntry> = {
  paid:   { label: 'Paid',    cls: 'border-green-200 bg-green-50 text-green-800' },
  review: { label: 'Reviewing', cls: 'border-blue-200 bg-blue-50 text-blue-800' },
  due:    { label: 'Due',     cls: 'border-amber-300 bg-amber-50 text-amber-900' },
  none:   { label: '—',  cls: 'border-gray-200 bg-gray-50 text-gray-400' },
};

interface Props {
  data: MemberProfileFullData;
  /** Monthly fee snapshot loaded from claimService */
  snapshot: FeeSnapshot | null;
  onPrintId?: () => void;
  canPrintId?: boolean;
}

const Row: React.FC<{ k: string; v: React.ReactNode; valueCls?: string }> = ({ k, v, valueCls = '' }) => (
  <div className="flex items-baseline justify-between gap-3 border-b border-gray-100 py-2.5 last:border-0">
    <dt className="text-sm text-gray-500">{k}</dt>
    <dd className={`text-right text-sm font-semibold text-gray-900 ${valueCls}`}>{v}</dd>
  </div>
);

const AdminOverviewTab: React.FC<Props> = ({ data, snapshot, onPrintId, canPrintId }) => {
  const per = data.personal;

  // Derive active loan list from data.financing
  const loans = useMemo(() =>
    (data.financing ?? [])
      .filter((f) => f.status === 'active')
      .map((f) => ({
        id: f.loanId,
        name: f.productType,
        amount: f.sanctionedAmount ?? f.disbursedAmount,
        remainingBalance: f.remainingBalance,
        paidInstallments: f.paidInstallments,
        totalInstallments: f.totalInstallments,
        nextInst: f.installments.find((i) => i.status !== 'paid'),
      })),
    [data.financing],
  );

  // Derive investments from data.investments
  const investments = useMemo(() =>
    (data.investments ?? []).map((inv) => ({
      id: inv.investmentId,
      investmentType: inv.schemeName,
      investedAmount: inv.investedAmount,
      profitEarned: inv.profitEarned,
    })),
    [data.investments],
  );

  const nominations = useMemo(
    () => [
      {
        name: per?.nomineeName ?? '',
        nid: per?.nomineeNid ?? '',
        relation: per?.nomineeRelation ?? '',
      },
    ].filter((n) => n.name),
    [per],
  );

  const recentTxns = data.recentTransactions ?? [];
  const reviewAmount = snapshot?.reviewAmount ?? 0;
  const dueAmount = snapshot?.dueAmount ?? 0;

  return (
    <section className="space-y-5">
      {/* Top action row */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-gray-900">Member Overview</h2>
        <div className="flex items-center gap-2">
          {canPrintId && (
            <button
              type="button"
              onClick={onPrintId}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:pointer-events-none disabled:opacity-50"
            >
              <FileText size={16} /> Print ID Card
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          {
            label: 'Due Amount',
            value: `৳${money(dueAmount)}`,
            sub: `${snapshot?.dueMonths.length ?? 0} month(s) pending`,
            cls: 'border-red-100 bg-red-50/50',
          },
          {
            label: 'Savings Balance',
            value: `৳${money(per?.totalSavings)}`,
            sub: `${(data.savings?.pendingClaims ?? []).length} claim(s)`,
            cls: 'border-green-100 bg-green-50/50',
          },
          {
            label: 'Active Loan',
            value: `৳${money(loans.length > 0 ? loans[0].remainingBalance : 0)}`,
            sub: loans.length > 0 ? loans[0].name : 'None',
            cls: 'border-blue-100 bg-blue-50/50',
          },
          {
            label: 'Investments',
            value: investments.length > 0
              ? `৳${money(investments.reduce((s, i) => s + i.investedAmount, 0))}`
              : 'None',
            sub: `${investments.length} scheme(s) · ৳${money(investments.reduce((s, i) => s + i.profitEarned, 0))} profit`,
            cls: 'border-violet-100 bg-violet-50/50',
          },
        ].map((card) => (
          <div key={card.label} className={`rounded-2xl border p-4 ${card.cls}`}>
            <p className="text-xs text-gray-500 mb-1">{card.label}</p>
            <p className="text-lg font-bold text-gray-900">{card.value}</p>
            <p className="text-xs text-gray-400 mt-0.5">{card.sub}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-start gap-5">
        {/* Main column */}
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-5">

          {/* ---- Fee Strip ---- */}
          <SelfCard
            title="Monthly Fee Status"
            right={snapshot && (
              <span className="text-sm text-gray-500">
                Last 12 months &middot; Monthly fee ৳{money(snapshot.monthlyFee)}
              </span>
            )}
          >
            {snapshot ? (
              <>
                <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                  {snapshot.strip.map((m) => (
                    <li
                      key={m.key}
                      className={`flex flex-col items-center rounded-xl border px-1 py-2 ${STRIP_UI[m.status].cls}`}
                    >
                      <span className="text-sm font-semibold">{m.label}</span>
                      <span className="hidden text-[11px] sm:block">{STRIP_UI[m.status].label}</span>
                    </li>
                  ))}
                </ul>
                {dueAmount > 0 && (
                  <p className="mt-3 rounded-xl bg-amber-100 px-4 py-3 text-sm font-semibold text-amber-950">
                    {snapshot.dueMonths.length} month(s) outstanding &middot; Total ৳{money(dueAmount)}
                    {snapshot.dueMonths.map((m) => m.month).join(', ') && (
                      <span className="ml-1 opacity-75">({snapshot.dueMonths.map((m) => m.month).join(', ')})</span>
                    )}
                  </p>
                )}
                {reviewAmount > 0 && (
                  <p className="mt-2 text-sm text-blue-800">
                    ৳{money(reviewAmount)} in claims awaiting review.
                  </p>
                )}
              </>
            ) : (
              <EmptyNote>Loading fee data…</EmptyNote>
            )}
          </SelfCard>

          {/* ---- Recent Transactions ---- */}
          <SelfCard title="Recent Transactions">
            {recentTxns.length === 0 ? (
              <EmptyNote>No transactions recorded yet.</EmptyNote>
            ) : (
              <ul className="divide-y divide-gray-100">
                {recentTxns.slice(0, 5).map((t) => {
                  const st = getStatusBadge(t.status);
                  const isIncoming = t.type.includes('জম') || t.type.includes('ক্রreডিট');
                  return (
                    <li key={t.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-gray-900">{t.type}</p>
                        <p className="text-xs text-gray-500">
                          {formatDateBD(t.date)} &middot; <span className="font-mono">{t.id}</span>
                        </p>
                      </div>
                      <div className="flex flex-shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                        <span className={`font-bold ${isIncoming ? 'text-green-700' : 'text-red-600'}`}>
                          {isIncoming ? '+' : '−'}{formatCurrency(t.amount)}
                        </span>
                        <Pill cls={`${st.bg} ${st.text}`}>{st.label}</Pill>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </SelfCard>
        </div>

        {/* Sidebar */}
        <aside className="flex min-w-0 flex-[1_1_320px] flex-col gap-5">

          {/* ---- Active Loan ---- */}
          <SelfCard
            title="Active Loan"
            right={loans.length > 0 && <Pill cls="bg-blue-100 text-blue-800">Ongoing</Pill>}
          >
            {loans.length > 0 ? (() => {
              const loan = loans[0];
              const pct = loan.totalInstallments > 0
                ? Math.round((loan.paidInstallments / loan.totalInstallments) * 100)
                : 0;
              return (
                <>
                  <p className="text-xs text-gray-500">
                    <span className="font-mono">{loan.id}</span> &middot; {loan.name}
                  </p>
                  <p className="mt-2 text-3xl font-bold">
                    ৳{money(loan.remainingBalance)} <span className="text-sm font-normal text-gray-500">remaining</span>
                  </p>
                  <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-gray-200">
                    <div
                      className="h-full rounded-full bg-green-700 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="mt-1.5 flex justify-between text-xs text-gray-500">
                    <span>{loan.paidInstallments} / {loan.totalInstallments} installments paid</span>
                    {loan.nextInst && (
                      <span>
                        Next: {formatDateBD(loan.nextInst.dueDate)} &middot; ৳{money(loan.nextInst.amount)}
                      </span>
                    )}
                  </div>
                </>
              );
            })() : (
              <EmptyNote>No active loan.</EmptyNote>
            )}
          </SelfCard>

          {/* ---- Nominee ---- */}
          <SelfCard title="Nominee & Emergency Contact">
            {(nominations.length > 0 || per?.alternatePhone || per?.emergencyContactName || per?.emergencyContactPhone) ? (
              <dl>
                {nominations.length > 0 && (
                  <Row k="Nominee" v={`${nominations[0].name} (${nominations[0].relation})`} />
                )}
                {nominations[0]?.nid && <Row k="NID Number" v={<span className="font-mono">{nominations[0].nid}</span>} />}
                {per?.alternatePhone && (
                  <Row
                    k="Alt phone"
                    v={<a href={`tel:${per.alternatePhone}`} className="hover:underline">{per.alternatePhone}</a>}
                  />
                )}
                {(per?.emergencyContactName || per?.emergencyContactPhone) && (
                  <Row
                    k="Emergency"
                    v={`${per.emergencyContactName || '—'}${per.emergencyContactRelation ? ` (${per.emergencyContactRelation})` : ''}`}
                  />
                )}
                {per?.emergencyContactPhone && (
                  <Row
                    k="Emergency phone"
                    v={<a href={`tel:${per.emergencyContactPhone}`} className="hover:underline">{per.emergencyContactPhone}</a>}
                  />
                )}
              </dl>
            ) : (
              <EmptyNote>No nominee registered.</EmptyNote>
            )}
          </SelfCard>

          {/* ---- Investments ---- */}
          <SelfCard title="Investments">
            {investments.length > 0 ? (
              <dl>
                {investments.map((inv) => (
                  <React.Fragment key={inv.id}>
                    <Row k="Type" v={inv.investmentType} />
                    <Row k="Invested" v={formatCurrency(inv.investedAmount)} />
                    <Row k="Profit earned" v={formatCurrency(inv.profitEarned)} valueCls="!text-green-700" />
                  </React.Fragment>
                ))}
                <Row
                  k="Total invested"
                  v={formatCurrency(investments.reduce((s, i) => s + i.investedAmount, 0))}
                />
                <Row
                  k="Total profit"
                  v={formatCurrency(investments.reduce((s, i) => s + i.profitEarned, 0))}
                  valueCls="!text-green-700"
                />
              </dl>
            ) : (
              <EmptyNote>No investments recorded.</EmptyNote>
            )}
          </SelfCard>
        </aside>
      </div>

      {/* ---- Quick Info Grid ---- */}
      <SelfCard title="Quick Info">
        <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <Row k="Email" v={per?.email ?? '—'} />
          <Row k="Mobile" v={per?.phone ?? '—'} />
          <Row k="Joined" v={per?.joinDate ? formatDateBD(per.joinDate) : '—'} />
          <Row k="Position" v={per?.position ?? '—'} />
          <Row k="Membership" v={per?.membershipType ?? '—'} />
          <Row k="Shares" v={`${per?.shareCount ?? 0} shares (৳${money(per?.totalShareValue)})`} />
          <Row k="Total Savings" v={formatCurrency(per?.totalSavings)} />
          <Row k="Outstanding Fees" v={formatCurrency(dueAmount)} valueCls="!text-red-700" />
        </dl>
      </SelfCard>

      {/* ---- Financing History ---- */}
      {(data.financing ?? []).length > 0 && (
        <SelfCard title="Financing History">
          <ul className="divide-y divide-gray-100">
            {(data.financing as any[]).slice(-10).reverse().map((t: any) => {
              const approved = t.status === 'approved' || t.status === 'disbursed' || t.status === 'paid';
              return (
                <li key={t.loanId} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-gray-900">
                      {t.productType} &middot; <span className="font-mono text-xs text-gray-400">{t.loanId}</span>
                    </p>
                    <p className="text-xs text-gray-500">
                      {formatDateBD(String(t.disbursedDate || t.createdAt || ''))} &middot; {t.status}
                    </p>
                  </div>
                  <span className={`flex-shrink-0 font-bold ${approved ? 'text-green-700' : 'text-amber-700'}`}>
                    {approved ? '+' : '−'}{formatCurrency(t.disbursedAmount ?? t.sanctionedAmount ?? 0)}
                  </span>
                </li>
              );
            })}
          </ul>
        </SelfCard>
      )}
    </section>
  );
};

export default AdminOverviewTab;
