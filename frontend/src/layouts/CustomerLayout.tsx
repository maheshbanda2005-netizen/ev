import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { BatteryCharging, CalendarCheck, CreditCard, Gauge, LayoutDashboard, LifeBuoy, MapPin, PlugZap, ShoppingBag, UserRound, Zap } from 'lucide-react';
import { DashboardLayout, type NavItem } from '../components/Layouts';
import { AssistantDrawer } from '../components/AssistantDrawer';
import { api, get } from '../lib/api';

export default function CustomerLayout() {
  const [pendingBookings, setPendingBookings] = useState(0);
  const [activeSession, setActiveSession] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const data = await get<{ sessions: any[] }>('/charging-sessions?status=active');
        if (alive) setActiveSession(data.sessions.length > 0);
      } catch {
        // ignore badge errors
      }
    };
    void load();
    const t = window.setInterval(load, 25_000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    get<{ requests: any[] }>('/service-requests')
      .then((d) => {
        if (!alive) return;
        setPendingBookings(d.requests.filter((r) => ['PENDING', 'CONFIRMED', 'DIAGNOSIS_COMPLETED'].includes(r.status)).length);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  void api;
  const nav: NavItem[] = [
    { to: '/customer', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/customer/vehicles', label: 'My EVs', icon: BatteryCharging },
    { to: '/customer/bookings', label: 'Bookings', icon: CalendarCheck, badge: pendingBookings },
    { to: '/customer/book', label: 'Book service', icon: Gauge },
    { to: '/customer/charging', label: 'Charging', icon: MapPin, badge: activeSession ? 1 : undefined },
    { to: '/customer/payments', label: 'Payments', icon: CreditCard },
    { to: '/customer/charging-history', label: 'Charging history', icon: PlugZap, secondary: true },
    { to: '/customer/marketplace', label: 'Spare parts', icon: ShoppingBag, secondary: true },
    { to: '/customer/support', label: 'Help & support', icon: LifeBuoy, secondary: true },
    { to: '/customer/profile', label: 'Profile', icon: UserRound, secondary: true },
  ];

  return (
    <DashboardLayout nav={nav} title="EV owner dashboard" subtitle="Monitor battery health, book service and charge with confidence">
      <Outlet />
      <AssistantDrawer />
    </DashboardLayout>
  );
}

// Re-exported for convenience in customer pages.
export { Zap };
