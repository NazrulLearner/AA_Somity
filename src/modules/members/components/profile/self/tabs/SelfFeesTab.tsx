// src/modules/members/components/profile/self/tabs/SelfFeesTab.tsx
import React, { useMemo } from 'react';
import { Download, Trash2, RotateCcw } from 'lucide-react';
import type { MemberProfileFullData } from '../../../../types/profile';
import type { FeeClaim } from '../../../../../contributions/types/claims';
import { CLAIM_STATUS_UI } from '../../../../../contributions/utils/claimHelpers';
import { formatCurrency, formatDateBD, getStatusBadge } from '../../helpers';
import { EmptyNote, Pill, SelfCard, TableWrap, Td, Th } from '../SelfUi';

interface Props {
  data: MemberProfileFullData;
  claims: FeeClaim[];
  onSubmitClaim?: () => void;
  onWithdraw?: (claimId: string) => void;
  onResubmit?: (claimId: string) => void;
}

const SelfFeesTab: React.FC<Props> = ({ data, claims, onSubmitClaim, onWithdraw, onResubmit }) => {
  const byMonth = useMemo(() => {
    const m: Record<string, FeeClaim[]> = {};
    for (const c of claims) {
      const key = `${c.months[0].month}-${c.months[0].year}`;
      (m[key] ??= []).push(c);
    }
    return Object.entries(m).sort((a, b) => b[0].localeCompare(a[0]));
  }, [claims]);

  const handleWithdraw = (claimId: string) => {
    onWithdraw?.(claimId);
    // Simple toast feedback; replace with proper toast system
    console.log(`Claim withdrawn: ${claimId}`);
  };

  return (
    <div className="space-y-6">
      {/* Claims Section */}
      <SelfCard
        title="Paid but didn't get receipt?"
        subtitle="If you paid via bKash, Nagad, bank transfer, or cash to collector and haven't received a receipt, submit a claim."
        right={
          <button onClick={onSubmitClaim} className="min-h-[44px] rounded-xl bg-green-700 px-4 text-sm font-semibold text-white hover:bg-green-800">
            Submit New Claim
          </button>
        }
      >
        {claims.length === 0 ? (
          <EmptyNote>No claims submitted.</EmptyNote>
        ) : (
          <TableWrap minWidth={640}>
            <thead>
              <tr>
                <Th>Claim ID</Th>
                <Th>Months</Th>
                <Th right>Amount</Th>
                <Th>Method & Ref</Th>
                <Th>Status</Th>
                <Th>Notes</Th>
                <Th>Actions</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {claims.map((c) => (
                <tr key={c.claimId} className="group hover:bg-green-50/20">
                  <Td>
                    <span className="font-mono text-xs">{c.claimId}</span>
                    <p className="text-[10px] text-gray-400">Receipt {c.receiptId}</p>
                  </Td>
                  <Td>
                    <div className="flex flex-wrap gap-1">
                      {c.months.map((m) => (
                        <span key={`${m.month}-${m.year}`} className="inline-flex items-center rounded-md bg-gray-100 px-2 py-0.5 text-xs font-medium">
                          {m.month.slice(0, 3)} {m.year}
                        </span>
                      ))}
                    </div>
                    <p className="mt-1 text-xs text-gray-400">Usually verified within 24 hours.</p>
                  </Td>
                  <Td right bold>{formatCurrency(c.totalAmount)}</Td>
                  <Td>
                    <p className="text-xs font-medium">{c.method}</p>
                    <p className="font-mono text-[10px] text-gray-400">{c.transactionRef || '—'}</p>
                  </Td>
                  <Td><Pill cls={CLAIM_STATUS_UI[c.status].cls}>{CLAIM_STATUS_UI[c.status].label}</Pill></Td>
                  <Td muted>{c.note || '—'}</Td>
                  <Td>
                    <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      {c.status === 'pending' && onWithdraw && (
                        <button
                          onClick={() => handleWithdraw(c.claimId)}
                          aria-label="Withdraw claim"
                          className="p-1.5 rounded-lg text-red-500 hover:bg-red-50"
                          title="Withdraw"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                      {c.status === 'rejected' && onResubmit && (
                        <button
                          onClick={() => onResubmit(c.claimId)}
                          aria-label="Resubmit claim"
                          className="p-1.5 rounded-lg text-blue-500 hover:bg-blue-50"
                          title="Resubmit"
                        >
                          <RotateCcw size={14} />
                        </button>
                      )}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </SelfCard>

      {/* Payment History */}
      <SelfCard title="Fee Payment History">
        {data.fees.length === 0 ? (
          <EmptyNote>No payments yet.</EmptyNote>
        ) : (
          <TableWrap minWidth={560}>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th>Month</Th>
                <Th>Receipt</Th>
                <Th>Method</Th>
                <Th right>Amount</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {data.fees.map((f) => (
                <tr key={f.id} className="hover:bg-green-50/20">
                  <Td>{formatDateBD(f.paymentDate)}</Td>
                  <Td><span className="inline-flex items-center rounded-md bg-gray-100 px-2 py-0.5 text-xs font-medium">{f.period}</span></Td>
                  <Td>
                    <span className="font-mono text-xs">{f.receiptNo}</span>
                  </Td>
                  <Td>{f.method || '—'}</Td>
                  <Td right bold>{formatCurrency(f.amount)}</Td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </SelfCard>
    </div>
  );
};

export default SelfFeesTab;
