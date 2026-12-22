import { Outlet } from 'react-router-dom';
import { LayoutDashboard, ClipboardList, UserRound } from 'lucide-react';
import { DashboardLayout, type NavItem } from '../components/Layouts';

const nav: NavItem[] = [
  { to: '/technician', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/technician/jobs', label: 'My assigned jobs', icon: ClipboardList },
  { to: '/technician/profile', label: 'Profile & settings', icon: UserRound },
];

export default function TechnicianLayout() {
  return (
    <DashboardLayout nav={nav} title="Technician workspace" subtitle="Inspect, diagnose and document every job">
      <Outlet />
    </DashboardLayout>
  );
}
