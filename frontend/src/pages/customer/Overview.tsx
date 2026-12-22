import { Link } from 'react-router-dom';
import { ArrowRight, BatteryCharging, CalendarCheck, Car, CreditCard, MapPin, Plus, Wrench, Zap } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useApi } from '../../hooks/useApi';
import { get } from '../../lib/api';
import { formatDate, inr, num, timeAgo } from '../../lib/format';
import { Button, Card, CardTitle, EmptyState, PageHeader, PageLoader, SohGauge, StatCard, StatusBadge } from '../../components/ui';

interface DashboardData {
  vehicles: any[];
  counts: {
    vehicles: number;
    active_bookings: number;
    completed_bookings: number;
    charging_sessions: number;
    charging_energy_kwh: number;
    total_spent_service: number;
    total_spent_charging: number;
  };
  latest_health: any | null;
  active_booking: any | null;
  recent_bookings: any[];
}

export default function CustomerOverview() {
  const { me } = useAuth();
  const { data, loading, error } = useApi(() => get<DashboardData>('/dashboard/customer'), []);

  if (loading) return <PageLoader label="Loading your dashboard…" />;
  if (error || !data) {
    return (
      <EmptyState
        title="Could not load your dashboard"
        text={error ?? 'Please try again.'}
        action={<Button variant="outline" onClick={() => window.location.reload()}>Reload</Button>}
      />
    );
  }

  const { counts, latest_health, active_booking, recent_bookings } = data;
  const latestSoh = latest_health ? latest_health.prediction?.soh_estimate ?? latest_health.reading?.soh : null;

  return (
    <div>
      <PageHeader
        title={`Welcome, ${me?.user.name.split(' ')[0] ?? 'EV owner'}`}
        subtitle="Manage your EVs, battery health, service bookings, and charging."
        actions={
          <>
            <Link to="/customer/book" className="btn btn-primary btn-sm no-underline">
              <Wrench size={14} /> Book service
            </Link>
            <Link to="/customer/charging" className="btn btn-outline btn-sm no-underline">
              <MapPin size={14} /> Find charging
            </Link>
          </>
        }
      />

      {/* Quick-start helper for first-time EV owners with zero vehicles */}
      {counts.vehicles === 0 && (
        <Card className="mb-5 border-blue-200 bg-brand-primary-50/70">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-display text-sm font-bold text-brand-deep">Get started in 3 quick steps</p>
              <p className="mt-0.5 text-xs text-brand-muted">
                1. Add your EV · 2. Run a 1-click battery check · 3. Book a verified service center or charging session.
              </p>
            </div>
            <Link to="/customer/vehicles" className="btn btn-primary btn-sm no-underline">
              <Plus size={14} /> Add my first EV
            </Link>
          </div>
        </Card>
      )}

      {/* 3 clean summary cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="My EVs" value={counts.vehicles} sub="Manage vehicles & batteries" icon={<Car size={18} />} to="/customer/vehicles" />
        <StatCard
          label="Active bookings"
          value={counts.active_bookings}
          sub={`${counts.completed_bookings} completed`}
          icon={<CalendarCheck size={18} />}
          tone="blue"
          to="/customer/bookings"
        />
        <StatCard
          label="Charging"
          value={`${num(counts.charging_energy_kwh)} kWh`}
          sub={`${counts.charging_sessions} session${counts.charging_sessions === 1 ? '' : 's'}`}
          icon={<Zap size={18} />}
          to="/customer/charging-history"
        />
      </div>

      {/* 2 clean columns */}
      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardTitle
            title="Battery health"
            subtitle={latest_health ? `${latest_health.vehicle_name} · ${latest_health.registration_number}` : 'No readings yet'}
            icon={<BatteryCharging size={18} />}
            action={
              latest_health && (
                <Link to={`/customer/vehicles/${latest_health.vehicle_id}`} className="btn btn-outline btn-sm no-underline">
                  Details <ArrowRight size={13} />
                </Link>
              )
            }
          />
          {!latest_health ? (
            <EmptyState
              title="No battery reading yet"
              text="Open a vehicle and run a quick check to see your battery health."
              action={
                <Link to="/customer/vehicles" className="btn btn-primary btn-sm no-underline">
                  <Plus size={14} /> My EVs
                </Link>
              }
            />
          ) : (
            <div className="flex flex-col items-center gap-5 sm:flex-row">
              <SohGauge
                value={latestSoh}
                riskLevel={latest_health.prediction?.risk_level}
                footer={latest_health.prediction && <StatusBadge status={latest_health.prediction.risk_level} />}
              />
              <div className="grid flex-1 gap-3">
                <div className="grid grid-cols-2 gap-2.5 text-sm">
                  <div className="rounded-xl border border-brand-line bg-[#fafcfb] px-3 py-2">
                    <p className="text-xs text-brand-muted">Charge (SOC)</p>
                    <p className="tabular-nums font-bold text-brand-deep">{num(latest_health.reading.soc, 0)}%</p>
                  </div>
                  <div className="rounded-xl border border-brand-line bg-[#fafcfb] px-3 py-2">
                    <p className="text-xs text-brand-muted">Temperature</p>
                    <p className="tabular-nums font-bold text-brand-deep">{num(latest_health.reading.temperature, 1)} °C</p>
                  </div>
                </div>
                {latest_health.prediction?.maintenance_recommendation && (
                  <p className="text-sm leading-relaxed text-brand-muted">{latest_health.prediction.maintenance_recommendation}</p>
                )}
                <p className="text-xs text-brand-muted">Updated {timeAgo(latest_health.reading.recorded_at)} · demo AI estimate</p>
              </div>
            </div>
          )}
        </Card>

        <div className="grid content-start gap-5">
          <Card>
            <CardTitle
              title={active_booking ? 'Active booking' : 'Recent bookings'}
              icon={<CalendarCheck size={18} />}
              action={
                <Link to="/customer/bookings" className="text-xs font-bold text-brand-primary-600 no-underline">
                  All bookings →
                </Link>
              }
            />
            {active_booking ? (
              <div className="rounded-xl border border-brand-primary/30 bg-brand-primary-50/30 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-brand-deep">{active_booking.service_type}</p>
                    <p className="mt-0.5 text-xs text-brand-muted">{active_booking.center_name}</p>
                  </div>
                  <StatusBadge status={active_booking.status} />
                </div>
                <Link to={`/customer/bookings/${active_booking.id}`} className="btn btn-primary btn-sm mt-3 w-full no-underline">
                  Track progress <ArrowRight size={13} />
                </Link>
              </div>
            ) : recent_bookings.length === 0 ? (
              <EmptyState
                title="No bookings yet"
                text="Need a battery check or repair?"
                action={<Link to="/customer/book" className="btn btn-primary btn-sm no-underline">Book a service</Link>}
              />
            ) : (
              <ul className="divide-y divide-brand-line">
                {recent_bookings.slice(0, 3).map((b) => (
                  <li key={b.id}>
                    <Link to={`/customer/bookings/${b.id}`} className="flex items-center justify-between gap-3 py-2.5 no-underline hover:bg-[#fafcfb]">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-brand-deep">{b.service_type}</p>
                        <p className="truncate text-xs text-brand-muted">{b.center_name} · {formatDate(b.preferred_date ?? b.created_at)}</p>
                      </div>
                      <StatusBadge status={b.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="rounded-xl bg-brand-primary-50 p-2.5 text-brand-primary"><CreditCard size={18} /></span>
                <div>
                  <p className="text-sm font-bold text-brand-deep">Total demo spend</p>
                  <p className="tabular-nums text-xs text-brand-muted">
                    {inr(counts.total_spent_service + counts.total_spent_charging)} across service &amp; charging
                  </p>
                </div>
              </div>
              <Link to="/customer/payments" className="btn btn-outline btn-sm no-underline">
                Payments
              </Link>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
