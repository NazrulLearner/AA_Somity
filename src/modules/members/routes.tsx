// src/modules/members/routes.tsx
import { lazy } from 'react'
import type { RouteObject } from 'react-router-dom'
import ProtectedRoute from '../../app/layouts/ProtectedRoute'
import type { UserRole } from '../../types'

// Lazy load components for better performance
const MembersPage = lazy(() => import('./pages/MembersPage'))
const AddMember = lazy(() => import('./pages/AddMember'))
const MemberProfilePage = lazy(() => import('./pages/MemberProfilePage'))
const MyProfile = lazy(() => import('./pages/my-profile'))
const ChangeRequests = lazy(() => import('./pages/ChangeRequests')) // NEW
const MemberLedger = lazy(() => import('./pages/MemberLedger'))
const DocumentVault = lazy(() => import('./pages/DocumentVault'))

// Route guard = menu.ts-এর roles অনুযায়ী (UX স্তর; আসল enforcement RLS)।
// Menu-তে না দেখলেও URL টাইপ করে যেন plain member ঢুকতে না পারে।
// super_admin ProtectedRoute-এ এমনিতেই সব পায়, তবু list-এ রাখা হলো স্পষ্টতার জন্য।
const guard = (allowedRoles: UserRole[], element: React.ReactNode) => (
  <ProtectedRoute allowedRoles={allowedRoles}>{element}</ProtectedRoute>
)

const ALL_ROLES: UserRole[] = [
  'admin', 'president', 'manager', 'cashier', 'accountant', 'collector', 'member', 'super_admin',
]

export const membersRoutes: RouteObject[] = [
  {
    path: 'members',
    children: [
      {
        index: true,
        element: guard(
          ['admin', 'president', 'manager', 'cashier', 'accountant', 'collector', 'super_admin'],
          <MembersPage />,
        ),
      },
      { path: 'add', element: guard(['admin', 'super_admin'], <AddMember />) },
      { path: 'add-member', element: guard(['admin', 'super_admin'], <AddMember />) }, // alias
      // ⚠️ ':memberId' এর আগে থাকতে হবে, নাহলে "change-requests" কে memberId ভাববে
      // roles = permissions.ts canViewProfileRequests (page-এর ভেতরের check-এর সঙ্গে মিলিয়ে)
      {
        path: 'change-requests',
        element: guard(['super_admin', 'admin', 'president'], <ChangeRequests />),
      },
      {
        path: 'ledger',
        element: guard(
          ['admin', 'president', 'manager', 'cashier', 'accountant', 'super_admin'],
          <MemberLedger />,
        ),
      },
      {
        path: 'documents',
        element: guard(
          ['admin', 'president', 'manager', 'accountant', 'super_admin'],
          <DocumentVault />,
        ),
      },
      // Profile: member নিজেরটা দেখতে পারে (page-এ owner check আছে;
      // /my-profile এখানেই redirect করে), staff সবারটা — তাই সব role।
      { path: 'profile/:memberId', element: guard(ALL_ROLES, <MemberProfilePage />) },
      { path: ':memberId', element: guard(ALL_ROLES, <MemberProfilePage />) },
    ],
  },
  {
    path: 'my-profile',
    element: guard(ALL_ROLES, <MyProfile />),
  },
]
