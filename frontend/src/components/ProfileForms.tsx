import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { BellRing, KeyRound, ShieldAlert, Trash2, UserRound } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { del, get, patch, post } from '../lib/api';
import { roleLabel } from '../lib/format';
import { Alert, Button, Card, CardTitle, Field, PageHeader, TextInput, cx } from './ui';

export function ProfileForms() {
  const { me, refresh, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [name, setName] = useState(me?.user.name ?? '');
  const [email, setEmail] = useState(me?.user.email ?? '');
  const [phone, setPhone] = useState(me?.user.phone ?? '');
  const [saving, setSaving] = useState(false);
  const [pwd, setPwd] = useState({ current: '', next: '', confirm: '' });
  const [pwdBusy, setPwdBusy] = useState(false);
  const [delPwd, setDelPwd] = useState('');
  const [delText, setDelText] = useState('');
  const [delBusy, setDelBusy] = useState(false);
  const [prefs, setPrefs] = useState<Record<string, any> | null>(null);
  const [prefsBusy, setPrefsBusy] = useState(false);
  const [deliveryNote, setDeliveryNote] = useState('');

  useEffect(() => {
    get<{ preferences: Record<string, any>; delivery_note: string }>('/notification-preferences')
      .then((res) => {
        setPrefs(res.preferences);
        setDeliveryNote(res.delivery_note);
      })
      .catch(() => undefined);
  }, []);

  const savePrefs = async () => {
    if (!prefs) return;
    setPrefsBusy(true);
    try {
      const payload: Record<string, boolean> = {};
      for (const key of ['in_app', 'email', 'sms', 'whatsapp', 'push', 'booking_updates', 'payment_updates', 'battery_alerts', 'warranty_reminders', 'marketing']) {
        payload[key] = Boolean(prefs[key]);
      }
      const res = await patch<{ preferences: Record<string, any>; delivery_note: string }>('/notification-preferences', payload);
      setPrefs(res.preferences);
      setDeliveryNote(res.delivery_note);
      toast.success('Notification preferences saved.');
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not save notification preferences.');
    } finally {
      setPrefsBusy(false);
    }
  };

  if (!me) return null;

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await patch('/profile', { name: name.trim(), email: email.trim(), phone: phone.trim() });
      await refresh();
      toast.success('Profile updated.');
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not update profile.');
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (pwd.next.length < 8) return toast.error('New password must be at least 8 characters.');
    if (pwd.next !== pwd.confirm) return toast.error('New passwords do not match.');
    setPwdBusy(true);
    try {
      await post('/profile/change-password', { current_password: pwd.current, new_password: pwd.next });
      setPwd({ current: '', next: '', confirm: '' });
      toast.success('Password updated. Use it next time you sign in.');
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not change password.');
    } finally {
      setPwdBusy(false);
    }
  };

  const deleteAccount = async (e: FormEvent) => {
    e.preventDefault();
    if (delText !== 'DELETE') return toast.error('Type DELETE exactly to confirm.');
    setDelBusy(true);
    try {
      await del('/profile', { password: delPwd, confirmation: 'DELETE' });
      toast.success('Your account has been deleted.');
      logout();
      navigate('/');
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not delete account.');
    } finally {
      setDelBusy(false);
    }
  };

  return (
    <div>
      <PageHeader title="Profile & settings" subtitle="Manage your personal details and account security." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardTitle title="Personal details" subtitle={`Signed in as ${roleLabel(me.user.role)}`} icon={<UserRound size={18} />} />
          <form className="grid gap-4" onSubmit={saveProfile}>
            <Field label="Full name" required>
              <TextInput value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Email" required>
                <TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </Field>
              <Field label="Phone" required>
                <TextInput value={phone} onChange={(e) => setPhone(e.target.value)} required minLength={7} />
              </Field>
            </div>
            <div className="flex justify-end">
              <Button type="submit" loading={saving}>Save changes</Button>
            </div>
          </form>
        </Card>

        <Card>
          <CardTitle title="Change password" subtitle="Use at least 8 characters." icon={<KeyRound size={18} />} />
          <form className="grid gap-4" onSubmit={changePassword}>
            <Field label="Current password" required>
              <TextInput type="password" value={pwd.current} onChange={(e) => setPwd({ ...pwd, current: e.target.value })} required autoComplete="current-password" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="New password" required>
                <TextInput type="password" value={pwd.next} onChange={(e) => setPwd({ ...pwd, next: e.target.value })} required minLength={8} autoComplete="new-password" />
              </Field>
              <Field label="Confirm new password" required>
                <TextInput type="password" value={pwd.confirm} onChange={(e) => setPwd({ ...pwd, confirm: e.target.value })} required minLength={8} autoComplete="new-password" />
              </Field>
            </div>
            <div className="flex justify-end">
              <Button type="submit" variant="dark" loading={pwdBusy}>Update password</Button>
            </div>
          </form>
        </Card>

        {prefs && (
          <Card className="lg:col-span-2">
            <CardTitle title="Notification preferences" subtitle="Choose which updates you want and where." icon={<BellRing size={18} />} />
            <div className="grid gap-5 md:grid-cols-2">
              <div>
                <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">Channels</p>
                <div className="mt-2 grid gap-1.5">
                  {[
                    ['in_app', 'In-app notifications'],
                    ['email', 'Email'],
                    ['sms', 'SMS'],
                    ['whatsapp', 'WhatsApp'],
                    ['push', 'Push notifications'],
                  ].map(([key, label]) => (
                    <label key={key} className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-brand-line px-3 py-2 text-sm">
                      <span className="font-medium text-brand-deep">{label}</span>
                      <input type="checkbox" className="h-4 w-4 accent-[#2563EB]" checked={Boolean(prefs[key])} onChange={(e) => setPrefs({ ...prefs, [key]: e.target.checked })} />
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">What to notify me about</p>
                <div className="mt-2 grid gap-1.5">
                  {[
                    ['booking_updates', 'Booking & repair progress'],
                    ['payment_updates', 'Payments, invoices & receipts'],
                    ['battery_alerts', 'Battery health warnings'],
                    ['warranty_reminders', 'Warranty expiry reminders'],
                    ['marketing', 'Offers & product news'],
                  ].map(([key, label]) => (
                    <label key={key} className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-brand-line px-3 py-2 text-sm">
                      <span className="font-medium text-brand-deep">{label}</span>
                      <input type="checkbox" className="h-4 w-4 accent-[#2563EB]" checked={Boolean(prefs[key])} onChange={(e) => setPrefs({ ...prefs, [key]: e.target.checked })} />
                    </label>
                  ))}
                </div>
              </div>
            </div>
            {deliveryNote && <p className={cx('mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-900')}>{deliveryNote}</p>}
            <div className="mt-3 flex justify-end"><Button variant="dark" loading={prefsBusy} onClick={() => void savePrefs()}>Save preferences</Button></div>
          </Card>
        )}

        {me.user.role === 'customer' ? (
          <Card className="lg:col-span-2 border-red-200">
            <CardTitle
              title="Delete account"
              subtitle="Permanently removes your profile, vehicles, batteries, bookings and reports. Active bookings or a charging session must be closed first."
              icon={<ShieldAlert size={18} />}
            />
            <Alert tone="danger" title="This cannot be undone">
              For your safety, confirm with your password and type <strong>DELETE</strong> below.
            </Alert>
            <form className="mt-4 grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={deleteAccount}>
              <Field label="Account password" required>
                <TextInput type="password" value={delPwd} onChange={(e) => setDelPwd(e.target.value)} required autoComplete="current-password" />
              </Field>
              <Field label="Type DELETE to confirm" required>
                <TextInput value={delText} onChange={(e) => setDelText(e.target.value)} placeholder="DELETE" required />
              </Field>
              <Button type="submit" variant="danger" loading={delBusy} icon={<Trash2 size={15} />} disabled={delText !== 'DELETE' || !delPwd}>
                Delete my account
              </Button>
            </form>
          </Card>
        ) : (
          <Card className="lg:col-span-2">
            <CardTitle title="Account closure" icon={<ShieldAlert size={18} />} />
            <p className="text-sm text-brand-muted">
              Business, technician and admin accounts cannot be self-deleted from the dashboard. Contact platform support through the{' '}
              <a href="/contact" className="font-semibold text-brand-primary-600">contact page</a> to request closure of your organisation account.
            </p>
          </Card>
        )}
      </div>
    </div>
  );
}
