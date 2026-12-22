import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { BatteryCharging, Car, ChevronDown, ChevronRight, Pencil, Plus, ShieldCheck } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { del, get, patch, post } from '../../lib/api';
import { categoryLabel, num } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, Card, EmptyState, Field, Modal, PageHeader, PageLoader, Select, StatusBadge, TextArea, TextInput } from '../../components/ui';
import { InlineConfirm } from '../../components/common';
import type { Vehicle } from '../../types';

const CATEGORIES = [
  { value: 'two_wheeler', label: 'Electric two-wheeler' },
  { value: 'three_wheeler', label: 'Electric three-wheeler' },
  { value: 'car', label: 'Electric car' },
  { value: 'bus', label: 'Electric bus' },
  { value: 'commercial', label: 'Commercial EV' },
  { value: 'fleet', label: 'Fleet vehicle' },
];

const EV_PRESETS = [
  { label: 'Tata Nexon EV (40.5 kWh LFP)', category: 'car', brand: 'Tata Motors', model: 'Nexon EV', charger: 'CCS2 / Type 2 AC', capacity: '40.5', voltage: '320', chemistry: 'LFP' },
  { label: 'Tata Punch EV (35 kWh LFP)', category: 'car', brand: 'Tata Motors', model: 'Punch EV', charger: 'CCS2 / Type 2 AC', capacity: '35', voltage: '320', chemistry: 'LFP' },
  { label: 'MG ZS EV (50.3 kWh NMC)', category: 'car', brand: 'MG Motor', model: 'ZS EV', charger: 'CCS2 / Type 2 AC', capacity: '50.3', voltage: '350', chemistry: 'NMC' },
  { label: 'Mahindra XUV400 (39.4 kWh)', category: 'car', brand: 'Mahindra', model: 'XUV400 EV', charger: 'CCS2 / Type 2 AC', capacity: '39.4', voltage: '350', chemistry: 'NMC' },
  { label: 'BYD Atto 3 (60.5 kWh Blade LFP)', category: 'car', brand: 'BYD', model: 'Atto 3', charger: 'CCS2 / Type 2 AC', capacity: '60.5', voltage: '400', chemistry: 'LFP' },
  { label: 'Ola S1 Pro (4.0 kWh)', category: 'two_wheeler', brand: 'Ola Electric', model: 'S1 Pro', charger: '15A / Hypercharger', capacity: '4.0', voltage: '50.4', chemistry: 'NMC' },
  { label: 'Ather 450X (3.7 kWh)', category: 'two_wheeler', brand: 'Ather Energy', model: '450X', charger: 'Ather Grid / 15A', capacity: '3.7', voltage: '51.1', chemistry: 'NMC' },
];

const EMPTY_FORM = {
  category: 'car',
  brand: '',
  model: '',
  registration_number: '',
  year: '',
  charger_compatibility: '',
  notes: '',
  battery_serial: '',
  battery_manufacturer: '',
  battery_chemistry: '',
  battery_capacity_kwh: '',
  battery_nominal_voltage: '',
  bms_type: '',
  battery_manufactured_date: '',
  warranty_provider: '',
  warranty_start: '',
  warranty_end: '',
  warranty_terms: '',
};

type FormState = typeof EMPTY_FORM;

export default function Vehicles() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(() => get<{ vehicles: Vehicle[] }>('/vehicles'), []);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Vehicle | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const vehicles = data?.vehicles ?? [];
  const set = (key: keyof FormState, value: string) => setForm((f) => ({ ...f, [key]: value }));

  const applyPreset = (label: string) => {
    const p = EV_PRESETS.find((x) => x.label === label);
    if (!p) return;
    setForm((f) => ({
      ...f,
      category: p.category,
      brand: p.brand,
      model: p.model,
      charger_compatibility: p.charger,
      battery_capacity_kwh: p.capacity,
      battery_nominal_voltage: p.voltage,
      battery_chemistry: p.chemistry,
    }));
  };

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setShowAdvanced(false);
    setOpen(true);
  };

  const openEdit = (v: Vehicle) => {
    setEditing(v);
    setShowAdvanced(Boolean(v.battery?.serial_number || v.battery?.manufacturer || v.warranty || v.notes));
    setForm({
      category: v.category,
      brand: v.brand,
      model: v.model,
      registration_number: v.registration_number,
      year: v.year != null ? String(v.year) : '',
      charger_compatibility: v.charger_compatibility ?? '',
      notes: v.notes ?? '',
      battery_serial: v.battery?.serial_number ?? '',
      battery_manufacturer: v.battery?.manufacturer ?? '',
      battery_chemistry: v.battery?.chemistry ?? '',
      battery_capacity_kwh: v.battery?.capacity_kwh != null ? String(v.battery.capacity_kwh) : '',
      battery_nominal_voltage: v.battery?.nominal_voltage != null ? String(v.battery.nominal_voltage) : '',
      bms_type: v.battery?.bms_type ?? '',
      battery_manufactured_date: v.battery?.manufactured_date ?? '',
      warranty_provider: v.warranty?.provider ?? '',
      warranty_start: v.warranty?.start_date ?? '',
      warranty_end: v.warranty?.end_date ?? '',
      warranty_terms: v.warranty?.terms ?? '',
    });
    setOpen(true);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        category: form.category,
        brand: form.brand.trim(),
        model: form.model.trim(),
        registration_number: form.registration_number.trim(),
      };
      const optionalText = ['charger_compatibility', 'notes', 'battery_serial', 'battery_manufacturer', 'battery_chemistry', 'bms_type', 'warranty_provider', 'warranty_terms'] as const;
      for (const key of optionalText) if (form[key].trim()) payload[key] = form[key].trim();
      if (form.year) payload.year = Number(form.year);
      if (form.battery_capacity_kwh) payload.battery_capacity_kwh = Number(form.battery_capacity_kwh);
      if (form.battery_nominal_voltage) payload.battery_nominal_voltage = Number(form.battery_nominal_voltage);
      for (const key of ['battery_manufactured_date', 'warranty_start', 'warranty_end'] as const) if (form[key]) payload[key] = form[key];

      if (editing) {
        // In edit mode, send explicit nulls so cleared fields are actually cleared.
        for (const key of optionalText) payload[key] = form[key].trim() || null;
        payload.year = form.year ? Number(form.year) : null;
        payload.battery_capacity_kwh = form.battery_capacity_kwh ? Number(form.battery_capacity_kwh) : null;
        payload.battery_nominal_voltage = form.battery_nominal_voltage ? Number(form.battery_nominal_voltage) : null;
        payload.battery_manufactured_date = form.battery_manufactured_date || null;
        payload.warranty_start = form.warranty_start || null;
        payload.warranty_end = form.warranty_end || null;
        await patch(`/vehicles/${editing.id}`, payload);
        toast.success('Vehicle updated.');
      } else {
        await post('/vehicles', payload);
        toast.success('Vehicle added.');
      }
      setOpen(false);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not save this vehicle.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    setDeleting(id);
    try {
      await del(`/vehicles/${id}`);
      toast.success('Vehicle removed.');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not remove this vehicle.');
    } finally {
      setDeleting(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="My EVs & batteries"
        subtitle="Every vehicle keeps its own battery record. Unknown technical fields stay blank until you have them."
        actions={<Button icon={<Plus size={15} />} onClick={openAdd}>Add vehicle</Button>}
      />

      {loading ? (
        <PageLoader label="Loading your vehicles…" />
      ) : error ? (
        <EmptyState title="Could not load vehicles" text={error} action={<Button variant="outline" onClick={() => reload()}>Try again</Button>} />
      ) : vehicles.length === 0 ? (
        <EmptyState
          icon={<Car size={22} />}
          title="No EVs yet"
          text="Add your first electric vehicle to start tracking battery health, booking service and using the charging map."
          action={<Button icon={<Plus size={15} />} onClick={openAdd}>Add your first EV</Button>}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {vehicles.map((v) => (
            <Card key={v.id} depth3d className="flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-3">
                  <span className="rounded-xl bg-brand-primary-50 p-2.5 text-brand-primary"><Car size={19} /></span>
                  <div>
                    <h3 className="text-[15px] font-bold text-brand-deep">{v.brand} {v.model}</h3>
                    <p className="text-xs text-brand-muted">{v.registration_number} · {categoryLabel(v.category)}{v.year ? ` · ${v.year}` : ''}</p>
                  </div>
                </div>
                {v.latest_prediction ? <StatusBadge status={v.latest_prediction.risk_level} /> : <Badge tone="gray">No reading</Badge>}
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {v.battery?.chemistry && <Badge tone="green">{v.battery.chemistry}</Badge>}
                {v.battery?.capacity_kwh != null && <Badge tone="gray">{num(v.battery.capacity_kwh)} kWh</Badge>}
                {v.battery?.nominal_voltage != null && <Badge tone="gray">{num(v.battery.nominal_voltage)} V</Badge>}
                {v.warranty && <Badge tone="blue"><ShieldCheck size={11} /> Warranty</Badge>}
                {v.active_request && <Badge tone="amber">Active booking</Badge>}
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-brand-line bg-[#fafcfb] p-3 text-xs">
                <div>
                  <p className="text-[10px] font-semibold tracking-wide text-brand-muted uppercase">SOH estimate</p>
                  <p className="text-base font-extrabold text-brand-deep">{v.latest_prediction ? `${num(v.latest_prediction.soh_estimate, 1)}%` : '—'}</p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold tracking-wide text-brand-muted uppercase">Latest source</p>
                  <p className="mt-0.5 text-[11px] font-semibold text-brand-deep">{v.latest_reading ? v.latest_reading.source.replace('_', ' ').toLowerCase() : 'No readings'}</p>
                </div>
              </div>

              <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                <Link to={`/customer/vehicles/${v.id}`} className="btn btn-primary btn-sm no-underline">
                  <BatteryCharging size={14} /> Battery health <ChevronRight size={13} />
                </Link>
                <div className="flex items-center gap-1">
                  <button className="btn btn-ghost btn-sm" onClick={() => openEdit(v)} aria-label="Edit vehicle"><Pencil size={14} /></button>
                  <InlineConfirm label="Remove" danger busy={deleting === v.id} onConfirm={() => void remove(v.id)} />
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? `Edit ${editing.brand} ${editing.model}` : 'Add an electric vehicle'}
        subtitle="Just pick a model or enter basic details. Battery & warranty fields are optional."
        wide
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button form="vehicle-form" type="submit" loading={busy}>{editing ? 'Save changes' : 'Add vehicle'}</Button>
          </>
        }
      >
        <form id="vehicle-form" className="grid gap-4" onSubmit={submit}>
          {!editing && (
            <Field label="Quick fill popular EV (optional)" hint="Automatically fills brand, model, and battery spec">
              <Select value="" onChange={(e) => applyPreset(e.target.value)}>
                <option value="">Choose an EV model to auto-fill…</option>
                {EV_PRESETS.map((p) => (
                  <option key={p.label} value={p.label}>{p.label}</option>
                ))}
              </Select>
            </Field>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Vehicle category" required>
              <Select value={form.category} onChange={(e) => set('category', e.target.value)}>
                {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </Select>
            </Field>
            <Field label="Registration number" required>
              <TextInput value={form.registration_number} onChange={(e) => set('registration_number', e.target.value)} required placeholder="TS 09 EV 4521" />
            </Field>
            <Field label="Brand" required>
              <TextInput value={form.brand} onChange={(e) => set('brand', e.target.value)} required placeholder="e.g. Tata Motors" />
            </Field>
            <Field label="Model" required>
              <TextInput value={form.model} onChange={(e) => set('model', e.target.value)} required placeholder="e.g. Nexon EV" />
            </Field>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-primary-600 hover:text-brand-deep"
            >
              <ChevronDown size={15} className={showAdvanced ? 'rotate-180 transition-transform' : 'transition-transform'} />
              {showAdvanced ? 'Hide optional specs, battery & warranty' : 'Optional specs, battery & warranty details'}
            </button>
          </div>

          {showAdvanced && (
            <div className="grid gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Manufacturing year">
                  <TextInput type="number" min={1990} max={2100} value={form.year} onChange={(e) => set('year', e.target.value)} placeholder="e.g. 2024" />
                </Field>
                <Field label="Charger compatibility" hint="What your vehicle can charge from">
                  <TextInput value={form.charger_compatibility} onChange={(e) => set('charger_compatibility', e.target.value)} placeholder="e.g. CCS2 / Type 2 AC" />
                </Field>
              </div>

              <div className="rounded-xl border border-brand-line bg-[#fafcfb] p-4">
                <p className="flex items-center gap-1.5 text-sm font-bold text-brand-deep"><BatteryCharging size={15} /> Battery details <span className="text-[10px] font-medium text-brand-muted">(optional)</span></p>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <Field label="Serial number"><TextInput value={form.battery_serial} onChange={(e) => set('battery_serial', e.target.value)} /></Field>
                  <Field label="Battery manufacturer"><TextInput value={form.battery_manufacturer} onChange={(e) => set('battery_manufacturer', e.target.value)} placeholder="e.g. Tata AutoComp" /></Field>
                  <Field label="Chemistry">
                    <Select value={form.battery_chemistry} onChange={(e) => set('battery_chemistry', e.target.value)}>
                      <option value="">Unknown / not sure</option>
                      {['LFP', 'NMC', 'NCA', 'LTO', 'Lead-acid', 'Other / Unknown'].map((c) => <option key={c} value={c}>{c}</option>)}
                    </Select>
                  </Field>
                  <Field label="BMS type">
                    <Select value={form.bms_type} onChange={(e) => set('bms_type', e.target.value)}>
                      <option value="">Unknown / not sure</option>
                      {['Smart BMS', 'CAN Bus BMS', 'Basic BMS', 'External BMS', 'Unknown'].map((c) => <option key={c} value={c}>{c}</option>)}
                    </Select>
                  </Field>
                  <Field label="Capacity (kWh)"><TextInput type="number" min={0.1} step="0.1" value={form.battery_capacity_kwh} onChange={(e) => set('battery_capacity_kwh', e.target.value)} placeholder="e.g. 40.5" /></Field>
                  <Field label="Nominal voltage (V)"><TextInput type="number" min={0.1} step="0.1" value={form.battery_nominal_voltage} onChange={(e) => set('battery_nominal_voltage', e.target.value)} placeholder="e.g. 318" /></Field>
                  <Field label="Manufactured date"><TextInput type="date" value={form.battery_manufactured_date} onChange={(e) => set('battery_manufactured_date', e.target.value)} /></Field>
                </div>
              </div>

              <div className="rounded-xl border border-brand-line bg-[#fafcfb] p-4">
                <p className="flex items-center gap-1.5 text-sm font-bold text-brand-deep"><ShieldCheck size={15} /> Warranty <span className="text-[10px] font-medium text-brand-muted">(optional)</span></p>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <Field label="Provider"><TextInput value={form.warranty_provider} onChange={(e) => set('warranty_provider', e.target.value)} placeholder="e.g. Tata Motors" /></Field>
                  <Field label="Start date"><TextInput type="date" value={form.warranty_start} onChange={(e) => set('warranty_start', e.target.value)} /></Field>
                  <Field label="End date"><TextInput type="date" value={form.warranty_end} onChange={(e) => set('warranty_end', e.target.value)} /></Field>
                  <Field label="Terms summary"><TextInput value={form.warranty_terms} onChange={(e) => set('warranty_terms', e.target.value)} placeholder="e.g. 8 years / 160,000 km" /></Field>
                </div>
              </div>

              <Field label="Notes"><TextArea rows={2} value={form.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Anything your service center should know" /></Field>
            </div>
          )}
          <p className="text-[11px] text-brand-muted">Registration numbers are stored in uppercase and must be unique per owner.</p>
        </form>
      </Modal>
    </div>
  );
}
