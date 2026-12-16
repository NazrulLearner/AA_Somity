import { lazy } from "react";
import type { RouteObject } from "react-router-dom";
import ProtectedRoute from "../../app/layouts/ProtectedRoute";

const UsersDashboard = lazy(() => import("./pages"));
const AddUser = lazy(() => import("./pages/AddUser"));
const CreateMemberAccount = lazy(() => import("./pages/CreateMemberAccount"));
const UserProfile = lazy(() => import("./pages/UserProfile"));

// Account creation / user management is admin-only. Route guard is UX;
// real enforcement is RLS (users_insert/update_admin policies).
const adminOnly = (element: React.ReactNode) => (
  <ProtectedRoute allowedRoles={["admin", "super_admin"]}>{element}</ProtectedRoute>
);

export const usersRoutes: RouteObject[] = [
  {
    path: "users",  // NO leading slash
    children: [
      { index: true, element: adminOnly(<UsersDashboard />) },
      { path: "add", element: adminOnly(<AddUser />) },
      { path: "create-member-account", element: adminOnly(<CreateMemberAccount />) },
      { path: "profile/:id", element: adminOnly(<UserProfile />) },
    ],
  },
];
