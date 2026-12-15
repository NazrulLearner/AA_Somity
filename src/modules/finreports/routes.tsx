import { lazy } from 'react';
import type { RouteObject } from 'react-router-dom';

const FinanceOverview = lazy(() => import('./pages/FinanceOverview'));
const GeneralLedger = lazy(() => import('./pages/GeneralLedger'));
const Reconciliation = lazy(() => import('./pages/Reconciliation'));
const JournalAdjustments = lazy(() => import('./pages/JournalAdjustments'));
const IncomeExpenseReports = lazy(() => import('./pages/IncomeExpenseReports'));
const ProfitLoss = lazy(() => import('./pages/ProfitLoss'));
const CapitalFlow = lazy(() => import('./pages/CapitalFlow'));
const WealthSummary = lazy(() => import('./pages/WealthSummary'));
const ProfitDistribution = lazy(() => import('./pages/ProfitDistribution'));

export const finreportsRoutes: RouteObject[] = [
  {
    path: 'finance-reports',
    children: [
      { index: true, element: <FinanceOverview /> },
      { path: 'ledger', element: <GeneralLedger /> },
      { path: 'reconciliation', element: <Reconciliation /> },
      { path: 'adjustments', element: <JournalAdjustments /> },
      { path: 'income-expense', element: <IncomeExpenseReports /> },
      { path: 'profit-loss', element: <ProfitLoss /> },
      { path: 'capital-flow', element: <CapitalFlow /> },
      { path: 'wealth-summary', element: <WealthSummary /> },
      { path: 'profit-distribution', element: <ProfitDistribution /> },
    ],
  },
];
