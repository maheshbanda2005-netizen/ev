import { useState } from 'react';
import { AlertTriangle, Eye, FileClock, ServerCrash } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { Badge, Button, EmptyState, Modal, PageHeader, PageLoader, SearchInput, Select, Tabs, TableWrap } from '../../components/ui';

export default function AdminAuditLogs() {
  const [tab, setTab] = useState<'audit' | 'errors'>('audit');
  const [action, setAction] = useState('all');
  const [q, setQ] = useState('');
  const { data, loading, error } = useApi(async () => {
    const [audit, errs, health] = await Promise.all([
      get<{ logs: any[]; total: number; actions: string[] }>(`/admin/audit-logs?action=${action}&q=${encodeURIComponent(q)}&limit=300`),
      get<{ logs: any[] }>('/admin/error-logs').catch(() => ({ logs: [] })),
      get<any>('/admin/system-health').catch(() => null),
    ]);
    return { audit, errors: errs.logs, health };
  }, [action, q]);
  const [detail, setDetail] = useState<any | null>(null);

  const logs = data?.audit?.logs ?? [];
  const errorLogs = data?.errors ?? [];
  const health = data?.health;

  return (
    <div>
      <PageHeader
        title="Audit logs & system health"
        subtitle="Append-only security audit trail, server error logs, and live service status."
        actions={
          health ? (
            <Badge tone={health.ai_online ? 'green' : 'amber'}>
              API {health.api} · AI {health.ai_online ? 'online' : 'fallback'} · {errorLogs.length} error(s)
            </Badge>
          ) : undefined
        }
      />

      <Tabs
        className="mb-4 max-w-sm"
        value={tab}
        onChange={(v) => setTab(v as 'audit' | 'errors')}
        tabs={[
          { value: 'audit', label: 'Audit trail', count: data?.audit?.total ?? logs.length },
          { value: 'errors', label: 'Server error logs', count: errorLogs.length },
        ]}
      />

      {tab === 'audit' ? (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_240px] lg:max-w-2xl">
            <SearchInput value={q} onChange={setQ} placeholder="Search actor, action, entity, details…" />
            <Select value={action} onChange={(e) => setAction(e.target.value)}>
              <option value="all">All actions</option>
              {(data?.audit?.actions ?? []).map((a) => (
                <option key={a} value={a}>{a.replace(/_/g, ' ')}</option>
              ))}
            </Select>
          </div>

          {loading ? (
            <PageLoader label="Loading audit trail…" />
          ) : error ? (
            <EmptyState title="Could not load audit logs" text={error} />
          ) : logs.length === 0 ? (
            <EmptyState icon={<FileClock size={22} />} title="No audit entries match" text="Try a different action filter or search term." />
          ) : (
            <TableWrap>
              <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th><th>Details</th><th /></tr></thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="whitespace-nowrap text-[11px]">{formatDateTime(l.created_at)}</td>
                    <td><p className="text-xs font-semibold">{l.actor_name ?? 'system'}</p><p className="text-[10px] text-brand-muted">{l.actor_role ?? '—'}</p></td>
                    <td><Badge tone="blue">{l.action.replace(/_/g, ' ')}</Badge></td>
                    <td className="text-[11px]">{l.entity ?? '—'}<span className="block font-mono text-[9px] text-brand-muted">{l.entity_id ? l.entity_id.slice(0, 12) : ''}</span></td>
                    <td className="max-w-[280px] truncate font-mono text-[10px] text-brand-muted">{l.details ?? '—'}</td>
                    <td><Button size="sm" variant="ghost" icon={<Eye size={12} />} onClick={() => setDetail(l)}>View</Button></td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
          <p className="mt-3 text-[11px] text-brand-muted">Showing {logs.length} of {data?.audit?.total ?? 0} matching entries. Audit logs are append-only in this demo.</p>
        </>
      ) : loading ? (
        <PageLoader label="Loading error logs…" />
      ) : errorLogs.length === 0 ? (
        <EmptyState icon={<ServerCrash size={22} />} title="No unexpected server errors logged" text="Unexpected 500 exceptions are recorded here for platform debugging." />
      ) : (
        <TableWrap>
          <thead><tr><th>When</th><th>Method / Path</th><th>Role</th><th>Message</th><th /></tr></thead>
          <tbody>
            {errorLogs.map((e) => (
              <tr key={e.id}>
                <td className="whitespace-nowrap text-[11px]">{formatDateTime(e.created_at)}</td>
                <td className="font-mono text-xs">{e.method} {e.path}</td>
                <td className="text-xs">{e.user_role ?? 'anonymous'}</td>
                <td className="max-w-[320px] truncate text-xs text-red-700">{e.message}</td>
                <td><Button size="sm" variant="ghost" icon={<AlertTriangle size={12} />} onClick={() => setDetail({ ...e, action: 'HTTP_500', details: e.stack ?? e.message })}>Trace</Button></td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}

      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} title="Log entry" subtitle={detail ? `${detail.action} · ${formatDateTime(detail.created_at)}` : undefined} wide>
        {detail && (
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              {[
                ['Actor', detail.actor_name ?? detail.user_role ?? 'system'],
                ['Role', detail.actor_role ?? detail.user_role ?? '—'],
                ['Entity', detail.entity ?? detail.method ?? '—'],
                ['Entity ID', detail.entity_id ?? detail.path ?? '—'],
              ].map(([k, v]) => <div key={k} className="rounded-lg border border-brand-line px-2.5 py-1.5"><p className="text-[9px] font-bold text-brand-muted uppercase">{k}</p><p className="break-all">{v}</p></div>)}
            </div>
            <div>
              <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">Details / Trace</p>
              <pre className="mt-1 max-h-[320px] overflow-auto rounded-xl bg-[#0f2a24] p-3 text-[11px] leading-relaxed text-emerald-100">{pretty(detail.details)}</pre>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function pretty(value: unknown): string {
  if (value == null) return 'null';
  if (typeof value === 'string') {
    try {
      return JSON.stringify(JSON.parse(value), null, 2);
    } catch {
      return value;
    }
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}
