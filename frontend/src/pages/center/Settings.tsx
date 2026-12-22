import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Building2, FileText, MapPin, Save, Settings2, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { del, get, patch, post, uploadFile } from '../../lib/api';
import { useToast } from '../../contexts/ToastContext';
import { Alert, Badge, Button, Card, CardTitle, Field, PageHeader, PageLoader, Select, StatusBadge, TextArea, TextInput, cx } from '../../components/ui';

export default function CenterSettings() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(() => get<any>('/center/settings'), []);
  const [form, setForm] = useState({
    orgName: '', gstin: '', contact_phone: '', description: '', address: '', city: '', state: '', pincode: '',
    center_name: '', center_phone: '', operating_hours: '', lat: '', lng: '',
  });
  const [services, setServices] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [docs, setDocs] = useState<any[]>([]);
  const [docType, setDocType] = useState('BUSINESS_REG');
  const [docTitle, setDocTitle] = useState('');
  const [docBusy, setDocBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const loadDocs = () => {
    get<{ documents: any[] }>('/provider/documents')
      .then((d) => setDocs(d.documents ?? []))
      .catch(() => undefined);
  };
  useEffect(() => {
    loadDocs();
  }, []);

  const uploadDoc = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setDocBusy(true);
    try {
      const uploaded = await uploadFile(file);
      await post('/provider/documents', {
        doc_type: docType,
        title: docTitle.trim() || file.name,
        file_url: uploaded.url,
      });
      toast.success('Verification document uploaded.');
      setDocTitle('');
      loadDocs();
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not upload document.');
    } finally {
      setDocBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const removeDoc = async (docId: string) => {
    try {
      await del(`/provider/documents/${docId}`);
      toast.info('Document removed.');
      loadDocs();
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not remove document.');
    }
  };

  useEffect(() => {
    if (!data) return;
    const o = data.organization ?? {};
    const c = data.center ?? {};
    setForm({
      orgName: o.name ?? '',
      gstin: o.gstin ?? '',
      contact_phone: o.contact_phone ?? '',
      description: o.description ?? '',
      address: o.address ?? '',
      city: o.city ?? '',
      state: o.state ?? '',
      pincode: o.pincode ?? '',
      center_name: c.name ?? '',
      center_phone: c.phone ?? '',
      operating_hours: c.operating_hours ?? '',
      lat: c.lat != null ? String(c.lat) : '',
      lng: c.lng != null ? String(c.lng) : '',
    });
    setServices(Array.isArray(c.services) ? c.services : []);
  }, [data]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await patch('/center/settings', {
        orgName: form.orgName.trim(),
        gstin: form.gstin.trim() || null,
        contact_phone: form.contact_phone.trim(),
        description: form.description.trim() || null,
        address: form.address.trim(),
        city: form.city.trim(),
        state: form.state.trim(),
        pincode: form.pincode.trim(),
        center_name: form.center_name.trim(),
        center_phone: form.center_phone.trim(),
        operating_hours: form.operating_hours.trim(),
        services,
        lat: form.lat ? Number(form.lat) : null,
        lng: form.lng ? Number(form.lng) : null,
      });
      toast.success('Business settings updated.');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not save settings.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <PageLoader label="Loading business settings…" />;
  if (error || !data) return <Alert tone="danger" title="Could not load settings">{error ?? 'Try again.'}</Alert>;

  const catalog: Array<{ name: string; base_price: number }> = data.service_catalog ?? [];

  return (
    <div>
      <PageHeader
        title="Business settings"
        subtitle="Your public profile, contact details, location and services."
        actions={<Badge tone={data.organization?.status === 'APPROVED' ? 'green' : data.organization?.status === 'PENDING' ? 'amber' : 'red'}><ShieldCheck size={12} /> {data.organization?.status}</Badge>}
      />

      {data.pending_approval && (
        <Alert tone="warning" title="Verification pending" className="mb-5">
          You can edit your details at any time. Changes are visible to the platform admin reviewing your business. {data.review_note ? `Admin note: ${data.review_note}` : ''}
        </Alert>
      )}

      <form className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]" onSubmit={submit}>
        <div className="grid gap-5">
          <Card>
            <CardTitle title="Organization" subtitle="Legal business details" icon={<Building2 size={18} />} />
            <div className="grid gap-4">
              <Field label="Business name" required><TextInput value={form.orgName} onChange={(e) => setForm({ ...form, orgName: e.target.value })} required minLength={2} /></Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="GSTIN"><TextInput value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} placeholder="Optional in the demo" /></Field>
                <Field label="Contact phone" required><TextInput value={form.contact_phone} onChange={(e) => setForm({ ...form, contact_phone: e.target.value })} required minLength={7} /></Field>
              </div>
              <Field label="About your business"><TextArea rows={3} maxLength={1000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
            </div>
          </Card>

          <Card>
            <CardTitle title="Service center" subtitle="Shown on the public center listing" icon={<MapPin size={18} />} />
            <div className="grid gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Center display name" required><TextInput value={form.center_name} onChange={(e) => setForm({ ...form, center_name: e.target.value })} required minLength={2} /></Field>
                <Field label="Center phone" required><TextInput value={form.center_phone} onChange={(e) => setForm({ ...form, center_phone: e.target.value })} required minLength={7} /></Field>
              </div>
              <Field label="Street address" required><TextInput value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} required /></Field>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="City" required><TextInput value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} required /></Field>
                <Field label="State" required><TextInput value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} required /></Field>
                <Field label="Pincode" required><TextInput value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value })} required /></Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Operating hours"><TextInput value={form.operating_hours} onChange={(e) => setForm({ ...form, operating_hours: e.target.value })} placeholder="Mon–Sat, 9:00 AM – 7:00 PM" /></Field>
                <Field label="Latitude"><TextInput value={form.lat} onChange={(e) => setForm({ ...form, lat: e.target.value })} inputMode="decimal" /></Field>
                <Field label="Longitude"><TextInput value={form.lng} onChange={(e) => setForm({ ...form, lng: e.target.value })} inputMode="decimal" /></Field>
              </div>
            </div>
          </Card>
        </div>

        <div className="grid content-start gap-5">
          <Card>
            <CardTitle title="Services offered" subtitle="Only catalogued services can be selected." icon={<Settings2 size={18} />} />
            <div className="grid gap-2">
              {catalog.map((s) => {
                const checked = services.includes(s.name);
                return (
                  <label key={s.name} className={cx('flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm', checked ? 'border-brand-primary bg-brand-primary-50/50' : 'border-brand-line')}>
                    <span className="flex items-center gap-2">
                      <input type="checkbox" className="h-4 w-4 accent-[#2563EB]" checked={checked} onChange={(e) => setServices((prev) => (e.target.checked ? [...prev, s.name] : prev.filter((x) => x !== s.name)))} />
                      <span className="font-semibold text-brand-deep">{s.name}</span>
                    </span>
                    <span className="text-[11px] text-brand-muted">₹{s.base_price.toLocaleString('en-IN')}</span>
                  </label>
                );
              })}
            </div>
            {services.length === 0 && <p className="mt-2 text-xs text-amber-700">Select at least one service before saving.</p>}
          </Card>

          <Card>
            <CardTitle title="Public visibility" icon={<ShieldCheck size={18} />} />
            <ul className="grid gap-2 text-[13px] leading-relaxed text-brand-muted">
              <li>• Approved centers appear on the public service-center directory and can receive bookings.</li>
              <li>• Your contact details and location are shown to customers choosing a center.</li>
              <li>• Verification decisions are made by a platform super admin and logged in the audit trail.</li>
            </ul>
            <Button type="submit" className="mt-4 w-full" loading={busy} icon={<Save size={15} />} disabled={services.length === 0}>Save business settings</Button>
          </Card>

          <Card>
            <CardTitle title="Verification documents" subtitle="Upload business registration, GST, or workshop proof for admin review." icon={<FileText size={18} />} />
            <div className="grid gap-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Document type">
                  <Select value={docType} onChange={(e) => setDocType(e.target.value)}>
                    <option value="BUSINESS_REG">Business registration</option>
                    <option value="GST_CERT">GST certificate</option>
                    <option value="DEALERSHIP_CERT">Dealership / OEM certificate</option>
                    <option value="OWNER_ID">Owner ID proof</option>
                    <option value="WORKSHOP_PHOTO">Workshop photo</option>
                    <option value="TECH_CERT">Technician qualification</option>
                  </Select>
                </Field>
                <Field label="Label (optional)">
                  <TextInput value={docTitle} onChange={(e) => setDocTitle(e.target.value)} placeholder="e.g. GST Certificate 2026" />
                </Field>
              </div>
              <div>
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" onChange={(e) => void uploadDoc(e.target.files)} />
                <Button type="button" variant="outline" size="sm" loading={docBusy} icon={<Upload size={13} />} onClick={() => fileRef.current?.click()}>
                  Upload PDF or image
                </Button>
              </div>
              {docs.length === 0 ? (
                <p className="text-xs text-brand-muted">No verification documents uploaded yet.</p>
              ) : (
                <ul className="grid gap-2">
                  {docs.map((d) => (
                    <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-line bg-[#fafcfb] px-3 py-2 text-xs">
                      <div className="min-w-0 flex-1">
                        <a href={d.file_url} target="_blank" rel="noreferrer" className="block truncate font-bold text-brand-deep hover:underline">{d.title}</a>
                        <p className="text-[10px] text-brand-muted">{d.doc_type.replace(/_/g, ' ')}{d.review_note ? ` · ${d.review_note}` : ''}</p>
                      </div>
                      <StatusBadge status={d.status} />
                      {d.status !== 'APPROVED' && (
                        <button type="button" onClick={() => void removeDoc(d.id)} className="rounded-md p-1 text-red-600 hover:bg-red-50" aria-label="Delete document">
                          <Trash2 size={13} />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>
        </div>
      </form>
    </div>
  );
}
