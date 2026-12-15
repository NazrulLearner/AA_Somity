// src/modules/members/services/memberService.ts
// Core CRUD operations migrated to Supabase

import { supabase } from '../../../services/supabase/client';
import type { Member, MemberStatus, UserRole } from '../../../types';
import { compressImageToBase64, compressProfilePhoto, compressSignature } from '../utils/imageCompression';
import { validateMemberData, isValidMemberId, isValidPhone } from './memberValidation';
import { memberQueryService } from './memberQueryService';

// ============================================
// RE-EXPORTS (Backward Compatibility)
// ============================================

export { memberQueryService } from './memberQueryService';
export { validateMemberData, isValidMemberId, isValidPhone } from './memberValidation';
export { compressImageToBase64, compressProfilePhoto, compressSignature } from '../utils/imageCompression';

// ============================================
// ADD MEMBER (Wrapper for createMember - used by AddMember.tsx)
// ============================================

/**
 * Add a new member - wrapper around createMember for backward compatibility
 * Handles photo and signature file uploads (base64 compression)
 */
export const addMember = async (
  memberData: CreateMemberParams,
  photoFile?: File | null,
  signatureFile?: File | null
): Promise<string> => {
  try {
    // Handle photo upload if provided
    let photoUrl = memberData.photoUrl || '';
    if (photoFile) {
      const compressed = await compressProfilePhoto(photoFile);
      photoUrl = compressed;
    }

    // Handle signature upload if provided
    let signatureUrl = memberData.signatureUrl || '';
    if (signatureFile) {
      const compressed = await compressSignature(signatureFile);
      signatureUrl = compressed;
    }

    // Create member with photo/signature URLs
    const memberId = await createMember({
      ...memberData,
      photoUrl,
      signatureUrl,
    });

    return memberId;
  } catch (err: any) {
    console.error('❌ Error adding member:', err);
    throw new Error(err.message || 'সদস্য যোগ করতে সমস্যা হয়েছে');
  }
};

// ============================================
// CREATE NEW MEMBER
// ============================================

export interface CreateMemberParams {
  id?: string;
  uid?: string;
  personal?: any;
  memberId: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  fullName: string;
  phone: string;
  alternatePhone?: string;
  email?: string;
  nidNumber?: string;
  dateOfBirth: string;
  gender?: 'male' | 'female' | 'other';
  bloodGroup?: string;
  occupation?: string;
  photoUrl?: string;
  signatureUrl?: string;
  fatherName: string;
  motherName: string;
  spouseName?: string;
  nominee?: {
    name: string;
    relation: string;
    nid?: string;
    phone?: string;
    share?: number;
  };
  referenceMemberId?: string;
  emergencyContact?: {
    name: string;
    phone: string;
    relation: string;
  };
  address: {
    country?: string;
    division: string;
    district: string;
    upazila?: string;
    union?: string;
    village?: string;
    presentAddress: string;
    permanentAddress?: string;
    sameAsPresent?: boolean;
  };
  membership: {
    dateOfJoin: string;
    membershipType?: 'regular' | 'special';
    position: string;
    role?: UserRole;
    status?: MemberStatus;
    shareCount: number;
    perShareFee?: number;
    monthlyFee: number;
    totalShareValue: number;
  };
  createdBy: string;
}

export const createMember = async (params: CreateMemberParams): Promise<string> => {
  try {
    const validation = validateMemberData(params as any);
    if (!validation.isValid) {
      throw new Error(`সদস্যের তথ্য সঠিক নয়: ${validation.errors.join(', ')}`);
    }

    const memberId = params.id || `MEM-${Date.now()}`;
    const now = new Date().toISOString();

    const dbRecord = {
      id: memberId,
      member_number: params.memberId,
      // fullName rule: `name` is ALWAYS derived from the 3 parts — never stored independently.
      // first/middle/last are the source of truth (now real columns on `members`).
      name: [params.firstName, params.middleName, params.lastName].filter(Boolean).join(' '),
      first_name: params.firstName || '',
      middle_name: params.middleName || '',
      last_name: params.lastName || '',
      phone: params.phone,
      email: params.email || '',
      nid: params.nidNumber || '',
      date_of_birth: params.dateOfBirth || '',
      father_name: params.fatherName || '',
      mother_name: params.motherName || '',
      spouse_name: params.spouseName || '',
      address: params.address?.presentAddress || '',
      address_bn: params.address?.permanentAddress || '',
      join_date: params.membership?.dateOfJoin || new Date().toISOString().split('T')[0],
      status: (params.membership?.status || 'active') as any,
      user_id: params.uid || null,
      created_at: now,
      updated_at: now,
    };

    const { error } = await supabase
      .from('members')
      .insert(dbRecord);

    if (error) throw error;
    console.log('✅ Member created successfully in Supabase:', memberId);
    return memberId;
  } catch (err: any) {
    console.error('❌ Error creating member:', err);
    throw new Error(err.message || 'সদস্য তৈরি করতে সমস্যা হয়েছে');
  }
};

// ============================================
// GET MEMBER BY ID
// ============================================

export const getMemberById = async (id: string): Promise<Member | null> => {
  try {
    const { data, error } = await supabase
      .from('members')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null;
      throw error;
    }

    if (!data) return null;

    return {
      id: data.id,
      memberId: data.member_number,
      uid: data.user_id,
      firstName: data.first_name || '',
      middleName: data.middle_name || '',
      lastName: data.last_name || '',
      fullName: [data.first_name, data.middle_name, data.last_name].filter(Boolean).join(' '),
      phone: data.phone || '',
      email: data.email || '',
      nidNumber: data.nid || '',
      dateOfBirth: data.date_of_birth || '',
      fatherName: data.father_name || '',
      motherName: data.mother_name || '',
      spouseName: data.spouse_name || '',
      photoUrl: '',
      signatureUrl: '',
      address: {
        presentAddress: data.address || '',
        permanentAddress: data.address_bn || '',
        district: '',
        division: '',
      },
      membership: {
        dateOfJoin: data.join_date || '',
        status: data.status || 'active',
        position: 'Member',
        shareCount: 1,
        monthlyFee: 500,
        totalShareValue: 500,
      },
      financials: {},
      verification: {},
      metadata: {},
    } as unknown as Member;
  } catch (err) {
    console.error('❌ Error getting member by ID:', err);
    return null;
  }
};

// ============================================
// UPDATE MEMBER
// ============================================

export const updateMember = async (id: string, updates: Partial<CreateMemberParams>): Promise<void> => {
  try {
    const dbUpdates: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    if (
      updates.firstName !== undefined ||
      updates.middleName !== undefined ||
      updates.lastName !== undefined
    ) {
      // Re-derive `name` from the 3 parts even on partial updates — fetch the
      // current values so the untouched parts are preserved.
      const { data: current } = await supabase
        .from('members')
        .select('first_name, middle_name, last_name')
        .eq('id', id)
        .maybeSingle();
      if (updates.firstName !== undefined) dbUpdates.first_name = updates.firstName;
      if (updates.middleName !== undefined) dbUpdates.middle_name = updates.middleName;
      if (updates.lastName !== undefined) dbUpdates.last_name = updates.lastName;
      const mergedFirst = updates.firstName ?? current?.first_name ?? '';
      const mergedMiddle = updates.middleName ?? current?.middle_name ?? '';
      const mergedLast = updates.lastName ?? current?.last_name ?? '';
      dbUpdates.name = [mergedFirst, mergedMiddle, mergedLast].filter(Boolean).join(' ');
    }
    if (updates.phone) dbUpdates.phone = updates.phone;
    if (updates.email !== undefined) dbUpdates.email = updates.email;
    if (updates.nidNumber) dbUpdates.nid = updates.nidNumber;
    if (updates.dateOfBirth) dbUpdates.date_of_birth = updates.dateOfBirth;
    if (updates.fatherName) dbUpdates.father_name = updates.fatherName;
    if (updates.motherName) dbUpdates.mother_name = updates.motherName;
    if (updates.spouseName !== undefined) dbUpdates.spouse_name = updates.spouseName;
    if (updates.address?.presentAddress) dbUpdates.address = updates.address.presentAddress;
    if (updates.membership?.status) dbUpdates.status = updates.membership.status;
    if (updates.uid !== undefined) dbUpdates.user_id = updates.uid;

    const { error } = await supabase
      .from('members')
      .update(dbUpdates)
      .eq('id', id);

    if (error) throw error;
    console.log('✅ Member updated successfully:', id);
  } catch (err: any) {
    console.error('❌ Error updating member:', err);
    throw new Error(err.message || 'সদস্য আপডেট করতে সমস্যা হয়েছে');
  }
};

// ============================================
// DELETE MEMBER
// ============================================

export const deleteMember = async (id: string): Promise<void> => {
  try {
    const { error } = await supabase
      .from('members')
      .delete()
      .eq('id', id);

    if (error) throw error;
    console.log('✅ Member deleted successfully:', id);
  } catch (err: any) {
    console.error('❌ Error deleting member:', err);
    throw new Error(err.message || 'সদস্য ডিলিট করতে সমস্যা হয়েছে');
  }
};

// ============================================
// UPDATE MEMBER PHOTO
// ============================================

export const updateMemberPhoto = async (id: string, photoFile: File, updatedBy: string): Promise<string> => {
  try {
    const compressed = await compressProfilePhoto(photoFile);

    const { error } = await supabase
      .from('members')
      .update({
        photo_url: compressed,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);

    if (error) throw error;
    console.log('✅ Member photo updated successfully:', id);
    return compressed;
  } catch (err: any) {
    console.error('❌ Error updating member photo:', err);
    throw new Error(err.message || 'সদস্যের ছবি আপডেট করতে সমস্যা হয়েছে');
  }
};

// ============================================
// NAMESPACE EXPORT (Backward Compatibility)
// ============================================

/**
 * memberService namespace - provides backward compatibility
 * for code importing { memberService } from '...'
 */
export const memberService = {
  // Re-exports & Query methods
  ...memberQueryService,
  getSimpleMembers: async () => memberQueryService.getAllMembers(),
  validateMemberData,
  isValidMemberId,
  isValidPhone,
  compressImageToBase64,
  compressProfilePhoto,
  compressSignature,
  // CRUD operations
  createMember,
  getMemberById,
  updateMember,
  updateMemberPhoto,
  deleteMember,
  addMember,
};