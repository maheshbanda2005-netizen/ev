import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

type ToastType = 'success' | 'error' | 'info' | 'warning';
interface ToastItem {
  id: number;
  type: ToastType;
  message: string;
}

interface ToastContextValue {
  toast: (message: string, type?: ToastType) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const STYLES: Record<ToastType, { border: string; icon: ReactNode }> = {
  success: { border: '#16a36a', icon: <CheckCircle2 size={18} className="text-emerald-600 shrink-0" /> },
  error: { border: '#dc2626', icon: <XCircle size={18} className="text-red-600 shrink-0" /> },
  warning: { border: '#d97706', icon: <AlertTriangle size={18} className="text-amber-600 shrink-0" /> },
  info: { border: '#2563eb', icon: <Info size={18} className="text-blue-600 shrink-0" /> },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, type: ToastType = 'success') => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setItems((prev) => [...prev.slice(-3), { id, type, message }]);
      window.setTimeout(() => dismiss(id), type === 'error' ? 6500 : 4200);
    },
    [dismiss],
  );

  const value = useMemo<ToastContextValue>(
    () => ({
      toast,
      success: (m) => toast(m, 'success'),
      error: (m) => toast(m, 'error'),
      info: (m) => toast(m, 'info'),
    }),
    [toast],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="fixed top-4 right-4 z-[9999] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2" aria-live="polite">
        {items.map((item) => (
          <div
            key={item.id}
            className="fade-in flex items-start gap-3 rounded-xl border border-brand-line bg-white px-4 py-3 shadow-lg"
            style={{ borderLeft: `4px solid ${STYLES[item.type].border}` }}
            role="status"
          >
            <div className="mt-0.5">{STYLES[item.type].icon}</div>
            <p className="flex-1 text-sm leading-snug text-brand-ink">{item.message}</p>
            <button className="rounded-md p-1 text-brand-muted hover:bg-black/5" onClick={() => dismiss(item.id)} aria-label="Dismiss">
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
