export const treasuryPermissions = {
  // View permissions
  canViewTreasury: ["admin", "cashier", "super_admin"],
  canViewBankAccounts: ["admin", "super_admin"],
  // Financial Ledger দেখা — route guard + menu-এর সঙ্গে একই তালিকা
  canViewLedger: ["admin", "super_admin", "accountant", "manager", "president"],
  canViewTransactions: ["admin", "cashier", "super_admin"],

  // Action permissions
  canCashInOut: ["admin", "cashier", "super_admin"],
  canTransferFunds: ["admin", "super_admin"],
  // Ledger যাচাই/বাতিল/Reverse — শুধু Admin/Super Admin (Engine RPC-ও একই নিয়ম)
  canVerifyLedger: ["admin", "super_admin"],
  canRejectLedger: ["admin", "super_admin"],
  canReverseLedger: ["admin", "super_admin"],
  // Manual আয়/খরচ entry — Accountant দিতে পারবেন, যাচাই Admin/Super Admin
  canManualLedgerEntry: ["admin", "super_admin", "accountant"],

  // Management permissions (শুধু admin)
  canManageBankAccounts: ["admin", "super_admin"],
  // লেনদেন কখনো মোছা হয় না — ভুল হলে Reverse (উপরে canReverseLedger)
};

export default treasuryPermissions;
