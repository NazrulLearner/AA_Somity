import { lazy } from "react";
import type { RouteObject } from "react-router-dom";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const Users = lazy(() => import("./pages/Users"));
const SupabaseInspector = lazy(() => import("./pages/SupabaseInspector"));
const Logs = lazy(() => import("./pages/Logs"));
const UsageTracking = lazy(() => import("./pages/UsageTracking"));
const Settings = lazy(() => import("./pages/settings"));
const AuditLog = lazy(() => import("./pages/AuditLog"));

export const superAdminRoutes: RouteObject[] = [
  {
    path: "super-admin",  // NO leading slash
    children: [
      { index: true, element: <Dashboard /> },
      { path: "users", element: <Users /> },
      { path: "supabase-inspector", element: <SupabaseInspector /> },        // changed
      { path: "logs", element: <Logs /> },
      { path: "usage", element: <UsageTracking /> },                 // changed
      { path: "settings", element: <Settings /> },
      { path: "audit-log", element: <AuditLog /> },
    ],
  },
];