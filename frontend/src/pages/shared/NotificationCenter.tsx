import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, ChevronRight } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, patch, post } from '../../lib/api';
import { timeAgo } from '../../lib/format';
import { PublicLayout } from '../../components/Layouts';
import { Button, EmptyState, PageHeader, PageLoader, Tabs, cx } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import type { AppNotification } from '../../types';

export default function NotificationCenter() {
  const { me, homePath } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState<'all' | 'unread'>('all');
  const [busy, setBusy] = useState(false);
  const { data, loading, error, reload } = useApi(
    () => get<{ notifications: AppNotification[]; unread_count: number }>('/notifications?limit=100'),
    [],
  );

  const notifications = data?.notifications ?? [];
  const unread = data?.unread_count ?? 0;
  const shown = tab === 'unread' ? notifications.filter((n) => !n.is_read) : notifications;

  const openNotification = async (n: AppNotification) => {
    try {
      if (!n.is_read) await patch(`/notifications/${n.id}/read`);
    } catch {
      // non-critical
    }
    await reload(true);
  };

  const markAll = async () => {
    setBusy(true);
    try {
      await post('/notifications/read-all');
      await reload(true);
      toast.success('All notifications marked as read.');
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not mark notifications as read.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <PageHeader
          title="Notifications"
          subtitle="Updates about bookings, diagnoses, charging sessions, payments and verification decisions."
          actions={
            <>
              <Link to={homePath()} className="btn btn-outline btn-sm no-underline">Back to dashboard</Link>
              <Button size="sm" variant="dark" icon={<CheckCheck size={14} />} onClick={markAll} loading={busy} disabled={unread === 0}>
                Mark all read
              </Button>
            </>
          }
        />

        <Tabs
          className="mb-4 max-w-xs"
          value={tab}
          onChange={(v) => setTab(v as 'all' | 'unread')}
          tabs={[
            { value: 'all', label: 'All', count: notifications.length },
            { value: 'unread', label: 'Unread', count: unread },
          ]}
        />

        {loading ? (
          <PageLoader label="Loading notifications…" />
        ) : error ? (
          <EmptyState title="Could not load notifications" text={error} action={<Button size="sm" variant="outline" onClick={() => reload()}>Try again</Button>} />
        ) : shown.length === 0 ? (
          <EmptyState
            icon={<Bell size={22} />}
            title={tab === 'unread' ? 'No unread notifications' : 'No notifications yet'}
            text="Booking, diagnosis, payment and charging updates will appear here."
          />
        ) : (
          <ul className="grid gap-2.5">
            {shown.map((n) => (
              <li key={n.id}>
                <div
                  className={cx(
                    'card flex items-start gap-3 p-4 transition',
                    !n.is_read && 'border-brand-primary/30 bg-brand-primary-50/35',
                  )}
                >
                  <span className={cx('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full', n.is_read ? 'bg-[#d5e2dd]' : 'bg-brand-primary')} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-bold text-brand-deep">{n.title}</p>
                      <span className="text-[11px] text-brand-muted">{timeAgo(n.created_at)}</span>
                    </div>
                    <p className="mt-1 text-[13px] leading-relaxed text-brand-muted">{n.message}</p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      {n.link && (
                        <Link
                          to={n.link}
                          onClick={() => void openNotification(n)}
                          className="inline-flex items-center gap-1 text-xs font-bold text-brand-primary-600 no-underline"
                        >
                          Open <ChevronRight size={12} />
                        </Link>
                      )}
                      {!n.is_read && (
                        <button
                          onClick={() => void openNotification(n)}
                          className="rounded-md border border-brand-line bg-white px-2 py-0.5 text-[11px] font-semibold text-brand-muted hover:text-brand-deep"
                        >
                          Mark as read
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}

        {me && <p className="mt-6 text-center text-[11px] text-brand-muted">Signed in as {me.user.email}. Notifications are delivered in-app only in this demo build.</p>}
      </div>
    </PublicLayout>
  );
}
