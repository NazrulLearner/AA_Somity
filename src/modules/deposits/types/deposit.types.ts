// src/modules/deposits/types/deposit.types.ts
// Deposits module — টাইপ ডেফিনিশন
// Master Plan §4.3, §9.1–§9.3: Contribution → Bank Deposit + Verification workflow
// Supabase migration: removed Firebase Timestamp, using ISO string dates

export type DepositSource = 'cashier' | 'collector' | 'member_direct' | 'office';

export type DepositStatus = 'pending_verification' | 'verified' | 'rejected';

export interface Deposit {
  id: string;
  depositNo: string;              // e.g. DEP_0001
  date: string;                  // ISO string (BD timezone)
  source: DepositSource;         // কোথায় থেকে জমা হচ্ছে
  collectorId?: string;          // collector হলে
  collectorName?: string;
  memberIds?: string[];          // কোন সদস্যদের contribution জমা দেওয়া হলো
  amount: number;
  bankAccountId?: string;
  bankAccountName?: string;
  reference?: string;            // bank slip / transaction no
  contributionIds?: string[];    // linked contribution docs
  status: DepositStatus;
  verifiedBy?: string;
  verifiedAt?: string;
  notes?: string;
  createdAt?: string;            // ISO string timestamp
  createdBy?: string;
  updatedAt?: string;            // ISO string timestamp
}

/**
 * Service fetch রেসাল্ট — owner pattern:
 * Firebase থেকে data না পেলে `dataUnavailable: true` হয়,
 * UI তখন "Data Unavailable" state দেখায় এবং mock/sample data দেখায় (স্পষ্টভাবে labeled)
 */
export interface DepositFetchResult {
  data: Deposit[];
  dataUnavailable: boolean;
  error?: string;
}

export interface DepositSummary {
  totalDeposits: number;
  totalAmount: number;
  todayAmount: number;
  pendingVerification: number;
}
