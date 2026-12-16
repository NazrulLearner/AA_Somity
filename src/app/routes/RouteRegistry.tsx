import type { RouteObject } from "react-router-dom";
import DashboardLayout from "../layouts/DashboardLayout";
import DashboardRedirect from "../layouts/DashboardRedirect";
import ProtectedRoute from "../layouts/ProtectedRoute";

// সব মডিউল ইমপোর্ট
import { teamRoutes } from "../../modules/teams/routes";
import { membersRoutes } from "../../modules/members/routes";
import { financingRoutes } from "../../modules/financing/routes";
import { treasuryRoutes } from "../../modules/treasury/routes";
import { reportsRoutes } from "../../modules/reports/routes";
import { settingsRoutes } from "../../modules/settings/routes";
import { usersRoutes } from "../../modules/users/routes";
import { superAdminRoutes } from "../../modules/super-admin/routes";
import { contributionRoutes } from "../../modules/contributions/routes";
import { businessRoutes } from "../../modules/business/routes";
import { cashierRoutes } from "../../modules/cashier/routes";
import { communicationRoutes } from "../../modules/communication/routes";
import { supportRoutes } from "../../modules/support/routes";
import { investmentRoutes } from "../../modules/Investments/routes";
import { dashboardRoutes } from "../../modules/dashboards/routes";
import { publicRoutes } from "../../modules/public/routes";
import { authRoutes } from "../../modules/auth/routes";
import { assetsRoutes } from "../../modules/assets/routes";
import { finreportsRoutes } from "../../modules/finreports/routes";
import { depositsRoutes } from "../../modules/deposits/routes";

export const RouteRegistry: RouteObject[] = [
  ...publicRoutes,
  ...authRoutes,
  // Dashboard layout as pathless route - wraps protected routes without claiming "/"
  // NOTE: No index: true child here - that was conflicting with public home at "/"
  {
    element: (
      <ProtectedRoute>
        <DashboardLayout />
      </ProtectedRoute>
    ),
    children: [
      // /welcome is the role dispatcher used by login/signup redirects;
      // it was referenced everywhere but never registered (blank screen).
      { path: "welcome", element: <DashboardRedirect /> },
      ...dashboardRoutes,
      ...teamRoutes,
      ...membersRoutes,
      ...financingRoutes,
      ...treasuryRoutes,
      ...finreportsRoutes,
      ...assetsRoutes,
      ...reportsRoutes,
      ...settingsRoutes,
      ...usersRoutes,
      ...superAdminRoutes,
      ...contributionRoutes,
      ...businessRoutes,
      ...cashierRoutes,
      ...depositsRoutes,
      ...communicationRoutes,
      ...supportRoutes,
      ...investmentRoutes,
    ],
  },
];