import { useRef, useState } from 'react';
import { AlertTriangle, Camera, FileText, FlaskConical, Info, Loader2, ShieldAlert, Trash2, Upload } from 'lucide-react';
import { uploadFile } from '../lib/api';
import { useToast } from '../contexts/ToastContext';
import { Alert, cx } from './ui';

/**
 * Safety guidance shown next to every AI result. These are prudent, generic EV battery
 * safety steps — high temperature and cell imbalance must always be taken seriously,
 * regardless of what a statistical model says.
 */
export function SafetyInstructions({ compact = false }: { compact?: boolean }) {
  const steps = [
    'Stop charging immediately and park away from combustible materials and buildings.',
    'Do not drive the vehicle if you see swelling, smoke, hissing, a burning smell, or a sharply rising temperature.',
    'Let the pack cool down naturally in a shaded, ventilated area. Do not douse lithium packs with water.',
    'If smoke, fire or visible swelling occurs, move people away and call emergency services (112 in India).',
    'Have the pack inspected by a qualified EV technician before resuming normal charging or use.',
  ];
  return (
    <div className="rounded-2xl border border-red-200 bg-red-50/70 p-4">
      <div className="flex items-start gap-2.5">
        <ShieldAlert size={18} className="mt-0.5 shrink-0 text-red-600" />
        <div className="min-w-0">
          <p className="text-sm font-bold text-red-900">High temperature or cell imbalance — safety first</p>
          {compact ? (
            <p className="mt-1 text-[13px] leading-relaxed text-red-900/85">
              Stop charging and avoid driving if the pack is hot, swollen, smoking or smells unusual. Cool the pack in a shaded, ventilated area and have a qualified technician inspect it. In an emergency, move people away and call 112.
            </p>
          ) : (
            <>
              <p className="mt-1 text-[13px] leading-relaxed text-red-900/85">
                A simulated or AI-detected thermal / imbalance flag is a prompt for precautions — never a substitute for a physical inspection.
              </p>
              <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-[13px] leading-relaxed text-red-900/90">
                {steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function AiDisclaimer({ className }: { className?: string }) {
  return (
    <div className={cx('flex items-start gap-2.5 rounded-xl border border-brand-line bg-[#f8faf9] px-4 py-3 text-[12.5px] leading-relaxed text-brand-muted', className)}>
      <Info size={16} className="mt-0.5 shrink-0 text-brand-primary" />
      <p>
        <strong className="font-semibold text-brand-deep">Decision support, not a certified diagnosis.</strong> AI estimates are statistical predictions from the battery readings supplied.
        Demo model trained on synthetic data; simulated readings are illustrative and do not describe a real battery. Always confirm with a qualified technician.
      </p>
    </div>
  );
}

export function DemoBanner({ children, tone = 'amber', className }: { children?: React.ReactNode; tone?: 'amber' | 'info'; className?: string }) {
  return (
    <div
      className={cx(
        'flex items-start gap-2.5 rounded-xl border px-4 py-3 text-[12.5px] leading-relaxed',
        tone === 'amber' ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-blue-200 bg-blue-50 text-blue-900',
        className,
      )}
    >
      <FlaskConical size={16} className="mt-0.5 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

export const SAFETY_SCENARIOS = [
  { value: 'normal', label: 'Normal usage', desc: 'Gentle wear, healthy temperature' },
  { value: 'hot', label: 'High temperature', desc: 'Thermal stress around 65 °C' },
  { value: 'imbalance', label: 'Cell imbalance', desc: 'Wide cell voltage spread' },
  { value: 'degraded', label: 'Accelerated degradation', desc: 'Fast SOH loss, high resistance' },
] as const;

export type SimScenario = (typeof SAFETY_SCENARIOS)[number]['value'];

/** Uploads a single image/PDF to /api/uploads and returns its public URL. */
export function PhotoUploader({ values, onChange, max = 6 }: { values: string[]; onChange: (next: string[]) => void; max?: number }) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const handle = async (files: FileList | null) => {
    if (!files || !files.length) return;
    setBusy(true);
    try {
      const next = [...values];
      for (const file of Array.from(files).slice(0, max - values.length)) {
        const uploaded = await uploadFile(file);
        next.push(uploaded.url);
      }
      onChange(next);
      toast.success('Photo uploaded.');
    } catch (err: any) {
      toast.error(err?.message ?? 'Upload failed.');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {values.map((url) => (
          <div key={url} className="group relative h-20 w-20 overflow-hidden rounded-xl border border-brand-line bg-[#f4f7f5]">
            {/\.pdf($|\?)/i.test(url) ? (
              <a href={url} target="_blank" rel="noreferrer" className="flex h-full w-full flex-col items-center justify-center gap-1 text-[10px] font-bold text-brand-muted no-underline">
                <FileText size={20} className="text-brand-primary" /> PDF
              </a>
            ) : (
              <img src={url} alt="Inspection upload" className="h-full w-full object-cover" />
            )}
            <button
              type="button"
              onClick={() => onChange(values.filter((u) => u !== url))}
              className="absolute top-0.5 right-0.5 rounded-full bg-black/60 px-1.5 text-xs text-white opacity-0 transition group-hover:opacity-100"
              aria-label="Remove photo"
            >
              ×
            </button>
          </div>
        ))}
        {values.length < max && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={busy}
            className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[#b9cfc7] bg-[#f8faf9] text-[11px] font-semibold text-brand-muted transition hover:border-brand-primary hover:text-brand-primary"
          >
            {busy ? <Loader2 size={18} className="spin" /> : <Camera size={18} />}
            {busy ? 'Uploading' : 'Add photo'}
          </button>
        )}
      </div>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf" multiple className="hidden" onChange={(e) => void handle(e.target.files)} />
      <p className="mt-1.5 text-[11px] text-brand-muted">JPG, PNG, WEBP, HEIC or PDF · up to 5 MB each · {values.length}/{max} attached</p>
    </div>
  );
}

/** Small helper for risky actions where a simple inline confirm is clearer than window.confirm. */
export function InlineConfirm({
  label,
  onConfirm,
  busy,
  danger,
  ariaLabel,
}: {
  label: string;
  onConfirm: () => void;
  busy?: boolean;
  danger?: boolean;
  ariaLabel?: string;
}) {
  const [armed, setArmed] = useState(false);
  if (!armed) {
    return (
      <button
        type="button"
        className={cx('btn btn-sm', danger ? 'btn-outline text-red-600 hover:border-red-200 hover:bg-red-50' : 'btn-outline')}
        onClick={() => setArmed(true)}
        aria-label={ariaLabel ?? (label || 'Remove')}
        title={ariaLabel ?? (label || 'Remove')}
      >
        {danger ? <Trash2 size={13} /> : <AlertTriangle size={13} />} {label}
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-xs">
      <span className="font-semibold text-amber-900">Sure?</span>
      <button
        type="button"
        className={cx('btn btn-sm', danger ? 'btn-danger' : 'btn-primary')}
        disabled={busy}
        onClick={() => {
          setArmed(false);
          onConfirm();
        }}
      >
        {busy ? 'Working…' : 'Confirm'}
      </button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setArmed(false)}>
        Cancel
      </button>
    </span>
  );
}

export { Upload };
