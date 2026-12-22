import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  Headphones,
  Lock,
  Mail,
  Package,
  ShieldCheck,
  UserRound,
  Wrench,
  Zap,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { Alert, Button, Field, TextInput } from '../../components/ui';
import { Logo } from '../../components/Layouts';

const DEMO_ACCOUNTS = [
  { role: 'EV owner', icon: UserRound, email: 'arjun@example.com', password: 'Demo@123' },
  { role: 'Service center', icon: Building2, email: 'owner@voltguru.in', password: 'Demo@123' },
  { role: 'Technician', icon: Wrench, email: 'tech@voltguru.in', password: 'Demo@123' },
  { role: 'Charging operator', icon: Zap, email: 'operator@chargehub.in', password: 'Demo@123' },
  { role: 'Spare parts supplier', icon: Package, email: 'supplier@evparts.in', password: 'Demo@123' },
  { role: 'Support agent', icon: Headphones, email: 'support@evcare.in', password: 'Demo@123' },
  { role: 'Super admin', icon: ShieldCheck, email: 'admin@evcare.in', password: 'Admin@123' },
];

export default function Login() {
  const { login, homePath } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [quickBusyEmail, setQuickBusyEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const performLogin = async (loginEmail: string, loginPassword: string) => {
    setError(null);
    const res = await login(loginEmail.trim(), loginPassword);
    if (res.pendingApproval) {
      toast.info('Signed in. Business verification is pending.');
    } else {
      toast.success(`Welcome back, ${res.user.name.split(' ')[0]}.`);
    }
    const target = next && next.startsWith('/') ? next : homePath(res.user.role);
    navigate(target, { replace: true });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await performLogin(email, password);
    } catch (err: any) {
      setError(err?.message ?? 'Check your email and password.');
    } finally {
      setBusy(false);
    }
  };

  const quickSignIn = async (account: (typeof DEMO_ACCOUNTS)[number]) => {
    setEmail(account.email);
    setPassword(account.password);
    setQuickBusyEmail(account.email);
    try {
      await performLogin(account.email, account.password);
    } catch (err: any) {
      setError(err?.message ?? 'Could not sign in.');
    } finally {
      setQuickBusyEmail(null);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-brand-bg">
      <header className="border-b border-brand-line bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <Link to="/" className="text-sm font-semibold text-brand-muted no-underline hover:text-brand-primary">
            ← Home
          </Link>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-5xl flex-1 gap-8 px-4 py-10 sm:px-6 lg:grid-cols-2 lg:items-center lg:py-14">
        <div className="card p-6 sm:p-8">
          <h1 className="font-display text-2xl font-bold text-brand-deep">Sign in</h1>
          <p className="mt-1 text-sm text-brand-muted">Enter your email and password to open your dashboard.</p>

          <form className="mt-6 grid gap-4" onSubmit={submit}>
            {error && <Alert tone="danger">{error}</Alert>}
            <Field label="Email" required>
              <div className="relative">
                <Mail size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-brand-muted" aria-hidden="true" />
                <TextInput
                  type="email"
                  className="pl-9"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                />
              </div>
            </Field>
            <Field label="Password" required>
              <div className="relative">
                <Lock size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-brand-muted" aria-hidden="true" />
                <TextInput
                  type={show ? 'text' : 'password'}
                  className="px-9"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShow((v) => !v)}
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-brand-muted hover:text-brand-deep"
                  aria-label={show ? 'Hide password' : 'Show password'}
                  title={show ? 'Hide password' : 'Show password'}
                >
                  {show ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </Field>
            <div className="flex justify-end">
              <Link to="/forgot-password" className="text-xs font-semibold text-brand-primary-600 no-underline hover:underline">
                Forgot password?
              </Link>
            </div>
            <Button type="submit" loading={busy} size="lg" className="w-full">
              Sign in <ArrowRight size={16} />
            </Button>
          </form>

          <p className="mt-5 text-center text-sm text-brand-muted">
            No account yet?{' '}
            <Link to="/register" className="font-semibold text-brand-primary-600">
              Create one
            </Link>
          </p>
        </div>

        <div className="card-3d bg-[#fbfdfc] p-6 sm:p-8">
          <div className="mb-4 hidden overflow-hidden rounded-xl border border-brand-line sm:block">
            <img src="/images/ev-hero-diagnostic.jpg" alt="EV Care & Charge platform" className="card-3d-img h-28 w-full object-cover" />
          </div>
          <h2 className="font-display text-lg font-bold text-brand-deep">One-click demo sign in</h2>
          <p className="mt-1 text-sm text-brand-muted">Choose a role to open its workspace immediately.</p>
          <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
            {DEMO_ACCOUNTS.map((a) => (
              <button
                key={a.email}
                type="button"
                disabled={busy || quickBusyEmail !== null}
                onClick={() => void quickSignIn(a)}
                className="flex items-center gap-3 rounded-[12px] border border-brand-line bg-white px-3.5 py-3 text-left transition-colors duration-150 hover:border-brand-primary/50 hover:bg-brand-primary-50/35 disabled:opacity-55"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-primary-50 text-brand-primary" aria-hidden="true">
                  <a.icon size={18} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-brand-deep">{a.role}</span>
                  <span className="font-mono block truncate text-[11px] text-brand-muted">
                    {quickBusyEmail === a.email ? 'Signing in…' : a.email}
                  </span>
                </span>
              </button>
            ))}
          </div>
          <p className="mt-4 text-xs text-brand-muted">
            Demo build notice: payments, charging sessions, and synthetic AI data are simulated.
          </p>
        </div>
      </main>
    </div>
  );
}
