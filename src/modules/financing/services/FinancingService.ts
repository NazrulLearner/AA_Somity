// src/modules/financing/services/FinancingService.ts

import { supabase } from '../../../services/supabase/client';
import type { PaymentType, CollectionStatus } from '../../../types';
import { generateApplicationId, generateLoanId } from '../../../utils/generators/FinancingID';
import { calculateInstallmentSchedule, getNumberOfInstallments, getInstallmentAmount, type InstallmentFrequency } from '../utils/installmentCalculator';

const addMonths = (date: Date, months: number): Date => {
  const result = new Date(date);
  result.setMonth(result.getMonth() + months);
  return result;
};

const toAmount = (value: any): number => {
  const amount = Number(value || 0);
  return Number.isFinite(amount) ? amount : 0;
};

const getPaidInstallmentCount = (installmentSchedule: any[], paidAmount: number, fallbackInstallmentAmount: number): number => {
  if (paidAmount <= 0) return 0;
  if (!installmentSchedule.length) {
    return fallbackInstallmentAmount > 0 ? Math.floor(paidAmount / fallbackInstallmentAmount) : 0;
  }

  let paidCount = 0;
  let coveredAmount = 0;
  for (const installment of installmentSchedule) {
    coveredAmount += Number(installment?.amount || fallbackInstallmentAmount || 0);
    if (paidAmount + 0.001 >= coveredAmount) {
      paidCount += 1;
    } else {
      break;
    }
  }
  return Math.min(paidCount, installmentSchedule.length);
};

// ============================================
// TYPES
// ============================================

export interface LoanApplicationData {
  applicant: {
    isMember: boolean;
    memberID?: string;
    name: string;
    phone: string;
    nid?: string;
    address?: string;
    occupation?: string;
    monthlyIncome?: number;
    email?: string;
  };
  grantor: {
    memberID: string;
    name: string;
    phone: string;
    relation: string;
  };
  loanType: string;
  loanDetails: any;
  remarks?: string;
  documents?: any[];
  loanApplicationDate?: Date;
  createdBy: string;
}

export interface LoanApplicationDoc {
  id: string;
  applicationId: string;
  status: 'pending' | 'approved' | 'rejected' | 'active' | 'completed' | 'defaulted';
  applicant: any;
  grantor: any;
  loanType: string;
  loanDetails: any;
  remarks?: string;
  documents?: any[];
  loanApplicationDate?: Date;
  approvedBy?: string;
  approvedAt?: Date;
  rejectedBy?: string;
  rejectedAt?: Date;
  rejectionReason?: string;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
}

export interface LoanDisbursement {
  id: string;
  disbursementId: string;
  loanId: string;
  memberId: string;
  memberName: string;
  amount: number;
  downPaymentAmount?: number;
  netDisbursedAmount?: number;
  disbursementMethod: 'cash' | 'bank' | 'cheque' | 'transfer';
  disbursedFrom: 'cashier_fund' | 'somity_bank_account' | 'somity_cash';
  sourceDetails: {
    bankName?: string;
    accountNumber?: string;
    chequeNumber?: string;
    transactionId?: string;
  };
  receivedBy: string;
  receivedByName: string;
  receivedByMemberId: string;
  disbursedBy: string;
  disbursedByName: string;
  disbursedAt: Date;
  notes?: string;
  status: 'pending' | 'completed' | 'cancelled';
  installmentSchedule: any[];
  createdAt: Date;
  createdBy: string;
}

// ============================================
// FINANCING SERVICE
// ============================================

export const loanService = {
  // ============================================
  // LOAN APPLICATION
  // ============================================

  async createLoanApplication(data: LoanApplicationData): Promise<string> {
    try {
      const now = new Date().toISOString();
      const applicationId = await generateApplicationId(data.loanType as any);

      // Get member ID from applicant if member
      const memberId = data.applicant.isMember ? data.applicant.memberID : '';

      const applicationData = {
        id: applicationId,
        application_id: applicationId,
        member_id: memberId,
        loan_type: data.loanType,
        amount: Number(data.loanDetails?.loanAmount || data.loanDetails?.assetCost || data.loanDetails?.totalCapital || data.loanDetails?.totalCost || data.loanDetails?.amount || 0),
        purpose: data.loanDetails?.purpose || '',
        duration_months: Number(data.loanDetails?.durationMonths || data.loanDetails?.leasePeriod || data.loanDetails?.deliveryPeriod || 12),
        guarantor1_id: data.grantor?.memberID || null,
        guarantor2_id: null,
        status: 'pending',
        applied_at: now,
        reviewed_at: null,
        reviewed_by: null,
        rejection_reason: null,
        created_at: now,
        updated_at: now,
      };

      const { error } = await supabase
        .from('loan_applications')
        .insert(applicationData);

      if (error) throw error;
      console.log(`✅ Loan application created: ${applicationId}`);
      return applicationId;
    } catch (error) {
      console.error('Error creating loan application:', error);
      throw error;
    }
  },

  async getPendingApplications(): Promise<LoanApplicationDoc[]> {
    try {
      const { data, error } = await supabase
        .from('loan_applications')
        .select('*')
        .eq('status', 'pending')
        .order('created_at', { ascending: false });

      if (error) throw error;
      return (data || []).map(doc => ({
        id: doc.id,
        applicationId: doc.application_id,
        status: doc.status,
        applicant: {
          isMember: !!doc.member_id,
          memberID: doc.member_id,
          name: doc.applicant?.name || '',
          phone: doc.applicant?.phone || '',
          nid: doc.applicant?.nid,
          address: doc.applicant?.address,
          occupation: doc.applicant?.occupation,
          monthlyIncome: doc.applicant?.monthlyIncome,
          email: doc.applicant?.email,
        },
        grantor: {
          memberID: doc.guarantor1_id || '',
          name: doc.grantor?.name || '',
          phone: doc.grantor?.phone || '',
          relation: doc.grantor?.relation || '',
        },
        loanType: doc.loan_type,
        loanDetails: {
          ...doc.loan_details,
          durationMonths: doc.duration_months,
          purpose: doc.purpose,
        },
        remarks: doc.remarks,
        loanApplicationDate: doc.applied_at ? new Date(doc.applied_at) : undefined,
        approvedBy: doc.reviewed_by,
        approvedAt: doc.reviewed_at ? new Date(doc.reviewed_at) : undefined,
        rejectedBy: doc.rejected_by,
        rejectedAt: doc.rejected_at ? new Date(doc.rejected_at) : undefined,
        rejectionReason: doc.rejection_reason,
        createdAt: doc.created_at ? new Date(doc.created_at) : new Date(),
        updatedAt: doc.updated_at ? new Date(doc.updated_at) : new Date(),
        createdBy: doc.created_by || '',
      }));
    } catch (error) {
      console.error('Error getting pending applications:', error);
      return [];
    }
  },

  async getAllApplications(): Promise<LoanApplicationDoc[]> {
    try {
      const { data, error } = await supabase
        .from('loan_applications')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      return (data || []).map(doc => ({
        id: doc.id,
        applicationId: doc.application_id,
        status: doc.status,
        applicant: {
          isMember: !!doc.member_id,
          memberID: doc.member_id,
          name: doc.applicant?.name || '',
          phone: doc.applicant?.phone || '',
          nid: doc.applicant?.nid,
          address: doc.applicant?.address,
          occupation: doc.applicant?.occupation,
          monthlyIncome: doc.applicant?.monthlyIncome,
          email: doc.applicant?.email,
        },
        grantor: {
          memberID: doc.guarantor1_id || '',
          name: doc.grantor?.name || '',
          phone: doc.grantor?.phone || '',
          relation: doc.grantor?.relation || '',
        },
        loanType: doc.loan_type,
        loanDetails: {
          ...doc.loan_details,
          durationMonths: doc.duration_months,
          purpose: doc.purpose,
        },
        remarks: doc.remarks,
        loanApplicationDate: doc.applied_at ? new Date(doc.applied_at) : undefined,
        approvedBy: doc.reviewed_by,
        approvedAt: doc.reviewed_at ? new Date(doc.reviewed_at) : undefined,
        rejectedBy: doc.rejected_by,
        rejectedAt: doc.rejected_at ? new Date(doc.rejected_at) : undefined,
        rejectionReason: doc.rejection_reason,
        createdAt: doc.created_at ? new Date(doc.created_at) : new Date(),
        updatedAt: doc.updated_at ? new Date(doc.updated_at) : new Date(),
        createdBy: doc.created_by || '',
      }));
    } catch (error) {
      console.error('Error getting applications:', error);
      return [];
    }
  },

  async getApplicationById(applicationId: string): Promise<LoanApplicationDoc | null> {
    try {
      const { data, error } = await supabase
        .from('loan_applications')
        .select('*')
        .eq('application_id', applicationId)
        .single();

      if (error) {
        if (error.code === 'PGRST116') return null;
        throw error;
      }

      if (!data) return null;

      return {
        id: data.id,
        applicationId: data.application_id,
        status: data.status,
        applicant: {
          isMember: !!data.member_id,
          memberID: data.member_id,
          name: data.applicant?.name || '',
          phone: data.applicant?.phone || '',
          nid: data.applicant?.nid,
          address: data.applicant?.address,
          occupation: data.applicant?.occupation,
          monthlyIncome: data.applicant?.monthlyIncome,
          email: data.applicant?.email,
        },
        grantor: {
          memberID: data.guarantor1_id || '',
          name: data.grantor?.name || '',
          phone: data.grantor?.phone || '',
          relation: data.grantor?.relation || '',
        },
        loanType: data.loan_type,
        loanDetails: {
          ...data.loan_details,
          durationMonths: data.duration_months,
          purpose: data.purpose,
        },
        remarks: data.remarks,
        loanApplicationDate: data.applied_at ? new Date(data.applied_at) : undefined,
        approvedBy: data.reviewed_by,
        approvedAt: data.reviewed_at ? new Date(data.reviewed_at) : undefined,
        rejectedBy: data.rejected_by,
        rejectedAt: data.rejected_at ? new Date(data.rejected_at) : undefined,
        rejectionReason: data.rejection_reason,
        createdAt: data.created_at ? new Date(data.created_at) : new Date(),
        updatedAt: data.updated_at ? new Date(data.updated_at) : new Date(),
        createdBy: data.created_by || '',
      };
    } catch (error) {
      console.error('Error getting application:', error);
      return null;
    }
  },

  // ============================================
  // APPROVE LOAN APPLICATION
  // ============================================

  async approveLoanApplication(
    applicationId: string,
    approvedBy: string,
    settings?: any
  ): Promise<string> {
    try {
      // First, get the application
      const { data: application, error: appError } = await supabase
        .from('loan_applications')
        .select('*')
        .eq('application_id', applicationId)
        .single();

      if (appError) throw appError;
      if (!application) throw new Error('Application not found');
      if (application.status !== 'pending') throw new Error('This application has already been processed');

      const now = new Date().toISOString();

      // Get settings values
      const defaultInterestRate = settings?.loan?.defaultInterestRate || 10;
      const islamicConfig = settings?.islamicLoanConfig;

      // Update application status
      const { error: updateAppError } = await supabase
        .from('loan_applications')
        .update({
          status: 'approved',
          reviewed_by: approvedBy,
          reviewed_at: now,
          updated_at: now,
        })
        .eq('application_id', applicationId);

      if (updateAppError) throw updateAppError;

      // Calculate loan values based on loan type
      let amount = 0, durationMonths = 12, finalInterestRate = 0;
      let serviceChargePercent = 0, serviceChargeAmount = 0;
      let profitSharingRatio = 50;
      const installmentFrequency: InstallmentFrequency = application.loan_details?.installmentFrequency || 'monthly';

      switch (application.loan_type) {
        case 'qardHasanah':
          finalInterestRate = 0;
          serviceChargePercent = application.loan_details?.serviceChargePercent || islamicConfig?.qardHasanah?.serviceFee || 0;
          amount = Number(application.loan_details?.loanAmount || 0);
          durationMonths = Number(application.loan_details?.durationMonths || 12);
          break;
        case 'murabaha':
          finalInterestRate = application.loan_details?.profitInputType === 'amount'
            ? 0
            : Number(application.loan_details?.profitRate || islamicConfig?.murabaha?.profitRate || defaultInterestRate);
          amount = Number(application.loan_details?.assetCost || 0);
          durationMonths = Number(application.loan_details?.durationMonths || 12);
          break;
        case 'musharaka':
          finalInterestRate = 0;
          amount = Number(application.loan_details?.totalCapital || 0);
          durationMonths = Number(application.loan_details?.durationMonths || 12);
          profitSharingRatio = application.loan_details?.profitSharingRatio || islamicConfig?.musharaka?.profitSharingRatio || 50;
          break;
        case 'mudaraba':
          finalInterestRate = 0;
          amount = Number(application.loan_details?.totalCapital || 0);
          durationMonths = Number(application.loan_details?.durationMonths || 12);
          profitSharingRatio = application.loan_details?.rabulMalShare || islamicConfig?.mudaraba?.profitSharingRatio || 50;
          break;
        case 'ijarah':
          finalInterestRate = 0;
          amount = Number(application.loan_details?.assetValue || 0);
          durationMonths = Number(application.loan_details?.leasePeriod || 12);
          break;
        case 'istisna':
        case 'tawarruq':
          finalInterestRate = islamicConfig?.istisna?.profitRate || defaultInterestRate;
          amount = Number(application.loan_details?.totalCost || 0);
          durationMonths = Number(application.loan_details?.durationMonths || 12);
          break;
        case 'salam':
          finalInterestRate = 0;
          amount = Number(application.loan_details?.totalPrice || 0);
          durationMonths = Number(application.loan_details?.deliveryPeriod || 12);
          break;
        case 'kafalah':
          finalInterestRate = 0;
          amount = Number(application.loan_details?.guaranteeAmount || 0);
          durationMonths = Number(application.loan_details?.durationMonths || 12);
          break;
        default:
          finalInterestRate = defaultInterestRate;
          amount = Number(application.loan_details?.amount || 0);
          durationMonths = Number(application.loan_details?.durationMonths || 12);
      }

      // Calculate total payable
      let totalPayable: number;
      if (application.loan_type === 'qardHasanah') {
        serviceChargeAmount = (amount * serviceChargePercent) / 100;
        totalPayable = amount + serviceChargeAmount;
      } else if (application.loan_type === 'ijarah') {
        totalPayable = (application.loan_details?.rentalAmount || 0) * durationMonths;
      } else if (application.loan_type === 'musharaka' || application.loan_type === 'mudaraba') {
        totalPayable = amount;
      } else if (application.loan_type === 'murabaha') {
        if (Number(application.loan_details?.totalPayable || 0) > 0) {
          totalPayable = Number(application.loan_details.totalPayable);
        } else if (application.loan_details?.profitInputType === 'amount') {
          totalPayable = amount + Number(application.loan_details?.profitAmount || application.loan_details?.profitRate || 0);
        } else if (Number(application.loan_details?.profitAmount || 0) > 0) {
          totalPayable = amount + Number(application.loan_details.profitAmount);
        } else {
          totalPayable = amount * (1 + finalInterestRate / 100);
        }
      } else {
        totalPayable = amount * (1 + finalInterestRate / 100);
      }

      // Calculate installment schedule
      const loanStartDate = new Date();
      const loanEndDate = addMonths(loanStartDate, durationMonths);
      const installmentSchedule = calculateInstallmentSchedule(
        totalPayable,
        durationMonths,
        installmentFrequency,
        loanStartDate
      );

      const monthlyInstallment = durationMonths > 0 ? Math.round(totalPayable / durationMonths) : 0;

      // Generate loan ID
      const loanId = await generateLoanId(application.loan_type as any);
      const loanRef = `loan_${loanId}`; // Use custom ID format

      // Prepare loan data
      const loanData = {
        id: loanRef,
        application_id: applicationId,
        member_id: application.member_id,
        loan_type: application.loan_type,
        principal_amount: amount,
        interest_rate: finalInterestRate,
        service_charge: serviceChargeAmount,
        total_payable: totalPayable,
        duration_months: durationMonths,
        installment_amount: installmentSchedule.installmentAmount,
        disbursed_amount: 0,
        outstanding_amount: totalPayable,
        total_repaid: 0,
        status: 'approved' as const,
        disbursed_at: null,
        first_installment_date: installmentSchedule.installments[0]?.dueDate || null,
        maturity_date: loanEndDate.toISOString(),
        created_at: now,
        updated_at: now,
      };

      // Insert loan
      const { error: loanError } = await supabase
        .from('loans')
        .insert(loanData);

      if (loanError) {
        // Rollback application status
        await supabase
          .from('loan_applications')
          .update({
            status: 'pending',
            reviewed_by: null,
            reviewed_at: null,
            updated_at: now,
          })
          .eq('application_id', applicationId);
        throw loanError;
      }

      console.log(`✅ Loan approved: ${loanId} with ${installmentSchedule.totalInstallments} installments`);
      return loanId;
    } catch (error) {
      console.error('Error approving loan application:', error);
      throw error;
    }
  },

  async rejectLoanApplication(applicationId: string, rejectedBy: string, reason?: string): Promise<void> {
    try {
      const now = new Date().toISOString();
      const { error } = await supabase
        .from('loan_applications')
        .update({
          status: 'rejected',
          rejected_by: rejectedBy,
          rejected_at: now,
          rejection_reason: reason || '',
          updated_at: now,
        })
        .eq('application_id', applicationId);

      if (error) throw error;
      console.log(`✅ Loan application rejected: ${applicationId}`);
    } catch (error) {
      console.error('Error rejecting loan application:', error);
      throw error;
    }
  },

  // ============================================
  // DISBURSEMENT
  // ============================================

  async recordDisbursement(
    loanId: string,
    data: {
      amount: number;
      downPaymentAmount?: number;
      disbursementDate?: Date;
      disbursementMethod: 'cash' | 'bank' | 'cheque' | 'transfer';
      disbursedFrom: 'cashier_fund' | 'somity_bank_account' | 'somity_cash';
      bankName?: string;
      accountNumber?: string;
      chequeNumber?: string;
      transactionId?: string;
      receivedBy: string;
      receivedByName: string;
      receivedByMemberId: string;
      disbursedBy: string;
      disbursedByName: string;
      notes?: string;
    }
  ): Promise<string> {
    try {
      const now = new Date().toISOString();
      const disbursementId = `DISB-${Date.now()}`;
      const disbursedAt = data.disbursementDate?.toISOString() || now;

      // Get loan to get installment schedule
      const { data: loan, error: loanError } = await supabase
        .from('loans')
        .select('*')
        .eq('id', `loan_${loanId}`)
        .single();

      if (loanError) throw loanError;
      if (!loan) throw new Error('Loan not found');

      const durationMonths = Number(loan.duration_months || 0);
      const installmentFrequency: InstallmentFrequency = 'monthly'; // Default, could be stored
      const schedule = calculateInstallmentSchedule(
        Number(loan.total_payable || data.amount || 0),
        durationMonths,
        installmentFrequency,
        new Date(disbursedAt)
      );
      const installmentSchedule = schedule.installments;
      const downPaymentAmount = Math.max(0, Number(data.downPaymentAmount || 0));
      const netDisbursedAmount = Math.max(0, Number(data.amount || 0) - downPaymentAmount);
      const loanEndDate = addMonths(new Date(disbursedAt), durationMonths);
      const paidInstallments = getPaidInstallmentCount(installmentSchedule, downPaymentAmount, schedule.installmentAmount);
      const nextDueDate = installmentSchedule[paidInstallments]?.dueDate || null;
      const dueAmount = Math.max(0, Number(loan.total_payable || 0) - downPaymentAmount);

      const disbursementData = {
        id: disbursementId,
        disbursement_id: disbursementId,
        loan_id: loanId,
        member_id: data.receivedBy,
        amount: data.amount,
        method: data.disbursementMethod,
        bank_account_id: null, // Could link to bank_accounts if needed
        reference_number: data.transactionId || data.chequeNumber || null,
        disbursed_at: disbursedAt,
        disbursed_by: data.disbursedBy,
        notes: data.notes || '',
        created_at: now,
        updated_at: now,
      };

      // Insert disbursement record
      const { error: disbError } = await supabase
        .from('loan_disbursements')
        .insert(disbursementData);

      if (disbError) throw disbError;

      // Update loan status
      const updateData: any = {
        status: dueAmount <= 0 ? 'completed' : 'active',
        disbursed_amount: data.amount,
        disbursed_at: disbursedAt,
        loan_start_date: disbursedAt,
        maturity_date: loanEndDate.toISOString(),
        installment_amount: schedule.installmentAmount,
        outstanding_amount: dueAmount,
        total_repaid: downPaymentAmount,
        updated_at: now,
      };

      if (dueAmount <= 0) {
        updateData.status = 'completed';
      }

      const { error: loanUpdateError } = await supabase
        .from('loans')
        .update(updateData)
        .eq('id', `loan_${loanId}`);

      if (loanUpdateError) {
        // Rollback disbursement
        await supabase.from('loan_disbursements').delete().eq('id', disbursementId);
        throw loanUpdateError;
      }

      // Create bank transaction if disbursed from bank
      if (data.disbursementMethod === 'bank' && data.bankName) {
        await this.createDisbursementBankTransaction(loanId, data);
      }

      console.log(`✅ Loan disbursement recorded: ${disbursementId}`);
      return disbursementId;
    } catch (error) {
      console.error('Error recording disbursement:', error);
      throw error;
    }
  },

  async createDisbursementBankTransaction(loanId: string, data: any): Promise<void> {
    try {
      // Find the default bank account
      const { data: bankAccounts } = await supabase
        .from('bank_accounts')
        .select('id, current_balance')
        .eq('is_default', true)
        .eq('is_active', true)
        .limit(1);

      if (!bankAccounts || bankAccounts.length === 0) return;

      const bankAccount = bankAccounts[0];
      const newBalance = Number(bankAccount.current_balance || 0) - Number(data.amount || 0);

      const transactionId = `TXN-${Date.now()}`;
      const { error } = await supabase
        .from('bank_transactions')
        .insert({
          id: transactionId,
          transaction_id: transactionId,
          bank_account_id: bankAccount.id,
          type: 'withdrawal',
          amount: data.amount,
          balance_after: newBalance,
          holding_type: 'LOAN_DISBURSEMENT',
          affects_balance: true,
          status: 'completed',
          source_collection: 'loan_disbursements',
          source_id: loanId,
          description: `Loan disbursement for ${data.receivedByName} (${loanId})`,
          transaction_date: new Date().toISOString(),
          created_at: new Date().toISOString(),
          created_by: data.disbursedBy,
        });

      if (error) console.error('Error creating bank transaction:', error);

      // Update bank account balance
      await supabase
        .from('bank_accounts')
        .update({ current_balance: newBalance, updated_at: new Date().toISOString() })
        .eq('id', bankAccount.id);
    } catch (error) {
      console.error('Error creating disbursement bank transaction:', error);
    }
  },

  async getDisbursementByLoanId(loanId: string): Promise<LoanDisbursement | null> {
    try {
      const { data, error } = await supabase
        .from('loan_disbursements')
        .select('*')
        .eq('loan_id', loanId)
        .order('created_at', { ascending: false })
        .limit(1)
        .single();

      if (error) {
        if (error.code === 'PGRST116') return null;
        throw error;
      }

      if (!data) return null;

      return {
        id: data.id,
        disbursementId: data.disbursement_id,
        loanId: data.loan_id,
        memberId: data.member_id,
        memberName: '', // Would need join
        amount: data.amount,
        downPaymentAmount: 0,
        netDisbursedAmount: data.amount,
        disbursementMethod: data.method as any,
        disbursedFrom: 'somity_bank_account',
        sourceDetails: {
          bankName: '',
          accountNumber: '',
          chequeNumber: data.reference_number,
          transactionId: data.reference_number,
        },
        receivedBy: data.member_id,
        receivedByName: '',
        receivedByMemberId: data.member_id,
        disbursedBy: data.disbursed_by,
        disbursedByName: '',
        disbursedAt: new Date(data.disbursed_at),
        notes: data.notes,
        status: data.status as any,
        installmentSchedule: [],
        createdAt: new Date(data.created_at),
        createdBy: data.disbursed_by,
      };
    } catch (error) {
      console.error('Error getting disbursement:', error);
      return null;
    }
  },

  // ============================================
  // LOAN MANAGEMENT
  // ============================================

  async getAllLoans(): Promise<any[]> {
    try {
      const { data, error } = await supabase
        .from('loans')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      return (data || []).map(doc => ({
        id: doc.id,
        loanId: doc.id.replace('loan_', ''),
        applicationId: doc.application_id,
        memberId: doc.member_id,
        loanType: doc.loan_type,
        amount: doc.principal_amount,
        interestRate: doc.interest_rate,
        durationMonths: doc.duration_months,
        totalPayable: doc.total_payable,
        monthlyInstallment: doc.installment_amount,
        status: doc.status,
        disbursedAt: doc.disbursed_at ? new Date(doc.disbursed_at) : null,
        loanEndDate: doc.maturity_date ? new Date(doc.maturity_date) : null,
        dueDate: doc.maturity_date ? new Date(doc.maturity_date) : null,
        paidAmount: doc.total_repaid,
        dueAmount: doc.outstanding_amount,
        paidInstallments: 0,
        remainingInstallments: 0,
        nextDueDate: doc.first_installment_date ? new Date(doc.first_installment_date) : null,
        createdAt: new Date(doc.created_at),
        updatedAt: new Date(doc.updated_at),
      }));
    } catch (error) {
      console.error('Error getting loans:', error);
      return [];
    }
  },

  async getLoansByStatus(status: string): Promise<any[]> {
    try {
      const { data, error } = await supabase
        .from('loans')
        .select('*')
        .eq('status', status)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return (data || []).map(doc => ({
        id: doc.id,
        loanId: doc.id.replace('loan_', ''),
        applicationId: doc.application_id,
        memberId: doc.member_id,
        loanType: doc.loan_type,
        amount: doc.principal_amount,
        interestRate: doc.interest_rate,
        durationMonths: doc.duration_months,
        totalPayable: doc.total_payable,
        monthlyInstallment: doc.installment_amount,
        status: doc.status,
        disbursedAt: doc.disbursed_at ? new Date(doc.disbursed_at) : null,
        loanEndDate: doc.maturity_date ? new Date(doc.maturity_date) : null,
        dueDate: doc.maturity_date ? new Date(doc.maturity_date) : null,
        paidAmount: doc.total_repaid,
        dueAmount: doc.outstanding_amount,
        paidInstallments: 0,
        remainingInstallments: 0,
        nextDueDate: doc.first_installment_date ? new Date(doc.first_installment_date) : null,
        createdAt: new Date(doc.created_at),
        updatedAt: new Date(doc.updated_at),
      }));
    } catch (error) {
      console.error('Error getting loans by status:', error);
      return [];
    }
  },

  async getLoansByMember(memberId: string): Promise<any[]> {
    try {
      const { data, error } = await supabase
        .from('loans')
        .select('*')
        .eq('member_id', memberId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return (data || []).map(doc => ({
        id: doc.id,
        loanId: doc.id.replace('loan_', ''),
        applicationId: doc.application_id,
        memberId: doc.member_id,
        loanType: doc.loan_type,
        amount: doc.principal_amount,
        interestRate: doc.interest_rate,
        durationMonths: doc.duration_months,
        totalPayable: doc.total_payable,
        monthlyInstallment: doc.installment_amount,
        status: doc.status,
        disbursedAt: doc.disbursed_at ? new Date(doc.disbursed_at) : null,
        loanEndDate: doc.maturity_date ? new Date(doc.maturity_date) : null,
        dueDate: doc.maturity_date ? new Date(doc.maturity_date) : null,
        paidAmount: doc.total_repaid,
        dueAmount: doc.outstanding_amount,
        paidInstallments: 0,
        remainingInstallments: 0,
        nextDueDate: doc.first_installment_date ? new Date(doc.first_installment_date) : null,
        createdAt: new Date(doc.created_at),
        updatedAt: new Date(doc.updated_at),
      }));
    } catch (error) {
      console.error('Error getting member loans:', error);
      return [];
    }
  },

  async getLoanById(loanId: string): Promise<any | null> {
    try {
      const { data, error } = await supabase
        .from('loans')
        .select('*')
        .eq('id', `loan_${loanId}`)
        .single();

      if (error) {
        if (error.code === 'PGRST116') return null;
        throw error;
      }

      if (!data) return null;

      return {
        id: data.id,
        loanId: data.id.replace('loan_', ''),
        applicationId: data.application_id,
        memberId: data.member_id,
        loanType: data.loan_type,
        amount: data.principal_amount,
        interestRate: data.interest_rate,
        serviceCharge: data.service_charge,
        totalPayable: data.total_payable,
        durationMonths: data.duration_months,
        monthlyInstallment: data.installment_amount,
        installmentAmount: data.installment_amount,
        status: data.status,
        disbursedAt: data.disbursed_at ? new Date(data.disbursed_at) : null,
        loanEndDate: data.maturity_date ? new Date(data.maturity_date) : null,
        dueDate: data.maturity_date ? new Date(data.maturity_date) : null,
        paidAmount: data.total_repaid,
        dueAmount: data.outstanding_amount,
        paidInstallments: 0,
        remainingInstallments: 0,
        nextDueDate: data.first_installment_date ? new Date(data.first_install_date) : null,
        createdAt: new Date(data.created_at),
        updatedAt: new Date(data.updated_at),
      };
    } catch (error) {
      console.error('Error getting loan:', error);
      return null;
    }
  },

  async updateLoanStatus(loanId: string, status: string, updatedBy?: string): Promise<void> {
    try {
      const now = new Date().toISOString();
      const updateData: any = {
        status,
        updated_at: now,
      };

      if (status === 'completed') {
        updateData.outstanding_amount = 0;
        // Could add completed_at if column exists
      }

      const { error } = await supabase
        .from('loans')
        .update(updateData)
        .eq('id', `loan_${loanId}`);

      if (error) throw error;
      console.log(`✅ Loan status updated to ${status}`);
    } catch (error) {
      console.error('Error updating loan status:', error);
      throw error;
    }
  },

  // ============================================
  // REPAYMENT
  // ============================================

  async addRepayment(
    loanId: string,
    memberId: string,
    amount: number,
    paymentType: PaymentType,
    referenceNo?: string,
    bankName?: string,
    bankReference?: string,
    collectionStatus?: CollectionStatus
  ): Promise<void> {
    try {
      const now = new Date().toISOString();

      // Get loan details
      const { data: loan, error: loanError } = await supabase
        .from('loans')
        .select('*')
        .eq('id', `loan_${loanId}`)
        .single();

      if (loanError) throw loanError;
      if (!loan) throw new Error('Loan not found');

      const installmentAmount = loan.installment_amount;
      const currentInstallmentNo = Math.floor((loan.total_repaid || 0) / installmentAmount) + 1;

      // Calculate new values
      const newPaidAmount = (loan.total_repaid || 0) + amount;
      const newDueAmount = loan.total_payable - newPaidAmount;
      const newPaidInstallments = Math.floor(newPaidAmount / installmentAmount);
      const remainingInstallments = Math.max(0, loan.duration_months - newPaidInstallments);
      const nextDueDate = addMonths(new Date(loan.disbursed_at || now), newPaidInstallments + 1).toISOString();

      // Insert repayment record
      const repaymentId = `REP-${Date.now()}`;
      const { error: repError } = await supabase
        .from('loan_repayments')
        .insert({
          id: repaymentId,
          loan_id: loanId,
          member_id: memberId,
          installment_number: currentInstallmentNo,
          amount: amount,
          principal_portion: amount, // Simplified - could calculate based on interest
          interest_portion: 0,
          paid_at: now,
          receipt_number: referenceNo || null,
          collector_id: null,
          status: 'completed',
          notes: `Payment type: ${paymentType}`,
          created_at: now,
          updated_at: now,
          created_by: memberId,
        });

      if (repError) throw repError;

      // Update loan
      const updateData: any = {
        total_repaid: newPaidAmount,
        outstanding_amount: newDueAmount,
        updated_at: now,
      };

      if (newDueAmount <= 0) {
        updateData.status = 'completed';
      }

      const { error: loanUpdateError } = await supabase
        .from('loans')
        .update(updateData)
        .eq('id', `loan_${loanId}`);

      if (loanUpdateError) {
        // Rollback repayment
        await supabase.from('loan_repayments').delete().eq('id', repaymentId);
        throw loanUpdateError;
      }

      // Create bank transaction if payment via bank
      if (paymentType === 'bank' && bankName) {
        await this.createRepaymentBankTransaction(loanId, amount, bankName, bankReference, memberId);
      }

      console.log(`✅ Repayment added for loan ${loanId} - Installment ${currentInstallmentNo}`);
    } catch (error) {
      console.error('Error adding repayment:', error);
      throw error;
    }
  },

  async createRepaymentBankTransaction(loanId: string, amount: number, bankName: string, bankReference: string | undefined, memberId: string): Promise<void> {
    try {
      // Find the default bank account
      const { data: bankAccounts } = await supabase
        .from('bank_accounts')
        .select('id, current_balance')
        .eq('is_default', true)
        .eq('is_active', true)
        .limit(1);

      if (!bankAccounts || bankAccounts.length === 0) return;

      const bankAccount = bankAccounts[0];
      const newBalance = Number(bankAccount.current_balance || 0) + amount;

      const transactionId = `TXN-${Date.now()}`;
      const { error } = await supabase
        .from('bank_transactions')
        .insert({
          id: transactionId,
          transaction_id: transactionId,
          bank_account_id: bankAccount.id,
          type: 'deposit',
          amount: amount,
          balance_after: newBalance,
          holding_type: 'LOAN_REPAYMENT',
          affects_balance: true,
          status: 'completed',
          source_collection: 'loan_repayments',
          source_id: loanId,
          description: `Loan repayment for ${loanId} by member ${memberId}`,
          transaction_date: new Date().toISOString(),
          created_at: new Date().toISOString(),
          created_by: memberId,
        });

      if (error) console.error('Error creating bank transaction:', error);

      // Update bank account balance
      await supabase
        .from('bank_accounts')
        .update({ current_balance: newBalance, updated_at: new Date().toISOString() })
        .eq('id', bankAccount.id);
    } catch (error) {
      console.error('Error creating repayment bank transaction:', error);
    }
  },

  async getRepaymentsByLoanId(loanId: string): Promise<any[]> {
    try {
      const { data, error } = await supabase
        .from('loan_repayments')
        .select('*')
        .eq('loan_id', loanId)
        .order('installment_number', { ascending: true });

      if (error) throw error;
      return (data || []).map(doc => ({
        id: doc.id,
        loanId: doc.loan_id,
        memberId: doc.member_id,
        installmentNo: doc.installment_number,
        dueAmount: doc.amount,
        paidAmount: doc.amount,
        paidDate: new Date(doc.paid_at),
        status: doc.status,
        paymentType: 'cash',
        referenceNo: doc.receipt_number,
        bankName: '',
        bankReference: '',
        collectionStatus: undefined,
        createdAt: new Date(doc.created_at),
      }));
    } catch (error) {
      console.error('Error getting repayments:', error);
      return [];
    }
  },

  // ============================================
  // STATISTICS
  // ============================================

  async getLoanStats(): Promise<{
    totalLoans: number;
    totalAmount: number;
    activeLoans: number;
    pendingApproval: number;
    completedLoans: number;
    defaultedLoans: number;
    totalCollected: number;
    totalOutstanding: number;
  }> {
    try {
      const loans = await this.getAllLoans();
      return {
        totalLoans: loans.length,
        totalAmount: loans.reduce((sum, l) => sum + toAmount(l.amount), 0),
        activeLoans: loans.filter(l => l.status === 'active').length,
        pendingApproval: loans.filter(l => l.status === 'pending').length,
        completedLoans: loans.filter(l => l.status === 'completed').length,
        defaultedLoans: loans.filter(l => l.status === 'defaulted').length,
        totalCollected: loans.reduce((sum, l) => sum + toAmount(l.paidAmount), 0),
        totalOutstanding: loans.reduce((sum, l) => sum + toAmount(l.dueAmount), 0)
      };
    } catch (error) {
      console.error('Error getting loan stats:', error);
      return { totalLoans: 0, totalAmount: 0, activeLoans: 0, pendingApproval: 0, completedLoans: 0, defaultedLoans: 0, totalCollected: 0, totalOutstanding: 0 };
    }
  },

  // ============================================
  // HELPER FUNCTIONS
  // ============================================

  getFrequencyLabel(frequency: InstallmentFrequency): string {
    const labels: Record<InstallmentFrequency, string> = {
      monthly: 'মাসিক',
      quarterly: 'ত্রৈমাসিক (৩ মাস)',
      halfYearly: 'অর্ধ-বার্ষিক (৬ মাস)',
      yearly: 'বার্ষিক (১২ মাস)',
      lumpSum: 'এককালীন'
    };
    return labels[frequency] || frequency;
  },

  getFrequencyLabelEn(frequency: InstallmentFrequency): string {
    const labels: Record<InstallmentFrequency, string> = {
      monthly: 'Monthly',
      quarterly: 'Quarterly (3 months)',
      halfYearly: 'Half-Yearly (6 months)',
      yearly: 'Yearly (12 months)',
      lumpSum: 'Lump Sum'
    };
    return labels[frequency] || frequency;
  },

  getNumberOfInstallments(durationMonths: number, frequency: InstallmentFrequency): number {
    return getNumberOfInstallments(durationMonths, frequency);
  },

  getInstallmentAmount(totalPayable: number, durationMonths: number, frequency: InstallmentFrequency): number {
    return getInstallmentAmount(totalPayable, durationMonths, frequency);
  }
};

export default loanService;