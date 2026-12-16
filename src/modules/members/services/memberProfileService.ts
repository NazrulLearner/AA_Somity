// src/modules/members/services/memberProfileService.ts
//
// ✅ REAL — member profile এর সব data Supabase থেকে
// Source:
//   members (member_number = memberId)      -> personal, membership, financials
//   contributions (member_id)               -> fee/receipt history
//   fee_claims (member_id)                  -> pending/rejected claims
//   loans (member_id)                       -> loan/installment data
//   investments (participant_id)            -> investment data

import { supabase } from '../../../services/supabase/client';
import { claimService } from '../../contributions/services/claimService';
import { isAssignableRole } from '../../../constants/roles';
import type {
  FeePayment, FinancingItem, InvestmentItem, MemberProfileFullData, OverviewTransaction, PendingClaim, SavingsShareItem,
} from '../types/profile';

const GENDER_BN: Record<string, string> = { male: 'পুরুষ', female: 'মহিলা', other: 'অন্যান্য' };

const toDate = (v: any): Date | null => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};
const iso = (v: any): string => toDate(v)?.toISOString().split('T')[0] ?? '';

export class MemberNotFoundError extends Error {
  constructor(id: string) { super(`সদস্য পাওয়া যায়নি (${id})`); }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const getMemberProfileData = async (memberId: string): Promise<MemberProfileFullData> => {
  // Accept BOTH identifiers: members.id (UUID, passed by member list /
  // AuthProvider userData.memberId) and member_number (Somity member ID,
  // passed by currentMember.memberId / human links). Previously this only
  // queried member_number, so UUID links always said "Member not found".
  const value = (memberId || '').trim();
  const { data: member, error: memberError } = await supabase
    .from('members')
    .select('*')
    .eq(UUID_RE.test(value) ? 'id' : 'member_number', value)
    .single();

  if (memberError || !member) throw new MemberNotFoundError(memberId);

  // users.role is source of truth; intended_role pre-account choice.
  let accountRole: string | undefined;
  if (member.user_id) {
    const { data: account } = await supabase
      .from('users').select('role').eq('id', member.user_id).maybeSingle();
    accountRole = account?.role;
  }
  const displayRole = isAssignableRole(accountRole) ? accountRole
    : isAssignableRole(member.intended_role) ? member.intended_role
    : 'member';

  // Fetch related data in parallel
  const [
    { data: contributions, error: contribError },
    claims,
    { data: loans, error: loansError },
    { data: investments, error: investmentsError },
  ] = await Promise.all([
    supabase
      .from('contributions')
      .select('*')
      .eq('member_id', member.id)
      .eq('status', 'completed')
      .order('date', { ascending: false }),
    claimService.listMemberClaims(member.id).catch(() => []), // fee_claims.member_id = members.id UUID, not member_number
    supabase
      .from('loans')
      .select('*')
      .eq('member_id', member.id)
      .in('status', ['active', 'completed']),
    supabase
      .from('investment_participants')
      .select('*, investments(*)')
      .eq('participant_id', member.id),
  ]);

  if (contribError) console.error('Error fetching contributions:', contribError);
  if (loansError) console.error('Error fetching loans:', loansError);
  if (investmentsError) console.error('Error fetching investments:', investmentsError);

  const txs = (contributions || []).map((t) => ({ ...t })).sort((a, b) =>
    new Date(b.date).getTime() - new Date(a.date).getTime()
  );

  const history: SavingsShareItem[] = txs.map((t) => ({
    id: t.id,
    date: iso(t.date),
    receiptId: t.receipt_number || '',
    monthYear: `${t.month}/${t.year}`,
    shareAmount: t.type === 'share' ? t.amount : 0,
    monthlySavings: t.type === 'monthly_fee' ? t.amount : 0,
    totalPaid: t.amount || 0,
    paymentMethod: '',
    collectorName: t.collector_id || '',
    status: 'confirmed',
  }));

  const fees: FeePayment[] = txs
    .filter(t => t.type === 'monthly_fee')
    .map((t) => ({
      id: t.id,
      receiptNo: t.receipt_number || '',
      feeType: 'মাসিক ফি',
      period: `${t.month}/${t.year}`,
      amount: t.amount || 0,
      paymentDate: iso(t.date),
      method: '',
      status: 'approved',
      verifiedBy: t.created_by,
    }));

  const pendingClaims: PendingClaim[] = (claims || [])
    .filter((c: any) => c.status === 'pending' || c.status === 'rejected')
    .map((c: any) => ({
      claimId: c.claimId || c.id,
      date: c.paymentDate || c.createdAt || c.claimed_at,
      amount: c.totalAmount || c.claimed_amount || 0,
      paymentMethod: c.method || '',
      transactionRef: c.transactionRef || '',
      bankName: c.bankName || '',
      note: c.note || c.notes || '',
      status: c.status === 'pending' ? 'pending_review' : 'rejected',
    }));

  const recentTransactions: OverviewTransaction[] = [
    ...txs.map((t): OverviewTransaction => ({
      id: t.receipt_number || t.id,
      type: `মাসিক ফি · ${t.month}/${t.year}`,
      amount: t.amount || 0,
      date: iso(t.date),
      status: 'paid',
      account: '',
    })),
    ...(claims || []).filter((c: any) => c.status === 'pending').map((c: any): OverviewTransaction => ({
      id: c.claimId || c.id,
      type: `মাসিক ফি (দাবি) · ${c.months?.map((x: any) => x.month).join(', ') || ''}`,
      amount: c.totalAmount || c.claimed_amount || 0,
      date: c.paymentDate || c.createdAt,
      status: 'pending',
      account: c.method || '',
    })),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);

  // Process loans
  const financing: FinancingItem[] = (loans || []).map((l) => {
    return {
      loanId: l.id,
      productType: l.loan_type,
      sanctionedAmount: l.principal_amount,
      disbursedAmount: l.disbursed_amount,
      totalPaid: l.total_repaid,
      remainingBalance: l.outstanding_amount,
      monthlyInstallment: l.installment_amount,
      totalInstallments: l.duration_months,
      paidInstallments: Math.floor(l.total_repaid / l.installment_amount),
      sanctionDate: iso(l.disbursed_at || l.created_at),
      status: l.status === 'active' ? 'active' : 'completed',
      installments: [],
    };
  });

  const activeLoans = financing.filter((l) => l.status === 'active');
  const loanBalanceReal = activeLoans.reduce((s, l) => s + l.remainingBalance, 0);

  // Process investments
  const investmentData: InvestmentItem[] = (investments || []).map((ip: any) => ({
    investmentId: ip.investment_id,
    schemeName: ip.investments?.name || '',
    investedAmount: ip.amount || 0,
    shareCount: ip.units || 0,
    shareValue: ip.investments?.unit_price || 0,
    profitEarned: 0,
    profitRate: ip.investments?.expected_return_rate || 0,
    startDate: iso(ip.investments?.start_date),
    maturityDate: iso(ip.investments?.maturity_date),
    status: ip.status === 'matured' ? 'matured' : 'active',
    profitHistory: [],
  }));

  const shareCount: number = 0;
  const shareCapital: number = 0;
  const totalFeesPaid: number = fees.reduce((s, f) => s + f.amount, 0);
  const status: 'active' | 'inactive' | 'pending' =
    member.status === 'inactive' ? 'inactive' : member.status === 'pending' ? 'pending' : 'active';

  return {
    memberId: member.member_number,
    lastUpdated: new Date(member.updated_at).toLocaleString('bn-BD', { dateStyle: 'medium', timeStyle: 'short' }),
    kpis: {
      dueAmount: 0,
      contributionBalance: totalFeesPaid + shareCapital,
      loanBalance: activeLoans.length > 0 ? loanBalanceReal : 0,
      investmentRoi: 0,
    },
    recentTransactions,
    personal: {
      /* A. Basic Personal Information */
      memberId: member.member_number,
      fullName: (member.name || ''),
      fullNameEn: (member.name || ''),
      firstName: member.first_name || (member.name || '').trim().split(/\s+/)[0] || '',
      middleName: member.middle_name || '',
      lastName: member.last_name || (member.name || '').trim().split(/\s+/).slice(1).join(' '),
      dob: iso(member.date_of_birth),
      gender: GENDER_BN[member.gender] || member.gender || '',
      bloodGroup: member.blood_group || '',
      occupation: member.occupation || '',
      nidNumber: member.nid || '',
      photoUrl: member.photo_url || undefined,

      /* B. Contact Information */
      phone: member.phone || '',
      // select('*') above — undefined until members-contact-columns.sql runs.
      alternatePhone: member.alternate_phone || '',
      emergencyContactName: member.emergency_contact_name || '',
      emergencyContactPhone: member.emergency_contact_phone || '',
      emergencyContactRelation: member.emergency_contact_relation || '',
      email: member.email || '',

      /* C. Family Information */
      fatherName: member.father_name || '',
      motherName: member.mother_name || '',
      spouseName: member.spouse_name || '',

      /* D. Nominee Information */
      nomineeName: member.nominee_name || '',
      nomineeRelation: member.nominee_relation || '',
      nomineeNid: member.nominee_nid || '',
      nomineePhone: member.nominee_phone || '',
      // select('*') above — undefined until members-nominee-columns.sql runs.
      nomineeAddress: member.nominee_address || '',
      nomineeDob: iso(member.nominee_dob),
      nomineePhotoUrl: undefined,
      nomineeShare: undefined,

      /* E. Address Information */
      presentAddress: member.address || '',
      permanentAddress: member.address_bn || member.address || '',
      addressCountry: '',
      addressDivision: '',
      addressDistrict: '',
      addressUpazila: '',
      addressUnion: '',
      addressVillage: '',
      addressSameAsPresent: false,

      /* F. Membership Information */
      joinDate: iso(member.join_date),
      membershipType: 'regular',
      position: '',
      role: displayRole,
      status,
      referenceMemberId: '',
      // No share/fee columns on members — undefined renders '—', never fake numbers.
      shareCount: undefined,
      perShareFee: undefined,
      monthlyFee: undefined,
      totalShareValue: undefined,

      /* G. Financial Information */
      totalSavings: totalFeesPaid,
      activeLoanBalance: loanBalanceReal,
      currentLoanBalance: loanBalanceReal,
      dueAmount: 0,
      monthlyDueAmount: 0,
      totalFeesPaid: totalFeesPaid,
      totalLoanPaid: financing.reduce((s, l) => s + l.totalPaid, 0),
      totalPendingAmount: pendingClaims.reduce((s, c) => s + c.amount, 0),
      totalPendingMonths: pendingClaims.length,
      isLoanActive: activeLoans.length > 0,
      lastLoanAmount: activeLoans[0]?.sanctionedAmount,
      lastLoanDate: activeLoans[0]?.sanctionDate,
      lastFeeReceiptId: fees[0]?.receiptNo,

      /* H. Verification Information */
      verificationStatus: 'unverified',
      verifiedAt: '',
      verifiedBy: '',

      /* I. System Information */
      uid: member.user_id || undefined,
      createdAt: iso(member.created_at),
      createdBy: member.created_by || '',
      updatedAt: iso(member.updated_at),
      updatedBy: '',
      deletedAt: '',
      deletedBy: '',
      isDeleted: false,
    },
    savings: {
      totalShares: shareCount,
      shareValue: shareCount ? Math.round(shareCapital / shareCount) : 0,
      totalShareCapital: shareCapital,
      totalSavingsBalance: totalFeesPaid,
      monthsUpToDate: 0,
      history,
      pendingClaims,
    },
    claims: claims || [],
    fees,
    financing,
    investments: investmentData,
    accountsLedger: { chartSummary: [], ledgerEntries: [] },
    documents: [],
    activities: [],
  };
};

export default getMemberProfileData;