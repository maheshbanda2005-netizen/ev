import {
  useEffect,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { AlertTriangle, Check, CheckCircle2, Inbox, Info, Loader2, Search, ShieldAlert, Star, X, XCircle } from 'lucide-react';
import { statusMeta } from '../lib/format';

export const cx = clsx;

// ---------------------------------------------------------------- Button
type ButtonVariant = 'primary' | 'dark' | 'outline' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
}

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: 'btn-primary',
  dark: 'btn-dark',
  outline: 'btn-outline',
  ghost: 'btn-ghost',
  danger: 'btn-danger',
};

export function Button({ variant = 'primary', size = 'md', loading, icon, className, children, disabled, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={cx('btn', VARIANT_CLASS[variant], size === 'sm' && 'btn-sm', size === 'lg' && 'btn-lg', className)}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Loader2 size={16} className="spin" /> : icon}
      {children}
    </button>
  );
}

// ---------------------------------------------------------------- Card
export function Card({
  children,
  className,
  padding = true,
  interactive = false,
  depth3d = false,
}: {
  children: ReactNode;
  className?: string;
  padding?: boolean;
  interactive?: boolean;
  depth3d?: boolean;
}) {
  return <div className={cx('card', padding && 'card-pad', interactive && 'card-interactive', depth3d && 'card-3d', className)}>{children}</div>;
}

export function CardTitle({ title, subtitle, action, icon }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-start gap-3">
        {icon && (
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-brand-line/80 bg-[#f7faf8] text-brand-primary" aria-hidden="true">
            {icon}
          </div>
        )}
        <div>
          <h3 className="font-display text-base font-bold text-brand-deep">{title}</h3>
          {subtitle && <p className="mt-0.5 text-sm text-brand-muted">{subtitle}</p>}
        </div>
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- Badges
const TONE_CLASS: Record<string, string> = {
  green: 'badge-green',
  amber: 'badge-amber',
  red: 'badge-red',
  blue: 'badge-blue',
  gray: 'badge-gray',
  deep: 'badge-deep',
};

export function Badge({ tone = 'gray', children, className }: { tone?: string; children: ReactNode; className?: string }) {
  return <span className={cx('badge', TONE_CLASS[tone] ?? TONE_CLASS.gray, className)}>{children}</span>;
}

export function StatusBadge({ status, className }: { status?: string | null; className?: string }) {
  const meta = statusMeta(status);
  return (
    <Badge tone={meta.tone} className={className}>
      {meta.label}
    </Badge>
  );
}

export function StarRating({ value, size = 14 }: { value: number; size?: number }) {
  const rounded = Math.max(0, Math.min(5, Math.round(value)));
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          size={size}
          className={n <= rounded ? 'fill-amber-400 text-amber-500' : 'text-[#d2ddd8]'}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

export function InlineRating({ value, size = 14 }: { value: number | string; size?: number }) {
  return (
    <span className="tabular-nums inline-flex items-center gap-1 font-semibold">
      <Star size={size} className="fill-amber-400 text-amber-500" aria-hidden="true" />
      <span>{value}</span>
    </span>
  );
}

// ---------------------------------------------------------------- Form fields
export function Field({
  label,
  hint,
  error,
  required,
  children,
  className,
}: {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      {label && (
        <label className="label">
          {label}
          {required && <span className="text-red-500"> *</span>}
        </label>
      )}
      {children}
      {hint && !error && <p className="mt-1 text-xs text-brand-muted">{hint}</p>}
      {error && <p className="mt-1 text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}

export function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const { className, ...rest } = props;
  return <input className={cx('input', className)} {...rest} />;
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search…',
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={cx('relative', className)}>
      <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-brand-muted" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="input pr-8 pl-9"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-brand-muted transition hover:bg-black/5 hover:text-brand-deep"
          aria-label="Clear search"
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  const { className, ...rest } = props;
  return <select className={cx('select', className)} {...rest} />;
}

export function TextArea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const { className, ...rest } = props;
  return <textarea className={cx('textarea', className)} {...rest} />;
}

// ---------------------------------------------------------------- Alert
const ALERT_STYLES: Record<string, { box: string; icon: ReactNode }> = {
  info: { box: 'border-blue-200 bg-blue-50/90 text-blue-950', icon: <Info size={18} className="text-blue-600" /> },
  warning: { box: 'border-amber-200 bg-amber-50/90 text-amber-950', icon: <AlertTriangle size={18} className="text-amber-600" /> },
  success: { box: 'border-emerald-200 bg-emerald-50/90 text-emerald-950', icon: <CheckCircle2 size={18} className="text-emerald-600" /> },
  danger: { box: 'border-red-200 bg-red-50/90 text-red-950', icon: <ShieldAlert size={18} className="text-red-600" /> },
};

export function Alert({
  tone = 'info',
  title,
  children,
  className,
  action,
}: {
  tone?: 'info' | 'warning' | 'success' | 'danger';
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
  action?: ReactNode;
}) {
  const style = ALERT_STYLES[tone];
  return (
    <div className={cx('flex items-start gap-3 rounded-xl border px-4 py-3 text-sm', style.box, className)}>
      <div className="mt-0.5 shrink-0">{style.icon}</div>
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={cx('leading-relaxed', title && 'mt-0.5 opacity-90')}>{children}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- Modal
export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
  wide,
}: {
  open: boolean;
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handler);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[1000] flex items-end justify-center bg-[#091c17]/55 p-0 backdrop-blur-[3px] sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className={cx(
          'modal-pop flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl border border-brand-line bg-white shadow-2xl sm:rounded-2xl',
          wide ? 'sm:max-w-3xl' : 'sm:max-w-lg',
        )}
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-start justify-between gap-3 border-b border-brand-line bg-white px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-brand-deep">{title}</h2>
            {subtitle && <p className="mt-0.5 text-sm text-brand-muted">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-brand-muted transition hover:bg-black/5 hover:text-brand-deep"
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-brand-line bg-[#f8faf9] px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Feedback
export function Spinner({ className }: { className?: string }) {
  return <Loader2 size={20} className={cx('spin text-brand-primary', className)} />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('skeleton', className)} aria-hidden="true" />;
}

export function PageLoader({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2.5 py-20 text-sm font-medium text-brand-muted">
      <Spinner /> {label}
    </div>
  );
}

export function EmptyState({ title, text, action, icon }: { title: string; text?: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-[#cddad4] bg-[#fbfdfc] px-6 py-10 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-brand-line bg-white text-brand-primary shadow-xs" aria-hidden="true">
        {icon ?? <Inbox size={20} />}
      </div>
      <p className="font-display font-bold text-brand-deep">{title}</p>
      {text && <p className="mt-1 max-w-md text-sm leading-relaxed text-brand-muted">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- Layout bits
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-xl font-bold tracking-tight text-brand-deep sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1 max-w-3xl text-sm text-brand-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  icon,
  tone = 'green',
  to,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon?: ReactNode;
  tone?: 'green' | 'blue' | 'amber' | 'red' | 'deep';
  to?: string;
}) {
  const iconTone: Record<string, string> = {
    green: 'bg-brand-primary-50 text-brand-primary',
    blue: 'bg-blue-50 text-blue-600',
    amber: 'bg-amber-50 text-amber-600',
    red: 'bg-red-50 text-red-600',
    deep: 'bg-brand-deep text-blue-100',
  };
  const body = (
    <div className={cx('card p-5', to && 'card-3d')}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-semibold tracking-wider text-brand-muted uppercase">{label}</p>
        {icon && (
          <div className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]', iconTone[tone])} aria-hidden="true">
            {icon}
          </div>
        )}
      </div>
      <p className="tabular-nums font-display mt-2.5 text-2xl font-bold tracking-tight text-brand-deep sm:text-[26px]">{value}</p>
      {sub && <p className="mt-1 text-xs text-brand-muted">{sub}</p>}
    </div>
  );
  return to ? (
    <Link to={to} className="block no-underline">
      {body}
    </Link>
  ) : (
    body
  );
}

export function Tabs({
  tabs,
  value,
  onChange,
  className,
}: {
  tabs: Array<{ value: string; label: ReactNode; count?: number }>;
  value: string;
  onChange: (v: string) => void;
  className?: string;
}) {
  return (
    <div className={cx('no-scrollbar flex gap-1 overflow-x-auto rounded-xl bg-[#e7efeb] p-1', className)}>
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          onClick={() => onChange(t.value)}
          className={cx(
            'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold whitespace-nowrap transition',
            value === t.value ? 'bg-white text-brand-deep shadow-sm' : 'text-brand-muted hover:text-brand-deep',
          )}
        >
          {t.label}
          {t.count !== undefined && (
            <span
              className={cx(
                'tabular-nums rounded-full px-1.5 py-0.5 text-[10px]',
                value === t.value ? 'bg-brand-primary-50 text-brand-primary-600' : 'bg-black/5',
              )}
            >
              {t.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

export function ProgressBar({ value, tone = 'green' }: { value: number; tone?: 'green' | 'amber' | 'red' | 'blue' }) {
  const colors: Record<string, string> = {
    green: 'bg-brand-primary',
    amber: 'bg-amber-500',
    red: 'bg-red-500',
    blue: 'bg-blue-500',
  };
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-[#e6eeea]">
      <div className={cx('h-full rounded-full transition-all duration-300', colors[tone])} style={{ width: `${v}%` }} />
    </div>
  );
}

export function KeyValue({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <dt className="text-[11px] font-semibold tracking-wide text-brand-muted uppercase">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium break-words text-brand-ink">{children}</dd>
    </div>
  );
}

export function TableWrap({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx('overflow-x-auto rounded-xl border border-brand-line bg-white', className)}>
      <table className="data-table">{children}</table>
    </div>
  );
}

// ---------------------------------------------------------------- SOH Ring Gauge
export function SohGauge({
  value,
  riskLevel,
  size = 136,
  subtitle = 'SOH estimate',
  footer,
}: {
  value?: number | null;
  riskLevel?: string | null;
  size?: number;
  subtitle?: string;
  footer?: ReactNode;
}) {
  const pct = value != null && Number.isFinite(Number(value)) ? Math.max(0, Math.min(100, Number(value))) : 0;
  const ringColor =
    riskLevel === 'high' || riskLevel === 'critical' || (value != null && pct < 70)
      ? '#dc2626'
      : riskLevel === 'moderate' || (value != null && pct < 85)
        ? '#d97706'
        : '#16a36a';
  const innerSize = Math.round(size * 0.8);

  return (
    <div
      className="relative mx-auto flex shrink-0 items-center justify-center rounded-full shadow-inner"
      style={{
        width: size,
        height: size,
        background: `conic-gradient(${ringColor} 0deg ${pct * 3.6}deg, #e5eeea ${pct * 3.6}deg 360deg)`,
      }}
    >
      <div
        className="flex flex-col items-center justify-center rounded-full bg-white shadow-sm"
        style={{ width: innerSize, height: innerSize }}
      >
        <span className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">{subtitle}</span>
        <span className="tabular-nums mt-0.5 text-3xl leading-none font-extrabold text-brand-deep">
          {value != null ? Number(value).toLocaleString('en-IN', { maximumFractionDigits: 1 }) : '—'}
          <span className="text-base font-bold">%</span>
        </span>
        {footer && <div className="mt-1.5">{footer}</div>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 9-Stage Service Workflow Stepper
const WORKFLOW_STAGES = [
  { key: 'PENDING', label: 'Requested' },
  { key: 'CONFIRMED', label: 'Confirmed' },
  { key: 'VEHICLE_RECEIVED', label: 'Received' },
  { key: 'INSPECTION', label: 'Inspection' },
  { key: 'DIAGNOSIS_COMPLETED', label: 'Diagnosed' },
  { key: 'REPAIR_APPROVED', label: 'Approved' },
  { key: 'REPAIR_IN_PROGRESS', label: 'Repairing' },
  { key: 'QUALITY_CHECK', label: 'Quality Check' },
  { key: 'COMPLETED', label: 'Completed' },
] as const;

export function WorkflowStepper({ status, className }: { status: string; className?: string }) {
  if (status === 'CANCELLED' || status === 'REJECTED') {
    return (
      <div className={cx('flex items-center gap-2.5 rounded-2xl border border-red-200 bg-red-50/75 px-4 py-3 text-sm text-red-900', className)}>
        <XCircle size={18} className="shrink-0 text-red-600" />
        <div>
          <span className="font-bold">{status === 'CANCELLED' ? 'Booking cancelled' : 'Booking rejected'}</span>
          <span className="ml-2 text-xs text-red-800/80">This service workflow is closed.</span>
        </div>
      </div>
    );
  }

  const activeIdx = WORKFLOW_STAGES.findIndex((s) => s.key === status);
  return (
    <div className={cx('card p-4', className)}>
      <div className="mb-2.5 flex items-center justify-between text-xs">
        <span className="font-bold text-brand-deep">Service progress</span>
        <span className="tabular-nums font-semibold text-brand-muted">
          Stage {activeIdx >= 0 ? activeIdx + 1 : 1} of {WORKFLOW_STAGES.length}
        </span>
      </div>
      <div className="no-scrollbar flex items-center gap-1 overflow-x-auto pb-1">
        {WORKFLOW_STAGES.map((step, idx) => {
          const done = activeIdx > idx || status === 'COMPLETED';
          const current = activeIdx === idx && status !== 'COMPLETED';
          return (
            <div key={step.key} className="flex min-w-[74px] flex-1 flex-col items-center text-center">
              <div className="flex w-full items-center">
                <div className={cx('h-0.5 flex-1', idx === 0 ? 'bg-transparent' : done || current ? 'bg-brand-primary' : 'bg-[#dce6e1]')} />
                <span
                  className={cx(
                    'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold transition',
                    done
                      ? 'bg-brand-primary text-white'
                      : current
                        ? 'bg-brand-deep text-white ring-4 ring-brand-primary/20'
                        : 'bg-[#e8efec] text-brand-muted',
                  )}
                >
                  {done ? <Check size={12} /> : idx + 1}
                </span>
                <div
                  className={cx(
                    'h-0.5 flex-1',
                    idx === WORKFLOW_STAGES.length - 1 ? 'bg-transparent' : done ? 'bg-brand-primary' : 'bg-[#dce6e1]',
                  )}
                />
              </div>
              <span className={cx('mt-1.5 text-[10px] leading-tight font-semibold', current ? 'text-brand-deep' : done ? 'text-brand-primary-600' : 'text-brand-muted')}>
                {step.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
