// src/modules/members/types/profile.ts
// Member profile page এর data shape (Firestore থেকে memberProfileService এখানতে map কর্বে)

export interface ProfileKPI {
  dueAmount: number;            // বকেয়া মাসিক ফি পরিমাণ
  contributionBalance: number;  // মোট জমা/অগ্রিম ফি
  loanBalance: number;          // সক্রিয় ঋণের শেয਼ balances
  investmentRoi: number;        // বিনিয়োগ লভ্যাংশ (%)
}

export interface OverviewTransaction {
  id: string;
  type: string;
  amount: number;
  date: string;
  status: 'paid' | 'pending' | 'completed';
  account: string;
}

/* ── Sub-types for Personal Information ─────────────────────────── */

export interface NomineeInformation {
  name: string;
  relation: string;
  nid?: string;
  phone?: string;
  address?: string;
  dateOfBirth?: string;
  photoUrl?: string;
  share?: number;
}

export interface AddressDetail {
  country?: string;
  division: string;
  district: string;
  upazila?: string;
  union?: string;
  village?: string;
  presentAddress: string;
  permanentAddress?: string;
  sameAsPresent?: boolean;
}

export interface VerificationInfo {
  status: 'verified' | 'unverified' | 'pending';
  verifiedAt?: string;
  verifiedBy?: string;
}

export interface SystemMetadata {
  uid?: string;
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
  deletedAt?: string;
  deletedBy?: string;
  isDeleted?: boolean;
}

export interface FinancialInformation {
  totalSavings?: number;
  activeLoanBalance?: number;
  currentLoanBalance?: number;
  dueAmount?: number;
  monthlyDueAmount?: number;
  totalFeesPaid?: number;
  totalLoanPaid?: number;
  totalPendingAmount?: number;
  totalPendingMonths?: number;
  isLoanActive?: boolean;
  lastLoanAmount?: number;
  lastLoanDate?: string;
  lastFeePaidMonth?: string;
  lastFeePaidYear?: string;
  lastFeeReceiptId?: string;
}

/* ── Main interfaces ────────────────────────────────────────────── */

export interface PersonalInformation {
  /* A. Basic Personal */
  memberId: string;
  fullName: string;
  fullNameEn: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  dob?: string;
  gender: string;
  bloodGroup: string;
  occupation: string;
  nidNumber: string;
  photoUrl?: string;

  /* B. Contact */
  phone: string;
  alternatePhone?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyContactRelation?: string;
  email: string;

  /* C. Family */
  fatherName: string;
  motherName: string;
  spouseName?: string;

  /* D. Nominee */
  nomineeName: string;
  nomineeRelation: string;
  nomineeNid?: string;
  nomineePhone?: string;
  nomineeAddress?: string;
  nomineeDob?: string;
  nomineePhotoUrl?: string;
  nomineeShare?: number;

  /* E. Address */
  presentAddress: string;
  permanentAddress: string;
  addressCountry?: string;
  addressDivision?: string;
  addressDistrict?: string;
  addressUpazila?: string;
  addressUnion?: string;
  addressVillage?: string;
  addressSameAsPresent?: boolean;

  /* F. Membership */
  joinDate: string;
  membershipType: string;
  position: string;
  role: string;
  status: 'active' | 'inactive' | 'pending';
  referenceMemberId?: string;
  shareCount?: number;
  perShareFee?: number;
  monthlyFee?: number;
  totalShareValue?: number;

  /* G. Financial */
  totalSavings?: number;
  activeLoanBalance?: number;
  currentLoanBalance?: number;
  dueAmount?: number;
  monthlyDueAmount?: number;
  totalFeesPaid?: number;
  totalLoanPaid?: number;
  totalPendingAmount?: number;
  totalPendingMonths?: number;
  isLoanActive?: boolean;
  lastLoanAmount?: number;
  lastLoanDate?: string;
  lastFeePaidMonth?: string;
  lastFeePaidYear?: string;
  lastFeeReceiptId?: string;

  /* H. Verification */
  verificationStatus?: string;
  verifiedAt?: string;
  verifiedBy?: string;

  /* I. System Metadata */
  uid?: string;
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
  deletedAt?: string;
  deletedBy?: string;
  isDeleted?: boolean;
}

export interface SavingsShareItem {
  id: string;
  date: string;
  receiptId: string;
  monthYear: string;
  shareAmount: number;
  monthlySavings: number;
  totalPaid: number;
  paymentMethod: string;
  collectorName: string;
  status: 'confirmed' | 'pending';
}

export interface PendingClaim {
  claimId: string;
  date: string;
  amount: number;
  paymentMethod: string;
  transactionRef: string;
  bankName: string;
  note: string;
  status: 'pending_review' | 'rejected';
}

export interface FeePayment {
  id: string;
  receiptNo: string;
  feeType: string;
  period: string;
  amount: number;
  paymentDate: string;
  method: string;
  status: 'approved' | 'pending' | 'rejected';
  verifiedBy?: string;
}

export interface FinancingItem {
  loanId: string;
  productType: string;
  sanctionedAmount: number;
  disbursedAmount: number;
  totalPaid: number;
  remainingBalance: number;
  monthlyInstallment: number;
  totalInstallments: number;
  paidInstallments: number;
  sanctionDate: string;
  status: 'active' | 'completed' | 'pending';
  installments: Array<{
    installmentNo: number;
    dueDate: string;
    amount: number;
    paidDate?: string;
    status: 'paid' | 'due' | 'overdue';
  }>;
}

export interface InvestmentItem {
  investmentId: string;
  schemeName: string;
  investedAmount: number;
  shareCount: number;
  shareValue: number;
  profitEarned: number;
  profitRate: number;
  startDate: string;
  maturityDate: string;
  status: 'active' | 'matured';
  profitHistory: Array<{
    period: string;
    profitAmount: number;
    distributionDate: string;
  }>;
}

export interface LedgerAccountSummary {
  accountCode: string;
  accountName: string;
  accountType: 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'Expense';
  balance: number;
}

export interface LedgerEntryItem {
  entryNo: string;
  date: string;
  voucherNo: string;
  description: string;
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  postedBy: string;
}

export interface ProfileDocument {
  id: string;
  title: string;
  category: 'contract' | 'statement' | 'receipt' | 'nid' | 'form';
  fileType: 'pdf' | 'png' | 'doc';
  fileSize: string;
  uploadDate: string;
  downloadUrl: string;
}

export interface ProfileActivityLog {
  id: string;
  timestamp: string;
  action: string;
  category: 'auth' | 'profile_update' | 'payment_claim' | 'view';
  details: string;
  ipAddress: string;
}

export interface MemberProfileFullData {
  memberId: string;
  lastUpdated: string;
  kpis: ProfileKPI;
  recentTransactions: OverviewTransaction[];
  personal: PersonalInformation;
  savings: {
    totalShares: number;
    shareValue: number;
    totalShareCapital: number;
    totalSavingsBalance: number;
    monthsUpToDate: number;
    history: SavingsShareItem[];
    pendingClaims: PendingClaim[];
  };
  fees: FeePayment[];
  financing: FinancingItem[];
  investments: InvestmentItem[];
  /** All claims for this member from feeClaims collection (admin + self views use this) */
  claims: import('../../contributions/types/claims').FeeClaim[];
  accountsLedger: {
    chartSummary: LedgerAccountSummary[];
    ledgerEntries: LedgerEntryItem[];
  };
  documents: ProfileDocument[];
  activities: ProfileActivityLog[];
}
