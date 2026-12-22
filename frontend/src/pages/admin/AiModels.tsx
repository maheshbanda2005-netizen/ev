import { Activity, AlertTriangle, BrainCircuit, Cpu, Database, FlaskConical, ShieldAlert, Sparkles } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get } from '../../lib/api';
import { formatDateTime, num } from '../../lib/format';
import { Donut } from '../../components/charts';
import { Alert, Badge, Card, CardTitle, EmptyState, PageHeader, PageLoader, StatCard, TableWrap } from '../../components/ui';

export default function AdminAiModels() {
  const { data, loading, error } = useApi(() => get<any>('/admin/ai-models'), []);

  if (loading) return <PageLoader label="Loading AI model status…" />;
  if (error || !data) return <EmptyState title="Could not load AI monitoring" text={error ?? 'Try again.'} />;

  const info = data.model_info ?? {};
  const metrics = info.soh_model?.metrics ?? {};
  const importances = Object.entries(info.soh_model?.feature_importances ?? {}).sort((a: any, b: any) => b[1] - a[1]).slice(0, 8);
  const risk = (data.by_risk ?? []).map((r: any) => ({ name: r.risk_level, value: r.count }));
  const versions = (data.by_version ?? []).map((v: any) => ({ name: v.model_version.length > 24 ? `${v.model_version.slice(0, 24)}…` : v.model_version, value: v.count }));
  const sources = (data.by_source ?? []).map((s: any) => ({ name: String(s.data_source ?? 'unknown').replace('_', ' '), value: s.count }));

  return (
    <div>
      <PageHeader
        title="AI model monitoring"
        subtitle="What the battery AI service is running, how it was trained and what it has predicted."
        actions={<Badge tone={info.online ? 'green' : 'amber'}><span className="h-1.5 w-1.5 rounded-full bg-current" /> {info.online ? 'Python AI service online' : 'Node fallback mode'}</Badge>}
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Predictions" value={data.stats.total_predictions} icon={<BrainCircuit size={18} />} />
        <StatCard label="Anomalies flagged" value={data.stats.anomalies} icon={<ShieldAlert size={18} />} tone="amber" />
        <StatCard label="High / critical risk" value={data.stats.high_risk} icon={<Activity size={18} />} tone="red" />
        <StatCard label="Avg confidence" value={`${Math.round((data.stats.avg_confidence ?? 0) * 100)}%`} sub={`Avg SOH ${num(data.stats.avg_soh, 1)}% · ${data.stats.fallback_count} fallback`} icon={<Sparkles size={18} />} tone="blue" />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <CardTitle title="Active models" subtitle="Version identifiers stored with every prediction" icon={<Cpu size={18} />} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-brand-line bg-[#fafcfb] p-3.5">
              <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">SOH estimation</p>
              <p className="mt-1 font-mono text-[12px] font-bold break-all text-brand-deep">{info.model_version ?? '—'}</p>
              <p className="text-[11px] text-brand-muted">{info.soh_model?.algorithm ?? '—'}</p>
              {info.trained_at && <p className="mt-1 text-[10px] text-brand-muted">trained {formatDateTime(info.trained_at)}</p>}
            </div>
            <div className="rounded-xl border border-brand-line bg-[#fafcfb] p-3.5">
              <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">Anomaly detection</p>
              <p className="mt-1 font-mono text-[12px] font-bold break-all text-brand-deep">{info.anomaly_model_version ?? '—'}</p>
              <p className="text-[11px] text-brand-muted">{info.anomaly_model?.algorithm ?? '—'}</p>
              {info.anomaly_model?.contamination != null && <p className="mt-1 text-[10px] text-brand-muted">contamination {info.anomaly_model.contamination}</p>}
            </div>
          </div>
          {Object.keys(metrics).length > 0 && (
            <div className="mt-3 grid grid-cols-3 gap-2.5">
              {[
                { k: 'test_mae_pct', label: 'MAE', suffix: '%' },
                { k: 'test_rmse_pct', label: 'RMSE', suffix: '%' },
                { k: 'test_r2', label: 'R²', suffix: '' },
              ].map((m) => metrics[m.k] != null && (
                <div key={m.k} className="rounded-xl border border-brand-line p-3 text-center">
                  <p className="text-lg font-extrabold text-brand-deep">{num(metrics[m.k], 3)}{m.suffix}</p>
                  <p className="text-[10px] font-semibold tracking-wide text-brand-muted uppercase">{m.label}</p>
                </div>
              ))}
            </div>
          )}
          {info.dataset && (
            <Alert tone="warning" title="Synthetic training data" className="mt-3">
              {info.dataset.description ?? 'The demo models are trained on a synthetic physics-inspired dataset.'}
              <span className="mt-1 block text-[10px]">Dataset: {info.dataset.name ?? '—'} · synthetic = {String(info.dataset.is_synthetic ?? true)}</span>
            </Alert>
          )}
          {importances.length > 0 && (
            <div className="mt-3">
              <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">Top feature importances</p>
              <div className="mt-1.5 grid gap-1.5">
                {importances.map(([k, v]: any) => (
                  <div key={k} className="flex items-center gap-2 text-xs">
                    <span className="w-40 shrink-0 truncate font-mono text-[10px] text-brand-muted">{k}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#e6eeea]"><div className="h-full rounded-full bg-brand-primary" style={{ width: `${Math.max(2, Math.round(v * 100))}%` }} /></div>
                    <span className="w-10 text-right font-semibold text-brand-deep">{(v * 100).toFixed(1)}%</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        <div className="grid content-start gap-5">
          <Card>
            <CardTitle title="Risk distribution" icon={<Activity size={18} />} />
            {risk.length === 0 ? <EmptyState title="No predictions yet" /> : <Donut data={risk} centerLabel="predictions" centerValue={String(risk.reduce((s: number, r: any) => s + Number(r.value), 0))} />}
          </Card>
          <Card>
            <CardTitle title="Model versions in use" icon={<Cpu size={18} />} />
            {versions.length === 0 ? <p className="text-sm text-brand-muted">No predictions stored yet.</p> : <Donut data={versions} centerLabel="runs" centerValue={String(versions.reduce((s: number, v: any) => s + Number(v.value), 0))} />}
          </Card>
          <Card>
            <CardTitle title="Reading sources analysed" icon={<Database size={18} />} />
            {sources.length === 0 ? <p className="text-sm text-brand-muted">No predictions stored yet.</p> : <Donut data={sources} />}
          </Card>
          <div className="flex items-start gap-2 rounded-xl border border-brand-line bg-white px-4 py-3 text-[11px] leading-relaxed text-brand-muted">
            <FlaskConical size={14} className="mt-0.5 shrink-0 text-brand-primary" />
            These metrics come from a held-out synthetic test set. They show the pipeline works end to end; they do not establish real-world battery accuracy.
          </div>
        </div>
      </div>

      <Card className="mt-5">
        <CardTitle title="Recent predictions" subtitle="Newest first · 20 latest" icon={<BrainCircuit size={18} />} />
        <TableWrap>
          <thead><tr><th>Created</th><th>Vehicle</th><th>Owner</th><th>SOH est.</th><th>Measured</th><th>Risk</th><th>Anomaly score</th><th>Source</th><th>Model</th></tr></thead>
          <tbody>
            {data.recent.map((p: any) => (
              <tr key={p.id}>
                <td className="whitespace-nowrap text-[10px]">{formatDateTime(p.created_at)}</td>
                <td><p className="text-xs font-semibold">{p.brand} {p.model}</p><p className="text-[10px] text-brand-muted">{p.registration_number}</p></td>
                <td className="text-[11px]">{p.owner_name}</td>
                <td className="text-xs font-bold">{num(p.soh_estimate, 1)}%</td>
                <td className="text-xs">{p.soh_measured != null ? `${num(p.soh_measured, 1)}%` : '—'}</td>
                <td><Badge tone={['high', 'critical'].includes(p.risk_level) ? 'red' : p.risk_level === 'moderate' ? 'amber' : 'green'}>{p.risk_level}</Badge></td>
                <td className="tabular-nums text-xs">
                  <span className="inline-flex items-center gap-1">
                    {num(p.anomaly_score, 2)}
                    {p.is_anomaly ? <AlertTriangle size={14} className="text-amber-600" aria-label="Anomaly detected" /> : null}
                  </span>
                </td>
                <td className="text-[10px]">{String(p.data_source).replace('_', ' ').toLowerCase()}</td>
                <td className="max-w-[160px] truncate font-mono text-[10px] text-brand-muted" title={p.model_version}>{p.model_version}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      </Card>

      <p className="mt-3 text-[11px] leading-relaxed text-brand-muted">The AI service is a demonstration. It is decision support for maintenance planning, not a certified battery safety diagnosis. If the Python service is offline the API falls back to a deterministic analyzer and labels the engine as node_fallback.</p>
    </div>
  );
}
