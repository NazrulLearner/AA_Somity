// Assignable roles = exactly the DB `user_role` enum values.
// NOTE: 'president' is NOT in the DB enum (owner decision pending),
// so it must never be offered/saved until the enum is extended.
// users.role is the single source of truth for permissions;
// members.intended_role only remembers the role chosen at add-member
// time (before a login account exists) to pre-fill account creation.
export const ASSIGNABLE_ROLES = [
  'super_admin',
  'admin',
  'cashier',
  'manager',
  'accountant',
  'collector',
  'member',
] as const;

export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export const ROLE_LABELS_BN: Record<AssignableRole, string> = {
  super_admin: 'সুপার অ্যাডমিন',
  admin: 'অ্যাডমিন',
  cashier: 'ক্যাশিয়ার',
  manager: 'ম্যানেজার',
  accountant: 'অ্যাকাউন্ট্যান্ট',
  collector: 'কালেক্টর',
  member: 'সদস্য',
};

export const isAssignableRole = (v: unknown): v is AssignableRole =>
  typeof v === 'string' && (ASSIGNABLE_ROLES as readonly string[]).includes(v);

export const roleLabelBn = (role?: string | null): string =>
  isAssignableRole(role) ? ROLE_LABELS_BN[role] : 'সদস্য';
