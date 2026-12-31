import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../providers/AuthProvider';
import AuthLoadingScreen from './AuthLoadingScreen';

const DashboardRedirect: React.FC = () => {
  const { user, loading, isSuperAdmin, userData } = useAuth();

  // Session still restoring: neutral loading screen, never /login.
  if (loading) {
    return <AuthLoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (isSuperAdmin) {
    return <Navigate to="/super-admin" replace />;
  }

  const role = userData?.role;
  switch (role) {
    case 'admin':
      return <Navigate to="/admin-dashboard" replace />;
    case 'cashier':
      return <Navigate to="/cashier-dashboard" replace />;
    case 'collector':
      return <Navigate to="/collector/dashboard" replace />;
    case 'president':
      return <Navigate to="/president-dashboard" replace />;
    case 'manager':
      return <Navigate to="/manager-dashboard" replace />;
    case 'accountant':
      return <Navigate to="/accountant-dashboard" replace />;
    case 'member':
      return <Navigate to="/member-dashboard" replace />;
    default:
      // Unknown/default role: member dashboard (never /welcome — loop)
      return <Navigate to="/member-dashboard" replace />;
  }
};

export default DashboardRedirect;