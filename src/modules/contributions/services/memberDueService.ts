// src/modules/contributions/services/memberDueService.ts

import { supabase } from '../../../services/supabase/client';
import type { MemberDueInfo } from '../../../types';
import {
  getNextMonth,
  getMonthIndex,
  getUniquePaidMonths,
  calculateDueMonths,
  calculateNextDueMonth,
  calculateTotalDue,
  MONTHS,
} from '../../../utils/calculations/contributionCalculator';

export const memberDueService = {
  /**
   * Get monthly fee for a member based on share count and settings
   */
  async getMemberMonthlyFee(memberId: string): Promise<number> {
    try {
      const { data: memberData, error: memberError } = await supabase
        .from('members')
        .select('membership')
        .eq('id', memberId)
        .maybeSingle();

      if (memberError || !memberData) throw new Error('Member not found.');

      const shareCount = (memberData.membership as any)?.shareCount || 1;

      const { data: settingsData, error: settingsError } = await supabase
        .from('somity_settings')
        .select('fee')
        .single();

      if (settingsError || !settingsData) throw new Error('Settings not found.');

      const feePerShare = Number((settingsData.fee as any)?.amountPerShare);
      if (!feePerShare) throw new Error('Set the fee per share in Settings first.');

      return shareCount * feePerShare;
    } catch (error) {
      console.error('Error getting member monthly fee:', error);
      throw error;
    }
  },

  /**
   * Get complete fee status for a member
   */
  async getMemberFeeStatus(
    memberId: string,
    startMonth: string,
    startYear: number
  ): Promise<{
    startMonth: string;
    startYear: number;
    totalMonths: number;
    paidMonths: { month: string; year: number }[];
    paidCount: number;
    lastPaidMonth: string;
    lastPaidYear: number;
    nextDueMonth: string;
    nextDueYear: number;
    dueMonths: { month: string; year: number }[];
    totalDue: number;
    monthlyFee: number;
  }> {
    try {
      // Get all paid contributions for this member
      const { data: contributions, error } = await supabase
        .from('contributions')
        .select('*')
        .eq('member_id', memberId)
        .eq('status', 'paid');

      if (error) throw error;

      const allPaidMonths: { month: string; year: number }[] = [];

      contributions?.forEach(data => {
        if (data.paid_months_details && Array.isArray(data.paid_months_details)) {
          allPaidMonths.push(...(data.paid_months_details as any[]));
        } else if (data.fee_month_from && data.fee_year_from && data.months_paid) {
          let currentMonth = data.fee_month_from;
          let currentYear = data.fee_year_from;
          for (let i = 0; i < data.months_paid; i++) {
            allPaidMonths.push({ month: currentMonth, year: currentYear });
            const next = getNextMonth(currentMonth, currentYear);
            currentMonth = next.month;
            currentYear = next.year;
          }
        }
      });

      const uniquePaidMonths = getUniquePaidMonths(allPaidMonths);

      let lastPaidMonth = '';
      let lastPaidYear = 0;
      if (uniquePaidMonths.length > 0) {
        const last = uniquePaidMonths[uniquePaidMonths.length - 1];
        lastPaidMonth = last.month;
        lastPaidYear = last.year;
      }

      const nextDue = calculateNextDueMonth(startMonth, startYear, lastPaidMonth, lastPaidYear);

      const now = new Date();
      const currentMonth = MONTHS[now.getMonth()];
      const currentYear = now.getFullYear();

      const dueMonths = calculateDueMonths(startMonth, startYear, uniquePaidMonths, currentMonth, currentYear);

      const monthlyFee = await this.getMemberMonthlyFee(memberId);
      const totalDue = calculateTotalDue(dueMonths, monthlyFee);

      const allMonthsFromStart = (() => {
        const months: { month: string; year: number }[] = [];
        let cm = startMonth;
        let cy = startYear;
        let safety = 0;
        while (safety < 500) {
          months.push({ month: cm, year: cy });
          if (cm === currentMonth && cy === currentYear) break;
          const next = getNextMonth(cm, cy);
          cm = next.month;
          cy = next.year;
          safety++;
        }
        return months;
      })();

      return {
        startMonth,
        startYear,
        totalMonths: allMonthsFromStart.length,
        paidMonths: uniquePaidMonths,
        paidCount: uniquePaidMonths.length,
        lastPaidMonth,
        lastPaidYear,
        nextDueMonth: nextDue.month,
        nextDueYear: nextDue.year,
        dueMonths,
        totalDue,
        monthlyFee,
      };
    } catch (error) {
      console.error('Error getting member fee status:', error);
      throw error;
    }
  },

  /**
   * Get member due information
   */
  async getMemberDue(
    memberId: string,
    memberMonthlyFee: number,
    startMonth: string,
    startYear: number
  ): Promise<MemberDueInfo> {
    try {
      const status = await this.getMemberFeeStatus(memberId, startMonth, startYear);

      const { data: memberData } = await supabase
        .from('members')
        .select('first_name, middle_name, last_name, membership')
        .eq('id', memberId)
        .maybeSingle();

      const memberName = memberData ? [memberData.first_name, memberData.middle_name, memberData.last_name].filter(Boolean).join(' ') : '';
      const shareCount = (memberData?.membership as any)?.shareCount || 0;

      const lastPaymentDate = status.lastPaidMonth && status.lastPaidYear
        ? new Date(status.lastPaidYear, getMonthIndex(status.lastPaidMonth), 1)
        : undefined;

      return {
        memberId,
        memberName,
        shareCount,
        monthlyFee: status.monthlyFee,
        totalDue: status.totalDue,
        dueMonths: status.dueMonths.map(m => ({
          month: m.month,
          year: m.year,
          amount: status.monthlyFee,
          isOverdue: true,
        })),
        lastPaymentDate,
        nextDueMonth: status.nextDueMonth,
        nextDueYear: status.nextDueYear,
        paidMonths: status.paidMonths,
        paidCount: status.paidCount,
        totalMonths: status.totalMonths,
      };
    } catch (error) {
      console.error('Error getting member due:', error);
      return {
        memberId,
        memberName: '',
        shareCount: 0,
        monthlyFee: memberMonthlyFee,
        totalDue: 0,
        dueMonths: [],
        lastPaymentDate: undefined,
        nextDueMonth: startMonth,
        nextDueYear: startYear,
        paidMonths: [],
        paidCount: 0,
        totalMonths: 0,
      };
    }
  },

  /**
   * Get due summary for multiple members (for dashboard/reports)
   */
  async getMembersDueSummary(
    memberIds: string[],
    startMonth: string,
    startYear: number
  ): Promise<{
    totalDue: number;
    membersWithDue: number;
    membersFullyPaid: number;
    averageDue: number;
  }> {
    try {
      let totalDue = 0;
      let membersWithDue = 0;
      let membersFullyPaid = 0;

      for (const memberId of memberIds) {
        const status = await this.getMemberFeeStatus(memberId, startMonth, startYear);
        if (status.totalDue > 0) {
          totalDue += status.totalDue;
          membersWithDue++;
        } else {
          membersFullyPaid++;
        }
      }

      return {
        totalDue,
        membersWithDue,
        membersFullyPaid,
        averageDue: membersWithDue > 0 ? totalDue / membersWithDue : 0,
      };
    } catch (error) {
      console.error('Error getting members due summary:', error);
      return {
        totalDue: 0,
        membersWithDue: 0,
        membersFullyPaid: 0,
        averageDue: 0,
      };
    }
  },

  /**
   * Check if a member has any due
   */
  async hasDue(memberId: string, startMonth: string, startYear: number): Promise<boolean> {
    try {
      const status = await this.getMemberFeeStatus(memberId, startMonth, startYear);
      return status.totalDue > 0;
    } catch (error) {
      console.error('Error checking due:', error);
      return false;
    }
  },
};

export default memberDueService;