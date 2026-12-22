import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Building2, CheckCircle2, ChevronDown, Eye, EyeOff, Plus, Trash2, UserRound, Zap } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { Alert, Badge, Button, Field, Select, TextArea, TextInput, cx } from '../../components/ui';
import { Logo } from '../../components/Layouts';
import { get, post } from '../../lib/api';
import type { Catalog, LoginResponse } from '../../types';

interface ChargerDraft {
  name: string;
  model: string;
  power_kw: string;
  charger_type: 'AC' | 'DC';
  connector_type: string;
  price_per_kwh: string;
  protocol: string;
}

const emptyCharger = (): ChargerDraft => ({
  name: '',
  model: '',
  power_kw: '7.4',
  charger_type: 'AC',
  connector_type: 'Type 2',
  price_per_kwh: '8',
  protocol: 'OCPP 1.6J',
});

export default function Register() {
  const { adoptSession, homePath } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const initialType = params.get('type');
  const [mode, setMode] = useState<'customer' | 'business'>(initialType === 'business' || initialType === 'operator' ? 'business' : 'customer');
  const [businessType, setBusinessType] = useState<'service_center' | 'charging_operator'>(initialType === 'operator' ? 'charging_operator' : 'service_center');
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showBusinessExtras, setShowBusinessExtras] = useState(false);

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    confirm: '',
    organizationName: '',
    gstin: '',
    address: '',
    city: '',
    state: '',
    pincode: '',
    description: '',
    operatingHours: '',
    lat: '',
    lng: '',
  });
  const [services, setServices] = useState<string[]>([]);
  const [amenities, setAmenities] = useState<string[]>(['Parking', 'Restroom']);
  const [chargers, setChargers] = useState<ChargerDraft[]>([]);

  useEffect(() => {
    get<Catalog>('/catalog')
      .then((c) => {
        setCatalog(c);
        setServices((prev) => (prev.length ? prev : c.service_catalog.map((s) => s.name)));
      })
      .catch(() => undefined);
  }, []);

  const set = (key: keyof typeof form, value: string) => setForm((f) => ({ ...f, [key]: value }));
  const isBusiness = mode === 'business';
  const isCenter = businessType === 'service_center';
  const connectorTypes = catalog?.connector_types ?? ['CCS2', 'CCS1', 'CHAdeMO', 'Type 2', 'GB/T', '15A Socket'];
  const amenityOptions = catalog?.amenities ?? ['Parking', 'Restroom', 'Café', 'Wi-Fi', 'Waiting Lounge'];

  const headerNote = useMemo(
    () =>
      isBusiness
        ? isCenter
          ? 'Register your service center. A platform admin reviews and approves your business before it appears publicly and can accept bookings.'
          : 'Register your charging business. Your business and each station need approval before they appear on the public charging map.'
        : 'Create a free EV owner account to manage vehicles, battery health, service bookings and charging in one place.',
    [isBusiness, isCenter],
  );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (form.password.length < 8) return setError('Password must be at least 8 characters.');
    if (form.password !== form.confirm) return setError('Passwords do not match.');
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        accountType: isBusiness ? 'business' : 'customer',
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,
      };
      if (isBusiness) {
        Object.assign(payload, {
          businessType,
          organizationName: form.organizationName.trim(),
          gstin: form.gstin.trim() || undefined,
          address: form.address.trim(),
          city: form.city.trim(),
          state: form.state.trim(),
          pincode: form.pincode.trim(),
          description: form.description.trim() || undefined,
          operatingHours: form.operatingHours.trim() || undefined,
          lat: form.lat ? Number(form.lat) : undefined,
          lng: form.lng ? Number(form.lng) : undefined,
        });
        if (isCenter) payload.services = services;
        else {
          payload.amenities = amenities;
          if (chargers.length) {
            payload.chargers = chargers.map((c) => ({
              name: c.name.trim(),
              model: c.model.trim() || undefined,
              power_kw: Number(c.power_kw),
              charger_type: c.charger_type,
              connector_type: c.connector_type,
              price_per_kwh: Number(c.price_per_kwh),
              protocol: c.protocol.trim() || undefined,
            }));
          }
        }
      }
      const res = await post<LoginResponse>('/auth/register', payload);
      adoptSession(res);
      toast.success(isBusiness ? 'Business registered. Verification is pending.' : 'Account created. Welcome!');
      navigate(homePath(res.user.role), { replace: true });
    } catch (err: any) {
      setError(err?.message ?? 'Could not create your account.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-brand-bg">
      <header className="border-b border-brand-line bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <Link to="/login" className="text-sm font-semibold text-brand-muted no-underline hover:text-brand-primary">
            Already have an account? Sign in
          </Link>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[0.82fr_1.18fr] lg:items-start lg:py-14">
        <div className="card bg-[#fbfdfc] p-6 sm:p-8 lg:sticky lg:top-8">
          <Badge tone="green">Join EV Care &amp; Charge</Badge>
          <h1 className="font-display mt-4 text-2xl font-bold tracking-tight text-brand-deep sm:text-3xl">Create your account</h1>
          <p className="mt-2.5 text-sm leading-relaxed text-brand-muted">{headerNote}</p>

          <div className="mt-6 flex rounded-[10px] border border-brand-line bg-[#eef3f0] p-1">
            <button
              type="button"
              onClick={() => setMode('customer')}
              className={cx('flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-colors', mode === 'customer' ? 'bg-white text-brand-deep shadow-xs' : 'text-brand-muted')}
            >
              <UserRound size={16} /> EV owner
            </button>
            <button
              type="button"
              onClick={() => setMode('business')}
              className={cx('flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-colors', mode === 'business' ? 'bg-white text-brand-deep shadow-xs' : 'text-brand-muted')}
            >
              <Building2 size={16} /> Business
            </button>
          </div>

          <ul className="mt-6 grid gap-3 border-t border-brand-line pt-5 text-xs text-brand-muted">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 size={16} className="mt-0.5 text-brand-primary" aria-hidden="true" />
              <span>Track EV battery SOH, safety warnings, and service history.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 size={16} className="mt-0.5 text-brand-primary" aria-hidden="true" />
              <span>Businesses unlock full dashboard &amp; public listing after admin verification.</span>
            </li>
          </ul>
        </div>

        <div>
        <form className="card grid gap-5 p-6 sm:p-8" onSubmit={submit}>
          {error && <Alert tone="danger" title="Check your details">{error}</Alert>}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={isBusiness ? 'Owner / contact name' : 'Full name'} required>
              <TextInput value={form.name} onChange={(e) => set('name', e.target.value)} required minLength={2} placeholder="e.g. Ananya Sharma" />
            </Field>
            <Field label="Phone number" required>
              <TextInput value={form.phone} onChange={(e) => set('phone', e.target.value)} required minLength={7} placeholder="+91 98765 43210" />
            </Field>
          </div>
          <Field label="Email address" required>
            <TextInput type="email" value={form.email} onChange={(e) => set('email', e.target.value)} required placeholder="you@example.com" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Password" required hint="At least 8 characters">
              <div className="relative">
                <TextInput
                  type={showPassword ? 'text' : 'password'}
                  value={form.password}
                  onChange={(e) => set('password', e.target.value)}
                  required
                  minLength={8}
                  placeholder="Create a password"
                  autoComplete="new-password"
                  className="pr-10"
                />
                <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-brand-muted" aria-label="Toggle password visibility">
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </Field>
            <Field label="Confirm password" required>
              <TextInput type={showPassword ? 'text' : 'password'} value={form.confirm} onChange={(e) => set('confirm', e.target.value)} required minLength={8} placeholder="Repeat password" autoComplete="new-password" />
            </Field>
          </div>

          {isBusiness && (
            <>
              <div className="border-t border-brand-line pt-5">
                <p className="text-sm font-bold text-brand-deep">Business details</p>
                <p className="mt-0.5 text-xs text-brand-muted">These details are shown to the platform admin during verification and, once approved, on your public listing.</p>
              </div>
              <Field label="Business type" required>
                <div className="grid gap-2 sm:grid-cols-2">
                  {[
                    { value: 'service_center' as const, label: 'EV service center', icon: Building2, desc: 'Battery inspection, repair, job cards, technicians, billing' },
                    { value: 'charging_operator' as const, label: 'Charging operator', icon: Zap, desc: 'Charging stations, chargers, connectors, sessions' },
                  ].map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setBusinessType(option.value)}
                      className={cx(
                        'flex items-start gap-3 rounded-xl border p-3.5 text-left transition',
                        businessType === option.value ? 'border-brand-primary bg-brand-primary-50/60' : 'border-brand-line bg-white hover:border-[#b9d6cb]',
                      )}
                    >
                      <option.icon size={18} className={businessType === option.value ? 'mt-0.5 text-brand-primary' : 'mt-0.5 text-brand-muted'} />
                      <span>
                        <span className="block text-sm font-bold text-brand-deep">{option.label}</span>
                        <span className="mt-0.5 block text-[11px] leading-relaxed text-brand-muted">{option.desc}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="Business / organization name" required>
                <TextInput value={form.organizationName} onChange={(e) => set('organizationName', e.target.value)} required minLength={2} placeholder="e.g. VoltGuru EV Care" />
              </Field>
              <Field label="Street address" required>
                <TextInput value={form.address} onChange={(e) => set('address', e.target.value)} required placeholder="Building, street, area" />
              </Field>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="City" required>
                  <TextInput value={form.city} onChange={(e) => set('city', e.target.value)} required placeholder="Hyderabad" />
                </Field>
                <Field label="State" required>
                  <TextInput value={form.state} onChange={(e) => set('state', e.target.value)} required placeholder="Telangana" />
                </Field>
                <Field label="Pincode" required>
                  <TextInput value={form.pincode} onChange={(e) => set('pincode', e.target.value)} required placeholder="500081" />
                </Field>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setShowBusinessExtras((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-primary-600 hover:text-brand-deep"
                >
                  <ChevronDown size={15} className={showBusinessExtras ? 'rotate-180 transition-transform' : 'transition-transform'} />
                  {showBusinessExtras ? 'Hide optional details (GSTIN, coordinates, hours, services)' : 'Optional details (GSTIN, map coordinates, hours, services)'}
                </button>
              </div>

              {showBusinessExtras && (
                <div className="grid gap-4 rounded-xl border border-brand-line bg-[#fafcfb] p-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="GSTIN" hint="Optional in the demo">
                      <TextInput value={form.gstin} onChange={(e) => set('gstin', e.target.value)} placeholder="36AAACV1234A1Z5" />
                    </Field>
                    <Field label="Operating hours">
                      <TextInput value={form.operatingHours} onChange={(e) => set('operatingHours', e.target.value)} placeholder={isCenter ? 'Mon–Sat, 9:00 AM – 7:00 PM' : '24 hours'} />
                    </Field>
                    <Field label="Latitude" hint="Optional · map pin">
                      <TextInput value={form.lat} onChange={(e) => set('lat', e.target.value)} placeholder="17.4483" inputMode="decimal" />
                    </Field>
                    <Field label="Longitude" hint="Optional · map pin">
                      <TextInput value={form.lng} onChange={(e) => set('lng', e.target.value)} placeholder="78.3915" inputMode="decimal" />
                    </Field>
                  </div>
                  <Field label="Short description">
                    <TextArea value={form.description} onChange={(e) => set('description', e.target.value)} rows={2} maxLength={1000} placeholder="What your business does, certifications, specialties…" />
                  </Field>

                  {isCenter ? (
                    <Field label="Services you offer" hint="Default includes the platform catalogue.">
                      <div className="grid gap-2 sm:grid-cols-2">
                        {(catalog?.service_catalog ?? []).map((s) => (
                          <label key={s.name} className="flex cursor-pointer items-start gap-2 rounded-xl border border-brand-line bg-white px-3 py-2.5 text-sm">
                            <input
                              type="checkbox"
                              className="mt-0.5 h-4 w-4 accent-[#2563EB]"
                              checked={services.includes(s.name)}
                              onChange={(e) => setServices((prev) => (e.target.checked ? [...prev, s.name] : prev.filter((x) => x !== s.name)))}
                            />
                            <span>
                              <span className="font-semibold text-brand-deep">{s.name}</span>
                              <span className="ml-1 text-[11px] text-brand-muted">₹{s.base_price.toLocaleString('en-IN')} base</span>
                            </span>
                          </label>
                        ))}
                      </div>
                    </Field>
                  ) : (
                    <>
                      <Field label="Amenities">
                        <div className="flex flex-wrap gap-2">
                          {amenityOptions.map((a) => (
                            <label key={a} className={cx('flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold', amenities.includes(a) ? 'border-brand-primary bg-brand-primary-50 text-brand-primary-600' : 'border-brand-line bg-white text-brand-muted')}>
                              <input type="checkbox" className="hidden" checked={amenities.includes(a)} onChange={(e) => setAmenities((prev) => (e.target.checked ? [...prev, a] : prev.filter((x) => x !== a)))} />
                              {a}
                            </label>
                          ))}
                        </div>
                      </Field>

                      <div className="rounded-xl border border-brand-line bg-white p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-brand-deep">Chargers (optional)</p>
                            <p className="text-xs text-brand-muted">You can also add chargers later from your operator dashboard.</p>
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            icon={<Plus size={14} />}
                            onClick={() => setChargers((prev) => [...prev, emptyCharger()])}
                            disabled={chargers.length >= 10}
                          >
                            Add charger
                          </Button>
                        </div>
                        {chargers.map((c, i) => (
                          <div key={i} className="mt-3 grid gap-3 rounded-xl border border-brand-line bg-[#fafcfb] p-3 sm:grid-cols-2">
                            <Field label="Charger name" required>
                              <TextInput
                                value={c.name}
                                onChange={(e) => setChargers((prev) => prev.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                                placeholder="e.g. DC Fast 01"
                                required={chargers.length > 0}
                              />
                            </Field>
                            <Field label="Connector type" required>
                              <Select value={c.connector_type} onChange={(e) => setChargers((prev) => prev.map((x, j) => (j === i ? { ...x, connector_type: e.target.value } : x)))}>
                                {connectorTypes.map((t) => (
                                  <option key={t} value={t}>{t}</option>
                                ))}
                              </Select>
                            </Field>
                            <div className="grid grid-cols-2 gap-3">
                              <Field label="Power (kW)" required>
                                <TextInput type="number" min={0.5} step="0.1" value={c.power_kw} onChange={(e) => setChargers((prev) => prev.map((x, j) => (j === i ? { ...x, power_kw: e.target.value } : x)))} required />
                              </Field>
                              <Field label="Type" required>
                                <Select value={c.charger_type} onChange={(e) => setChargers((prev) => prev.map((x, j) => (j === i ? { ...x, charger_type: e.target.value as 'AC' | 'DC' } : x)))}>
                                  <option value="AC">AC</option>
                                  <option value="DC">DC</option>
                                </Select>
                              </Field>
                            </div>
                            <Field label="Price per kWh (₹)" required>
                              <TextInput type="number" min={0} step="0.1" value={c.price_per_kwh} onChange={(e) => setChargers((prev) => prev.map((x, j) => (j === i ? { ...x, price_per_kwh: e.target.value } : x)))} required />
                            </Field>
                            <div className="flex items-end justify-end sm:col-span-2">
                              <Button size="sm" variant="ghost" icon={<Trash2 size={13} />} onClick={() => setChargers((prev) => prev.filter((_, j) => j !== i))}>
                                Remove charger
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}

              <Alert tone="info" title="What happens after you register">
                Your business starts in <strong>pending verification</strong> so you can explore the workspace until a platform admin approves it.
              </Alert>
            </>
          )}

          <div className="flex flex-col-reverse items-center justify-between gap-3 border-t border-brand-line pt-5 sm:flex-row">
            <p className="text-[11px] leading-relaxed text-brand-muted">
              Demonstration platform — do not enter real payment card data.
            </p>
            <Button type="submit" loading={busy} size="lg" icon={<ArrowRight size={16} />} className="w-full sm:w-auto">
              {isBusiness ? 'Register business' : 'Create my account'}
            </Button>
          </div>
        </form>

        <div className="mt-4 flex items-center justify-center gap-2 text-xs text-brand-muted">
          <CheckCircle2 size={14} className="text-brand-primary" /> Demo accounts are seeded for every role on the sign-in page.
        </div>
        </div>
      </main>
    </div>
  );
}
