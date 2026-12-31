export const contributionsMenu = [
  {
    key: "contributions",
    label: "Contributions",
    icon: "dollar",
    // CHANGED: "member" যোগ — না হলে member এর কাছে পুরো Contributions মেনু (এবং child গুলো) লুকিয়ে থাকবে
    roles: ["admin", "president", "manager", "cashier", "accountant", "collector", "member", "super_admin"],
    children: [
      {
        key: "contribution_overview",
        label: "Overview",
        path: "/contributions",
        icon: "layout-dashboard",
        // Nazrul 2026-12-29: Overview সবার জন্য — member-রাও মোট জমা/বকেয়া দেখবে
        roles: ["admin", "president", "manager", "cashier", "accountant", "collector", "member", "super_admin"],
      },
      {
        key: "contribution_claim",            // NEW
        label: "Claim Fee",
        path: "/contributions/claim",
        icon: "hand-coins",
        // Nazrul 2026-12-29: Claim Fee সবার জন্য
        roles: ["admin", "president", "manager", "cashier", "accountant", "collector", "member", "super_admin"],
      },
      {
        key: "contribution_entry",
        label: "Contribution Entry",
        path: "/contributions/entry",
        icon: "plus-circle",
        // Nazrul 2026-12-29: Entry শুধু super_admin/admin/cashier/collector
        roles: ["super_admin", "admin", "cashier", "collector"],
      },
      {
        key: "contribution_history",
        label: "History",
        path: "/contributions/history",
        icon: "history",
        roles: ["admin", "president", "manager", "cashier", "accountant", "collector", "member", "super_admin"],
      },
      {
        key: "fee_claims",                    // NEW
        label: "Fee Claims",
        path: "/contributions/claims",
        icon: "inbox",
        roles: ["admin", "president", "manager", "cashier", "accountant", "collector", "super_admin"],
      },
      {
        key: "collection_status",
        label: "Collection Status",
        path: "/contributions/collection-status",
        icon: "file-chart",
        // Nazrul 2026-12-31: accountant/manager/president-ও দেখবে
        roles: ["super_admin", "admin", "president", "manager", "accountant"],
      },
      {
        key: "contribution_renewal",
        label: "Renewal / নবায়ন",
        path: "/contributions/renewal",
        icon: "calendar-check",
        roles: ["admin", "super_admin"],
      },
      {
        key: "contribution_reports",
        label: "Reports",
        path: "/contributions/reports",
        icon: "bar-chart",
        // Nazrul 2026-12-29: Reports সবার জন্য; member শুধু নিজেরটা দেখবে (page-এ scope করা)
        roles: ["admin", "president", "manager", "cashier", "accountant", "collector", "member", "super_admin"],
      },
    ],
  },
];

export default contributionsMenu;
