import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BatteryCharging,
  Building2,
  CheckCircle2,
  MapPin,
  PlugZap,
  ShieldCheck,
  Sparkles,
  UserRound,
  Wrench,
} from 'lucide-react';
import { PublicLayout } from '../../components/Layouts';
import { get } from '../../lib/api';

interface Stats {
  service_centers: number;
  charging_stations: number;
  connectors: number;
  customers: number;
}

const STEPS = [
  {
    icon: BatteryCharging,
    title: '1. Add your EV',
    text: 'Register your EV and battery details in under a minute.',
  },
  {
    icon: Activity,
    title: '2. Check battery health',
    text: 'Get SOH estimates, degradation trends, and clear safety alerts.',
  },
  {
    icon: Wrench,
    title: '3. Book service or charge',
    text: 'Pick a verified workshop or charging station and track every step.',
  },
];

const FOR_WHO = [
  {
    icon: UserRound,
    title: 'EV owners',
    image: '/images/ev-hero-diagnostic.jpg',
    alt: 'Smart EV battery health diagnostics',
    text: 'Monitor battery health, book repairs, approve quotes, and find chargers.',
    to: '/register',
    cta: 'Create owner account',
  },
  {
    icon: Building2,
    title: 'Service centers',
    image: '/images/ev-service-center.jpg',
    alt: 'EV battery service workshop bay',
    text: 'Manage bookings, assign technicians, handle job cards, and send invoices.',
    to: '/register?type=business',
    cta: 'Register workshop',
  },
  {
    icon: PlugZap,
    title: 'Charging operators',
    image: '/images/ev-fast-charging.jpg',
    alt: 'EV DC fast charging station',
    text: 'List stations, manage connectors, and monitor simulated charging sessions.',
    to: '/register?type=operator',
    cta: 'List stations',
  },
];

export default function Home() {
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    get<Stats>('/public/stats').then(setStats).catch(() => undefined);
  }, []);

  return (
    <PublicLayout>
      {/* Hero */}
      <section className="hero-grid bg-brand-deep text-white">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:px-8 lg:py-20">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-blue-300/25 bg-blue-400/15 px-3 py-1 text-xs font-semibold text-blue-100">
              <Sparkles size={13} className="text-[#60A5FA]" /> EV Care &amp; Charge
            </span>
            <h1 className="text-balance mt-5 text-4xl leading-tight font-extrabold tracking-tight sm:text-5xl">
              Simple EV battery care &amp; charging in one place.
            </h1>
            <p className="mt-4 max-w-lg text-base leading-relaxed text-blue-100/85">
              Check your battery health, book verified service centers, and find nearby charging stations — without the complexity.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link to="/register" className="btn btn-primary btn-lg no-underline">
                Get started free <ArrowRight size={17} />
              </Link>
              <Link
                to="/login"
                className="btn btn-lg border-white/20 bg-white/10 text-white no-underline hover:bg-white/15"
              >
                Try live demo
              </Link>
            </div>
            <div className="mt-6 flex flex-wrap gap-5 text-xs text-blue-100/75">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-[#60A5FA]" /> {stats ? `${stats.service_centers} verified centers` : 'Verified centers'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-[#60A5FA]" /> {stats ? `${stats.charging_stations} charging stations` : 'Charging map'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-[#60A5FA]" /> Demo data &amp; simulated billing
              </span>
            </div>
          </div>

          {/* Clean 3D visual showcase card */}
          <div className="glass-dark overflow-hidden rounded-3xl p-5">
            <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-[#0c1528]">
              <img
                src="/images/ev-hero-diagnostic.jpg"
                alt="3D EV battery health diagnostic visualization"
                className="aspect-[16/9] w-full object-cover"
              />
              <div className="flex items-center justify-between border-t border-white/10 bg-[#14213D]/95 px-4 py-2.5">
                <div>
                  <p className="text-[11px] font-semibold text-blue-200/75">Sample EV summary</p>
                  <p className="text-sm font-bold text-white">Tata Nexon EV</p>
                </div>
                <span className="rounded-full bg-blue-400/20 px-2.5 py-0.5 text-[11px] font-bold text-blue-100">
                  Demo data
                </span>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2.5">
                <p className="text-[10px] font-semibold tracking-wide text-blue-200/75 uppercase">SOH Est.</p>
                <p className="tabular-nums mt-0.5 text-lg font-extrabold text-white">89%</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2.5">
                <p className="text-[10px] font-semibold tracking-wide text-blue-200/75 uppercase">Temp</p>
                <p className="tabular-nums mt-0.5 text-lg font-extrabold text-white">33.8 °C</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2.5">
                <p className="text-[10px] font-semibold tracking-wide text-blue-200/75 uppercase">Status</p>
                <p className="mt-0.5 text-lg font-extrabold text-[#60A5FA]">Healthy</p>
              </div>
            </div>

            <p className="mt-3.5 rounded-xl bg-black/25 px-3.5 py-2.5 text-[11px] leading-relaxed text-blue-100/80">
              AI insights are decision support, not a certified safety inspection. Always consult a qualified technician for repairs.
            </p>
          </div>
        </div>
      </section>

      {/* 3 Simple Steps */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="text-center">
          <h2 className="text-2xl font-extrabold tracking-tight text-brand-deep sm:text-3xl">How it works</h2>
          <p className="mt-2 text-sm text-brand-muted">Three simple steps from battery check to service or charging.</p>
        </div>
        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {STEPS.map((s) => (
            <div key={s.title} className="card-3d p-6">
              <span className="inline-flex rounded-2xl bg-brand-primary-50 p-3 text-brand-primary">
                <s.icon size={22} />
              </span>
              <h3 className="mt-4 text-base font-bold text-brand-deep">{s.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-brand-muted">{s.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Quick Explore */}
      <section className="border-y border-brand-line bg-white">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-extrabold tracking-tight text-brand-deep sm:text-3xl">Built for everyone</h2>
              <p className="mt-1.5 text-sm text-brand-muted">Choose how you want to use EV Care &amp; Charge.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to="/service-centers" className="btn btn-outline btn-sm no-underline">
                <MapPin size={14} /> Service centers
              </Link>
              <Link to="/charging-stations" className="btn btn-outline btn-sm no-underline">
                <PlugZap size={14} /> Charging map
              </Link>
            </div>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {FOR_WHO.map((item) => (
              <div key={item.title} className="card-3d flex flex-col overflow-hidden">
                <div className="relative h-44 overflow-hidden border-b border-brand-line bg-brand-bg">
                  <img
                    src={item.image}
                    alt={item.alt}
                    loading="lazy"
                    className="card-3d-img h-full w-full object-cover"
                  />
                </div>
                <div className="flex flex-1 flex-col p-6">
                  <div className="flex items-center gap-2.5">
                    <span className="rounded-xl bg-brand-primary-50 p-2 text-brand-primary">
                      <item.icon size={18} />
                    </span>
                    <h3 className="text-base font-bold text-brand-deep">{item.title}</h3>
                  </div>
                  <p className="mt-2 flex-1 text-sm leading-relaxed text-brand-muted">{item.text}</p>
                  <Link to={item.to} className="btn btn-outline btn-sm mt-5 w-fit no-underline">
                    {item.cta} <ArrowRight size={13} />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Safety strip */}
      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="card flex flex-col justify-between gap-4 border-red-200 bg-red-50/50 p-5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <ShieldCheck size={20} className="mt-0.5 shrink-0 text-red-600" />
            <div>
              <p className="text-sm font-bold text-red-950">Battery safety comes first</p>
              <p className="mt-0.5 text-xs leading-relaxed text-red-900/80">
                If your battery is overheating, swollen, or smoking, stop charging immediately, stay clear, and call emergency services (112).
              </p>
            </div>
          </div>
          <Link to="/safety" className="btn btn-outline btn-sm shrink-0 no-underline">
            Safety guide
          </Link>
        </div>
      </section>
    </PublicLayout>
  );
}
