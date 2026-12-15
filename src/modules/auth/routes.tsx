import { lazy } from "react";
import type { RouteObject } from "react-router-dom";

const Login = lazy(() => import("./pages/Login"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
// ⚠️ TEMPORARY — bootstrap/dev only, remove before production (owner decision pending)
const TempSignup = lazy(() => import("./pages/TempSignup"));

// Public routes: Login, ForgotPassword, and the temporary self-signup bootstrap page.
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
  // Temporary self-signup bootstrap route (creates role='member' accounts only;
  // admin promotion happens out-of-band via Supabase Dashboard SQL).
  {
    path: "signup",
    element: <TempSignup />,
  },
];