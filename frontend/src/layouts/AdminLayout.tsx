import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  BatteryCharging,
  Building2,
  Cpu,
  FileClock,
  LayoutDashboard,
  LifeBuoy,
  MessageSquareWarning,
  ReceiptText,
  Settings,
  ShieldCheck,
  Store,
  UserRound,
  Users,
} from 'lucide-react';
import { DashboardLayout, type NavItem } from '../components/Layouts';
import { get } from '../lib/api';

export default function AdminLayout() {
  const [pendingOrgs, setPendingOrgs] = useState(0);
  const [pendingStations, setPendingStations] = useState(0);
  const [openComplaints, setOpenComplaints] = useState(0);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [ov, st, cp] = await Promise.all([
          get<any>('/admin/overview'),
          get<{ stations: any[] }>('/admin/stations?status=PENDING'),
          get<{ complaints: any[] }>('/admin/complaints'),
        ]);
        if (!alive) return;
        setPendingOrgs(Number(ov.organizations?.pending ?? 0));
        setPendingStations(st.stations.length);
        setOpenComplaints(cp.complaints.filter((c) => c.status !== 'RESOLVED').length);
      } catch {
        // non-critical
      }
    };
    void load();
    const t = window.setInterval(load, 30_000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, []);

  const nav: NavItem[] = [
    { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/admin/organizations', label: 'Approvals', icon: ShieldCheck, badge: pendingOrgs },
    { to: '/admin/stations', label: 'Stations', icon: Building2, badge: pendingStations },
    { to: '/admin/users', label: 'Users', icon: Users },
    { to: '/admin/complaints', label: 'Tickets', icon: MessageSquareWarning, badge: openComplaints },
    { to: '/admin/reports', label: 'Reports', icon: BarChart3 },
    { to: '/admin/settings', label: 'Settings', icon: Settings },
    { to: '/admin/centers', label: 'Service centers', icon: Store, secondary: true },
    { to: '/admin/transactions', label: 'Transactions', icon: ReceiptText, secondary: true },
    { to: '/support', label: 'Support desk', icon: LifeBuoy, secondary: true },
    { to: '/admin/ai-models', label: 'AI monitoring', icon: Cpu, secondary: true },
    { to: '/admin/audit-logs', label: 'Audit & errors', icon: FileClock, secondary: true },
    { to: '/admin/battery-models', label: 'Battery catalogue', icon: BatteryCharging, secondary: true },
    { to: '/admin/profile', label: 'Profile', icon: UserRound, secondary: true },
  ];
  void Activity;

  return (
    <DashboardLayout nav={nav} title="Platform administration" subtitle="Verification, governance, catalogue and platform health">
      <Outlet />
    </DashboardLayout>
  );
}
