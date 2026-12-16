import { lazy } from "react";
import type { RouteObject } from "react-router-dom";

const Login = lazy(() => import("./pages/Login"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));

// Only Login and ForgotPassword are public routes.
// Account creation is admin-only (AddUser, CreateMemberAccount in users module).
export const authRoutes: RouteObject[] = [
  {
    path: "login",
    element: <Login />,
  },
  {
    path: "forgot-password",
    element: <ForgotPassword />,
  },
  {
    // Landing page for set-password / recovery email links
    path: "reset-password",
    element: <ResetPassword />,
  },
];