// src/modules/dashboards/pages/ManagerDashboard.tsx — ম্যানেজার
import React from 'react';
import RoleDashboardShell from '../components/RoleDashboardShell';
import ClaimsSummaryCard from '../components/ClaimsSummaryCard';
import ChangeRequestsCard from '../components/ChangeRequestsCard';
import QuickLinks from '../components/QuickLinks';

const ManagerDashboard: React.FC = () => (
  <RoleDashboardShell title="ম্যানেজার ড্যাশবোর্ড" subtitle="সদস্যের তথ্য, সংশোধনের অনুরোধ ও বকেয়া তদারকি">
    <ChangeRequestsCard />
    <ClaimsSummaryCard />
    <QuickLinks
      links={[
        { to: '/members', label: 'সব সদস্য', hint: 'তথ্য দেখা ও সম্পাদনা' },
        { to: '/members/change-requests', label: 'সংশোধনের অনুরোধ', hint: 'অনুমোদন / বাতিল' },
        { to: '/contributions/collection-status', label: 'কালেকশন স্ট্যাটাস', hint: 'কে বাকি আছে' },
        { to: '/contributions/claims', label: 'ফি দাবি', hint: 'শুধু দেখা' },
      ]}
    />
  </RoleDashboardShell>
);

export default ManagerDashboard;
