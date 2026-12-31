import { lazy } from "react";
import type { RouteObject } from "react-router-dom";

const Login = lazy(() => import("./pages/Login"));

// Only Login is public. NO public signup, NO forgot/reset-password
// routes (Nazrul's security decision 2026-12-30): accounts are created
// by admin via Create Member Account with a temporary password; a
// member who forgets contacts admin, who sets a new password.
// ForgotPassword.tsx / ResetPassword.tsx / TempSignup.tsx files remain
// in the repo UNROUTED (not imported, not bundled) pending his decision
// to delete them.
export const authRoutes: RouteObject[] = [
  {
    path: "login",
    element: <Login />,
  },
];
