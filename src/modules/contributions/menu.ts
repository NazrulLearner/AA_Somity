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
        roles: ["admin", "president", "manager", "cashier", "accountant", "collector", "super_admin"],
      },
      {
        key: "contribution_claim",            // NEW
        label: "Claim Fee",
        path: "/contributions/claim",
        icon: "hand-coins",
        roles: ["member"],
      },
      {
        key: "contribution_entry",
        label: "Contribution Entry",
        path: "/contributions/entry",
        icon: "plus-circle",
        roles: ["admin", "manager", "cashier", "accountant", "super_admin"],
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
        key: "pending_contributions",
        label: "Pending",
        path: "/contributions/pending",
        icon: "clock",
        roles: ["admin", "president", "manager", "cashier", "accountant", "collector", "super_admin"],
      },
      {
        key: "collection_status",
        label: "Collection Status",
        path: "/contributions/collection-status",
        icon: "file-chart",
        roles: ["admin", "super_admin"],
      },
      {
        key: "due_list",
        label: "বকেয়া তালিকা",
        path: "/contributions/due-list",
        icon: "bell",
        roles: ["admin", "president", "manager", "cashier", "accountant", "collector", "super_admin"],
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
        roles: ["admin", "super_admin"],
      },
    ],
  },
];

export default contributionsMenu;
