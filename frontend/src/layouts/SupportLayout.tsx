import { Outlet } from 'react-router-dom';
import { LayoutDashboard, MessageSquareWarning, UserRound } from 'lucide-react';
import { DashboardLayout, type NavItem } from '../components/Layouts';

const nav: NavItem[] = [
  { to: '/support', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/support/tickets', label: 'Support tickets', icon: MessageSquareWarning },
  { to: '/support/profile', label: 'Profile & settings', icon: UserRound },
];

export default function SupportLayout() {
  return (
    <DashboardLayout nav={nav} title="Support desk" subtitle="Tickets, conversations and resolutions">
      <Outlet />
    </DashboardLayout>
  );
}
