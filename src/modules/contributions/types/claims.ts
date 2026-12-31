// src/modules/contributions/types/claims.ts
// Member fee claim types ("আমি টাকা দিয়েছি, যাচাই করুন")

export type ClaimStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

// NOTE: 'bikash' spelling matches existing FeeTransaction.payType values
export type ClaimMethod = 'bikash' | 'nogod' | 'rocket' | 'bank' | 'cash';

export interface ClaimMonth {
  month: string; // English month name, e.g. 'October' (same as FeePaymentRequest.months)
  year: number;
  amount: number;
}

export interface FeeClaim {
  id: string;
  claimId: string; // CL-2026-001
  memberId: string;
  memberName: string;
  /** Somity member_number (AM002) — staff list-এ members table থেকে যোগ হয়; না পেলে অনুপস্থিত */
  memberNumber?: string;
  months: ClaimMonth[];
  totalAmount: number;
  method: ClaimMethod;
  transactionRef?: string; // bKash/Nagad/Rocket TrxID or bank slip no
  senderNumber?: string;
  bankName?: string;
  collectorName?: string;
  paymentDate: string; // YYYY-MM-DD
  /** Supabase Storage path in private bucket 'fee-claim-proofs' (signed URL দিয়ে দেখতে হয়) */
  proofPath?: string;
  proofName?: string;
  note?: string;
  status: ClaimStatus;
  rejectReason?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  receiptId?: string; // set after approval
  createdAt: string; // ISO
  createdBy?: string;
  /** cash claim এ collector "টাকা পেয়েছি" বলেছে */
  collectorConfirmed?: boolean;
  collectorConfirmedBy?: string;
  collectorConfirmedAt?: string;
}

export type NewFeeClaimInput = Pick<
  FeeClaim,
  | 'memberId' | 'memberName' | 'months' | 'totalAmount' | 'method'
  | 'transactionRef' | 'senderNumber' | 'bankName' | 'collectorName'
  | 'paymentDate' | 'note'
> & {
  /** প্রমাণের ছবি — submit-এর সময় Storage-এ upload হয়; ব্যর্থ হলে submit বন্ধ */
  proofFile?: File | null;
};

export interface ClaimableMonth {
  key: string; // '2026-11'
  month: string; // 'November'
  monthBn: string;
  year: number;
  amount: number;
  // ভবিষ্যতের (advance) মাস claim করা যায় না — approve RPC ভবিষ্যৎ মাস reject করে
  kind: 'due' | 'claimed';
  claimId?: string; // when kind === 'claimed'
}

/** 'none' = ওই মাসে ফি প্রযোজ্য নয় (somity শুরুর আগে) */
export type FeeStripStatus = 'paid' | 'review' | 'due' | 'none';

export interface FeeStripItem {
  key: string;
  label: string; // short Bengali month
  status: FeeStripStatus;
}

export interface FeeSnapshot {
  monthlyFee: number;
  strip: FeeStripItem[];
  dueMonths: ClaimableMonth[];
  dueAmount: number;
  reviewAmount: number; // amount in pending claims
}

export interface ClaimStats {
  pendingCount: number;
  pendingAmount: number;
  approvedTodayCount: number;
  approvedTodayAmount: number;
  approvedMonthAmount: number;
  /** cash claim যেগুলো collector এখনো confirm করনি */
  cashAwaitingConfirmCount: number;
}

export interface ClaimListFilter {
  status?: ClaimStatus;
  /** collector scope: শুধু এই নামের cash claim */
  collectorName?: string;
}

export interface ClaimFormValues {
  method: ClaimMethod;
  transactionRef: string;
  senderNumber: string;
  bankName: string;
  collectorName: string;
  paymentDate: string;
  note: string;
  proofName: string;
}

export const CLAIM_FORM_INITIAL: ClaimFormValues = {
  method: 'bikash',
  transactionRef: '',
  senderNumber: '',
  bankName: '',
  collectorName: '',
  paymentDate: new Date().toISOString().split('T')[0],
  note: '',
  proofName: '',
};
