import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Bell,
  CalendarCheck,
  ChevronDown,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  UserRound,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api, patch, post } from '../lib/api';
import { initials, roleLabel, timeAgo } from '../lib/format';
import type { AppNotification, Role } from '../types';
import { cx } from './ui';

function profilePathForRole(role?: Role): string {
  switch (role) {
    case 'customer':
      return '/customer/profile';
    case 'center_owner':
      return '/center/profile';
    case 'technician':
      return '/technician/profile';
    case 'station_operator':
      return '/operator/profile';
    case 'super_admin':
      return '/admin/profile';
    case 'spare_parts_supplier':
      return '/supplier/profile';
    case 'support_agent':
      return '/support/profile';
    default:
      return '/notifications';
  }
}

export function Logo({ dark = false, compact = false }: { dark?: boolean; compact?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2.5 no-underline">
      <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-brand-deep shadow-sm ring-1 ring-white/10">
        <Zap size={18} className="text-[#2ED08A]" fill="#2ED08A" />
        <span className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-brand-primary" />
      </span>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className={cx('font-display text-[15px] font-extrabold tracking-tight', dark ? 'text-white' : 'text-brand-deep')}>
            EV Care <span className="text-brand-primary">&amp;</span> Charge
          </span>
          <span className={cx('mt-1 text-[10px] font-semibold tracking-[0.14em] uppercase', dark ? 'text-emerald-200/70' : 'text-brand-muted')}>
            Smart EV Battery Care
          </span>
        </span>
      )}
    </Link>
  );
}

const PUBLIC_NAV = [
  { to: '/', label: 'Home', end: true },
  { to: '/service-centers', label: 'Service Centers' },
  { to: '/charging-stations', label: 'Charging Stations' },
  { to: '/how-it-works', label: 'How AI Works' },
  { to: '/safety', label: 'Safety' },
  { to: '/contact', label: 'Contact' },
];

export function PublicLayout({ children }: { children: ReactNode }) {
  const { me, logout, homePath } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setOpen(false);
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-brand-bg">
      <header className="sticky top-0 z-40 border-b border-brand-line/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Logo />
          <nav className="hidden items-center gap-1 lg:flex">
            {PUBLIC_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cx(
                    'rounded-lg px-3 py-2 text-sm font-semibold transition no-underline',
                    isActive
                      ? 'bg-brand-primary-50 text-brand-primary-600'
                      : 'text-[#3c4c47] hover:bg-black/[0.04] hover:text-brand-deep',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="hidden items-center gap-2 lg:flex">
            {me ? (
              <>
                <button className="btn btn-primary btn-sm" onClick={() => navigate(homePath())}>
                  <LayoutDashboard size={15} /> {roleLabel(me.user.role)} dashboard
                </button>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    logout();
                    navigate('/');
                  }}
                >
                  <LogOut size={15} /> Sign out
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="btn btn-ghost btn-sm no-underline">
                  Sign in
                </Link>
                <Link to="/register" className="btn btn-primary btn-sm no-underline">
                  Get started free
                </Link>
              </>
            )}
          </div>
          <button
            className="rounded-xl border border-brand-line p-2 text-brand-deep lg:hidden"
            onClick={() => setOpen((v) => !v)}
            aria-label="Toggle navigation"
          >
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
        {open && (
          <div className="border-t border-brand-line bg-white px-4 pt-2 pb-4 lg:hidden">
            <nav className="flex flex-col">
              {PUBLIC_NAV.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cx('rounded-lg px-3 py-2.5 text-sm font-semibold no-underline', isActive ? 'bg-brand-primary-50 text-brand-primary-600' : 'text-[#3c4c47]')
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
            <div className="mt-3 flex gap-2 border-t border-brand-line pt-3">
              {me ? (
                <>
                  <Link to={homePath()} className="btn btn-primary btn-sm flex-1 no-underline">
                    My dashboard
                  </Link>
                  <button
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      logout();
                      navigate('/');
                    }}
                  >
                    Sign out
                  </button>
                </>
              ) : (
                <>
                  <Link to="/login" className="btn btn-outline btn-sm flex-1 no-underline">
                    Sign in
                  </Link>
                  <Link to="/register" className="btn btn-primary btn-sm flex-1 no-underline">
                    Get started
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>
      <main className="flex-1">{children}</main>
      <footer className="mt-16 border-t border-brand-line bg-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-2 lg:grid-cols-4 lg:px-8">
          <div className="lg:col-span-1">
            <Logo />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-brand-muted">
              One platform for EV owners, battery service centers and charging operators — diagnostics, service workflow and charging discovery built for India.
            </p>
            <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-800">
              <ShieldCheck size={13} /> Demo build · simulated payments &amp; charging
            </div>
          </div>
          <div>
            <h4 className="text-xs font-bold tracking-wider text-brand-deep uppercase">For EV owners</h4>
            <ul className="mt-3 space-y-2 text-sm text-brand-muted">
              <li><Link to="/service-centers" className="no-underline hover:text-brand-primary">Find a service center</Link></li>
              <li><Link to="/charging-stations" className="no-underline hover:text-brand-primary">Find charging stations</Link></li>
              <li><Link to="/how-it-works" className="no-underline hover:text-brand-primary">How battery AI works</Link></li>
              <li><Link to="/safety" className="no-underline hover:text-brand-primary">Battery safety guidance</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="text-xs font-bold tracking-wider text-brand-deep uppercase">For businesses</h4>
            <ul className="mt-3 space-y-2 text-sm text-brand-muted">
              <li><Link to="/register?type=business" className="no-underline hover:text-brand-primary">List your service center</Link></li>
              <li><Link to="/register?type=operator" className="no-underline hover:text-brand-primary">List your charging stations</Link></li>
              <li><Link to="/login" className="no-underline hover:text-brand-primary">Owner, technician &amp; operator sign in</Link></li>
              <li><Link to="/contact" className="no-underline hover:text-brand-primary">Support &amp; complaints</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="text-xs font-bold tracking-wider text-brand-deep uppercase">Important notes</h4>
            <ul className="mt-3 space-y-2 text-sm text-brand-muted">
              <li>AI outputs are decision-support estimates, not a certified safety diagnosis.</li>
              <li>Charging sessions and payments are simulated for demonstration.</li>
              <li>Illustrative 18% tax applied to demo invoices.</li>
              <li>Initial market: India · prices in INR (₹).</li>
            </ul>
          </div>
        </div>
        <div className="border-t border-brand-line">
          <div className="mx-auto flex max-w-7xl flex-col justify-between gap-2 px-4 py-5 text-xs text-brand-muted sm:flex-row sm:px-6 lg:px-8">
            <span>© {new Date().getFullYear()} EV Care &amp; Charge. Prototype demonstration build.</span>
            <span>Not affiliated with any vehicle or charging hardware manufacturer.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

// ====================================================================== Dashboard shell
export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  endPaths?: string[];
  badge?: number;
  section?: string;
  secondary?: boolean;
}

export function DashboardLayout({
  nav,
  title,
  subtitle,
  children,
}: {
  nav: NavItem[];
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const { me, logout, homePath } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawer, setDrawer] = useState(false);
  const secondaryItems = nav.filter((n) => n.secondary);
  const primaryItems = nav.filter((n) => !n.secondary);
  const isSecondaryActive = secondaryItems.some(
    (item) => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`),
  );
  const [showMore, setShowMore] = useState(isSecondaryActive);

  useEffect(() => {
    setDrawer(false);
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  useEffect(() => {
    if (isSecondaryActive) setShowMore(true);
  }, [isSecondaryActive]);

  if (!me) return null;
  const isPending =
    (me.user.role === 'center_owner' || me.user.role === 'station_operator') &&
    me.organization != null &&
    me.organization.status !== 'APPROVED';
  const profileTo = profilePathForRole(me.user.role);

  const renderNavItem = (item: NavItem) => {
    const active = item.end
      ? location.pathname === item.to
      : location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
    return (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.end}
        className={cx(
          'flex items-center gap-3 rounded-[10px] px-2.5 py-2 text-[13.5px] font-medium transition-colors duration-150 no-underline',
          active
            ? 'bg-white font-semibold text-slate-900 shadow-xs ring-1 ring-blue-200/90'
            : 'text-slate-600 hover:bg-blue-100/70 hover:text-slate-900',
        )}
      >
        <span
          className={cx(
            'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors duration-150',
            active ? 'bg-blue-100 text-blue-600' : 'text-slate-500',
          )}
          aria-hidden="true"
        >
          <item.icon size={20} />
        </span>
        <span className="flex-1 truncate">{item.label}</span>
        {typeof item.badge === 'number' && item.badge > 0 && (
          <span
            className={cx(
              'tabular-nums rounded-full px-1.5 py-0.5 text-[10px] font-bold',
              active ? 'bg-blue-600 text-white' : 'bg-amber-100 text-amber-800',
            )}
          >
            {item.badge}
          </span>
        )}
      </NavLink>
    );
  };

  const sidebar = (
    <div className="flex h-full flex-col border-r border-blue-200/80 bg-[#eff6ff] text-slate-900">
      <div className="flex h-16 items-center justify-between border-b border-blue-200/80 px-5">
        <Logo />
        <button className="rounded-lg p-1.5 text-slate-600 hover:bg-blue-100/70 hover:text-slate-900 lg:hidden" onClick={() => setDrawer(false)} aria-label="Close navigation menu" title="Close menu">
          <X size={20} />
        </button>
      </div>
      <div className="border-b border-blue-200/80 px-5 py-3.5">
        <p className="text-[11px] font-semibold tracking-wider text-blue-700/80 uppercase">{roleLabel(me.user.role)}</p>
        <p className="mt-0.5 truncate text-sm font-bold text-slate-900">{me.organization?.name ?? me.center?.name ?? me.user.name}</p>
        {me.organization && me.organization.status !== 'APPROVED' && (
          <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            {me.organization.status === 'PENDING' ? 'Verification pending' : 'Not approved'}
          </span>
        )}
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Dashboard navigation">
        {primaryItems.map(renderNavItem)}
        {secondaryItems.length > 0 && (
          <div className="pt-3">
            <button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              className="flex w-full items-center justify-between rounded-[10px] px-3 py-2 text-xs font-semibold text-slate-600 transition-colors hover:bg-blue-100/70 hover:text-slate-900"
            >
              <span>More tools ({secondaryItems.length})</span>
              <ChevronDown size={16} className={cx('transition-transform duration-150', showMore && 'rotate-180')} />
            </button>
            {showMore && <div className="mt-1 space-y-0.5">{secondaryItems.map(renderNavItem)}</div>}
          </div>
        )}
      </nav>
      <div className="border-t border-blue-200/80 p-3">
        <div className="flex items-center gap-2.5 rounded-xl border border-blue-200/80 bg-white/90 p-2.5">
          <Link to={profileTo} className="flex min-w-0 flex-1 items-center gap-2.5 no-underline">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700 ring-1 ring-blue-200">
              {initials(me.user.name)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-slate-900">{me.user.name}</span>
              <span className="font-mono block truncate text-[11px] text-slate-500">{me.user.email}</span>
            </span>
          </Link>
          <button
            onClick={() => {
              logout();
              navigate('/login');
            }}
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut size={18} />
          </button>
        </div>
        <button
          className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-medium text-slate-600 transition-colors hover:bg-blue-100/70 hover:text-slate-900"
          onClick={() => navigate('/')}
        >
          <ArrowLeft size={14} /> Back to public website
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen overflow-x-clip bg-brand-bg">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 lg:block">{sidebar}</aside>
      {/* Mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px]" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 left-0 w-[280px] max-w-[86vw] shadow-2xl">{sidebar}</aside>
        </div>
      )}
      <div className="min-w-0 overflow-x-clip lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-brand-line bg-white/95 px-4 backdrop-blur-md sm:px-6">
          <button className="rounded-[10px] border border-brand-line p-2 text-brand-deep hover:bg-[#f2f6f4] lg:hidden" onClick={() => setDrawer(true)} aria-label="Open navigation menu" title="Open menu">
            <Menu size={20} />
          </button>
          <button className="lg:hidden" onClick={() => navigate(homePath())} aria-label="Dashboard home">
            <Logo compact />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-bold text-brand-deep sm:text-[15px]">{title}</h1>
            {subtitle && <p className="hidden truncate text-xs text-brand-muted sm:block">{subtitle}</p>}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-brand-line bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-brand-muted md:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-primary" />
              {roleLabel(me.user.role)}
            </span>
            <NotificationBell />
            <UserMenu profileTo={profileTo} />
          </div>
        </header>
        <div className="mx-auto max-w-[1440px] px-4 pt-5 pb-12 sm:px-6">
          {isPending && (
            <div className="mb-5 flex flex-col gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <ShieldCheck size={18} className="mt-0.5 shrink-0 text-amber-600" />
                <div>
                  <p className="font-bold">
                    {me.organization!.status === 'PENDING' ? 'Business verification pending' : 'Business verification was not approved'}
                  </p>
                  <p className="text-[13px] text-amber-800/90">
                    {me.organization!.status === 'PENDING'
                      ? 'Your workspace is read-only until a platform admin approves your business. Public listing and operational actions stay locked.'
                      : 'Your workspace stays read-only. Review the admin note, update your details and contact platform support to re-submit.'}
                  </p>
                </div>
              </div>
            </div>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}

function UserMenu({ profileTo }: { profileTo: string }) {
  const { me, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', onClick);
    return () => window.removeEventListener('mousedown', onClick);
  }, [open]);

  if (!me) return null;

  return (
    <div className="relative" ref={boxRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-xl border border-brand-line bg-white py-1.5 pr-2.5 pl-1.5 text-left transition hover:bg-slate-50"
        aria-label="Account menu"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-deep text-[11px] font-bold text-slate-100">
          {initials(me.user.name)}
        </span>
        <span className="hidden max-w-[120px] truncate text-xs font-semibold text-brand-deep sm:block">{me.user.name.split(' ')[0]}</span>
        <ChevronDown size={14} className="text-brand-muted" />
      </button>
      {open && (
        <div className="modal-pop absolute right-0 z-50 mt-2 w-60 overflow-hidden rounded-2xl border border-brand-line bg-white shadow-2xl">
          <div className="border-b border-brand-line bg-slate-50 px-4 py-3">
            <p className="truncate text-sm font-bold text-brand-deep">{me.user.name}</p>
            <p className="truncate text-[11px] text-brand-muted">{me.user.email}</p>
          </div>
          <div className="p-1.5">
            <Link
              to={profileTo}
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-brand-deep no-underline hover:bg-blue-50/70"
            >
              <UserRound size={14} className="text-blue-600" /> Profile &amp; settings
            </Link>
            <Link
              to="/notifications"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-brand-deep no-underline hover:bg-blue-50/70"
            >
              <Bell size={14} className="text-blue-600" /> All notifications
            </Link>
            <Link
              to="/"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-brand-deep no-underline hover:bg-blue-50/70"
            >
              <ExternalLink size={14} className="text-blue-600" /> Public website
            </Link>
          </div>
          <div className="border-t border-brand-line p-1.5">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                logout();
                navigate('/login');
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-50"
            >
              <LogOut size={14} /> Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ====================================================================== Notifications
export function NotificationBell() {
  const { me, loading } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [busy, setBusy] = useState(false);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const navigate = useNavigate();

  const load = async (silent = false) => {
    if (!me) return;
    try {
      const data = await api<{ notifications: AppNotification[]; unread_count: number }>(`/notifications?limit=20`);
      setItems(data.notifications);
      setUnread(data.unread_count);
    } catch {
      if (!silent) toast.error('Could not load notifications.');
    }
  };

  useEffect(() => {
    if (loading || !me) return;
    void load(true);
    const t = window.setInterval(() => void load(true), 30_000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.user.id, loading]);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', onClick);
    return () => window.removeEventListener('mousedown', onClick);
  }, [open]);

  const markRead = async (n: AppNotification) => {
    if (!n.is_read) {
      try {
        await patch(`/notifications/${n.id}/read`);
        setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: 1 } : x)));
        setUnread((u) => Math.max(0, u - 1));
      } catch {
        // ignore
      }
    }
    if (n.link) {
      setOpen(false);
      navigate(n.link);
    }
  };

  const markAll = async () => {
    setBusy(true);
    try {
      await post('/notifications/read-all');
      setItems((prev) => prev.map((x) => ({ ...x, is_read: 1 })));
      setUnread(0);
    } catch {
      toast.error('Could not mark notifications as read.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative" ref={boxRef}>
      <button
        onClick={() => {
          setOpen((v) => !v);
          if (!open) void load(true);
        }}
        className="relative rounded-[10px] border border-brand-line bg-white p-2 text-brand-deep transition-colors hover:bg-[#f6f9f7]"
        title="Notifications"
        aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
      >
        <Bell size={20} />
        {unread > 0 && (
          <span className="tabular-nums absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white ring-2 ring-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="modal-pop absolute right-0 z-50 mt-2 w-[min(92vw,380px)] overflow-hidden rounded-2xl border border-brand-line bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-brand-line px-4 py-3">
            <div>
              <p className="text-sm font-bold text-brand-deep">Notifications</p>
              <p className="text-[11px] text-brand-muted">{unread > 0 ? `${unread} unread` : 'You are all caught up'}</p>
            </div>
            <button
              onClick={markAll}
              disabled={busy || unread === 0}
              className="rounded-lg px-2 py-1 text-xs font-semibold text-brand-primary-600 hover:bg-brand-primary-50 disabled:opacity-40"
            >
              Mark all read
            </button>
          </div>
          <div className="max-h-[380px] overflow-y-auto">
            {items.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
                <CalendarCheck size={22} className="text-brand-muted" />
                <p className="text-sm font-medium text-brand-muted">No notifications yet</p>
              </div>
            ) : (
              items.map((n) => (
                <button
                  key={n.id}
                  onClick={() => void markRead(n)}
                  className={cx(
                    'flex w-full items-start gap-3 border-b border-brand-line/70 px-4 py-3 text-left transition last:border-b-0 hover:bg-[#f8fbfa]',
                    !n.is_read && 'bg-brand-primary-50/50',
                  )}
                >
                  <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.is_read ? 'bg-transparent' : 'bg-brand-primary')} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-bold text-brand-deep">{n.title}</span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-brand-muted">{n.message}</span>
                    <span className="mt-1 block text-[10px] font-medium text-brand-muted/70">{timeAgo(n.created_at)}</span>
                  </span>
                </button>
              ))
            )}
          </div>
          <div className="border-t border-brand-line bg-[#f8faf9] px-4 py-2">
            <Link to="/notifications" className="flex items-center justify-center gap-1 text-xs font-semibold text-brand-primary-600 no-underline" onClick={() => setOpen(false)}>
              View all notifications <ChevronDown size={12} className="-rotate-90" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
