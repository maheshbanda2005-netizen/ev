import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import { PageLoader } from './components/ui';
import type { Role } from './types';

import CustomerLayout from './layouts/CustomerLayout';
import CenterLayout from './layouts/CenterLayout';
import TechnicianLayout from './layouts/TechnicianLayout';
import OperatorLayout from './layouts/OperatorLayout';
import AdminLayout from './layouts/AdminLayout';
import SupplierLayout from './layouts/SupplierLayout';
import SupportLayout from './layouts/SupportLayout';

import Home from './pages/public/Home';
import NotFound, { DashboardNotFound } from './pages/public/NotFound';

const FindCenters = lazy(() => import('./pages/public/FindCenters'));
const CenterDetail = lazy(() => import('./pages/public/CenterDetail'));
const FindCharging = lazy(() => import('./pages/public/FindCharging'));
const HowItWorks = lazy(() => import('./pages/public/HowItWorks'));
const Safety = lazy(() => import('./pages/public/Safety'));
const Contact = lazy(() => import('./pages/public/Contact'));
const Login = lazy(() => import('./pages/public/Login'));
const Register = lazy(() => import('./pages/public/Register'));
const ForgotPassword = lazy(() => import('./pages/public/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/public/ResetPassword'));
const NotificationCenter = lazy(() => import('./pages/shared/NotificationCenter'));
const ProfilePage = lazy(() => import('./pages/shared/ProfilePage'));

const CustomerOverview = lazy(() => import('./pages/customer/Overview'));
const Vehicles = lazy(() => import('./pages/customer/Vehicles'));
const VehicleDetail = lazy(() => import('./pages/customer/VehicleDetail'));
const BookService = lazy(() => import('./pages/customer/BookService'));
const Bookings = lazy(() => import('./pages/customer/Bookings'));
const BookingDetail = lazy(() => import('./pages/customer/BookingDetail'));
const CustomerCharging = lazy(() => import('./pages/customer/Charging'));
const ChargingHistory = lazy(() => import('./pages/customer/ChargingHistory'));
const CustomerPayments = lazy(() => import('./pages/customer/Payments'));
const CustomerMarketplace = lazy(() => import('./pages/customer/Marketplace'));
const CustomerSupport = lazy(() => import('./pages/customer/Support'));

const CenterOverview = lazy(() => import('./pages/center/Overview'));
const CenterRequests = lazy(() => import('./pages/center/Requests'));
const CenterQuotations = lazy(() => import('./pages/center/Quotations'));
const CenterServices = lazy(() => import('./pages/center/Services'));
const CenterJobCards = lazy(() => import('./pages/center/JobCards'));
const CenterJobCardDetail = lazy(() => import('./pages/center/JobCardDetail'));
const CenterDiagnostics = lazy(() => import('./pages/center/Diagnostics'));
const CenterPickups = lazy(() => import('./pages/center/PickupDrop'));
const CenterRoadside = lazy(() => import('./pages/center/Roadside'));
const CenterTechnicians = lazy(() => import('./pages/center/Technicians'));
const CenterInventory = lazy(() => import('./pages/center/Inventory'));
const CenterWarranties = lazy(() => import('./pages/center/Warranties'));
const CenterInvoices = lazy(() => import('./pages/center/Invoices'));
const CenterCustomers = lazy(() => import('./pages/center/Customers'));
const CenterReviews = lazy(() => import('./pages/center/Reviews'));
const CenterBranches = lazy(() => import('./pages/center/Branches'));
const CenterReports = lazy(() => import('./pages/center/Reports'));
const CenterSettings = lazy(() => import('./pages/center/Settings'));

const TechOverview = lazy(() => import('./pages/technician/Overview'));
const TechJobs = lazy(() => import('./pages/technician/Jobs'));
const TechJobDetail = lazy(() => import('./pages/technician/JobDetail'));

const OperatorOverview = lazy(() => import('./pages/operator/Overview'));
const OperatorStations = lazy(() => import('./pages/operator/Stations'));
const OperatorSessions = lazy(() => import('./pages/operator/Sessions'));
const OperatorReports = lazy(() => import('./pages/operator/Reports'));
const OperatorSettings = lazy(() => import('./pages/operator/Settings'));

const AdminOverview = lazy(() => import('./pages/admin/Overview'));
const AdminOrganizations = lazy(() => import('./pages/admin/Organizations'));
const AdminCenters = lazy(() => import('./pages/admin/Centers'));
const AdminStations = lazy(() => import('./pages/admin/Stations'));
const AdminUsers = lazy(() => import('./pages/admin/Users'));
const AdminTransactions = lazy(() => import('./pages/admin/Transactions'));
const AdminComplaints = lazy(() => import('./pages/admin/Complaints'));
const AdminReports = lazy(() => import('./pages/admin/Reports'));
const AdminAiModels = lazy(() => import('./pages/admin/AiModels'));
const AdminAuditLogs = lazy(() => import('./pages/admin/AuditLogs'));
const AdminBatteryModels = lazy(() => import('./pages/admin/BatteryModels'));
const AdminSettings = lazy(() => import('./pages/admin/Settings'));

const SupplierOverview = lazy(() => import('./pages/supplier/Overview'));
const SupplierProducts = lazy(() => import('./pages/supplier/Products'));
const SupplierOrders = lazy(() => import('./pages/supplier/Orders'));

const SupportOverview = lazy(() => import('./pages/support/Overview'));
const SupportTickets = lazy(() => import('./pages/support/Tickets'));

function Protected({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { me, loading, homePath } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-brand-bg">
        <PageLoader label="Checking your session…" />
      </div>
    );
  }
  if (!me) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (!roles.includes(me.user.role)) return <Navigate to={homePath(me.user.role)} replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-12">
          <PageLoader label="Loading page…" />
        </div>
      }
    >
      <Routes>
        {/* Public site */}
        <Route path="/" element={<Home />} />
        <Route path="/service-centers" element={<FindCenters />} />
        <Route path="/service-centers/:id" element={<CenterDetail />} />
        <Route path="/charging-stations" element={<FindCharging />} />
        <Route path="/how-it-works" element={<HowItWorks />} />
        <Route path="/safety" element={<Safety />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route
          path="/notifications"
          element={
            <Protected
              roles={[
                'customer',
                'center_owner',
                'technician',
                'station_operator',
                'super_admin',
                'spare_parts_supplier',
                'support_agent',
              ]}
            >
              <NotificationCenter />
            </Protected>
          }
        />

        {/* Customer */}
        <Route
          path="/customer"
          element={
            <Protected roles={['customer']}>
              <CustomerLayout />
            </Protected>
          }
        >
          <Route index element={<CustomerOverview />} />
          <Route path="vehicles" element={<Vehicles />} />
          <Route path="vehicles/:id" element={<VehicleDetail />} />
          <Route path="battery-health" element={<Navigate to="/customer/vehicles" replace />} />
          <Route path="book" element={<BookService />} />
          <Route path="bookings" element={<Bookings />} />
          <Route path="bookings/:id" element={<BookingDetail />} />
          <Route path="service-history" element={<Navigate to="/customer/bookings" replace />} />
          <Route path="charging" element={<CustomerCharging />} />
          <Route path="charging-history" element={<ChargingHistory />} />
          <Route path="marketplace" element={<CustomerMarketplace />} />
          <Route path="support" element={<CustomerSupport />} />
          <Route path="payments" element={<CustomerPayments />} />
          <Route path="notifications" element={<Navigate to="/notifications" replace />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="*" element={<DashboardNotFound />} />
        </Route>

        {/* Service center owner */}
        <Route
          path="/center"
          element={
            <Protected roles={['center_owner']}>
              <CenterLayout />
            </Protected>
          }
        >
          <Route index element={<CenterOverview />} />
          <Route path="requests" element={<CenterRequests />} />
          <Route path="requests/:id" element={<CenterRequests />} />
          <Route path="quotations" element={<CenterQuotations />} />
          <Route path="services" element={<CenterServices />} />
          <Route path="job-cards" element={<CenterJobCards />} />
          <Route path="job-cards/:id" element={<CenterJobCardDetail />} />
          <Route path="diagnostics" element={<CenterDiagnostics />} />
          <Route path="pickups" element={<CenterPickups />} />
          <Route path="roadside" element={<CenterRoadside />} />
          <Route path="technicians" element={<CenterTechnicians />} />
          <Route path="inventory" element={<CenterInventory />} />
          <Route path="warranties" element={<CenterWarranties />} />
          <Route path="invoices" element={<CenterInvoices />} />
          <Route path="customers" element={<CenterCustomers />} />
          <Route path="reviews" element={<CenterReviews />} />
          <Route path="branches" element={<CenterBranches />} />
          <Route path="reports" element={<CenterReports />} />
          <Route path="settings" element={<CenterSettings />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="*" element={<DashboardNotFound />} />
        </Route>

        {/* Technician */}
        <Route
          path="/technician"
          element={
            <Protected roles={['technician']}>
              <TechnicianLayout />
            </Protected>
          }
        >
          <Route index element={<TechOverview />} />
          <Route path="jobs" element={<TechJobs />} />
          <Route path="jobs/:id" element={<TechJobDetail />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="*" element={<DashboardNotFound />} />
        </Route>

        {/* Charging station operator */}
        <Route
          path="/operator"
          element={
            <Protected roles={['station_operator']}>
              <OperatorLayout />
            </Protected>
          }
        >
          <Route index element={<OperatorOverview />} />
          <Route path="stations" element={<OperatorStations />} />
          <Route path="sessions" element={<OperatorSessions />} />
          <Route path="reports" element={<OperatorReports />} />
          <Route path="settings" element={<OperatorSettings />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="*" element={<DashboardNotFound />} />
        </Route>

        {/* Super admin */}
        <Route
          path="/admin"
          element={
            <Protected roles={['super_admin']}>
              <AdminLayout />
            </Protected>
          }
        >
          <Route index element={<AdminOverview />} />
          <Route path="organizations" element={<AdminOrganizations />} />
          <Route path="centers" element={<AdminCenters />} />
          <Route path="stations" element={<AdminStations />} />
          <Route path="users" element={<AdminUsers />} />
          <Route path="transactions" element={<AdminTransactions />} />
          <Route path="complaints" element={<AdminComplaints />} />
          <Route path="reports" element={<AdminReports />} />
          <Route path="ai-models" element={<AdminAiModels />} />
          <Route path="audit-logs" element={<AdminAuditLogs />} />
          <Route path="battery-models" element={<AdminBatteryModels />} />
          <Route path="settings" element={<AdminSettings />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="*" element={<DashboardNotFound />} />
        </Route>

        {/* Spare parts supplier */}
        <Route
          path="/supplier"
          element={
            <Protected roles={['spare_parts_supplier']}>
              <SupplierLayout />
            </Protected>
          }
        >
          <Route index element={<SupplierOverview />} />
          <Route path="products" element={<SupplierProducts />} />
          <Route path="orders" element={<SupplierOrders />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="*" element={<DashboardNotFound />} />
        </Route>

        {/* Support desk */}
        <Route
          path="/support"
          element={
            <Protected roles={['support_agent', 'super_admin']}>
              <SupportLayout />
            </Protected>
          }
        >
          <Route index element={<SupportOverview />} />
          <Route path="tickets" element={<SupportTickets />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="*" element={<DashboardNotFound />} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
