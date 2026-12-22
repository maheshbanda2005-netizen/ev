import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, Mail } from 'lucide-react';
import { Logo } from '../../components/Layouts';
import { Alert, Badge, Button, Field, TextInput } from '../../components/ui';
import { post } from '../../lib/api';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ message: string; demo_reset_url?: string; demo_notice?: string } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await post<{ message: string; demo_reset_url?: string; demo_notice?: string }>('/auth/forgot-password', {
        email: email.trim(),
      });
      setResult(res);
    } catch (err: any) {
      setError(err?.message ?? 'Could not process request.');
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
            <ArrowLeft size={14} className="mr-1 inline" /> Back to sign in
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
        <div className="card p-6 sm:p-7">
          <Badge tone="green">Account recovery</Badge>
          <h1 className="mt-3 text-2xl font-extrabold text-brand-deep">Forgot your password?</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-brand-muted">
            Enter your account email to generate a 30-minute password reset link.
          </p>

          {result ? (
            <div className="mt-5 grid gap-4">
              <Alert tone="success" title="Reset request processed">
                <p>{result.message}</p>
              </Alert>
              {result.demo_reset_url && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
                  <p className="font-bold">Demo Reset Link</p>
                  <p className="mt-1 text-amber-800">{result.demo_notice}</p>
                  <Link to={result.demo_reset_url} className="btn btn-primary btn-sm mt-3 w-full no-underline">
                    Open reset password page <ArrowRight size={13} />
                  </Link>
                </div>
              )}
              <Link to="/login" className="btn btn-outline btn-sm no-underline">
                <CheckCircle2 size={14} /> Return to sign in
              </Link>
            </div>
          ) : (
            <form className="mt-5 grid gap-4" onSubmit={submit}>
              {error && <Alert tone="danger">{error}</Alert>}
              <Field label="Email address" required>
                <div className="relative">
                  <Mail size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-brand-muted" />
                  <TextInput
                    type="email"
                    className="pl-9"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    required
                  />
                </div>
              </Field>
              <Button type="submit" loading={busy} className="w-full">
                Generate reset link <ArrowRight size={15} />
              </Button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
