import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Save, Settings2, ShieldCheck, Trash2 } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, patch } from '../../lib/api';
import { useToast } from '../../contexts/ToastContext';
import { Alert, Badge, Button, Card, CardTitle, Field, PageHeader, PageLoader, Select, TextArea, TextInput } from '../../components/ui';

interface CatalogItem {
  name: string;
  base_price: number;
  duration: string;
  description: string;
}

export default function AdminSettings() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(() => get<{ platform: any; defaults: any; service_catalog: CatalogItem[] }>('/admin/settings'), []);
  const [platform, setPlatform] = useState({ platform_name: '', support_email: '', support_phone: '', default_city: '', safety_notice: '', demo_mode: true });
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!data) return;
    setPlatform({
      platform_name: data.platform?.platform_name ?? '',
      support_email: data.platform?.support_email ?? '',
      support_phone: data.platform?.support_phone ?? '',
      default_city: data.platform?.default_city ?? '',
      safety_notice: data.platform?.safety_notice ?? '',
      demo_mode: Boolean(data.platform?.demo_mode ?? true),
    });
    setCatalog(data.service_catalog ?? []);
  }, [data]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const platformPayload: Record<string, unknown> = {
        platform_name: platform.platform_name.trim(),
        support_email: platform.support_email.trim(),
        support_phone: platform.support_phone.trim(),
        demo_mode: platform.demo_mode,
      };
      if (platform.default_city.trim()) platformPayload.default_city = platform.default_city.trim();
      if (platform.safety_notice.trim()) platformPayload.safety_notice = platform.safety_notice.trim();
      await patch('/admin/settings', {
        platform: platformPayload,
        service_catalog: catalog.map((c) => ({ ...c, base_price: Number(c.base_price) })),
      });
      toast.success('Platform settings saved.');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not save settings.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <PageLoader label="Loading platform settings…" />;
  if (error || !data) return <Alert tone="danger" title="Could not load settings">{error ?? 'Try again.'}</Alert>;

  return (
    <div>
      <PageHeader
        title="Platform settings"
        subtitle="Branding, support details, safety messaging and the service catalogue used across the platform."
        actions={<Badge tone={platform.demo_mode ? 'amber' : 'green'}>{platform.demo_mode ? 'Demo mode' : 'Live-style mode'}</Badge>}
      />

      <form className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]" onSubmit={submit}>
        <div className="grid content-start gap-5">
          <Card>
            <CardTitle title="Platform profile" icon={<Settings2 size={18} />} />
            <div className="grid gap-4">
              <Field label="Platform name" required><TextInput value={platform.platform_name} onChange={(e) => setPlatform({ ...platform, platform_name: e.target.value })} required minLength={2} /></Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Support email" required><TextInput type="email" value={platform.support_email} onChange={(e) => setPlatform({ ...platform, support_email: e.target.value })} required /></Field>
                <Field label="Support phone" required><TextInput value={platform.support_phone} onChange={(e) => setPlatform({ ...platform, support_phone: e.target.value })} required minLength={7} /></Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Default city"><TextInput value={platform.default_city} onChange={(e) => setPlatform({ ...platform, default_city: e.target.value })} /></Field>
                <Field label="Demo mode">
                  <Select value={platform.demo_mode ? 'yes' : 'no'} onChange={(e) => setPlatform({ ...platform, demo_mode: e.target.value === 'yes' })}>
                    <option value="yes">On · simulated payments & sessions</option>
                    <option value="no">Off</option>
                  </Select>
                </Field>
              </div>
              <Field label="Safety notice" hint="Shown with AI results and in safety contexts. At least 20 characters.">
                <TextArea rows={4} value={platform.safety_notice} onChange={(e) => setPlatform({ ...platform, safety_notice: e.target.value })} />
              </Field>
            </div>
          </Card>

          <Card>
            <CardTitle title="Admin account" icon={<ShieldCheck size={18} />} />
            <p className="text-sm text-brand-muted">Update your own name, email, phone or password from your profile page.</p>
            <Link to="/admin/profile" className="btn btn-outline btn-sm mt-2 w-full no-underline">Open profile &amp; security</Link>
          </Card>

          <Alert tone="info" title="Settings scope">
            Changes here affect every organization: the public site name, support contacts, safety copy and the service list customers can book.
          </Alert>
        </div>

        <Card>
          <CardTitle
            title="Service catalogue"
            subtitle="Bookable services, base prices and durations."
            icon={<Settings2 size={18} />}
            action={<Button size="sm" variant="outline" icon={<Plus size={12} />} onClick={() => setCatalog((c) => [...c, { name: '', base_price: 0, duration: '1 hour', description: '' }])}>Add service</Button>}
          />
          <div className="grid gap-3">
            {catalog.map((item, i) => (
              <div key={i} className="rounded-xl border border-brand-line bg-[#fafcfb] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">Service {i + 1}</span>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={catalog.length <= 1} onClick={() => setCatalog((c) => c.filter((_, j) => j !== i))} aria-label="Remove service"><Trash2 size={13} /></button>
                </div>
                <div className="mt-2 grid gap-2.5 sm:grid-cols-[1.4fr_0.7fr_0.9fr]">
                  <Field label="Name" required><TextInput value={item.name} onChange={(e) => setCatalog((c) => c.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} required /></Field>
                  <Field label="Base price (₹)" required><TextInput type="number" min={0} step="1" value={item.base_price} onChange={(e) => setCatalog((c) => c.map((x, j) => (j === i ? { ...x, base_price: Number(e.target.value) } : x)))} required /></Field>
                  <Field label="Duration" required><TextInput value={item.duration} onChange={(e) => setCatalog((c) => c.map((x, j) => (j === i ? { ...x, duration: e.target.value } : x)))} required /></Field>
                </div>
                <Field label="Description" className="mt-2.5"><TextInput value={item.description} onChange={(e) => setCatalog((c) => c.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} /></Field>
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-brand-muted">Names must be unique. Removing a service does not delete historical bookings.</p>
            <Button type="submit" loading={busy} icon={<Save size={15} />}>Save all settings</Button>
          </div>
        </Card>
      </form>
    </div>
  );
}
