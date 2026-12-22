import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Eye, EyeOff, Lock } from 'lucide-react';
import { Logo } from '../../components/Layouts';
import { Alert, Badge, Button, Field, TextInput } from '../../components/ui';
import { post } from '../../lib/api';
import { useToast } from '../../contexts/ToastContext';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const toast = useToast();
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!token) return setError('Reset token is missing from the link.');
    if (password.length < 8) return setError('Password must be at least 8 characters.');
    if (password !== confirm) return setError('Passwords do not match.');
    setBusy(true);
    try {
      await post('/auth/reset-password', { token, new_password: password });
      setDone(true);
      toast.success('Password updated.');
    } catch (err: any) {
      setError(err?.message ?? 'Could not reset password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-brand-bg">
      <header className="border-b border-brand-line bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <Link to="/login" className="text-sm font-semibold text-brand-muted no-underline hover:text-brand-primary">
            Sign in
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
        <div className="card p-6 sm:p-7">
          <Badge tone="green">Set new password</Badge>
          <h1 className="mt-3 text-2xl font-extrabold text-brand-deep">Choose a new password</h1>

          {done ? (
            <div className="mt-5 grid gap-4">
              <Alert tone="success" title="Password updated">
                Your password has been changed. Sign in with your new credentials.
              </Alert>
              <Button onClick={() => navigate('/login')} icon={<CheckCircle2 size={15} />}>
                Go to sign in
              </Button>
            </div>
          ) : (
            <form className="mt-5 grid gap-4" onSubmit={submit}>
              {error && <Alert tone="danger">{error}</Alert>}
              {!token && (
                <Alert tone="warning" title="Missing token">
                  Open this page from a valid reset link or{' '}
                  <Link to="/forgot-password" className="font-bold underline">
                    request a new one
                  </Link>
                  .
                </Alert>
              )}
              <Field label="New password" required hint="At least 8 characters">
                <div className="relative">
                  <Lock size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-brand-muted" />
                  <TextInput
                    type={show ? 'text' : 'password'}
                    className="px-9"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    minLength={8}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShow((v) => !v)}
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-brand-muted"
                    aria-label="Toggle password visibility"
                  >
                    {show ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </Field>
              <Field label="Confirm new password" required>
                <TextInput
                  type={show ? 'text' : 'password'}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  minLength={8}
                  required
                />
              </Field>
              <Button type="submit" loading={busy} disabled={!token} className="w-full">
                Reset password <ArrowRight size={15} />
              </Button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
