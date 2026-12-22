import { useState } from 'react';
import { Search, UserCheck, UserX, Users } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, patch } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { useAuth } from '../../contexts/AuthContext';
import { Badge, Button, EmptyState, PageHeader, PageLoader, Select, StatusBadge, TextInput, TableWrap } from '../../components/ui';
import { InlineConfirm } from '../../components/common';

const ROLES = [
  { value: 'all', label: 'All roles' },
  { value: 'customer', label: 'EV owners' },
  { value: 'center_owner', label: 'Service center owners' },
  { value: 'technician', label: 'Technicians' },
  { value: 'station_operator', label: 'Charging operators' },
  { value: 'spare_parts_supplier', label: 'Spare parts suppliers' },
  { value: 'support_agent', label: 'Support agents' },
  { value: 'super_admin', label: 'Super admins' },
];

export default function AdminUsers() {
  const toast = useToast();
  const { me } = useAuth();
  const [q, setQ] = useState('');
  const [role, setRole] = useState('all');
  const [status, setStatus] = useState('all');
  const { data, loading, error, reload } = useApi(() => get<{ users: any[]; total: number }>(`/admin/users?q=${encodeURIComponent(q)}&role=${role}&status=${status}`), [q, role, status]);
  const [busy, setBusy] = useState<string | null>(null);

  const users = data?.users ?? [];

  const setUserStatus = async (u: any, next: 'ACTIVE' | 'SUSPENDED') => {
    setBusy(u.id);
    try {
      await patch(`/admin/users/${u.id}/status`, { status: next });
      toast.success(next === 'SUSPENDED' ? `${u.name} suspended.` : `${u.name} reactivated.`);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not update the user.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <PageHeader title="Users" subtitle="Every account on the platform. Suspending a user immediately blocks their existing session." />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_200px_180px]">
        <div className="relative">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-brand-muted" />
          <TextInput className="pl-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, phone, organization…" />
        </div>
        <Select value={role} onChange={(e) => setRole(e.target.value)}>{ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">Any status</option>
          <option value="ACTIVE">Active</option>
          <option value="SUSPENDED">Suspended</option>
        </Select>
      </div>

      {loading ? (
        <PageLoader label="Loading users…" />
      ) : error ? (
        <EmptyState title="Could not load users" text={error} />
      ) : users.length === 0 ? (
        <EmptyState icon={<Users size={22} />} title="No users match those filters" />
      ) : (
        <TableWrap>
          <thead><tr><th>User</th><th>Role</th><th>Organization</th><th>Status</th><th>Joined</th><th>Action</th></tr></thead>
          <tbody>
            {users.map((u) => {
              const isSelf = u.id === me?.user.id;
              return (
                <tr key={u.id}>
                  <td><p className="text-xs font-bold text-brand-deep">{u.name} {isSelf && <Badge tone="green">you</Badge>}</p><p className="text-[10px] text-brand-muted">{u.email} · {u.phone ?? 'no phone'}</p></td>
                  <td><Badge tone={u.role === 'super_admin' ? 'deep' : u.role === 'customer' ? 'green' : 'blue'}>{u.role.replace('_', ' ')}</Badge></td>
                  <td className="text-[11px]">{u.organization_name ?? '—'}{u.organization_status && <span className="mt-1 block"><StatusBadge status={u.organization_status} /></span>}</td>
                  <td><StatusBadge status={u.status} /></td>
                  <td className="whitespace-nowrap text-[11px] text-brand-muted">{formatDate(u.created_at)}</td>
                  <td>
                    {u.role === 'super_admin' || isSelf ? (
                      <span className="text-[10px] text-brand-muted">Protected</span>
                    ) : u.status === 'ACTIVE' ? (
                      <InlineConfirm label="Suspend" danger busy={busy === u.id} onConfirm={() => void setUserStatus(u, 'SUSPENDED')} />
                    ) : (
                      <Button size="sm" loading={busy === u.id} onClick={() => void setUserStatus(u, 'ACTIVE')} icon={<UserCheck size={12} />}>Reactivate</Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      )}
      <p className="mt-3 flex items-center gap-1.5 text-[11px] text-brand-muted"><UserX size={12} /> Super admin accounts cannot be suspended from this console.</p>
    </div>
  );
}
