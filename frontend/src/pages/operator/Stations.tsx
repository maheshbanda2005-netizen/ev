import { useEffect, useState, type FormEvent } from 'react';
import { Building2, MapPin, Pencil, PlugZap, Plus, Trash2, Zap } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { del, get, patch, post } from '../../lib/api';
import { inr, num } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Alert, Badge, Button, Card, EmptyState, Field, Modal, PageHeader, PageLoader, Select, StatusBadge, TextArea, TextInput, cx } from '../../components/ui';
import { InlineConfirm } from '../../components/common';
import type { Catalog, Charger, Station } from '../../types';

const EMPTY_STATION = { name: '', address: '', city: '', state: '', pincode: '', lat: '', lng: '', operating_hours: '24 hours', amenities: ['Parking'] as string[], description: '' };

export default function OperatorStations() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(() => get<{ stations: Station[]; pending_approval: boolean; organization: any }>('/operator/stations'), []);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [busy, setBusy] = useState(false);

  const [stationOpen, setStationOpen] = useState(false);
  const [editingStation, setEditingStation] = useState<Station | null>(null);
  const [stationForm, setStationForm] = useState(EMPTY_STATION);

  const [chargerOpen, setChargerOpen] = useState(false);
  const [chargerStationId, setChargerStationId] = useState<string | null>(null);
  const [chargerForm, setChargerForm] = useState({ name: '', model: '', power_kw: '7.4', charger_type: 'AC', protocol: 'OCPP 1.6J', price_per_kwh: '8', connectors: [{ connector_type: 'Type 2', power_kw: '' }] });

  const [editCharger, setEditCharger] = useState<Charger | null>(null);
  const [chargerEditForm, setChargerEditForm] = useState({ price_per_kwh: '', status: 'AVAILABLE' });

  useEffect(() => {
    get<Catalog>('/catalog').then(setCatalog).catch(() => undefined);
  }, []);

  const stations = data?.stations ?? [];
  const pending = Boolean(data?.pending_approval);
  const connectorTypes = catalog?.connector_types ?? ['CCS2', 'CCS1', 'CHAdeMO', 'Type 2', 'GB/T', '15A Socket'];
  const amenityOptions = catalog?.amenities ?? ['Parking', 'Restroom', 'Café', 'Wi-Fi', 'Waiting Lounge'];

  const openAddStation = () => {
    setEditingStation(null);
    setStationForm(EMPTY_STATION);
    setStationOpen(true);
  };
  const openEditStation = (s: Station) => {
    setEditingStation(s);
    setStationForm({
      name: s.name,
      address: s.address ?? '',
      city: s.city ?? '',
      state: s.state ?? '',
      pincode: s.pincode ?? '',
      lat: s.lat != null ? String(s.lat) : '',
      lng: s.lng != null ? String(s.lng) : '',
      operating_hours: s.operating_hours ?? '24 hours',
      amenities: Array.isArray(s.amenities) ? s.amenities : [],
      description: s.description ?? '',
    });
    setStationOpen(true);
  };

  const saveStation = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        name: stationForm.name.trim(),
        address: stationForm.address.trim(),
        city: stationForm.city.trim(),
        state: stationForm.state.trim(),
        pincode: stationForm.pincode.trim(),
        operating_hours: stationForm.operating_hours.trim() || null,
        amenities: stationForm.amenities,
        description: stationForm.description.trim() || null,
        lat: stationForm.lat ? Number(stationForm.lat) : null,
        lng: stationForm.lng ? Number(stationForm.lng) : null,
      };
      if (editingStation) {
        await patch(`/operator/stations/${editingStation.id}`, payload);
        toast.success('Station updated.');
      } else {
        await post('/operator/stations', payload);
        toast.success('Station submitted for admin approval.');
      }
      setStationOpen(false);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not save the station.');
    } finally {
      setBusy(false);
    }
  };

  const openAddCharger = (stationId: string) => {
    setChargerStationId(stationId);
    setChargerForm({ name: '', model: '', power_kw: '7.4', charger_type: 'AC', protocol: 'OCPP 1.6J', price_per_kwh: '8', connectors: [{ connector_type: 'Type 2', power_kw: '' }] });
    setChargerOpen(true);
  };

  const saveCharger = async (e: FormEvent) => {
    e.preventDefault();
    if (!chargerStationId) return;
    setBusy(true);
    try {
      await post(`/operator/stations/${chargerStationId}/chargers`, {
        name: chargerForm.name.trim(),
        model: chargerForm.model.trim() || null,
        power_kw: Number(chargerForm.power_kw),
        charger_type: chargerForm.charger_type,
        protocol: chargerForm.protocol.trim() || null,
        price_per_kwh: Number(chargerForm.price_per_kwh),
        connectors: chargerForm.connectors.map((c) => ({ connector_type: c.connector_type, power_kw: c.power_kw ? Number(c.power_kw) : undefined })),
      });
      toast.success('Charger added.');
      setChargerOpen(false);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not add the charger.');
    } finally {
      setBusy(false);
    }
  };

  const saveChargerEdit = async () => {
    if (!editCharger) return;
    setBusy(true);
    try {
      await patch(`/operator/chargers/${editCharger.id}`, { price_per_kwh: Number(chargerEditForm.price_per_kwh), status: chargerEditForm.status });
      toast.success('Charger updated.');
      setEditCharger(null);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not update the charger.');
    } finally {
      setBusy(false);
    }
  };

  const setConnectorStatus = async (connectorId: string, status: string) => {
    try {
      await patch(`/operator/connectors/${connectorId}`, { status });
      toast.success('Connector status updated.');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not update the connector.');
    }
  };

  const removeCharger = async (charger: Charger) => {
    try {
      await del(`/operator/chargers/${charger.id}`);
      toast.success('Charger removed.');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not delete the charger.');
    }
  };

  return (
    <div>
      <PageHeader
        title="Stations, chargers & connectors"
        subtitle="Manage your charging network. New stations require platform approval before appearing publicly."
        actions={<Button icon={<Plus size={15} />} onClick={openAddStation} disabled={pending}>Add station</Button>}
      />

      {pending && (
        <Alert tone="warning" title="Business verification pending" className="mb-5">
          You can review your details, but adding stations or chargers stays locked until a platform admin approves your business.
        </Alert>
      )}

      {loading ? (
        <PageLoader label="Loading your stations…" />
      ) : error ? (
        <EmptyState title="Could not load stations" text={error} />
      ) : stations.length === 0 ? (
        <EmptyState icon={<Building2 size={22} />} title="No charging stations yet" text="Add your first station, then attach chargers and connectors." action={<Button onClick={openAddStation} disabled={pending} icon={<Plus size={14} />}>Add station</Button>} />
      ) : (
        <div className="grid gap-5">
          {stations.map((s) => (
            <Card key={s.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="rounded-xl bg-brand-primary-50 p-2.5 text-brand-primary"><Building2 size={19} /></span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-brand-deep">{s.name}</h3>
                      <StatusBadge status={s.status} />
                    </div>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-brand-muted"><MapPin size={12} /> {[s.address, s.city, s.state, s.pincode].filter(Boolean).join(', ') || 'No address'}</p>
                    <p className="text-[11px] text-brand-muted">{s.operating_hours ?? '24 hours'} · {s.chargers.length} charger(s) · {(s.amenities ?? []).join(' · ')}</p>
                    {s.review_note && <p className="mt-1 rounded-lg bg-amber-50 px-2 py-1 text-[11px] text-amber-800">Admin note: {s.review_note}</p>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="outline" icon={<Pencil size={13} />} onClick={() => openEditStation(s)} disabled={pending}>Edit station</Button>
                  <Button size="sm" icon={<Plus size={13} />} onClick={() => openAddCharger(s.id)} disabled={pending || s.status === 'REJECTED'}>Add charger</Button>
                </div>
              </div>

              <div className="mt-4 grid gap-3">
                {s.chargers.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#cfddd7] bg-[#fafcfb] px-4 py-6 text-center text-sm text-brand-muted">No chargers on this station yet.</p>
                ) : (
                  s.chargers.map((ch) => (
                    <div key={ch.id} className="rounded-xl border border-brand-line bg-[#fafcfb] p-3.5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-start gap-2">
                          <span className="rounded-lg bg-white p-1.5 text-brand-primary shadow-sm"><Zap size={15} /></span>
                          <div>
                            <p className="text-sm font-bold text-brand-deep">{ch.name} {ch.model ? <span className="text-[10px] font-medium text-brand-muted">({ch.model})</span> : null}</p>
                            <p className="text-[11px] text-brand-muted">{ch.charger_type} · {num(ch.power_kw)} kW · {ch.protocol} · {inr(ch.price_per_kwh, 2)}/kWh</p>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge status={ch.status} />
                          <button
                            className="btn btn-ghost btn-sm"
                            disabled={pending}
                            onClick={() => { setEditCharger(ch); setChargerEditForm({ price_per_kwh: String(ch.price_per_kwh), status: ['AVAILABLE', 'MAINTENANCE', 'OFFLINE'].includes(ch.status) ? ch.status : 'AVAILABLE' }); }}
                          >
                            <Pencil size={12} /> Price / status
                          </button>
                          {!pending && <InlineConfirm label="" danger ariaLabel={`Remove charger ${ch.name}`} onConfirm={() => void removeCharger(ch)} />}
                        </div>
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {ch.connectors.map((c) => (
                          <div key={c.id} className="flex items-center gap-2 rounded-lg border border-brand-line bg-white px-2.5 py-1.5 text-xs">
                            <PlugZap size={12} className="text-brand-primary" />
                            <span className="font-bold text-brand-deep">{c.connector_type}</span>
                            <span className="text-[10px] text-brand-muted">{num(c.power_kw)} kW</span>
                            {c.status === 'IN_USE' ? (
                              <Badge tone="blue">In use</Badge>
                            ) : (
                              <select
                                className="rounded-md border border-brand-line bg-white px-1.5 py-0.5 text-[10px] font-semibold"
                                value={c.status}
                                disabled={pending}
                                onChange={(e) => void setConnectorStatus(c.id, e.target.value)}
                              >
                                <option value="AVAILABLE">Available</option>
                                <option value="MAINTENANCE">Maintenance</option>
                                <option value="OFFLINE">Offline</option>
                              </select>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <p className="mt-4 text-[11px] leading-relaxed text-brand-muted">
        Connector availability is enforced: an in-use connector cannot be started again, and a charger with an active session cannot be set to maintenance. Deleting a charger with session history is blocked by the server.
      </p>

      {/* ------------------------------------------------------------ station modal */}
      <Modal
        open={stationOpen}
        onClose={() => setStationOpen(false)}
        title={editingStation ? `Edit ${editingStation.name}` : 'Add a charging station'}
        subtitle="New stations are submitted for admin approval."
        wide
        footer={<><Button variant="ghost" onClick={() => setStationOpen(false)}>Cancel</Button><Button form="station-form" type="submit" loading={busy}>{editingStation ? 'Save station' : 'Submit station'}</Button></>}
      >
        <form id="station-form" className="grid gap-4" onSubmit={saveStation}>
          <Field label="Station name" required><TextInput value={stationForm.name} onChange={(e) => setStationForm({ ...stationForm, name: e.target.value })} required minLength={2} /></Field>
          <Field label="Street address" required><TextInput value={stationForm.address} onChange={(e) => setStationForm({ ...stationForm, address: e.target.value })} required minLength={5} /></Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="City" required><TextInput value={stationForm.city} onChange={(e) => setStationForm({ ...stationForm, city: e.target.value })} required /></Field>
            <Field label="State" required><TextInput value={stationForm.state} onChange={(e) => setStationForm({ ...stationForm, state: e.target.value })} required /></Field>
            <Field label="Pincode" required><TextInput value={stationForm.pincode} onChange={(e) => setStationForm({ ...stationForm, pincode: e.target.value })} required /></Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Operating hours"><TextInput value={stationForm.operating_hours} onChange={(e) => setStationForm({ ...stationForm, operating_hours: e.target.value })} /></Field>
            <Field label="Latitude"><TextInput value={stationForm.lat} onChange={(e) => setStationForm({ ...stationForm, lat: e.target.value })} inputMode="decimal" /></Field>
            <Field label="Longitude"><TextInput value={stationForm.lng} onChange={(e) => setStationForm({ ...stationForm, lng: e.target.value })} inputMode="decimal" /></Field>
          </div>
          <Field label="Amenities">
            <div className="flex flex-wrap gap-2">
              {amenityOptions.map((a) => (
                <label key={a} className={cx('flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold', stationForm.amenities.includes(a) ? 'border-brand-primary bg-brand-primary-50 text-brand-primary-600' : 'border-brand-line text-brand-muted')}>
                  <input type="checkbox" className="hidden" checked={stationForm.amenities.includes(a)} onChange={(e) => setStationForm({ ...stationForm, amenities: e.target.checked ? [...stationForm.amenities, a] : stationForm.amenities.filter((x) => x !== a) })} />
                  {a}
                </label>
              ))}
            </div>
          </Field>
          <Field label="Description"><TextArea rows={2} maxLength={1500} value={stationForm.description} onChange={(e) => setStationForm({ ...stationForm, description: e.target.value })} /></Field>
        </form>
      </Modal>

      {/* ------------------------------------------------------------ charger modal */}
      <Modal
        open={chargerOpen}
        onClose={() => setChargerOpen(false)}
        title="Add a charger"
        subtitle="Each charger needs at least one connector."
        wide
        footer={<><Button variant="ghost" onClick={() => setChargerOpen(false)}>Cancel</Button><Button form="charger-form" type="submit" loading={busy}>Add charger</Button></>}
      >
        <form id="charger-form" className="grid gap-4" onSubmit={saveCharger}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Charger name" required><TextInput value={chargerForm.name} onChange={(e) => setChargerForm({ ...chargerForm, name: e.target.value })} required placeholder="e.g. DC Fast 01" /></Field>
            <Field label="Model"><TextInput value={chargerForm.model} onChange={(e) => setChargerForm({ ...chargerForm, model: e.target.value })} /></Field>
            <Field label="Power (kW)" required><TextInput type="number" min={0.5} step="0.1" value={chargerForm.power_kw} onChange={(e) => setChargerForm({ ...chargerForm, power_kw: e.target.value })} required /></Field>
            <Field label="Charger type" required>
              <Select value={chargerForm.charger_type} onChange={(e) => setChargerForm({ ...chargerForm, charger_type: e.target.value })}>
                <option value="AC">AC</option>
                <option value="DC">DC</option>
              </Select>
            </Field>
            <Field label="Protocol"><TextInput value={chargerForm.protocol} onChange={(e) => setChargerForm({ ...chargerForm, protocol: e.target.value })} /></Field>
            <Field label="Price per kWh (₹)" required><TextInput type="number" min={0} step="0.1" value={chargerForm.price_per_kwh} onChange={(e) => setChargerForm({ ...chargerForm, price_per_kwh: e.target.value })} required /></Field>
          </div>
          <div className="rounded-xl border border-brand-line bg-[#fafcfb] p-3.5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-brand-deep">Connectors</p>
              <Button size="sm" variant="outline" icon={<Plus size={12} />} onClick={() => setChargerForm({ ...chargerForm, connectors: [...chargerForm.connectors, { connector_type: 'CCS2', power_kw: '' }] })}>Add connector</Button>
            </div>
            <div className="mt-2 grid gap-2">
              {chargerForm.connectors.map((c, i) => (
                <div key={i} className="flex flex-wrap items-end gap-2">
                  <Field label="Type" className="min-w-[140px] flex-1">
                    <Select value={c.connector_type} onChange={(e) => setChargerForm({ ...chargerForm, connectors: chargerForm.connectors.map((x, j) => (j === i ? { ...x, connector_type: e.target.value } : x)) })}>
                      {connectorTypes.map((t) => <option key={t} value={t}>{t}</option>)}
                    </Select>
                  </Field>
                  <Field label="Power kW (optional)" className="w-40">
                    <TextInput type="number" min={0} step="0.1" value={c.power_kw} onChange={(e) => setChargerForm({ ...chargerForm, connectors: chargerForm.connectors.map((x, j) => (j === i ? { ...x, power_kw: e.target.value } : x)) })} />
                  </Field>
                  {chargerForm.connectors.length > 1 && (
                    <Button size="sm" variant="ghost" onClick={() => setChargerForm({ ...chargerForm, connectors: chargerForm.connectors.filter((_, j) => j !== i) })}><Trash2 size={13} /></Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </form>
      </Modal>

      {/* ------------------------------------------------------------ charger edit modal */}
      <Modal
        open={Boolean(editCharger)}
        onClose={() => setEditCharger(null)}
        title={`Edit charger ${editCharger?.name ?? ''}`}
        footer={<><Button variant="ghost" onClick={() => setEditCharger(null)}>Cancel</Button><Button loading={busy} onClick={() => void saveChargerEdit()}>Save</Button></>}
      >
        <div className="grid gap-4">
          <Field label="Price per kWh (₹)"><TextInput type="number" min={0} step="0.1" value={chargerEditForm.price_per_kwh} onChange={(e) => setChargerEditForm({ ...chargerEditForm, price_per_kwh: e.target.value })} /></Field>
          <Field label="Charger status" hint="MAINTENANCE / OFFLINE is blocked while a session is active.">
            <Select value={chargerEditForm.status} onChange={(e) => setChargerEditForm({ ...chargerEditForm, status: e.target.value })}>
              {['AVAILABLE', 'MAINTENANCE', 'OFFLINE'].map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </Field>
          <p className="text-[11px] leading-relaxed text-brand-muted">Setting a charger to maintenance/offline also marks its free connectors accordingly. In-use connectors are left untouched.</p>
        </div>
      </Modal>
    </div>
  );
}
