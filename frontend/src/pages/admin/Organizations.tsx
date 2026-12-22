import { useMemo, useState } from 'react';
import { Building2, CheckCircle2, FileText, Mail, MapPin, Phone, RotateCcw, ShieldCheck, X } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, patch } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, Card, EmptyState, Field, Modal, PageHeader, PageLoader, Select, StatusBadge, Tabs, TextArea } from '../../components/ui';

export default function AdminOrganizations() {
  const toast = useToast();
  const [status, setStatus] = useState('PENDING');
  const [type, setType] = useState('all');
  const { data, loading, error, reload } = useApi(() => get<{ organizations: any[] }>(`/admin/organizations?status=${status}&type=${type}`), [status, type]);
  const [reject, setReject] = useState<any | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const [docsOrg, setDocsOrg] = useState<any | null>(null);
  const [docsList, setDocsList] = useState<any[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docNotes, setDocNotes] = useState<Record<string, string>>({});

  const organizations = data?.organizations ?? [];
  const counts = useMemo(
    () => ({
      total: organizations.length,
    }),
    [organizations],
  );

  const openDocs = async (org: any) => {
    setDocsOrg(org);
    setDocsLoading(true);
    try {
      const res = await get<{ documents: any[] }>(`/admin/organizations/${org.id}/documents`);
      setDocsList(res.documents ?? []);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not load documents.');
    } finally {
      setDocsLoading(false);
    }
  };

  const reviewDoc = async (docId: string, docStatus: 'APPROVED' | 'REJECTED') => {
    setBusy(true);
    try {
      await patch(`/admin/documents/${docId}`, {
        status: docStatus,
        note: docNotes[docId]?.trim() || (docStatus === 'APPROVED' ? 'Verified by admin.' : undefined),
      });
      toast.success(`Document ${docStatus.toLowerCase()}.`);
      if (docsOrg) await openDocs(docsOrg);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not update document.');
    } finally {
      setBusy(false);
    }
  };

  const approve = async (org: any) => {
    setBusy(true);
    try {
      await patch(`/admin/organizations/${org.id}/status`, { status: 'APPROVED', note: 'Business verified by platform admin.' });
      toast.success(`${org.name} approved.`);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not approve.');
    } finally {
      setBusy(false);
    }
  };

  const reset = async (org: any) => {
    setBusy(true);
    try {
      await patch(`/admin/organizations/${org.id}/status`, { status: 'PENDING', note: null });
      toast.info(`${org.name} moved back to pending review.`);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not update.');
    } finally {
      setBusy(false);
    }
  };

  const rejectNow = async () => {
    if (!reject) return;
    setBusy(true);
    try {
      await patch(`/admin/organizations/${reject.id}/status`, { status: 'REJECTED', note: note.trim() });
      toast.success(`${reject.name} rejected.`);
      setReject(null);
      setNote('');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not reject.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader title="Business verification" subtitle="Review uploaded documents, then approve or reject service centers and charging operators." />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          value={status}
          onChange={setStatus}
          tabs={[
            { value: 'PENDING', label: 'Pending' },
            { value: 'APPROVED', label: 'Approved' },
            { value: 'REJECTED', label: 'Rejected' },
            { value: 'all', label: 'All' },
          ]}
        />
        <div className="w-full sm:w-52">
          <Select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="all">All business types</option>
            <option value="service_center">Service centers</option>
            <option value="charging_operator">Charging operators</option>
          </Select>
        </div>
      </div>

      {loading ? (
        <PageLoader label="Loading organizations…" />
      ) : error ? (
        <EmptyState title="Could not load organizations" text={error} />
      ) : organizations.length === 0 ? (
        <EmptyState icon={<ShieldCheck size={22} />} title={`No organizations ${status === 'all' ? '' : status.toLowerCase()}`} text="New business registrations appear here for verification." />
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {organizations.map((org) => (
            <Card key={org.id} className="flex flex-col">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-3">
                  <span className="rounded-xl bg-brand-primary-50 p-2.5 text-brand-primary"><Building2 size={18} /></span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[15px] font-bold text-brand-deep">{org.name}</h3>
                      <StatusBadge status={org.status} />
                    </div>
                    <p className="text-[11px] text-brand-muted">{org.business_type === 'service_center' ? 'Service center' : 'Charging operator'} · created {formatDate(org.created_at)}</p>
                  </div>
                </div>
                {org.reviewed_at && <span className="text-[10px] text-brand-muted">reviewed {formatDate(org.reviewed_at)}</span>}
              </div>

              <div className="mt-3 grid gap-1 text-xs text-brand-muted">
                <span className="flex items-center gap-1.5"><Mail size={12} /> {org.contact_email ?? 'No email'} · {org.owner_name ?? 'No owner'}</span>
                <span className="flex items-center gap-1.5"><Phone size={12} /> {org.contact_phone ?? 'No phone'}</span>
                <span className="flex items-center gap-1.5"><MapPin size={12} /> {[org.address, org.city, org.state, org.pincode].filter(Boolean).join(', ') || 'Address not provided'}</span>
              </div>
              {org.description && <p className="mt-2 line-clamp-2 text-[12px] leading-relaxed text-brand-muted">{org.description}</p>}

              <div className="mt-3 flex flex-wrap gap-1.5">
                <Badge tone="gray">{org.center_count} center(s)</Badge>
                <Badge tone="gray">{org.station_count} station(s) · {org.approved_station_count} approved</Badge>
                <Badge tone="gray">{org.charger_count} charger(s)</Badge>
                {org.gstin && <Badge tone="blue">GSTIN {org.gstin}</Badge>}
              </div>

              {org.review_note && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-1.5 text-[11px] text-amber-900">Review note: {org.review_note}</p>}

              <div className="mt-auto flex flex-wrap gap-1.5 pt-3">
                <Button size="sm" variant="outline" icon={<FileText size={12} />} onClick={() => void openDocs(org)}>Documents</Button>
                {org.status !== 'APPROVED' && <Button size="sm" loading={busy} onClick={() => void approve(org)} icon={<CheckCircle2 size={12} />}>Approve</Button>}
                {org.status !== 'REJECTED' && <Button size="sm" variant="ghost" onClick={() => { setReject(org); setNote(''); }} icon={<X size={12} />}>Reject</Button>}
                {org.status !== 'PENDING' && <Button size="sm" variant="outline" loading={busy} onClick={() => void reset(org)} icon={<RotateCcw size={12} />}>Re-open review</Button>}
              </div>
            </Card>
          ))}
        </div>
      )}
      <p className="mt-3 text-[11px] text-brand-muted">{counts.total} organization(s) shown. Approving a charging operator does not approve its stations automatically.</p>

      <Modal
        open={Boolean(reject)}
        onClose={() => setReject(null)}
        title={`Reject ${reject?.name ?? ''}`}
        subtitle="The owner receives this reason and can update their details."
        footer={<><Button variant="ghost" onClick={() => setReject(null)}>Cancel</Button><Button variant="danger" loading={busy} disabled={note.trim().length < 3} onClick={() => void rejectNow()}>Reject business</Button></>}
      >
        <Field label="Reason" required>
          <TextArea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Explain what needs correcting…" />
        </Field>
      </Modal>

      <Modal
        open={Boolean(docsOrg)}
        onClose={() => setDocsOrg(null)}
        title={`Verification documents · ${docsOrg?.name ?? ''}`}
        subtitle="Review each uploaded document before approving the business."
        wide
        footer={<Button variant="ghost" onClick={() => setDocsOrg(null)}>Close</Button>}
      >
        {docsLoading ? (
          <PageLoader label="Loading documents…" />
        ) : docsList.length === 0 ? (
          <EmptyState icon={<FileText size={20} />} title="No documents uploaded" text="This business has not uploaded verification documents yet." />
        ) : (
          <div className="grid gap-3">
            {docsList.map((d) => (
              <div key={d.id} className="rounded-xl border border-brand-line bg-[#fafcfb] p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <a href={d.file_url} target="_blank" rel="noreferrer" className="text-sm font-bold text-brand-deep hover:underline">{d.title}</a>
                    <p className="text-[11px] text-brand-muted">{d.doc_type.replace(/_/g, ' ')} · uploaded {formatDate(d.created_at)}</p>
                  </div>
                  <StatusBadge status={d.status} />
                </div>
                {d.review_note && <p className="mt-1.5 text-xs text-brand-muted">Note: {d.review_note}</p>}
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <input
                    className="input flex-1"
                    placeholder="Review note (required to reject)…"
                    value={docNotes[d.id] ?? ''}
                    onChange={(e) => setDocNotes((prev) => ({ ...prev, [d.id]: e.target.value }))}
                  />
                  <Button size="sm" loading={busy} onClick={() => void reviewDoc(d.id, 'APPROVED')} icon={<CheckCircle2 size={12} />}>Approve</Button>
                  <Button size="sm" variant="danger" loading={busy} disabled={!docNotes[d.id]?.trim()} onClick={() => void reviewDoc(d.id, 'REJECTED')} icon={<X size={12} />}>Reject</Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
