import { useState, type FormEvent } from 'react';
import { CheckCircle2, Mail, MapPin, MessageSquareWarning, Phone, Send, ShieldCheck } from 'lucide-react';
import { PublicLayout } from '../../components/Layouts';
import { Alert, Badge, Button, Card, CardTitle, Field, TextArea, TextInput } from '../../components/ui';
import { post } from '../../lib/api';
import { useToast } from '../../contexts/ToastContext';

export default function Contact() {
  const toast = useToast();
  const [form, setForm] = useState({ name: '', email: '', subject: '', message: '' });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await post<{ id: string; message: string }>('/contact', form);
      setSent(res.message || 'Thank you. Our support team will get back to you within one business day.');
      setForm({ name: '', email: '', subject: '', message: '' });
      toast.success('Complaint / message submitted.');
    } catch (err: any) {
      setError(err?.message ?? 'Could not submit your message. Please check the fields and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <section className="border-b border-brand-line bg-white">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <Badge tone="green"><MessageSquareWarning size={12} /> Support &amp; complaints</Badge>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-brand-deep sm:text-4xl">We’re listening — tell us what went wrong</h1>
          <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-brand-muted">
            Questions about battery reports, service bookings, invoices or charging sessions? Submit a complaint or query here. It goes straight to the platform support queue, where admins can review and resolve it.
          </p>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-6 px-4 py-10 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:px-8">
        <Card>
          <CardTitle title="Submit a complaint or query" subtitle="Fields marked * are required. Please do not include passwords or full card numbers." icon={<Send size={18} />} />
          {sent && (
            <Alert tone="success" title="Message received" className="mb-5">
              {sent}
            </Alert>
          )}
          {error && (
            <Alert tone="danger" title="Could not submit" className="mb-5">
              {error}
            </Alert>
          )}
          <form className="grid gap-4" onSubmit={submit}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Your name" required>
                <TextInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} placeholder="e.g. Ananya Sharma" />
              </Field>
              <Field label="Email address" required>
                <TextInput type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required placeholder="you@example.com" />
              </Field>
            </div>
            <Field label="Subject" required>
              <TextInput value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} required minLength={3} placeholder="e.g. Billing query for a simulated charging session" />
            </Field>
            <Field label="Message" required hint="At least 10 characters. Include booking or invoice references if you have them.">
              <TextArea value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} required minLength={10} maxLength={3000} rows={6} placeholder="Describe your issue clearly…" />
            </Field>
            <div className="flex items-center justify-between gap-3">
              <p className="text-[11px] leading-relaxed text-brand-muted">In the demo, complaints are visible to platform admins with status OPEN → IN_REVIEW → RESOLVED.</p>
              <Button type="submit" loading={busy} icon={<Send size={15} />}>Submit</Button>
            </div>
          </form>
        </Card>

        <div className="grid content-start gap-5">
          <Card>
            <CardTitle title="Support channels" icon={<Phone size={18} />} />
            <div className="grid gap-3">
              {[
                { icon: Mail, label: 'Email', value: 'support@evcare.in', note: 'Demo support inbox — responses are simulated.' },
                { icon: Phone, label: 'Phone', value: '+91 40 4000 1234', note: 'Mon–Sat, 9:00 AM – 7:00 PM IST' },
                { icon: MapPin, label: 'Office', value: 'Hitech City, Hyderabad, Telangana', note: 'Prototype address for demonstration.' },
              ].map((c) => (
                <div key={c.label} className="flex items-start gap-3 rounded-xl border border-brand-line bg-[#fafcfb] px-4 py-3">
                  <span className="mt-0.5 rounded-lg bg-brand-primary-50 p-2 text-brand-primary"><c.icon size={16} /></span>
                  <div>
                    <p className="text-[11px] font-bold tracking-wide text-brand-muted uppercase">{c.label}</p>
                    <p className="text-sm font-semibold text-brand-deep">{c.value}</p>
                    <p className="text-[11px] text-brand-muted">{c.note}</p>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardTitle title="What happens after you submit" icon={<ShieldCheck size={18} />} />
            <ol className="grid gap-3">
              {[
                'Your message is stored as a complaint in the platform support queue with status OPEN.',
                'A platform admin reviews it, sets it to IN_REVIEW and records notes.',
                'Once addressed, the admin marks it RESOLVED with a resolution summary.',
              ].map((t, i) => (
                <li key={t} className="flex items-start gap-3 text-sm text-brand-muted">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-primary-50 text-xs font-bold text-brand-primary-600">{i + 1}</span>
                  <span className="leading-relaxed">{t}</span>
                </li>
              ))}
            </ol>
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-brand-line bg-[#f8faf9] px-4 py-3 text-[13px] leading-relaxed text-brand-muted">
              <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-brand-primary" />
              <span><strong className="font-semibold text-brand-deep">For urgent battery safety issues</strong>, do not wait for a reply here — follow the <a href="/safety" className="font-semibold text-brand-primary-600">safety guidance</a> and call emergency services (112) if there is smoke, fire or swelling.</span>
            </div>
          </Card>
        </div>
      </section>
    </PublicLayout>
  );
}
