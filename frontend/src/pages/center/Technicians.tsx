import { useState, type FormEvent } from 'react';
import { Mail, Phone, Plus, UserCog, Users } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, patch, post } from '../../lib/api';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, Card, EmptyState, Field, Modal, PageHeader, PageLoader, Select, StatCard, StatusBadge, TextInput } from '../../components/ui';
import type { Technician } from '../../types';

const EMPTY = { name: '', email: '', phone: '', specialization: '', password: '' };

export default function CenterTechnicians() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(async () => {
    const [techRes, brRes] = await Promise.all([
      get<{ technicians: Array<Technician & { availability?: string; branch_id?: string | null }> }>('/center/technicians'),
      get<{ branches: any[] }>('/provider/branches').catch(() => ({ branches: [] })),
    ]);
    return { technicians: techRes.technicians, branches: brRes.branches };
  }, []);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<(Technician & { availability?: string; branch_id?: string | null }) | null>(null);
  const [editForm, setEditForm] = useState({ specialization: '', phone: '', availability: 'AVAILABLE', branch_id: '' });

  const technicians = data?.technicians ?? [];
  const branches = data?.branches ?? [];
  const active = technicians.filter((t) => t.status === 'ACTIVE').length;
  const totalJobs = technicians.reduce((s, t) => s + Number(t.active_jobs ?? 0), 0);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await post('/center/technicians', form);
      toast.success('Technician account created.');
      setOpen(false);
      setForm(EMPTY);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not add the technician.');
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (t: Technician) => {
    try {
      await patch(`/center/technicians/${t.id}`, { status: t.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' });
      toast.success(`Technician ${t.status === 'ACTIVE' ? 'deactivated' : 'reactivated'}.`);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not update the technician.');
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    setBusy(true);
    try {
      await patch(`/center/technicians/${editing.id}`, {
        specialization: editForm.specialization || null,
        phone: editForm.phone || undefined,
        availability: editForm.availability,
        branch_id: editForm.branch_id || null,
      });
      toast.success('Technician updated.');
      setEditing(null);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not update the technician.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader title="Technicians" subtitle="Create staff logins, track their workload and deactivate leavers." actions={<Button icon={<Plus size={15} />} onClick={() => setOpen(true)}>Add technician</Button>} />

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatCard label="Total staff" value={technicians.length} icon={<Users size={18} />} />
        <StatCard label="Active" value={active} icon={<UserCog size={18} />} tone="blue" />
        <StatCard label="Active jobs" value={totalJobs} icon={<UserCog size={18} />} tone="amber" />
      </div>

      {loading ? (
        <PageLoader label="Loading technicians…" />
      ) : error ? (
        <EmptyState title="Could not load technicians" text={error} />
      ) : technicians.length === 0 ? (
        <EmptyState icon={<Users size={22} />} title="No technicians yet" text="Add a technician so you can assign job cards." action={<Button onClick={() => setOpen(true)} icon={<Plus size={14} />}>Add technician</Button>} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {technicians.map((t) => (
            <Card key={t.id} className="flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-primary-50 text-sm font-extrabold text-brand-primary-600">{t.name.split(' ').map((p) => p[0]).slice(0, 2).join('')}</span>
                  <div>
                    <h3 className="text-sm font-bold text-brand-deep">{t.name}</h3>
                    <p className="text-[11px] text-brand-muted">{t.specialization ?? 'General EV technician'}</p>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <StatusBadge status={t.status} />
                  {t.availability && (
                    <Badge tone={t.availability === 'AVAILABLE' ? 'green' : t.availability === 'BUSY' ? 'amber' : 'red'}>
                      {t.availability.replace('_', ' ')}
                    </Badge>
                  )}
                </div>
              </div>
              <div className="mt-3 grid gap-1 text-xs text-brand-muted">
                <span className="flex items-center gap-1.5"><Mail size={12} /> {t.login_email ?? t.email ?? 'No login'}</span>
                <span className="flex items-center gap-1.5"><Phone size={12} /> {t.phone ?? 'No phone'}</span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-brand-line bg-[#fafcfb] px-2.5 py-1.5 text-center"><p className="text-base font-extrabold text-brand-deep">{t.active_jobs ?? 0}</p><p className="text-[9px] font-semibold text-brand-muted uppercase">Active jobs</p></div>
                <div className="rounded-lg border border-brand-line bg-[#fafcfb] px-2.5 py-1.5 text-center"><p className="text-base font-extrabold text-brand-deep">{t.completed_jobs ?? 0}</p><p className="text-[9px] font-semibold text-brand-muted uppercase">Completed</p></div>
              </div>
              <div className="mt-auto flex flex-wrap gap-1.5 pt-3">
                <Button size="sm" variant="outline" onClick={() => { setEditing(t); setEditForm({ specialization: t.specialization ?? '', phone: t.phone ?? '', availability: t.availability ?? 'AVAILABLE', branch_id: t.branch_id ?? '' }); }}>Edit</Button>
                <Button size="sm" variant={t.status === 'ACTIVE' ? 'ghost' : 'primary'} onClick={() => void toggle(t)}>{t.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}</Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add a technician"
        subtitle="Creates a technician login for your service center."
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button form="tech-form" type="submit" loading={busy}>Create technician</Button></>}
      >
        <form id="tech-form" className="grid gap-4" onSubmit={add}>
          <Field label="Full name" required><TextInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Email (login)" required><TextInput type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></Field>
            <Field label="Phone" required><TextInput value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required minLength={7} /></Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Specialization"><TextInput value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })} placeholder="e.g. Battery pack diagnostics" /></Field>
            <Field label="Initial password" required hint="At least 8 characters"><TextInput type="text" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required minLength={8} /></Field>
          </div>
          <p className="text-[11px] text-brand-muted">Share the login and initial password with the technician securely. They can change it from their profile page.</p>
        </form>
      </Modal>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={`Edit ${editing?.name ?? ''}`}
        footer={<><Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button><Button loading={busy} onClick={() => void saveEdit()}>Save</Button></>}
      >
        <div className="grid gap-4">
          <Field label="Specialization"><TextInput value={editForm.specialization} onChange={(e) => setEditForm({ ...editForm, specialization: e.target.value })} /></Field>
          <Field label="Phone"><TextInput value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Availability">
              <Select value={editForm.availability} onChange={(e) => setEditForm({ ...editForm, availability: e.target.value })}>
                <option value="AVAILABLE">Available</option>
                <option value="BUSY">Busy</option>
                <option value="ON_LEAVE">On leave</option>
              </Select>
            </Field>
            <Field label="Assigned branch">
              <Select value={editForm.branch_id} onChange={(e) => setEditForm({ ...editForm, branch_id: e.target.value })}>
                <option value="">Main center / any</option>
                {branches.map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </Select>
            </Field>
          </div>
          <Badge tone="gray">Login email cannot be changed here in the demo.</Badge>
        </div>
      </Modal>
    </div>
  );
}
