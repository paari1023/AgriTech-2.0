'use client';

import { Bell } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '@/features/dashboard/lib/format';
import { useDashboardSession } from '@/lib/dashboard-session';
import { EnsureQueryProvider } from '@/lib/query-client';
import { cn } from '@/lib/utils';
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
  useUnreadNotificationCount,
} from '../api/hooks';
import { resolveNotificationsHref } from '../types';
import { NotificationBadge } from './notification-badge';
import { NotificationDropdown } from './notification-dropdown';

export type NotificationBellProps = {
  activeRole?: string;
  viewAllHref?: string;
  onNavigate?: (href: string) => void;
  className?: string;
};

export function NotificationBell(props: NotificationBellProps) {
  return (
    <EnsureQueryProvider>
      <NotificationBellInner {...props} />
    </EnsureQueryProvider>
  );
}

function NotificationBellInner({
  activeRole: activeRoleProp,
  viewAllHref,
  onNavigate,
  className,
}: NotificationBellProps) {
  const session = useDashboardSession();
  const activeRole = activeRoleProp ?? session?.activeRole;
  const resolvedViewAllHref = viewAllHref ?? resolveNotificationsHref(activeRole);

  const [open, setOpen] = useState(false);
  const [lastSeenUnread, setLastSeenUnread] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const unreadQuery = useUnreadNotificationCount();
  const unreadCount = unreadQuery.data?.unreadCount ?? 0;

  const listQuery = useNotifications({ limit: 8, offset: 0 }, { enabled: open });
  const markReadMutation = useMarkNotificationRead();
  const markAllMutation = useMarkAllNotificationsRead();

  const hasNew = !open && lastSeenUnread !== null && unreadCount > lastSeenUnread;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        event.target instanceof Node &&
        !containerRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const effectiveUnread = listQuery.data?.unreadCount ?? unreadCount;

  function navigateTo(href: string) {
    setOpen(false);
    if (onNavigate) {
      onNavigate(href);
    } else if (typeof window !== 'undefined') {
      window.location.assign(href);
    }
  }

  return (
    <div ref={containerRef} className={cn('relative inline-flex', className)}>
      <button
        type="button"
        aria-label={
          effectiveUnread > 0 ? `Notifications (${effectiveUnread} unread)` : 'Notifications'
        }
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setLastSeenUnread(effectiveUnread);
          setOpen((current) => !current);
        }}
        className={cn(
          'relative inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-[rgb(9_59_24_/_12%)] bg-[#fffdf5] text-[#093B18] transition-colors hover:border-[#093B18]/30 hover:bg-[#eef5de] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#71AC1A]',
          open && 'border-[#093B18]/30 bg-[#eef5de]',
        )}
      >
        <Bell size={18} aria-hidden="true" />
        <NotificationBadge
          count={effectiveUnread}
          hasNew={hasNew}
          className="absolute -right-1 -top-1"
        />
      </button>

      {open ? (
        <NotificationDropdown
          items={listQuery.data?.items ?? []}
          unreadCount={effectiveUnread}
          isLoading={listQuery.isLoading}
          isMarkingAll={markAllMutation.isPending}
          error={listQuery.error ? errorMessage(listQuery.error) : null}
          activeRole={activeRole}
          viewAllHref={resolvedViewAllHref}
          onMarkRead={(id) => markReadMutation.mutate(id)}
          onMarkAllRead={() => markAllMutation.mutate()}
          onNavigate={navigateTo}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </div>
  );
}
