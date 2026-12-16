// src/modules/members/services/memberQueryService.ts
// Migrated to Supabase

import { supabase } from '../../../services/supabase/client';
import type { SimpleMember, MemberStatus, UserRole } from '../../../types';
import { isAssignableRole } from '../../../constants/roles';

/**
 * 🔍 Member Query Service - Supabase version
 * Search, filter, stats - READ operations only
 */

// Map Supabase member row to SimpleMember
function toSimpleMember(data: any): SimpleMember {
  const fullName = [data.first_name, data.middle_name, data.last_name].filter(Boolean).join(' ') || data.name || '';
  return {
    id: data.id,
    memberId: data.member_number,
    fullName: fullName,
    gender: data.gender || '',
    bloodGroup: data.blood_group || '',
    occupation: data.occupation || '',
    nomineeName: data.nominee_name || '',
    phone: data.phone || '',
    // select('*') in getAllMembersRaw — undefined until
    // members-contact-columns.sql runs.
    alternatePhone: data.alternate_phone || '',
    emergencyContact: (data.emergency_contact_name || data.emergency_contact_phone || data.emergency_contact_relation)
      ? {
          name: data.emergency_contact_name || '',
          phone: data.emergency_contact_phone || '',
          relation: data.emergency_contact_relation || '',
        }
      : undefined,
    email: data.email || '',
    photoUrl: data.photo_url || '',
    position: '', // Not in basic member table - would need join
    // users.role is source of truth; intended_role is the add-member
    // choice before an account exists.
    role: (isAssignableRole(data.account?.role) ? data.account.role
      : isAssignableRole(data.intended_role) ? data.intended_role
      : 'member') as UserRole,
    status: data.status || 'active',
    shareCount: 0, // Would need membership table join
    monthlyFee: 0,
    totalFeesPaid: 0,
    totalPendingMonths: 0,
    totalPendingAmount: 0,
    monthlyDueAmount: 0,
    currentLoanBalance: 0,
    isLoanActive: false,
    dateOfJoin: data.join_date || '',
    createdAt: data.created_at ? new Date(data.created_at) : new Date(),
    lastPaymentDate: null,
  };
}

export const memberQueryService = {
  /**
   * Map member document to SimpleMember
   */
  toSimpleMember,

  /**
   * Search members by term
   */
  async searchMembers(searchTerm: string): Promise<SimpleMember[]> {
    try {
      const members = await this.getAllMembers();
      const term = searchTerm.toLowerCase();

      return members.filter(member =>
        member.memberId.toLowerCase().includes(term) ||
        member.fullName.toLowerCase().includes(term) ||
        member.phone.includes(term) ||
        (member.alternatePhone && member.alternatePhone.includes(term)) ||
        (member.email && member.email.toLowerCase().includes(term))
      );
    } catch (error) {
      console.error('Error searching members:', error);
      throw error;
    }
  },

  /**
   * Get members by status
   */
  async getMembersByStatus(status: MemberStatus): Promise<SimpleMember[]> {
    try {
      const members = await this.getAllMembers();
      return members.filter(member => member.status === status);
    } catch (error) {
      console.error('Error getting members by status:', error);
      throw error;
    }
  },

  /**
   * Get members by role
   */
  async getMembersByRole(role: UserRole): Promise<SimpleMember[]> {
    try {
      const members = await this.getAllMembers();
      return members.filter(member => member.role === role);
    } catch (error) {
      console.error('Error getting members by role:', error);
      throw error;
    }
  },

  /**
   * Get member statistics
   */
  async getMemberStats(): Promise<{
    total: number;
    active: number;
    inactive: number;
    pending: number;
    totalShares: number;
    totalFeesCollected: number;
    totalPendingFees: number;
    totalLoansActive: number;
  }> {
    try {
      const members = await this.getAllMembersRaw();

      return {
        total: members.length,
        active: members.filter(m => m.status === 'active').length,
        inactive: members.filter(m => m.status === 'inactive').length,
        pending: members.filter(m => m.status === 'pending').length,
        totalShares: 0, // Would need membership table
        totalFeesCollected: 0, // Would need contributions table
        totalPendingFees: 0, // Would need fee_claims table
        totalLoansActive: 0, // Would need loans table
      };
    } catch (error) {
      console.error('Error getting member stats:', error);
      throw error;
    }
  },

  /**
   * Get all members as SimpleMember array
   */
  async getAllMembers(): Promise<SimpleMember[]> {
    const rawMembers = await this.getAllMembersRaw();
    return rawMembers.map(member => this.toSimpleMember(member));
  },

  /**
   * Get all members as raw data from Supabase
   */
  async getAllMembersRaw(): Promise<any[]> {
    try {
      const { data, error } = await supabase
        .from('members')
        .select('*, account:users!members_user_id_fkey(role)')
        .order('created_at', { ascending: false });

      if (error) throw error;

      console.log(`✅ Loaded ${data?.length || 0} members from Supabase`);
      return data || [];
    } catch (error: any) {
      console.error('Error getting members from Supabase:', error);
      throw new Error('Failed to get members: ' + error.message);
    }
  },

  /**
   * Generate next member ID
   */
  async generateNextMemberId(prefix: string = 'M'): Promise<string> {
    try {
      const members = await this.getAllMembers();

      if (members.length === 0) {
        return `${prefix}001`;
      }

      const numbers = members
        .map(m => {
          const match = m.memberId.match(/\d+/);
          return match ? parseInt(match[0]) : 0;
        })
        .filter(n => n > 0);

      const maxNumber = numbers.length > 0 ? Math.max(...numbers) : 0;
      const nextNumber = maxNumber + 1;

      return `${prefix}${nextNumber.toString().padStart(3, '0')}`;
    } catch (error) {
      console.error('Error generating member ID:', error);
      return `${prefix}${Date.now().toString().slice(-3)}`;
    }
  },
};