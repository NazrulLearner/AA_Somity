import { lazy } from 'react';
import type { RouteObject } from 'react-router-dom';
import ProtectedRoute from '../../app/layouts/ProtectedRoute';
import type { UserRole } from '../../types';

// Lazy load all pages for better performance
const ContributionsOverview = lazy(() => import('./pages/index'));
const ContributionEntry = lazy(() => import('./pages/ContributionEntry'));
const ContributionHistory = lazy(() => import('./pages/ContributionHistory'));
const ContributionReports = lazy(() => import('./pages/ContributionReports'));
const Receipt = lazy(() => import('./pages/Receipt'));
const CollectionStatusReport = lazy(() => import('./pages/CollectionStatusReport'));
const ClaimFee = lazy(() => import('./pages/ClaimFee'));
const ClaimReview = lazy(() => import('./pages/ClaimReview'));
const Renewal = lazy(() => import('./pages/Renewal'));

// Route guard = menu.ts-এর roles অনুযায়ী (UX স্তর; আসল enforcement RLS)।
// Nazrul-এর সিদ্ধান্ত 2026-12-29: Overview/Claim Fee/Reports সবার জন্য
// (member-রাও মোট জমা দেখবে — pending সদস্যদের inspire করতে; Reports-এ
// member শুধু নিজের data দেখে, page-এর ভেতরে scope করা)।
// Entry শুধু super_admin/admin/cashier/collector।
const guard = (allowedRoles: UserRole[], element: React.ReactNode) => (
  <ProtectedRoute allowedRoles={allowedRoles}>{element}</ProtectedRoute>
);

const ALL_ROLES: UserRole[] = [
  'admin', 'president', 'manager', 'cashier', 'accountant', 'collector', 'member', 'super_admin',
];
const STAFF_ROLES: UserRole[] = [
  'admin', 'president', 'manager', 'cashier', 'accountant', 'collector', 'super_admin',
];

export const contributionRoutes: RouteObject[] = [
  {
    path: 'contributions',
    children: [
      // Overview — সবার জন্য (member সহ)
      { index: true, element: guard(ALL_ROLES, <ContributionsOverview />) },

      // Entry — শুধু super_admin/admin/cashier/collector
      { path: 'entry', element: guard(['super_admin', 'admin', 'cashier', 'collector'], <ContributionEntry />) },
      { path: 'history', element: guard(ALL_ROLES, <ContributionHistory />) },
      // Reports — সবার জন্য; member শুধু নিজেরটা (page-এ scope)
      { path: 'reports', element: guard(ALL_ROLES, <ContributionReports />) },
      // Receipt — member নিজের রসিদ খুলতে পারে বলে সবার জন্য খোলা;
      // অন্যের রসিদ আটকানো RLS-এর উপর নির্ভরশীল
      { path: 'receipt/:id', element: guard(ALL_ROLES, <Receipt />) },
      // Collection Status — Nazrul 2026-12-31: accountant/manager/president-ও দেখবে
      { path: 'collection-status', element: guard(['super_admin', 'admin', 'president', 'manager', 'accountant'], <CollectionStatusReport />) },

      // Fee claim — Claim Fee সবার জন্য, Fee Claims (review) শুধু staff
      { path: 'claim', element: guard(ALL_ROLES, <ClaimFee />) },
      { path: 'claims', element: guard(STAFF_ROLES, <ClaimReview />) },
      { path: 'renewal', element: guard(['admin', 'super_admin'], <Renewal />) },
    ],
  },
];
