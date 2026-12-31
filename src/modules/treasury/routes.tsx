import { lazy } from "react";
import type { RouteObject } from "react-router-dom";
import ProtectedRoute from "../../app/layouts/ProtectedRoute";
import type { UserRole } from "../../types";

const TreasuryDashboard = lazy(() => import("./pages/index"));
const BankAccounts = lazy(() => import("./pages/bankAccounts"));
const BankLedger = lazy(() => import("./pages/bankLedger"));
const CashManagement = lazy(() => import("./pages/cashManagement"));
const FundTransfer = lazy(() => import("./pages/FundTransfer"));
const TransactionHistory = lazy(() => import("./pages/TransactionHistory"));
const FdrTracking = lazy(() => import("./pages/fdrTracking"));

// Route guard = menu.ts-এর roles অনুযায়ী (UX স্তর; আসল enforcement RLS)।
const guard = (allowedRoles: UserRole[], element: React.ReactNode) => (
  <ProtectedRoute allowedRoles={allowedRoles}>{element}</ProtectedRoute>
);

export const treasuryRoutes: RouteObject[] = [
  {
    path: "treasury",
    children: [
      { index: true, element: <TreasuryDashboard /> },
      // Bank Accounts — শুধু admin/super_admin (menu + permissions.ts অনুযায়ী)
      { path: "bank-accounts", element: guard(["admin", "super_admin"], <BankAccounts />) },
      { path: "ledger", element: <BankLedger /> },
      { path: "cash", element: <CashManagement /> },
      { path: "fund-transfer", element: <FundTransfer /> },
      { path: "transactions", element: <TransactionHistory /> },
      { path: "fdr", element: <FdrTracking /> },
    ],
  },
];
