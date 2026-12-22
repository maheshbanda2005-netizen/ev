import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarCheck, Car, CheckCircle2, ChevronDown } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, post } from '../../lib/api';
import { categoryLabel, inr, todayInput } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Alert, Button, Card, CardTitle, EmptyState, Field, PageHeader, PageLoader, Select, TextArea, TextInput } from '../../components/ui';
import type { Catalog, Vehicle } from '../../types';

interface CenterOption {
  id: string;
  name: string;
  city: string | null;
  state: string | null;
  services: string[];
  rating: number | null;
}

export default function BookService() {
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const preselect = params.get('center');

  const { data, loading, error } = useApi(async () => {
    const [centers, vehicles, catalog, addrs] = await Promise.all([
      get<{ centers: CenterOption[] }>('/service-centers'),
      get<{ vehicles: Vehicle[] }>('/vehicles'),
      get<Catalog>('/catalog'),
      get<{ addresses: Array<{ id: string; label: string; address: string; city?: string; state?: string; pincode?: string }> }>('/customer/saved-addresses').catch(() => ({ addresses: [] })),
    ]);
    return { centers: centers.centers, vehicles: vehicles.vehicles, catalog, addresses: addrs.addresses };
  }, []);

  const [form, setForm] = useState({ center_id: preselect ?? '', vehicle_id: '', service_type: '', description: '', preferred_date: todayInput(1), time_slot: '', service_mode: 'center', pickup_address: '', emergency_contact: '', branch_id: '', preferred_technician_id: '' });
  const [centerExtras, setCenterExtras] = useState<{ branches: any[]; technicians: any[] }>({ branches: [], technicians: [] });
  const [saveAddress, setSaveAddress] = useState(false);
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setForm((f) => ({
      ...f,
      center_id: f.center_id || (data.centers[0]?.id ?? ''),
      vehicle_id: f.vehicle_id || (data.vehicles[0]?.id ?? ''),
      service_type: f.service_type || (data.catalog.service_catalog[0]?.name ?? ''),
      time_slot: f.time_slot || (data.catalog.time_slots[0] ?? ''),
    }));
  }, [data]);

  const center = data?.centers.find((c) => c.id === form.center_id) ?? null;
  const vehicle = data?.vehicles.find((v) => v.id === form.vehicle_id) ?? null;
  const service = data?.catalog.service_catalog.find((s) => s.name === form.service_type) ?? null;
  const availableServices = useMemo(() => {
    const all = data?.catalog.service_catalog ?? [];
    if (!center || !center.services.length) return all;
    return all.filter((s) => center.services.includes(s.name));
  }, [data, center]);

  useEffect(() => {
    if (!form.center_id) {
      setCenterExtras({ branches: [], technicians: [] });
      return;
    }
    get<{ branches?: any[]; technicians?: any[] }>(`/service-centers/${form.center_id}`)
      .then((d) => setCenterExtras({ branches: d.branches ?? [], technicians: d.technicians ?? [] }))
      .catch(() => setCenterExtras({ branches: [], technicians: [] }));
    setForm((f) => ({ ...f, branch_id: '', preferred_technician_id: '' }));
  }, [form.center_id]);

  // Keep the selected service valid when the chosen center does not offer it.
  useEffect(() => {
    if (!availableServices.length) return;
    if (!availableServices.some((s) => s.name === form.service_type)) {
      setForm((f) => ({ ...f, service_type: availableServices[0].name }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availableServices]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setBusy(true);
    try {
      if (saveAddress && form.pickup_address.trim() && ['pickup_drop', 'roadside', 'home'].includes(form.service_mode)) {
        await post('/customer/saved-addresses', { label: 'Saved address', address: form.pickup_address.trim() }).catch(() => undefined);
      }
      const res = await post<any>('/service-requests', {
        ...form,
        branch_id: form.branch_id || undefined,
        preferred_technician_id: form.preferred_technician_id || undefined,
      });
      toast.success('Service request submitted.');
      navigate(`/customer/bookings/${res.request.id}`);
    } catch (err: any) {
      setFormError(err?.message ?? 'Could not submit your booking.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <PageLoader label="Preparing the booking form…" />;
  if (error || !data) return <EmptyState title="Could not load booking options" text={error ?? 'Try again later.'} />;

  if (data.vehicles.length === 0) {
    return (
      <div>
        <PageHeader title="Book a service" />
        <EmptyState
          icon={<Car size={22} />}
          title="Add a vehicle first"
          text="Service bookings are made for one of your registered EVs."
          action={<Link to="/customer/vehicles" className="btn btn-primary no-underline">Add my first EV</Link>}
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Book a service" subtitle="Choose a verified center, your EV, the service you need and a convenient slot." />

      <form className="grid gap-5 lg:grid-cols-[1.15fr_0.85fr]" onSubmit={submit}>
        <Card>
          <CardTitle title="Service request details" subtitle="The center confirms your appointment before you visit." icon={<CalendarCheck size={18} />} />
          <div className="grid gap-4">
            {formError && <Alert tone="danger" title="Booking failed">{formError}</Alert>}
            <Field label="Service center" required hint={center ? `${center.city ?? ''}${center.state ? `, ${center.state}` : ''}${center.rating ? ` · ${center.rating} / 5 rating` : ''}` : undefined}>
              <Select value={form.center_id} onChange={(e) => setForm({ ...form, center_id: e.target.value })} required>
                <option value="">Select a service center</option>
                {data.centers.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} · {c.city ?? 'India'}</option>
                ))}
              </Select>
            </Field>
            <Field label="How would you like the service?" required>
              <Select
                value={form.service_mode}
                onChange={(e) => setForm({ ...form, service_mode: e.target.value, preferred_date: e.target.value === 'roadside' ? todayInput(0) : form.preferred_date })}
              >
                <option value="center">At the service center</option>
                <option value="home">Home service</option>
                <option value="pickup_drop">Pickup &amp; drop</option>
                <option value="roadside">Emergency roadside assistance</option>
                <option value="walk_in">Walk-in registration</option>
              </Select>
            </Field>
            {(form.service_mode === 'pickup_drop' || form.service_mode === 'roadside' || form.service_mode === 'home') && (
              <div className="grid gap-2">
                {(data.addresses ?? []).length > 0 && (
                  <Field label="Reuse saved address">
                    <Select
                      value=""
                      onChange={(e) => {
                        const chosen = data.addresses.find((a) => a.id === e.target.value);
                        if (chosen) {
                          setForm({ ...form, pickup_address: [chosen.address, chosen.city, chosen.state, chosen.pincode].filter(Boolean).join(', ') });
                        }
                      }}
                    >
                      <option value="">Choose a saved address…</option>
                      {data.addresses.map((a) => (
                        <option key={a.id} value={a.id}>{a.label}: {a.address}</option>
                      ))}
                    </Select>
                  </Field>
                )}
                <Field label={form.service_mode === 'roadside' ? 'Breakdown location' : 'Pickup / service address'} required>
                  <TextArea rows={2} maxLength={300} required value={form.pickup_address} onChange={(e) => setForm({ ...form, pickup_address: e.target.value })} placeholder="Street, area, landmark, city, PIN code" />
                </Field>
                <label className="flex items-center gap-2 text-xs text-brand-muted">
                  <input type="checkbox" className="h-4 w-4 accent-[#16a36a]" checked={saveAddress} onChange={(e) => setSaveAddress(e.target.checked)} />
                  Save this address for future bookings
                </label>
              </div>
            )}
            {(centerExtras.branches.length > 0 || centerExtras.technicians.length > 0) && (
              <div>
                <button
                  type="button"
                  onClick={() => setShowMoreOptions((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-primary-600 hover:text-brand-deep"
                >
                  <ChevronDown size={14} className={showMoreOptions ? 'rotate-180' : ''} />
                  More options (branch / technician)
                </button>
                {showMoreOptions && (
                  <div className="mt-3 grid gap-4 sm:grid-cols-2">
                    {centerExtras.branches.length > 0 && (
                      <Field label="Preferred branch (optional)">
                        <Select value={form.branch_id} onChange={(e) => setForm({ ...form, branch_id: e.target.value })}>
                          <option value="">Main / any branch</option>
                          {centerExtras.branches.map((b: any) => (
                            <option key={b.id} value={b.id}>{b.name}{b.city ? ` · ${b.city}` : ''}</option>
                          ))}
                        </Select>
                      </Field>
                    )}
                    {centerExtras.technicians.length > 0 && (
                      <Field label="Preferred technician (optional)">
                        <Select value={form.preferred_technician_id} onChange={(e) => setForm({ ...form, preferred_technician_id: e.target.value })}>
                          <option value="">Any qualified technician</option>
                          {centerExtras.technicians.map((t: any) => (
                            <option key={t.id} value={t.id}>{t.name}{t.specialization ? ` · ${t.specialization}` : ''}</option>
                          ))}
                        </Select>
                      </Field>
                    )}
                  </div>
                )}
              </div>
            )}
            {form.service_mode === 'roadside' && (
              <Field label="Emergency contact number" required hint="Someone we can call while the mobile technician is on the way">
                <TextInput type="tel" required minLength={7} maxLength={30} value={form.emergency_contact} onChange={(e) => setForm({ ...form, emergency_contact: e.target.value })} placeholder="+91 98765 43210" />
              </Field>
            )}
            <Field label="Your EV" required>
              <Select value={form.vehicle_id} onChange={(e) => setForm({ ...form, vehicle_id: e.target.value })} required>
                {data.vehicles.map((v) => (
                  <option key={v.id} value={v.id}>{v.brand} {v.model} · {v.registration_number} ({categoryLabel(v.category)})</option>
                ))}
              </Select>
            </Field>
            <Field label="Service type" required hint={service ? `${service.description} · base price ${inr(service.base_price)} · approx. ${service.duration}` : undefined}>
              <Select value={form.service_type} onChange={(e) => setForm({ ...form, service_type: e.target.value })} required>
                <option value="">Select a service</option>
                {availableServices.map((s) => (
                  <option key={s.name} value={s.name}>{s.name} · from {inr(s.base_price)}</option>
                ))}
              </Select>
            </Field>
            {center && availableServices.length === 0 && <Alert tone="warning" title="This center has no listed services">Pick another center or check back later.</Alert>}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Preferred date" required>
                <input className="input" type="date" min={todayInput()} value={form.preferred_date} onChange={(e) => setForm({ ...form, preferred_date: e.target.value })} required />
              </Field>
              <Field label="Time slot" required>
                <Select value={form.time_slot} onChange={(e) => setForm({ ...form, time_slot: e.target.value })} required>
                  {data.catalog.time_slots.map((t) => <option key={t} value={t}>{t}</option>)}
                </Select>
              </Field>
            </div>
            <Field label="Describe the issue" hint="Optional: symptoms, warning lights, or charging behaviour.">
              <TextArea rows={3} maxLength={1500} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="e.g. Range dropped sharply after a fast charge." />
            </Field>
          </div>
        </Card>

        <div className="grid content-start gap-4 lg:sticky lg:top-22">
          <Card className="bg-brand-deep text-white">
            <h3 className="font-display text-base font-bold text-white">Booking summary</h3>
            <dl className="mt-3 grid gap-2.5 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-emerald-100/75">Center</dt><dd className="max-w-[60%] text-right font-semibold text-white">{center?.name ?? 'Not selected'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-emerald-100/75">Vehicle</dt><dd className="max-w-[60%] text-right font-semibold text-white">{vehicle ? `${vehicle.brand} ${vehicle.model}` : 'Not selected'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-emerald-100/75">Service</dt><dd className="max-w-[60%] text-right font-semibold text-white">{service?.name ?? 'Not selected'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-emerald-100/75">Mode</dt><dd className="max-w-[60%] text-right font-semibold text-white">{form.service_mode.replace('_', ' ')}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-emerald-100/75">Date</dt><dd className="font-mono text-right font-semibold text-white">{form.preferred_date || '—'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-emerald-100/75">Slot</dt><dd className="font-mono text-right font-semibold text-white">{form.time_slot || '—'}</dd></div>
            </dl>
            <div className="mt-3 border-t border-white/15 pt-3">
              <div className="flex items-end justify-between">
                <span className="text-xs text-emerald-100/75">Indicative base price</span>
                <span className="font-mono text-xl font-bold text-white">{service ? inr(service.base_price) : '—'}</span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-emerald-100/65">Final cost is confirmed after inspection and your approval (illustrative 18% tax may apply).</p>
            </div>
            <Button type="submit" size="lg" className="mt-4 w-full" loading={busy} icon={<CheckCircle2 size={18} />}>
              Submit service request
            </Button>
            <p className="mt-2.5 text-center text-[11px] text-emerald-100/75">
              Center confirms slot · One active booking per vehicle
            </p>
          </Card>

          <Link to="/customer/bookings" className="btn btn-outline btn-sm w-full no-underline">View my bookings</Link>
        </div>
      </form>
    </div>
  );
}
