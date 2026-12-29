// src/modules/members/permissions.ts
// Roles: super_admin, admin, president, manager, cashier, accountant, collector, member
//
// ▸ admin / super_admin  → সব কিছু (member edit/add/delete, fee entry, claim approve)
// ▸ manager / cashier / accountant → edit নেই; শুধু দেখা + কল + ফি সংগ্রহ (Contribution Entry)
// ▸ president / collector → শুধু দেখা + কল (ফি সংগ্রহ বাটন নেই) — বদলাতে চাইলে নিচের canCollectFromProfile এ role যোগ করুন
// ▸ member → শুধু নিজের প্রোফাইল (self view)

const STAFF = ["super_admin", "admin", "president", "manager", "cashier", "accountant", "collector"];

export const memberPermissions = {
  // View
  canViewMembers: STAFF,                       // member list page + view icon
  canViewProfile: [...STAFF, "member"],        // member শুধু নিজেরটা (page এ owner check আছে)
  canViewAnyProfile: STAFF,                    // অন্য সদস্যের প্রোফাইল
  canCallMember: STAFF,                        // ফোন নম্বর দেখা / কল করা
  canViewActivityLog: ["super_admin", "admin", "president"],                       // লগইন/IP/ভিউ লগ
  canViewLedger: ["super_admin", "admin", "president", "manager", "accountant"],   // হিসাব ও লেজার

  // Fee collection (profile এর "ফি সংগ্রহ করুন" → Contribution Entry, সদস্য auto-select)
  canCollectFromProfile: ["super_admin", "admin", "manager", "cashier", "accountant"],

  // Edit — শুধু admin
  canAddMember: ["super_admin", "admin"],
  canEditMember: ["super_admin", "admin"],
  canDeleteMember: ["super_admin", "admin"],

  // ID Card print — শুধু admin
  canPrintIdCard: ["super_admin", "admin"],

  // All Members Excel export (phone + email যায়) — শুধু admin
  canExportMembers: ["super_admin", "admin"],

  // Member self-service (selfProfile.constants.ts এর policy = 'edit' field গুলো)
  canEditOwnContact: ["member"],
  canRequestProfileChange: ["member"],

  // Profile change requests (member er tatho shongshodhon er onurodh)
  canViewProfileRequests: ["super_admin", "admin", "president"],
  canReviewProfileRequests: ["super_admin", "admin"],
};

export const hasPermission = (list: string[], role?: string | null): boolean => !!role && list.includes(role);

export default memberPermissions;
