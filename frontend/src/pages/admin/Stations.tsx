import { useState } from 'react';
import { Building2, CheckCircle2, MapPin, PlugZap, RotateCcw, X, Zap } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, patch } from '../../lib/api';
import { inr, num } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, Card, EmptyState, Field, Modal, PageHeader, PageLoader, StatusBadge, Tabs, TextArea } from '../../components/ui';

export default function AdminStations() {
  const toast = useToast();
  const [tab, setTab] = useState('PENDING');
  const { data, loading, error, reload } = useApi(() => get<{ stations: any[] }>(`/admin/stations?status=${tab}`), [tab]);
  const [action, setAction] = useState<{ station: any; status: string } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const stations = data?.stations ?? [];

  const apply = async () => {
    if (!action) return;
    setBusy(true);
    try {
      await patch(`/admin/stations/${action.station.id}/status`, { status: action.status, note: note.trim() || null });
      toast.success(`Station ${action.status.toLowerCase()}.`);
      setAction(null);
      setNote('');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not update the station.');
    } finally {
      setBusy(false);
    }
  };

  const quickApprove = async (station: any) => {
    setBusy(true);
    try {
      await patch(`/admin/stations/${station.id}/status`, { status: 'APPROVED', note: null });
      toast.success(`${station.name} approved.`);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not approve the station.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader title="Charging stations" subtitle="Approve stations before they appear on the public map. The operator business must be approved first." />

      <Tabs
        className="mb-4 max-w-lg"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'PENDING', label: 'Pending' },
          { value: 'APPROVED', label: 'Approved' },
          { value: 'REJECTED', label: 'Rejected' },
          { value: 'INACTIVE', label: 'Inactive' },
          { value: 'all', label: 'All' },
        ]}
      />

      {loading ? (
        <PageLoader label="Loading stations…" />
      ) : error ? (
        <EmptyState title="Could not load stations" text={error} />
      ) : stations.length === 0 ? (
        <EmptyState icon={<PlugZap size={22} />} title={`No ${tab === 'all' ? '' : tab.toLowerCase()} stations`} text="Charging operators submit stations from their dashboard." />
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {stations.map((s) => (
            <Card key={s.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-3">
                  <span className="rounded-xl bg-brand-primary-50 p-2.5 text-brand-primary"><Building2 size={18} /></span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[15px] font-bold text-brand-deep">{s.name}</h3>
                      <StatusBadge status={s.status} />
                    </div>
                    <p className="text-[11px] text-brand-muted">{s.organization_name} · org <span className="font-semibold">{String(s.organization_status).toLowerCase()}</span></p>
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-brand-muted"><MapPin size={11} /> {[s.address, s.city, s.state].filter(Boolean).join(', ') || 'No address'}</p>
                  </div>
                </div>
                <span className="text-[10px] text-brand-muted">owner {s.owner_name ?? '—'}</span>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                <Badge tone="gray">{s.charger_count} charger(s)</Badge>
                <Badge tone="gray">{s.connector_count} connector(s) · {s.available_connectors} free</Badge>
                <Badge tone="blue">{s.sessions} session(s)</Badge>
                <Badge tone="green">{num(s.energy_kwh)} kWh</Badge>
                <Badge tone="amber">{inr(s.collected)} collected</Badge>
              </div>

              {Array.isArray(s.chargers) && s.chargers.length > 0 && (
                <div className="mt-2.5 grid gap-1.5">
                  {s.chargers.map((ch: any) => (
                    <div key={ch.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-brand-line bg-[#fafcfb] px-2.5 py-1.5 text-[11px]">
                      <Zap size={11} className="text-brand-primary" />
                      <span className="font-bold text-brand-deep">{ch.name}</span>
                      <span className="text-brand-muted">{ch.charger_type} · {num(ch.power_kw)} kW · {inr(ch.price_per_kwh, 2)}/kWh</span>
                      <StatusBadge status={ch.status} />
                      <span className="text-brand-muted">{ch.connectors.map((c: any) => `${c.connector_type} (${c.status})`).join(', ')}</span>
                    </div>
                  ))}
                </div>
              )}

              {s.review_note && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-1.5 text-[11px] text-amber-900">Admin note: {s.review_note}</p>}

              <div className="mt-3 flex flex-wrap gap-1.5">
                {s.status !== 'APPROVED' && <Button size="sm" loading={busy} onClick={() => void quickApprove(s)} icon={<CheckCircle2 size={12} />}>Approve station</Button>}
                {s.status !== 'REJECTED' && <Button size="sm" variant="ghost" onClick={() => { setAction({ station: s, status: 'REJECTED' }); setNote(''); }} icon={<X size={12} />}>Reject</Button>}
                {s.status === 'APPROVED' && <Button size="sm" variant="outline" onClick={() => { setAction({ station: s, status: 'INACTIVE' }); setNote(''); }}>Set inactive</Button>}
                {s.status !== 'PENDING' && <Button size="sm" variant="ghost" onClick={() => { setAction({ station: s, status: 'PENDING' }); setNote(''); }} icon={<RotateCcw size={12} />}>Re-open</Button>}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(action)}
        onClose={() => setAction(null)}
        title={action ? `${action.status === 'REJECTED' ? 'Reject' : action.status === 'INACTIVE' ? 'Deactivate' : 'Re-open'} ${action.station.name}` : ''}
        subtitle={action?.status === 'REJECTED' ? 'A reason is required and shared with the operator.' : 'Optional note for the operator.'}
        footer={<><Button variant="ghost" onClick={() => setAction(null)}>Cancel</Button><Button variant={action?.status === 'REJECTED' ? 'danger' : 'primary'} loading={busy} disabled={action?.status === 'REJECTED' && note.trim().length < 3} onClick={() => void apply()}>Confirm</Button></>}
      >
        <Field label={action?.status === 'REJECTED' ? 'Reason (required)' : 'Note (optional)'}>
          <TextArea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Explain the decision for the operator…" />
        </Field>
      </Modal>
    </div>
  );
}
