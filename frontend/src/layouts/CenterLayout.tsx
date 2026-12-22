import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import {
  BarChart3,
  BatteryCharging,
  CalendarClock,
  ClipboardList,
  GitBranch,
  IndianRupee,
  LayoutDashboard,
  MapPin,
  Package,
  ReceiptText,
  Settings,
  ShieldCheck,
  Star,
  Truck,
  UserRound,
  Users,
  Wrench,
} from 'lucide-react';
import { DashboardLayout, type NavItem } from '../components/Layouts';
import { get } from '../lib/api';

export default function CenterLayout() {
  const [pending, setPending] = useState(0);
  const [partRequests, setPartRequests] = useState(0);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [req, jobs] = await Promise.all([
          get<{ requests: any[] }>('/service-requests?status=PENDING'),
          get<{ jobs: any[] }>('/center/job-cards?filter=active'),
        ]);
        if (!alive) return;
        setPending(req.requests.length);
        setPartRequests(jobs.jobs.reduce((s, j) => s + Number(j.pending_part_requests ?? 0), 0));
      } catch {
        // badge errors are non-critical (e.g. pending business verification)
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
    { to: '/center', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/center/requests', label: 'Requests', icon: CalendarClock, badge: pending },
    { to: '/center/job-cards', label: 'Job cards', icon: ClipboardList, badge: partRequests },
    { to: '/center/technicians', label: 'Technicians', icon: Users },
    { to: '/center/inventory', label: 'Inventory', icon: Package },
    { to: '/center/invoices', label: 'Invoices', icon: ReceiptText },
    { to: '/center/settings', label: 'Settings', icon: Settings },
    { to: '/center/quotations', label: 'Quotations', icon: IndianRupee, secondary: true },
    { to: '/center/services', label: 'Services & pricing', icon: Wrench, secondary: true },
    { to: '/center/diagnostics', label: 'Diagnostics', icon: BatteryCharging, secondary: true },
    { to: '/center/pickups', label: 'Pickup & drop', icon: Truck, secondary: true },
    { to: '/center/roadside', label: 'Roadside', icon: MapPin, secondary: true },
    { to: '/center/warranties', label: 'Warranties', icon: ShieldCheck, secondary: true },
    { to: '/center/customers', label: 'Customers', icon: UserRound, secondary: true },
    { to: '/center/reviews', label: 'Reviews', icon: Star, secondary: true },
    { to: '/center/branches', label: 'Branches', icon: GitBranch, secondary: true },
    { to: '/center/reports', label: 'Reports', icon: BarChart3, secondary: true },
    { to: '/center/profile', label: 'Profile', icon: UserRound, secondary: true },
  ];

  return (
    <DashboardLayout nav={nav} title="Service center workspace" subtitle="Bookings, job cards, technicians and billing in one place">
      <Outlet />
    </DashboardLayout>
  );
}
