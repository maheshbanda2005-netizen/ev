import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Building2,
  CheckCircle2,
  Cpu,
  IndianRupee,
  MessageSquareWarning,
  ShieldCheck,
  Store,
  Users,
  X,
} from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, patch } from '../../lib/api';
import { formatDate, inr, monthLabel, timeAgo } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { AreaTrend } from '../../components/charts';
import { Badge, Button, Card, CardTitle, Field, Modal, PageHeader, PageLoader, StatCard, TextArea } from '../../components/ui';

export default function AdminOverview() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(() => get<any>('/admin/overview'), []);
  const [reject, setReject] = useState<any | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  if (loading) return <PageLoader label="Loading platform overview…" />;
  if (error || !data) return <div className="card p-6 text-sm text-red-700">Could not load the admin overview: {error}</div>;

  const decide = async (org: any, status: 'APPROVED' | 'PENDING', reason?: string) => {
    setBusy(true);
    try {
      await patch(`/admin/organizations/${org.id}/status`, { status, note: reason ?? null });
      toast.success(status === 'APPROVED' ? `${org.name} approved.` : `${org.name} moved back to pending.`);
      setReject(null);
      setNote('');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not update the organization.');
    } finally {
      setBusy(false);
    }
  };

  const monthly = (data.monthly_gmv ?? []).map((m: any) => ({ ...m, label: monthLabel(m.month) }));

  return (
    <div>
      <PageHeader
        title="Platform overview"
        subtitle="Businesses, users, revenue and AI activity across the demonstration platform."
        actions={<><Link to="/admin/organizations" className="btn btn-primary btn-sm no-underline"><ShieldCheck size={14} /> Verification queue</Link><Link to="/admin/reports" className="btn btn-outline btn-sm no-underline"><BarChart3 size={14} /> Reports</Link></>}
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Users" value={data.users?.total ?? 0} sub={`${data.users?.customers ?? 0} customers · ${data.users?.suspended ?? 0} suspended`} icon={<Users size={18} />} />
        <StatCard label="Organizations" value={data.organizations?.total ?? 0} sub={`${data.organizations?.pending ?? 0} pending approval`} icon={<Building2 size={18} />} tone="amber" />
        <StatCard label="Charging stations" value={data.stations?.total ?? 0} sub={`${data.stations?.approved ?? 0} approved · ${data.stations?.pending ?? 0} pending`} icon={<Activity size={18} />} tone="blue" />
        <StatCard label="Revenue collected" value={inr(data.revenue?.paid_total ?? 0)} sub={`${inr(data.revenue?.pending_total ?? 0)} pending · ${inr(data.revenue?.month_paid ?? 0)} this month`} icon={<IndianRupee size={18} />} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.3fr_0.7fr]">
        <div className="grid gap-5">
          <Card>
            <CardTitle title="Platform GMV" subtitle="Paid service + charging invoices · last six months" icon={<BarChart3 size={18} />} action={<Badge tone="green">{inr(data.revenue?.paid_total ?? 0)} lifetime</Badge>} />
            <AreaTrend data={monthly} xKey="label" height={240} series={[{ key: 'service', name: 'Service (₹)' }, { key: 'charging', name: 'Charging (₹)', color: '#2563eb' }]} stacked valueFormatter={(v) => inr(v)} />
          </Card>

          <Card>
            <CardTitle title="Verification queue" subtitle="Businesses waiting for a decision" icon={<ShieldCheck size={18} />} action={<Link to="/admin/organizations" className="text-xs font-bold text-brand-primary-600 no-underline">Open verification →</Link>} />
            {data.pending_organizations.length === 0 ? (
              <p className="text-sm text-brand-muted">No businesses are waiting for verification.</p>
            ) : (
              <ul className="grid gap-2.5">
                {data.pending_organizations.map((o: any) => (
                  <li key={o.id} className="rounded-xl border border-brand-line px-4 py-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-brand-deep">{o.name}</p>
                        <p className="text-[11px] text-brand-muted">{o.business_type === 'service_center' ? 'Service center' : 'Charging operator'} · {[o.city, o.state].filter(Boolean).join(', ') || 'Location not set'} · applied {formatDate(o.created_at)}</p>
                        <p className="text-[11px] text-brand-muted">Owner: {o.owner_name ?? '—'} ({o.owner_email ?? '—'})</p>
                      </div>
                      <div className="flex gap-1.5">
                        <Button size="sm" loading={busy} onClick={() => void decide(o, 'APPROVED')} icon={<CheckCircle2 size={12} />}>Approve</Button>
                        <Button size="sm" variant="ghost" onClick={() => { setReject(o); setNote(''); }} icon={<X size={12} />}>Reject</Button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardTitle title="Platform activity" subtitle="Recent audit entries" icon={<Activity size={18} />} action={<Link to="/admin/audit-logs" className="text-xs font-bold text-brand-primary-600 no-underline">Audit logs →</Link>} />
            <ul className="divide-y divide-brand-line">
              {data.recent_audit.map((a: any) => (
                <li key={a.id} className="flex items-center gap-3 py-2">
                  <span className="rounded-lg bg-brand-primary-50 p-1.5 text-brand-primary"><Activity size={12} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-brand-deep">{a.action.replace(/_/g, ' ')}</p>
                    <p className="truncate text-[10px] text-brand-muted">{a.actor_name ?? 'system'} · {a.actor_role ?? '—'} · {a.entity ?? ''} {a.entity_id ? a.entity_id.slice(0, 8) : ''}</p>
                  </div>
                  <span className="shrink-0 text-[10px] text-brand-muted">{timeAgo(a.created_at)}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="grid content-start gap-5">
          <Card>
            <CardTitle title="Operations" icon={<Store size={18} />} />
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { label: 'Service centers', value: data.service_centers ?? 0 },
                { label: 'Active requests', value: data.requests?.active ?? 0 },
                { label: 'Completed jobs', value: data.requests?.completed ?? 0 },
                { label: 'Open complaints', value: data.open_complaints ?? 0 },
                { label: 'AI predictions', value: data.ai?.predictions ?? 0 },
                { label: 'Anomalies flagged', value: data.ai?.anomalies ?? 0 },
              ].map((m) => (
                <div key={m.label} className="rounded-xl border border-brand-line bg-[#fafcfb] px-3 py-2">
                  <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">{m.label}</p>
                  <p className="text-lg font-extrabold text-brand-deep">{m.value}</p>
                </div>
              ))}
            </div>
            <Link to="/admin/ai-models" className="btn btn-outline btn-sm mt-3 w-full no-underline"><Cpu size={13} /> AI model monitoring</Link>
          </Card>

          <Card>
            <CardTitle title="Pending stations" icon={<Activity size={18} />} action={<Link to="/admin/stations" className="text-xs font-bold text-brand-primary-600 no-underline">Open →</Link>} />
            {data.pending_stations.length === 0 ? (
              <p className="text-sm text-brand-muted">No stations waiting for approval.</p>
            ) : (
              <ul className="grid gap-2">
                {data.pending_stations.map((s: any) => (
                  <li key={s.id} className="rounded-xl border border-brand-line px-3 py-2">
                    <p className="text-xs font-bold text-brand-deep">{s.name}</p>
                    <p className="text-[10px] text-brand-muted">{s.organization_name} · {s.city ?? 'No city'} · org {String(s.org_status).toLowerCase()}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardTitle title="Support" icon={<MessageSquareWarning size={18} />} />
            <p className="text-sm text-brand-muted">{data.open_complaints} complaint(s) are open or in review.</p>
            <Link to="/admin/complaints" className="btn btn-outline btn-sm mt-2 w-full no-underline">Review complaints <ArrowRight size={13} /></Link>
          </Card>

          <Card className="bg-brand-deep text-white">
            <p className="text-[11px] font-bold tracking-wide text-emerald-200/70 uppercase">Admin cheat-sheet</p>
            <ul className="mt-2 grid gap-1.5 text-[12px] leading-relaxed text-emerald-50/80">
              <li>• Approve a business before its stations can be approved.</li>
              <li>• Rejection requires a short reason for the owner.</li>
              <li>• Every decision is written to the audit trail.</li>
              <li>• Refunds are recorded on the simulated gateway.</li>
            </ul>
          </Card>
        </div>
      </div>

      <Modal
        open={Boolean(reject)}
        onClose={() => setReject(null)}
        title={`Reject ${reject?.name ?? 'business'}`}
        subtitle="The owner receives this reason and can correct their details."
        footer={<><Button variant="ghost" onClick={() => setReject(null)}>Cancel</Button><Button variant="danger" loading={busy} disabled={note.trim().length < 3} onClick={() => reject && void patch(`/admin/organizations/${reject.id}/status`, { status: 'REJECTED', note: note.trim() }).then(async () => { toast.success('Organization rejected with a note.'); setReject(null); await reload(true); }).catch((e: any) => toast.error(e?.message ?? 'Could not reject.'))}>Reject business</Button></>}
      >
        <Field label="Reason (shared with the owner)" required>
          <TextArea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. GSTIN does not match the registered business name. Please update and re-submit." />
        </Field>
      </Modal>
    </div>
  );
}
