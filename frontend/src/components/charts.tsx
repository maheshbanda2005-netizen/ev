import type { ReactNode } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { cx } from './ui';

const GRID = '#e6ecf5';
const AXIS = '#64748b';
const TOOLTIP_STYLE = {
  borderRadius: 12,
  border: '1px solid #dbe4f0',
  boxShadow: '0 10px 30px -12px rgba(20,33,61,0.2)',
  fontSize: 12,
  fontFamily: 'Geist, Inter, sans-serif',
};

export const CHART_COLORS = ['#2563eb', '#16a36a', '#d97706', '#0d9488', '#7c3aed', '#dc2626', '#64748b'];

const SEMANTIC_COLORS: Record<string, string> = {
  low: '#16a36a',
  moderate: '#d97706',
  high: '#dc2626',
  critical: '#991b1b',
  COMPLETED: '#16a36a',
  APPROVED: '#16a36a',
  PAID: '#16a36a',
  SERVICE: '#16a36a',
  CHARGING: '#2563eb',
  PENDING: '#d97706',
  CANCELLED: '#94a3b8',
  REJECTED: '#dc2626',
};

export interface SeriesDef {
  key: string;
  name: string;
  color?: string;
  /** Stacked bars/areas */
  stackId?: string;
}

function fmtAxis(v: number): string {
  if (Math.abs(v) >= 1000) return `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k`;
  return String(v);
}

export function ChartBox({ height = 240, children }: { height?: number; children: ReactNode }) {
  return (
    <div style={{ width: '100%', height }} className="min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        {children as any}
      </ResponsiveContainer>
    </div>
  );
}

export function AreaTrend({
  data,
  xKey,
  series,
  height = 240,
  valueFormatter,
  stacked,
}: {
  data: Array<Record<string, any>>;
  xKey: string;
  series: SeriesDef[];
  height?: number;
  valueFormatter?: (v: number) => string;
  stacked?: boolean;
}) {
  return (
    <ChartBox height={height}>
      <AreaChart data={data} margin={{ top: 10, right: 12, left: -8, bottom: 0 }}>
        <defs>
          {series.map((s, i) => (
            <linearGradient key={s.key} id={`grad-${s.key}-${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color ?? CHART_COLORS[i % CHART_COLORS.length]} stopOpacity={0.28} />
              <stop offset="100%" stopColor={s.color ?? CHART_COLORS[i % CHART_COLORS.length]} stopOpacity={0.02} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
        <XAxis dataKey={xKey} tick={{ fontSize: 11, fill: AXIS }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 11, fill: AXIS }} axisLine={false} tickLine={false} tickFormatter={fmtAxis} width={46} />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          formatter={(value: any, name: any) => [valueFormatter ? valueFormatter(Number(value)) : Number(value).toLocaleString('en-IN'), name]}
        />
        {series.map((s, i) => (
          <Area
            key={s.key}
            type="monotone"
            dataKey={s.key}
            name={s.name}
            stackId={stacked ? '1' : s.stackId}
            stroke={s.color ?? CHART_COLORS[i % CHART_COLORS.length]}
            strokeWidth={2.2}
            fill={`url(#grad-${s.key}-${i})`}
            dot={{ r: 2.5, strokeWidth: 0, fill: s.color ?? CHART_COLORS[i % CHART_COLORS.length] }}
            activeDot={{ r: 4 }}
          />
        ))}
      </AreaChart>
    </ChartBox>
  );
}

export function BarSeries({
  data,
  xKey,
  series,
  height = 240,
  valueFormatter,
  stacked,
  horizontal,
  layout,
}: {
  data: Array<Record<string, any>>;
  xKey: string;
  series: SeriesDef[];
  height?: number;
  valueFormatter?: (v: number) => string;
  stacked?: boolean;
  horizontal?: boolean;
  layout?: 'vertical' | 'horizontal';
}) {
  const isVertical = horizontal || layout === 'vertical';
  return (
    <ChartBox height={height}>
      <BarChart
        data={data}
        layout={isVertical ? 'vertical' : 'horizontal'}
        margin={{ top: 8, right: 14, left: isVertical ? 6 : -8, bottom: 0 }}
        barCategoryGap={isVertical ? '22%' : '28%'}
      >
        <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={isVertical} horizontal={!isVertical} />
        {isVertical ? (
          <>
            <XAxis type="number" tick={{ fontSize: 11, fill: AXIS }} axisLine={false} tickLine={false} tickFormatter={fmtAxis} />
            <YAxis type="category" dataKey={xKey} tick={{ fontSize: 11, fill: AXIS }} axisLine={false} tickLine={false} width={118} />
          </>
        ) : (
          <>
            <XAxis dataKey={xKey} tick={{ fontSize: 11, fill: AXIS }} axisLine={false} tickLine={false} interval={0} />
            <YAxis tick={{ fontSize: 11, fill: AXIS }} axisLine={false} tickLine={false} tickFormatter={fmtAxis} width={44} />
          </>
        )}
        <Tooltip
          cursor={{ fill: 'rgba(22,163,106,0.06)' }}
          contentStyle={TOOLTIP_STYLE}
          formatter={(value: any, name: any) => [valueFormatter ? valueFormatter(Number(value)) : Number(value).toLocaleString('en-IN'), name]}
        />
        {series.map((s, i) => (
          <Bar
            key={s.key}
            dataKey={s.key}
            name={s.name}
            stackId={stacked ? '1' : s.stackId}
            fill={s.color ?? CHART_COLORS[i % CHART_COLORS.length]}
            radius={stacked ? ([0, 0, 0, 0] as any) : isVertical ? ([0, 6, 6, 0] as any) : ([6, 6, 0, 0] as any)}
            maxBarSize={38}
          />
        ))}
      </BarChart>
    </ChartBox>
  );
}

export function LineTrend({
  data,
  xKey,
  series,
  height = 220,
  valueFormatter,
  domain,
}: {
  data: Array<Record<string, any>>;
  xKey: string;
  series: SeriesDef[];
  height?: number;
  valueFormatter?: (v: number) => string;
  domain?: [any, any];
}) {
  return (
    <ChartBox height={height}>
      <LineChart data={data} margin={{ top: 10, right: 14, left: -8, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
        <XAxis dataKey={xKey} tick={{ fontSize: 10, fill: AXIS }} axisLine={false} tickLine={false} minTickGap={24} />
        <YAxis tick={{ fontSize: 11, fill: AXIS }} axisLine={false} tickLine={false} width={44} domain={domain} tickFormatter={fmtAxis} />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          formatter={(value: any, name: any) => [valueFormatter ? valueFormatter(Number(value)) : Number(value).toLocaleString('en-IN'), name]}
        />
        {series.map((s, i) => (
          <Line
            key={s.key}
            type="monotone"
            dataKey={s.key}
            name={s.name}
            stroke={s.color ?? CHART_COLORS[i % CHART_COLORS.length]}
            strokeWidth={2.2}
            dot={{ r: 2.5, strokeWidth: 0, fill: s.color ?? CHART_COLORS[i % CHART_COLORS.length] }}
            activeDot={{ r: 4.5 }}
            connectNulls
          />
        ))}
      </LineChart>
    </ChartBox>
  );
}

export function Donut({
  data,
  height = 200,
  labelKey = 'name',
  valueKey = 'value',
  colors,
  centerLabel,
  centerValue,
  valueFormatter,
}: {
  data: Array<Record<string, any>>;
  height?: number;
  labelKey?: string;
  valueKey?: string;
  colors?: string[];
  centerLabel?: string;
  centerValue?: string;
  valueFormatter?: (v: number) => string;
}) {
  const palette = colors ?? CHART_COLORS;
  const total = data.reduce((s, d) => s + Number(d[valueKey] ?? 0), 0);
  const colorFor = (entry: Record<string, any>, i: number) => {
    if (entry.color) return entry.color;
    const raw = String(entry[labelKey] ?? '');
    return SEMANTIC_COLORS[raw] ?? SEMANTIC_COLORS[raw.toUpperCase()] ?? palette[i % palette.length];
  };

  return (
    <div>
      <div className="relative" style={{ height }}>
        <ChartBox height={height}>
          <PieChart>
            <Pie
              data={data}
              dataKey={valueKey}
              nameKey={labelKey}
              innerRadius="64%"
              outerRadius="88%"
              paddingAngle={2}
              stroke="#ffffff"
              strokeWidth={2}
            >
              {data.map((entry, i) => (
                <Cell key={i} fill={colorFor(entry, i)} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              formatter={(value: any) => [valueFormatter ? valueFormatter(Number(value)) : Number(value).toLocaleString('en-IN'), '']}
            />
          </PieChart>
        </ChartBox>
        {(centerValue || centerLabel) && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            {centerValue && <span className="tabular-nums text-xl font-extrabold text-brand-deep">{centerValue}</span>}
            {centerLabel && <span className="mt-0.5 text-[11px] font-medium text-brand-muted">{centerLabel}</span>}
          </div>
        )}
      </div>
      <ul className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
        {data.map((d, i) => (
          <li key={String(d[labelKey])} className="flex min-w-0 items-center gap-2 text-xs text-brand-muted">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colorFor(d, i) }} />
            <span className="truncate capitalize">{String(d[labelKey]).toLowerCase()}</span>
            <span className="tabular-nums ml-auto font-semibold text-brand-deep">
              {total > 0 ? `${Math.round((Number(d[valueKey]) / total) * 100)}%` : '0%'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Tiny inline sparkline for stat cards and tables. */
export function Sparkline({ data, dataKey = 'value', color = '#16a36a', height = 44 }: { data: Array<Record<string, any>>; dataKey?: string; color?: string; height?: number }) {
  if (!data.length) return <div style={{ height }} className={cx('rounded-lg bg-[#f4f7f5]')} />;
  return (
    <ChartBox height={height}>
      <AreaChart data={data} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id={`spark-${dataKey}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.3} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <Area type="monotone" dataKey={dataKey} stroke={color} strokeWidth={2} fill={`url(#spark-${dataKey})`} dot={false} isAnimationActive={false} />
      </AreaChart>
    </ChartBox>
  );
}
