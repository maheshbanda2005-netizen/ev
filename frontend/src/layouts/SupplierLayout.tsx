import { Outlet } from 'react-router-dom';
import { ClipboardList, LayoutDashboard, Package, UserRound } from 'lucide-react';
import { DashboardLayout, type NavItem } from '../components/Layouts';

const nav: NavItem[] = [
  { to: '/supplier', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/supplier/products', label: 'Products & stock', icon: Package },
  { to: '/supplier/orders', label: 'Orders', icon: ClipboardList },
  { to: '/supplier/profile', label: 'Profile & settings', icon: UserRound },
];

export default function SupplierLayout() {
  return (
    <DashboardLayout nav={nav} title="Spare parts supplier workspace" subtitle="Catalogue, stock and customer orders">
      <Outlet />
    </DashboardLayout>
  );
}
