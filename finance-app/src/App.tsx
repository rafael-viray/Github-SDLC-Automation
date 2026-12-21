import { useState } from 'react';
import CompanyChartDashboard from './components/CompanyChartDashboard.tsx';
import CurrentDayDashboard from './components/CurrentDayDashboard.tsx';
import DataSourceProvider from './context/DataSourceProvider.tsx';
import DashboardShell from './components/DashboardShell.tsx';
import Last7DaysDashboard from './components/Last7DaysDashboard.tsx';
import LastQuarterDashboard from './components/LastQuarterDashboard.tsx';
import type { DashboardViewKey } from './types/market.ts';
import './styles/dashboard.css';

export default function App() {
  const [activeRange, setActiveRange] = useState<DashboardViewKey>('current-day');

  return (
    <DataSourceProvider>
      <DashboardShell activeRange={activeRange} onRangeChange={setActiveRange}>
        {activeRange === 'current-day' && <CurrentDayDashboard />}
        {activeRange === 'last-7-days' && <Last7DaysDashboard />}
        {activeRange === 'last-quarter' && <LastQuarterDashboard />}
        {activeRange === 'company-chart' && <CompanyChartDashboard />}
      </DashboardShell>
    </DataSourceProvider>
  );
}
