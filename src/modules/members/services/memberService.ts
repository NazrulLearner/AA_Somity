// src/modules/members/services/memberService.ts
// Core CRUD operations migrated to Supabase

import { supabase } from '../../../services/supabase/client';
import type { Member, MemberStatus, UserRole } from '../../../types';
import { compressImageToBase64, compressProfilePhoto, compressSignature } from '../utils/imageCompression';
import { validateMemberData, isValidMemberId, isValidPhone } from './memberValidation';
import { normalizePhone } from '../utils/phone';
import { memberQueryService } from './memberQueryService';
import { isAssignableRole } from '../../../constants/roles';

// ============================================
// RE-EXPORTS (Backward Compatibility)
// ============================================

export { memberQueryService } from './memberQueryService';
export { validateMemberData, isValidMemberId, isValidPhone } from './memberValidation';
export { compressImageToBase64, compressProfilePhoto, compressSignature } from '../utils/imageCompression';


// ============================================
// MEMBER IDENTITY HELPERS (owner decision 2026-12-16)
// members.id (UUID)        = internal PK; financial tables FK member_id -> id
// members.member_number    = Somity's own fixed member ID (UNIQUE, display)
// members.user_id          = users.id, only if a login account exists
// first_name/last_name mandatory, middle_name optional;
// `name` (full name) is auto-generated from the 3 parts.
// ============================================

export interface MemberNameParts { firstName: string; middleName: string; lastName: string; fullName: string; }

export const buildMemberName = (first?: string | null, middle?: string | null, last?: string | null): MemberNameParts => {
  const firstName = (first || '').trim();
  const middleName = (middle || '').trim();
  const lastName = (last || '').trim();
  return { firstName, middleName, lastName, fullName: [firstName, middleName, lastName].filter(Boolean).join(' ') };
};

/** Read name parts from a DB row; split `name` only for legacy rows without parts. */
export const namePartsFromRow = (data: any): MemberNameParts => {
  if (data?.first_name || data?.last_name) {
    return buildMemberName(data.first_name, data.middle_name, data.last_name);
  }
  const words = (data?.name || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return buildMemberName('', '', '');
  if (words.length === 1) return buildMemberName(words[0], '', words[0]);
  return buildMemberName(words[0], words.slice(1, -1).join(' '), words[words.length - 1]);
};

const duplicateMemberIdError = (memberNumber: string) =>
  new Error(`এই সদস্য আইডি (${memberNumber}) আগেই ব্যবহার করা হয়েছে। অন্য আইডি দিন।`);

/** Friendly duplicate check for the Somity member ID (member_number). */
export const assertMemberNumberAvailable = async (memberNumber: string, excludeId?: string): Promise<void> => {
  const value = (memberNumber || '').trim();
  if (!value) throw new Error('সদস্য আইডি আবশ্যক');
  let query = supabase.from('members').select('id').eq('member_number', value).limit(1);
  if (excludeId) query = query.neq('id', excludeId);
  const { data, error } = await query;
  if (error) throw error;
  if (data && data.length > 0) throw duplicateMemberIdError(value);
};

/**
 * Columns added by later SQL migrations (role-security.sql,
 * members-contact-columns.sql). If the code is pulled before that SQL is
 * run, writes including them fail with 42703/PGRST204 — drop just those
 * columns and retry so member save never breaks. Once the SQL has run,
 * the values persist normally.
 */
export const OPTIONAL_MEMBER_COLUMNS = [
  'intended_role',
  'alternate_phone',
  'emergency_contact_name',
  'emergency_contact_phone',
  'emergency_contact_relation',
  // members-nominee-columns.sql — nominee address/DOB had no columns before.
  'nominee_address',
  'nominee_dob',
] as const;

export const isMissingOptionalColumnError = (err: any, record: Record<string, any>): boolean =>
  !!err &&
  OPTIONAL_MEMBER_COLUMNS.some((c) => c in record) &&
  (err.code === '42703' || err.code === 'PGRST204' ||
    OPTIONAL_MEMBER_COLUMNS.some((c) => new RegExp(c).test(err.message || '')));

export const withoutOptionalColumns = (record: Record<string, any>): Record<string, any> => {
  const copy = { ...record };
  OPTIONAL_MEMBER_COLUMNS.forEach((c) => delete copy[c]);
  return copy;
};

const mapMemberDbError = (err: any, memberNumber?: string): Error => {
  // 23505 = unique_violation (member_number UNIQUE) — race-safe duplicate message
  if (err?.code === '23505' && memberNumber) return duplicateMemberIdError(memberNumber.trim());
  return err instanceof Error ? err : new Error(err?.message || 'সদস্যের তথ্য সেভ করতে সমস্যা হয়েছে');
};


const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resolve a member reference to the internal UUID.
 * Accepts either members.id (UUID, internal) or member_number
 * (Somity member ID, display) — financial writes always use the UUID.
 */
export const resolveMemberUuid = async (idOrMemberNumber: string): Promise<string> => {
  const value = (idOrMemberNumber || '').trim();
  if (UUID_RE.test(value)) return value;
  const { data, error } = await supabase
    .from('members').select('id').eq('member_number', value).single();
  if (error || !data) throw new Error(`সদস্য পাওয়া যায়নি (${value})`);
  return data.id;
};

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
  // null / '' clears the field on update; undefined leaves it untouched.
  gender?: 'male' | 'female' | 'other' | null;
  bloodGroup?: string | null;
  occupation?: string | null;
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
    // Stored in nominee_address / nominee_dob (members-nominee-columns.sql).
    address?: string;
    dateOfBirth?: string;
    // No share column/concept in the Somity — accepted for type
    // compatibility but intentionally not stored.
    share?: number;
  } | null;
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

    const memberNumber = (params.memberId || '').trim();
    if (!memberNumber) throw new Error('সদস্য আইডি আবশ্যক');
    const nameParts = buildMemberName(params.firstName, params.middleName, params.lastName);
    if (!nameParts.firstName) throw new Error('প্রথম নাম আবশ্যক');
    if (!nameParts.lastName) throw new Error('উপনাম (শেষ নাম) আবশ্যক');
    await assertMemberNumberAvailable(memberNumber);
    const now = new Date().toISOString();

    // members.id UUID is generated by DB; member_number is the Somity member ID.
    const dbRecord: Record<string, any> = {
      member_number: memberNumber,
      first_name: nameParts.firstName,
      middle_name: nameParts.middleName || null,
      last_name: nameParts.lastName,
      name: nameParts.fullName,
      phone: normalizePhone(params.phone) || null,
      // Contact columns (members-contact-columns.sql). Only sent when
      // filled in; pre-SQL databases retry without them (see below).
      ...(normalizePhone(params.alternatePhone)
        ? { alternate_phone: normalizePhone(params.alternatePhone) }
        : {}),
      ...(params.emergencyContact?.name?.trim()
        ? { emergency_contact_name: params.emergencyContact.name.trim() }
        : {}),
      ...(normalizePhone(params.emergencyContact?.phone)
        ? { emergency_contact_phone: normalizePhone(params.emergencyContact?.phone) }
        : {}),
      ...(params.emergencyContact?.relation?.trim()
        ? { emergency_contact_relation: params.emergencyContact.relation.trim() }
        : {}),
      nominee_name: params.nominee?.name?.trim() || null,
      nominee_relation: params.nominee?.relation?.trim() || null,
      nominee_nid: params.nominee?.nid?.trim() || null,
      nominee_phone: normalizePhone(params.nominee?.phone) || null,
      // Only sent when filled; pre-SQL databases retry without them.
      ...(params.nominee?.address?.trim()
        ? { nominee_address: params.nominee.address.trim() }
        : {}),
      ...(params.nominee?.dateOfBirth
        ? { nominee_dob: params.nominee.dateOfBirth }
        : {}),
      email: params.email || null,
      nid: params.nidNumber || null,
      date_of_birth: params.dateOfBirth || null,
      // Personal fields — columns existed since the first schema but were
      // never wired into create, so they were silently dropped.
      gender: (params.gender === 'male' || params.gender === 'female' || params.gender === 'other')
        ? params.gender
        : null,
      blood_group: params.bloodGroup?.trim() || null,
      occupation: params.occupation?.trim() || null,
      father_name: params.fatherName || null,
      mother_name: params.motherName || null,
      spouse_name: params.spouseName || null,
      address: params.address?.presentAddress || null,
      address_bn: params.address?.permanentAddress || null,
      join_date: params.membership?.dateOfJoin || new Date().toISOString().split('T')[0],
      // Role chosen at add-member time; pre-fills account creation later.
      // Permission source of truth remains users.role once account exists.
      ...(isAssignableRole(params.membership?.role)
        ? { intended_role: params.membership.role }
        : {}),
      status: (params.membership?.status || 'active') as any,
      user_id: params.uid || null,
      created_at: now,
      updated_at: now,
    };

    let { data: inserted, error } = await supabase
      .from('members')
      .insert(dbRecord)
      .select('id')
      .single();
    if (error && isMissingOptionalColumnError(error, dbRecord)) {
      // intended_role / contact columns not in DB yet (SQL not run) —
      // save the member without them rather than failing the whole add.
      console.warn('members optional columns missing (run role-security.sql / members-contact-columns.sql / members-nominee-columns.sql); retrying without them');
      ({ data: inserted, error } = await supabase
        .from('members').insert(withoutOptionalColumns(dbRecord)).select('id').single());
    }

    if (error) throw mapMemberDbError(error, memberNumber);
    console.log('✅ Member created successfully in Supabase:', inserted?.id);
    return inserted.id;
  } catch (err: any) {
    console.error('❌ Error creating member:', err);
    throw mapMemberDbError(err, params.memberId);
  }
};

// ============================================
// GET MEMBER BY ID
// ============================================

export const getMemberById = async (idOrMemberNumber: string): Promise<Member | null> => {
  try {
    const id = await resolveMemberUuid(idOrMemberNumber).catch(() => null);
    if (!id) return null;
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

    const nameParts = namePartsFromRow(data);
    let accountRole: string | undefined;
    if (data.user_id) {
      const { data: account } = await supabase
        .from('users').select('role').eq('id', data.user_id).maybeSingle();
      accountRole = account?.role;
    }
    return {
      id: data.id,
      memberId: data.member_number,
      uid: data.user_id,
      firstName: nameParts.firstName,
      middleName: nameParts.middleName,
      lastName: nameParts.lastName,
      fullName: nameParts.fullName || data.name || '',
      phone: data.phone || '',
      // select('*') — undefined until members-contact-columns.sql runs.
      alternatePhone: data.alternate_phone || '',
      emergencyContact: (data.emergency_contact_name || data.emergency_contact_phone || data.emergency_contact_relation)
        ? {
            name: data.emergency_contact_name || '',
            phone: data.emergency_contact_phone || '',
            relation: data.emergency_contact_relation || '',
          }
        : undefined,
      email: data.email || '',
      nidNumber: data.nid || '',
      dateOfBirth: data.date_of_birth || '',
      gender: data.gender || '',
      bloodGroup: data.blood_group || '',
      occupation: data.occupation || '',
      nominee: (data.nominee_name || data.nominee_relation || data.nominee_nid ||
        data.nominee_phone || data.nominee_address || data.nominee_dob)
        ? {
            name: data.nominee_name || '',
            relation: data.nominee_relation || '',
            nid: data.nominee_nid || '',
            phone: data.nominee_phone || '',
            // select('*') — undefined until members-nominee-columns.sql runs.
            address: data.nominee_address || '',
            dateOfBirth: data.nominee_dob || '',
          }
        : undefined,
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
        role: (isAssignableRole(accountRole) ? accountRole
          : isAssignableRole(data.intended_role) ? data.intended_role
          : 'member') as UserRole,
        // No share/fee columns on members table — 0 = not recorded, never fake numbers.
        shareCount: 0,
        monthlyFee: 0,
        totalShareValue: 0,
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

export const updateMember = async (idOrMemberNumber: string, updates: Partial<CreateMemberParams>): Promise<void> => {
  try {
    const id = await resolveMemberUuid(idOrMemberNumber);
    const dbUpdates: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    if (updates.memberId !== undefined) {
      const memberNumber = updates.memberId.trim();
      if (!memberNumber) throw new Error('সদস্য আইডি আবশ্যক');
      await assertMemberNumberAvailable(memberNumber, id);
      dbUpdates.member_number = memberNumber;
    }
    if (updates.firstName !== undefined || updates.middleName !== undefined || updates.lastName !== undefined) {
      // Merge with existing parts so a partial edit cannot wipe the other parts.
      const { data: existing, error: fetchError } = await supabase
        .from('members').select('first_name, middle_name, last_name, name').eq('id', id).single();
      if (fetchError) throw fetchError;
      const current = namePartsFromRow(existing);
      const merged = buildMemberName(
        updates.firstName !== undefined ? updates.firstName : current.firstName,
        updates.middleName !== undefined ? updates.middleName : current.middleName,
        updates.lastName !== undefined ? updates.lastName : current.lastName,
      );
      if (!merged.firstName) throw new Error('প্রথম নাম আবশ্যক');
      if (!merged.lastName) throw new Error('উপনাম (শেষ নাম) আবশ্যক');
      dbUpdates.first_name = merged.firstName;
      dbUpdates.middle_name = merged.middleName || null;
      dbUpdates.last_name = merged.lastName;
      dbUpdates.name = merged.fullName;
    }
    if (updates.phone) dbUpdates.phone = normalizePhone(updates.phone);
    // '' clears the field (profile edit sends '' when emptied).
    if (updates.alternatePhone !== undefined) {
      dbUpdates.alternate_phone = normalizePhone(updates.alternatePhone) || null;
    }
    if (updates.emergencyContact !== undefined) {
      dbUpdates.emergency_contact_name = updates.emergencyContact?.name?.trim() || null;
      dbUpdates.emergency_contact_phone = normalizePhone(updates.emergencyContact?.phone) || null;
      dbUpdates.emergency_contact_relation = updates.emergencyContact?.relation?.trim() || null;
    }
    if (updates.email !== undefined) dbUpdates.email = updates.email;
    if (updates.nidNumber) dbUpdates.nid = updates.nidNumber;
    if (updates.dateOfBirth !== undefined) dbUpdates.date_of_birth = updates.dateOfBirth || null;
    // Personal fields: undefined = untouched, null/'' = clear in DB.
    // NOTE self-edit guard (role-security.sql): a 'member' role cannot
    // change gender/blood_group/nominee_* — the trigger rejects the whole
    // update. Occupation is not guard-blocked, so self-edit can save it.
    // Admin/super_admin edits save all of these.
    if (updates.gender !== undefined) {
      dbUpdates.gender = (updates.gender === 'male' || updates.gender === 'female' || updates.gender === 'other')
        ? updates.gender
        : null;
    }
    if (updates.bloodGroup !== undefined) dbUpdates.blood_group = updates.bloodGroup?.trim() || null;
    if (updates.occupation !== undefined) dbUpdates.occupation = updates.occupation?.trim() || null;
    if (updates.nominee !== undefined) {
      // A nominee object replaces all nominee columns; omitted/empty
      // sub-fields clear (admin edit sends '' for emptied fields).
      // nominee: null clears the whole nominee.
      dbUpdates.nominee_name = updates.nominee?.name?.trim() || null;
      dbUpdates.nominee_relation = updates.nominee?.relation?.trim() || null;
      dbUpdates.nominee_nid = updates.nominee?.nid?.trim() || null;
      dbUpdates.nominee_phone = normalizePhone(updates.nominee?.phone) || null;
      dbUpdates.nominee_address = updates.nominee?.address?.trim() || null;
      dbUpdates.nominee_dob = updates.nominee?.dateOfBirth || null;
    }
    if (updates.fatherName) dbUpdates.father_name = updates.fatherName;
    if (updates.motherName) dbUpdates.mother_name = updates.motherName;
    if (updates.spouseName !== undefined) dbUpdates.spouse_name = updates.spouseName;
    if (updates.address?.presentAddress) dbUpdates.address = updates.address.presentAddress;
    if (updates.membership?.status) dbUpdates.status = updates.membership.status;
    if (updates.uid !== undefined) dbUpdates.user_id = updates.uid;
    if (isAssignableRole(updates.membership?.role)) dbUpdates.intended_role = updates.membership.role;

    let { error } = await supabase
      .from('members')
      .update(dbUpdates)
      .eq('id', id);
    if (error && isMissingOptionalColumnError(error, dbUpdates)) {
      console.warn('members optional columns missing (run role-security.sql / members-contact-columns.sql / members-nominee-columns.sql); retrying without them');
      ({ error } = await supabase.from('members').update(withoutOptionalColumns(dbUpdates)).eq('id', id));
    }

    if (error) throw mapMemberDbError(error, updates.memberId);
    console.log('✅ Member updated successfully:', id);
  } catch (err: any) {
    console.error('❌ Error updating member:', err);
    throw mapMemberDbError(err, updates.memberId);
  }
};

// ============================================
// DELETE MEMBER
// ============================================

export const deleteMember = async (idOrMemberNumber: string): Promise<void> => {
  try {
    const id = await resolveMemberUuid(idOrMemberNumber);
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

export const updateMemberPhoto = async (idOrMemberNumber: string, photoFile: File, updatedBy: string): Promise<string> => {
  try {
    const id = await resolveMemberUuid(idOrMemberNumber);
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