import { Outlet } from 'react-router-dom';
import { BarChart3, Building2, LayoutDashboard, PlugZap, Settings, UserRound } from 'lucide-react';
import { DashboardLayout, type NavItem } from '../components/Layouts';

const nav: NavItem[] = [
  { to: '/operator', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/operator/stations', label: 'Stations & chargers', icon: Building2 },
  { to: '/operator/sessions', label: 'Charging sessions', icon: PlugZap },
  { to: '/operator/reports', label: 'Reports', icon: BarChart3, secondary: true },
  { to: '/operator/settings', label: 'Business settings', icon: Settings, secondary: true },
  { to: '/operator/profile', label: 'Profile & security', icon: UserRound, secondary: true },
];

export default function OperatorLayout() {
  return (
    <DashboardLayout nav={nav} title="Charging operator workspace" subtitle="Stations, chargers, live sessions and revenue">
      <Outlet />
    </DashboardLayout>
  );
}
