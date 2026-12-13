// src/modules/members/components/profile/self/SelfProfileView.tsx
// Own profile view for members — tabs for personal info, fees, loan/investment, documents
import React from 'react';
import { useNavigate } from 'react-router-dom';
import SelfHeader from './SelfHeader';
import SelfKpiCards from './SelfKpiCards';
import SelfOverviewTab from './tabs/SelfOverviewTab';
import SelfPersonalTab from './tabs/SelfPersonalTab';
import SelfFeesTab from './tabs/SelfFeesTab';
import SelfLoanInvestTab from './tabs/SelfLoanInvestTab';
import SelfDocumentsTab from './tabs/SelfDocumentsTab';
import type { MemberProfileFullData } from '../../../types/profile';
import type { FeeSnapshot, FeeClaim } from '../../../../contributions/types/claims';
import { claimService } from '../../../../contributions/services/claimService';

interface Props {
  data: MemberProfileFullData | null;
  loading: boolean;
  error: string | null;
  snapshot?: FeeSnapshot | null;
  onRetry: () => void;
  /** Personal tab-এ save-এর পর parent reload চালাতে (reloadKey bump) */
  onSaved?: () => void;
}

type TabKey = 'overview' | 'personal' | 'fees' | 'loan-invest' | 'documents';
interface TabConfig {
  key: TabKey;
  label: string;
  shortLabel: string;
}
const TABS: TabConfig[] = [
  { key: 'overview', label: 'Overview', shortLabel: 'Summary' },
  { key: 'personal', label: 'Personal Info', shortLabel: 'Info' },
  { key: 'fees', label: 'Savings & Fees', shortLabel: 'S&F' },
  { key: 'loan-invest', label: 'Loan & Investment', shortLabel: 'L&I' },
  { key: 'documents', label: 'Documents & Activity', shortLabel: 'Docs' },
];

const SelfProfileView: React.FC<Props> = ({ data, loading, error, snapshot, onRetry, onSaved }) => {
  const navigate = useNavigate();
  // useState MUST stay before the early returns below — hook order would desync
  // when loading flips to false mid-mount, which broke the tab switching.
  const [active, setActive] = React.useState<TabKey>('overview');

  if (loading) return <div role="status" aria-label="Loading my profile" className="min-h-screen bg-gray-50 animate-pulse" />;
  if (error) return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-gray-50 via-green-50/30 to-blue-50/30 p-4">
      <div role="alert" className="w-full max-w-md rounded-2xl border border-gray-100 bg-white p-8 text-center shadow-lg">
        <h2 className="text-xl font-bold text-gray-900">Something went wrong</h2>
        <p className="mt-2 text-gray-600">{error}</p>
        <button onClick={onRetry} className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-green-700 px-6 font-semibold text-white hover:bg-green-800">Try Again</button>
      </div>
    </div>
  );
  if (!data) return <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-gray-50 via-green-50/30 to-blue-50/30"><p className="text-gray-600">No profile data</p></div>;

  const { personal, kpis, fees, financing, savings, investments, claims } = data;

  const handleClaimFee = () => navigate('/contributions/claim');

  const tabContent = (key: TabKey) => {
    switch (key) {
      case 'personal': return <SelfPersonalTab data={data} onSaved={onSaved} />;
      case 'fees': return <SelfFeesTab data={data} claims={claims} onSubmitClaim={handleClaimFee} />;
      case 'loan-invest': return <SelfLoanInvestTab data={data} />;
      case 'documents': return <SelfDocumentsTab data={data} />;
      default: return <SelfOverviewTab data={data} snapshot={snapshot ?? null} claims={claims} onOpenTab={setActive} />;
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 via-green-50/30 to-blue-50/30">
      <div className="mx-auto max-w-7xl space-y-5 px-4 pb-10 pt-5 sm:px-6 lg:px-8">
        <SelfHeader personal={personal} lastUpdated="" onClaim={handleClaimFee} />
        <SelfKpiCards personal={personal} kpis={kpis} fees={fees} financing={financing} savings={savings} claims={claims} />
        <nav aria-label="Profile sections" className="flex gap-1 overflow-x-auto rounded-2xl border border-gray-100 bg-white p-1.5 shadow-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {TABS.map((t) => (
            <button key={t.key} onClick={() => setActive(t.key)} aria-current={active === t.key ? 'page' : undefined}
              className={`min-h-[44px] flex-shrink-0 whitespace-nowrap rounded-xl px-4 text-[15px] font-semibold transition-colors sm:px-5 ${
                active === t.key ? 'bg-green-700 text-white shadow-sm' : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
              }`}>
              <span className="sm:hidden">{t.shortLabel}</span>
              <span className="hidden sm:inline">{t.label}</span>
            </button>
          ))}
        </nav>
        <main>{tabContent(active)}</main>
      </div>
    </div>
  );
};

export default SelfProfileView;
