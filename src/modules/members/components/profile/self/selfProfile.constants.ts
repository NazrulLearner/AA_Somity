// src/modules/members/components/profile/self/selfProfile.constants.ts
import type { PersonalInformation } from '../../../types/profile';

export type SelfTabId = 'overview' | 'personal' | 'fees' | 'finance' | 'documents';

/** 5 tabs for self-view (vs 9 sections in admin view) */
export const SELF_TABS: { id: SelfTabId; label: string }[] = [
  { id: 'overview', label: 'My Overview' },
  { id: 'personal', label: 'My Info' },
  { id: 'fees', label: 'Fees & Claims' },
  { id: 'finance', label: 'Loan & Investment' },
  { id: 'documents', label: 'Documents' },
];

/**
 * Field policy — who can edit which field:
 *  edit → member themselves (Supabase rules also allow only these fields)
 *  lock → admin only
 *  request → member submits request, admin approves to change
 */
export type FieldPolicy = 'edit' | 'lock' | 'request';

export type EditableKey = 'bloodGroup' | 'occupation' | 'phone' | 'alternatePhone' | 'email' | 'presentAddress';

export interface SelfField {
  key: keyof PersonalInformation;
  label: string;
  policy: FieldPolicy;
  /** input validation — returns error message or null */
  validate?: (value: string) => string | null;
}

const phoneOk = (v: string) => (/^01[3-9]\d{8}$/.test(v.replace(/\D/g, '')) ? null : 'Please enter a valid mobile number');

export const SELF_PERSONAL_CARDS: { title: string; fields: SelfField[] }[] = [
  {
    title: 'Identity',
    fields: [
      { key: 'fullName', label: 'Name', policy: 'lock' },
      { key: 'nidNumber', label: 'NID Number', policy: 'lock' },
      { key: 'dob', label: 'Date of Birth', policy: 'lock' },
      { key: 'bloodGroup', label: 'Blood Group', policy: 'edit' },
      { key: 'occupation', label: 'Occupation', policy: 'edit' },
    ],
  },
  {
    title: 'Contact',
    fields: [
      { key: 'phone', label: 'Mobile', policy: 'edit', validate: phoneOk },
      { key: 'alternatePhone', label: 'Alt. Phone', policy: 'edit', validate: (v) => (v ? phoneOk(v) : null) },
      { key: 'email', label: 'Email', policy: 'edit', validate: (v) => (!v || /^\S+@\S+\.\S+$/.test(v) ? null : 'Please enter a valid email') },
    ],
  },
  {
    title: 'Address',
    fields: [
      { key: 'presentAddress', label: 'Current Address', policy: 'edit', validate: (v) => (v.trim() ? null : 'Please enter an address') },
      { key: 'permanentAddress', label: 'Permanent Address', policy: 'request' },
    ],
  },
  {
    title: 'Family & Nominee',
    fields: [
      { key: 'fatherName', label: "Father's Name", policy: 'lock' },
      { key: 'motherName', label: "Mother's Name", policy: 'lock' },
      { key: 'spouseName', label: "Spouse's Name", policy: 'lock' },
      { key: 'nomineeName', label: 'Nominee', policy: 'request' },
    ],
  },
  {
    title: 'Membership',
    fields: [
      { key: 'memberId', label: 'Member ID', policy: 'lock' },
      { key: 'joinDate', label: 'Join Date', policy: 'lock' },
      { key: 'position', label: 'Position', policy: 'lock' },
    ],
  },
];

export const POLICY_TAG: Record<FieldPolicy, { label: string; cls: string }> = {
  edit:    { label: 'Self-editable',         cls: 'bg-green-100 text-green-800' },
  lock:    { label: 'Admin only',            cls: 'bg-gray-100 text-gray-700' },
  request: { label: 'Request change',        cls: 'bg-blue-100 text-blue-700' },
};
