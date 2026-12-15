export const finreportsMenu = [
  {
    key: "finreports",
    label: "Finance & Reports",
    icon: "trending",
    roles: ["admin", "cashier", "super_admin"],
    children: [
      {
        key: "finance_overview",
        label: "Finance Overview",
        path: "/finance-reports",
        icon: "layout-dashboard",
        roles: ["admin", "cashier", "super_admin"],
      },
      {
        key: "general_ledger",
        label: "General Ledger",
        path: "/finance-reports/ledger",
        icon: "file-text",
        roles: ["admin", "super_admin"],
      },
      {
        key: "reconciliation",
        label: "Reconciliation",
        path: "/finance-reports/reconciliation",
        icon: "refresh-cw",
        roles: ["admin", "super_admin"],
      },
      {
        key: "journal_adjustments",
        label: "Journal & Adjustments",
        path: "/finance-reports/adjustments",
        icon: "settings-2",
        roles: ["admin", "super_admin"],
      },
      {
        key: "income_expense_reports",
        label: "Income & Expense Reports",
        path: "/finance-reports/income-expense",
        icon: "trending-up",
        roles: ["admin", "cashier", "super_admin"],
      },
      {
        key: "profit_loss",
        label: "Profit & Loss",
        path: "/finance-reports/profit-loss",
        icon: "file-chart",
        roles: ["admin", "super_admin"],
      },
      {
        key: "capital_flow",
        label: "Capital Flow",
        path: "/finance-reports/capital-flow",
        icon: "arrow-right-left",
        roles: ["admin", "super_admin"],
      },
      {
        key: "profit_distribution",
        label: "লাভ বণ্টন",
        path: "/finance-reports/profit-distribution",
        icon: "handcoins",
        roles: ["admin", "cashier", "super_admin"],
      },
      {
        key: "wealth_summary",
        label: "Wealth Summary",
        path: "/finance-reports/wealth-summary",
        icon: "shield",
        roles: ["admin", "super_admin"],
      },
    ],
  },
];

export default finreportsMenu;
