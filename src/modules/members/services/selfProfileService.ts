// src/modules/members/services/selfProfileService.ts
//
// ✅ REAL — member নিজের তথ্য আপডেট / সংশোধনের অনুরোধ (Supabase version)
//   updateMyProfile -> members table এ শুধু EditableKey field
//   requestChange   -> member_change_requests collection (admin approve করলে apply করবেন)

import { supabase } from '../../../services/supabase/client';
import { normalizePhone } from '../utils/phone';
import { isMissingOptionalColumnError, withoutOptionalColumns } from './memberService';
import type { EditableKey } from '../components/profile/self/selfProfile.constants';

export type ProfilePatch = Partial<Record<EditableKey, string>>;

export type ChangeRequestStatus = 'pending' | 'approved' | 'rejected';

export interface ProfileChangeRequest {
  requestId: string;
  memberId: string;
  memberName: string;
  fieldLabel: string;
  oldValue?: string;
  newValue: string;
  reason?: string;
  status: ChangeRequestStatus;
  createdAt: string;
  reviewedBy?: string;
  rejectReason?: string;
  reviewedAt?: string;
}

/**
 * UI field -> Supabase column name, for MEMBER self-edit.
 * blood_group is deliberately absent: the DB self-edit guard
 * (role-security.sql) rejects member-role changes to blood_group,
 * gender and nominee_*, so offering it here would fail the whole save.
 * Occupation is not guard-blocked and stays self-editable.
 */
const FIELD_PATH: Partial<Record<EditableKey, string>> = {
  occupation: 'occupation',
  phone: 'phone',
  // alternate_phone added by supabase/members-contact-columns.sql;
  // writes fall back without it until that SQL has run (see below).
  alternatePhone: 'alternate_phone',
  email: 'email',
  presentAddress: 'address',
};

/**
 * Change-request approval is done by an admin, so guard-blocked fields
 * (blood group, nominee) CAN be applied here. Keys cover both the
 * field key and the display label a request may have been stored with.
 */
const APPROVAL_FIELD_PATH: Record<string, string> = {
  ...FIELD_PATH,
  bloodGroup: 'blood_group',
  nomineeName: 'nominee_name',
  Nominee: 'nominee_name',
};

const PHONE_KEYS: EditableKey[] = ['phone', 'alternatePhone'];

/**
 * Update a members row, retrying without the optional contact columns
 * if the DB does not have them yet (members-contact-columns.sql not run)
 * so a self-edit never fails just because the migration is pending.
 */
const updateMemberRow = async (memberRowId: string, update: Record<string, any>): Promise<void> => {
  let { error } = await supabase.from('members').update(update).eq('id', memberRowId);
  if (error && isMissingOptionalColumnError(error, update)) {
    console.warn('members optional columns missing (run members-contact-columns.sql); retrying without them');
    ({ error } = await supabase
      .from('members').update(withoutOptionalColumns(update)).eq('id', memberRowId));
  }
  if (error) throw error;
};

export const selfProfileService = {
  async updateMyProfile(memberId: string, patch: ProfilePatch): Promise<ProfilePatch> {
    if (!memberId) throw new Error('memberId পাওয়া যায়নি');

    // Find member by member_number
    const { data: member, error: findError } = await supabase
      .from('members')
      .select('id')
      .eq('member_number', memberId)
      .single();

    if (findError || !member) throw new Error('সদস্য পাওয়া যায়নি');

    const update: Record<string, any> = { updated_at: new Date().toISOString() };
    (Object.keys(patch) as EditableKey[]).forEach((k) => {
      if (!FIELD_PATH[k]) return;
      const value = (patch[k] ?? '').trim();
      // Phones stored normalized in E.164; '' clears alternate phone.
      update[FIELD_PATH[k]] = PHONE_KEYS.includes(k)
        ? (normalizePhone(value) || (k === 'alternatePhone' ? null : value))
        : value;
    });

    await updateMemberRow(member.id, update);
    return patch;
  },

  async requestChange(memberId: string, fieldLabel: string, newValue: string, reason: string): Promise<void> {
    if (!newValue.trim()) throw new Error('নতুন তথ্য লিখুন');

    // Find member by member_number
    const { data: member, error: findError } = await supabase
      .from('members')
      .select('id, name')
      .eq('member_number', memberId)
      .single();

    if (findError || !member) throw new Error('সদস্য পাওয়া যায়নি');

    const { error } = await supabase
      .from('member_change_requests')
      .insert({
        member_id: member.id,
        requested_by: memberId,
        field_changes: { [fieldLabel]: { old: null, new: newValue.trim() } },
        status: 'pending',
        created_at: new Date().toISOString(),
      });

    if (error) throw error;
  },

  async listChangeRequests(status?: ChangeRequestStatus): Promise<ProfileChangeRequest[]> {
    let query = supabase
      .from('member_change_requests')
      .select('*')
      .order('created_at', { ascending: false });

    if (status) {
      query = query.eq('status', status);
    }

    const { data, error } = await query;

    if (error) throw error;

    return (data || []).map((d: any) => {
      const fieldChanges = d.field_changes as Record<string, { old: any; new: any }> || {};
      const firstKey = Object.keys(fieldChanges)[0] || '';
      const changeObj = fieldChanges[firstKey] || { old: '', new: '' };

      return {
        requestId: d.id,
        memberId: d.member_id,
        memberName: d.requested_by,
        fieldLabel: firstKey,
        oldValue: typeof changeObj.old === 'string' ? changeObj.old : JSON.stringify(changeObj.old || ''),
        newValue: typeof changeObj.new === 'string' ? changeObj.new : JSON.stringify(changeObj.new || ''),
        reason: '',
        status: d.status,
        createdAt: d.created_at,
        reviewedBy: d.reviewed_by,
        rejectReason: d.rejection_reason,
        reviewedAt: d.reviewed_at,
      };
    });
  },

  async approveChangeRequest(requestId: string, reviewerName: string): Promise<ProfileChangeRequest> {
    const { data: request, error: fetchError } = await supabase
      .from('member_change_requests')
      .select('*')
      .eq('id', requestId)
      .single();

    if (fetchError || !request) throw new Error('অনুরোধ পাওয়া যায়নি');

    const d = request as any;
    if (d.status !== 'pending') throw new Error('এই অনুরোধ এখনো pending নয়');

    const fieldChanges = d.field_changes as Record<string, { old: any; new: any }> || {};
    const fieldKey = Object.keys(fieldChanges)[0] as EditableKey;
    const newValue = fieldChanges[fieldKey]?.new;

    if (APPROVAL_FIELD_PATH[fieldKey] && newValue) {
      const value = PHONE_KEYS.includes(fieldKey)
        ? (normalizePhone(newValue) || newValue)
        : newValue;
      await updateMemberRow(d.member_id, {
        [APPROVAL_FIELD_PATH[fieldKey]]: value,
        updated_at: new Date().toISOString(),
      });
    }

    const now = new Date().toISOString();
    const { error: approveError } = await supabase
      .from('member_change_requests')
      .update({
        status: 'approved',
        reviewed_by: reviewerName,
        reviewed_at: now,
      })
      .eq('id', requestId);

    if (approveError) throw approveError;

    return {
      requestId,
      memberId: d.member_id,
      memberName: d.requested_by,
      fieldLabel: fieldKey,
      oldValue: JSON.stringify(fieldChanges[fieldKey]?.old || ''),
      newValue: JSON.stringify(newValue),
      reason: '',
      status: 'approved',
      createdAt: d.created_at || now,
      reviewedBy: reviewerName,
      reviewedAt: now,
    };
  },

  async rejectChangeRequest(requestId: string, reason: string, reviewerName: string): Promise<ProfileChangeRequest> {
    const { data: request, error: fetchError } = await supabase
      .from('member_change_requests')
      .select('*')
      .eq('id', requestId)
      .single();

    if (fetchError || !request) throw new Error('অনুরোধ পাওয়া যায়নি');
    const d = request as any;
    if (d.status !== 'pending') throw new Error('এই অনুরোধ এখনো pending নয়');

    const fieldChanges = d.field_changes as Record<string, { old: any; new: any }> || {};
    const firstKey = Object.keys(fieldChanges)[0] || '';
    const now = new Date().toISOString();

    const { error } = await supabase
      .from('member_change_requests')
      .update({
        status: 'rejected',
        rejection_reason: reason.trim(),
        reviewed_by: reviewerName,
        reviewed_at: now,
      })
      .eq('id', requestId);

    if (error) throw error;

    return {
      requestId,
      memberId: d.member_id,
      memberName: d.requested_by,
      fieldLabel: firstKey,
      oldValue: JSON.stringify(fieldChanges[firstKey]?.old || ''),
      newValue: JSON.stringify(fieldChanges[firstKey]?.new || ''),
      reason: '',
      status: 'rejected',
      createdAt: d.created_at || now,
      rejectReason: reason.trim(),
      reviewedBy: reviewerName,
      reviewedAt: now,
    };
  },
};

export default selfProfileService;