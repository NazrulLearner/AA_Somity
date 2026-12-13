// src/modules/financing/services/loanCollectionService.ts

import { supabase } from '../../../services/supabase/client';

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

export interface RepaymentData {
  loanId: string;
  memberId: string;
  amount: number;
  paymentType: 'cash' | 'bank' | 'bikash' | 'nogod' | 'rocket';
  collectionStatus: 'collected' | 'deposited';
  collectorId?: string;
  collectorName?: string;
  bankName?: string;
  bankReference?: string;
  referenceNo?: string;
  collectedBy?: string;
  collectedByName?: string;
}

export const loanCollectionService = {

  /**
   * Collect loan repayment from member
   */
  async collectRepayment(data: RepaymentData): Promise<{ repaymentId: string; success: boolean }> {
    try {
      const now = new Date().toISOString();

      // Get loan details
      const { data: loan, error: loanError } = await supabase
        .from('loans')
        .select('*')
        .eq('id', data.loanId)
        .single();

      if (loanError || !loan) {
        throw new Error('Loan not found');
      }

      const currentPaidInstallments = loan.paid_installments || loan.paidInstallments || 0;
      const totalInstallments = loan.duration_months || loan.totalInstallments || 0;
      const currentInstallmentNo = currentPaidInstallments + 1;

      // Get current installment details
      const installmentSchedule = loan.installment_schedule || loan.installmentSchedule || [];
      const currentInstallment = installmentSchedule[currentInstallmentNo - 1];

      const dueAmount = currentInstallment?.amount || (loan.installment_amount || 0);
      const isFullPayment = data.amount >= dueAmount;
      const lateFee = this.calculateLateFee(currentInstallment?.dueDate ? new Date(currentInstallment.dueDate) : new Date(), data.amount);

      const repaymentId = `REP-${Date.now()}`;

      // Create repayment record
      const repaymentData = {
        id: repaymentId,
        loan_id: data.loanId,
        member_id: data.memberId,
        installment_number: currentInstallmentNo,
        amount: data.amount,
        principal_portion: data.amount, // Simplified
        interest_portion: 0,
        paid_at: now,
        receipt_number: data.referenceNo || `REC-${Date.now()}`,
        collector_id: data.collectorId || null,
        status: isFullPayment ? 'completed' : 'pending',
        notes: data.referenceNo || null,
        created_at: now,
        updated_at: now,
        created_by: data.collectedBy || data.collectorId || 'system'
      };

      const { error: insertError } = await supabase
        .from('loan_repayments')
        .insert(repaymentData);

      if (insertError) throw insertError;

      // Calculate new totals
      const currentPaidAmount = Number(loan.total_repaid || loan.paidAmount || 0);
      const newPaidAmount = currentPaidAmount + data.amount;
      const totalPayable = Number(loan.total_payable || 0);
      const newPaidInstallments = getPaidInstallmentCount(installmentSchedule, newPaidAmount, dueAmount);
      const newRemainingInstallments = Math.max(0, totalInstallments - newPaidInstallments);
      const newOutstandingAmount = Math.max(0, totalPayable - newPaidAmount);

      // Update loan document
      const updateData: any = {
        total_repaid: newPaidAmount,
        outstanding_amount: newOutstandingAmount,
        status: newPaidAmount >= totalPayable ? 'completed' : 'active',
        updated_at: now
      };

      const { error: updateError } = await supabase
        .from('loans')
        .update(updateData)
        .eq('id', data.loanId);

      if (updateError) throw updateError;

      return { repaymentId, success: true };

    } catch (error) {
      console.error('Error collecting repayment:', error);
      throw error;
    }
  },

  /**
   * Calculate late fee based on due date
   */
  calculateLateFee(dueDate: Date, paidAmount: number): number {
    const today = new Date();
    if (today <= dueDate) return 0;

    const daysLate = Math.ceil((today.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24));
    if (daysLate > 30) {
      return Math.round(paidAmount * 0.02);
    }
    return 0;
  },

  /**
   * Get repayment history for a loan
   */
  async getRepaymentHistory(loanId: string): Promise<any[]> {
    try {
      const { data, error } = await supabase
        .from('loan_repayments')
        .select('*')
        .eq('loan_id', loanId)
        .order('installment_number', { ascending: true });

      if (error) throw error;
      return (data || []).map(d => ({
        id: d.id,
        loanId: d.loan_id,
        memberId: d.member_id,
        installmentNo: d.installment_number,
        paidAmount: d.amount,
        paidDate: new Date(d.paid_at),
        referenceNo: d.receipt_number,
        status: d.status,
        ...d
      }));
    } catch (error) {
      console.error('Error getting repayment history:', error);
      return [];
    }
  },

  /**
   * Get all pending collections (for Cashier Dashboard)
   */
  async getPendingCollections(): Promise<any[]> {
    try {
      const { data, error } = await supabase
        .from('loan_repayments')
        .select('*')
        .eq('status', 'pending')
        .order('created_at', { ascending: false });

      if (error) throw error;
      return (data || []).map(d => ({
        id: d.id,
        loanId: d.loan_id,
        memberId: d.member_id,
        amount: d.amount,
        collectionStatus: d.status === 'completed' ? 'deposited' : 'collected',
        createdAt: new Date(d.created_at),
        ...d
      }));
    } catch (error) {
      console.error('Error getting pending collections:', error);
      return [];
    }
  },

  /**
   * Deposit collected money to bank (Cashier action)
   */
  async depositToBank(repaymentId: string, bankName: string, bankReference: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('loan_repayments')
        .update({
          status: 'completed',
          notes: `Bank: ${bankName}, Ref: ${bankReference}`,
          updated_at: new Date().toISOString()
        })
        .eq('id', repaymentId);

      if (error) throw error;
    } catch (error) {
      console.error('Error depositing to bank:', error);
      throw error;
    }
  },
};

