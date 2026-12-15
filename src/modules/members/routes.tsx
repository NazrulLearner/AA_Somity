// src/modules/members/routes.tsx
import { lazy } from 'react'
import type { RouteObject } from 'react-router-dom'

// Lazy load components for better performance
const MembersPage = lazy(() => import('./pages/MembersPage'))
const AddMember = lazy(() => import('./pages/AddMember'))
const MemberProfilePage = lazy(() => import('./pages/MemberProfilePage'))
const MyProfile = lazy(() => import('./pages/my-profile'))
const ChangeRequests = lazy(() => import('./pages/ChangeRequests')) // NEW
const MemberLedger = lazy(() => import('./pages/MemberLedger'))
const DocumentVault = lazy(() => import('./pages/DocumentVault'))

export const membersRoutes: RouteObject[] = [
  {
    path: 'members',
    children: [
      { index: true, element: <MembersPage /> },
      { path: 'add', element: <AddMember /> },
      { path: 'add-member', element: <AddMember /> }, // alias
      // ⚠️ ':memberId' এর আগে থাকতে হবে, নাহলে "change-requests" কে memberId ভাববে
      { path: 'change-requests', element: <ChangeRequests /> },
      { path: 'ledger', element: <MemberLedger /> },
      { path: 'documents', element: <DocumentVault /> },
      { path: 'profile/:memberId', element: <MemberProfilePage /> },
      { path: ':memberId', element: <MemberProfilePage /> },
    ],
  },
  {
    path: 'my-profile',
    element: <MyProfile />,
  },
]
