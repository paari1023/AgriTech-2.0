'use client';

import { CheckCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Badge, Button, Card, Pagination, RefreshButton } from '@/components/ui';
import { errorMessage } from '@/features/dashboard/lib/format';
import { useDashboardSession } from '@/lib/dashboard-session';
import { cn } from '@/lib/utils';
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
} from '../api/hooks';
import {
  NOTIFICATION_CATEGORIES,
  notificationCategoryLabels,
  type NotificationCategory,
  type NotificationFilterStatus,
} from '../types';
import { NotificationList } from './notification-list';

const PAGE_SIZE = 15;

const STATUS_TABS: { value: NotificationFilterStatus; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
  { value: 'read', label: 'Read' },
];

export type NotificationsPageViewProps = {
  activeRole?: string;
  className?: string;
};

export function NotificationsPageView({
  activeRole: activeRoleProp,
  className,
}: NotificationsPageViewProps) {
  const router = useRouter();
  const session = useDashboardSession();
  const activeRole = activeRoleProp ?? session?.activeRole;

  const [status, setStatus] = useState<NotificationFilterStatus>('all');
  const [category, setCategory] = useState<NotificationCategory>('all');
  const [page, setPage] = useState(1);

  const offset = (page - 1) * PAGE_SIZE;
  const query = useNotifications({ status, category, limit: PAGE_SIZE, offset });
  const markReadMutation = useMarkNotificationRead();
  const markAllMutation = useMarkAllNotificationsRead();

  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const unreadCount = query.data?.unreadCount ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function handleStatusChange(next: NotificationFilterStatus) {
    setStatus(next);
    setPage(1);
  }

  function handleCategoryChange(next: NotificationCategory) {
    setCategory(next);
    setPage(1);
  }

  return (
    <div className={cn('mx-auto flex w-full max-w-4xl flex-col gap-5', className)}>
      <Card className="rounded-[22px] border-[rgb(9_59_24_/_10%)] bg-[#fffdf5] p-4 shadow-[0_8px_24px_rgb(52_43_23_/_4%)] sm:p-5">
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-full border border-[rgb(9_59_24_/_10%)] bg-[#faf5eb] p-1">
              {STATUS_TABS.map((tab) => {
                const active = status === tab.value;
                return (
                  <button
                    key={tab.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleStatusChange(tab.value)}
                    className={cn(
                      'inline-flex cursor-pointer items-center gap-1.5 rounded-full border-0 px-3.5 py-1.5 text-xs font-semibold transition-colors',
                      active
                        ? 'bg-[#093B18] text-[#FBFAF4]'
                        : 'bg-transparent text-[#4a5d4e] hover:text-[#093B18]',
                    )}
                  >
                    <span>{tab.label}</span>
                    {tab.value === 'unread' && unreadCount > 0 ? (
                      <Badge
                        variant={active ? 'success' : 'neutral'}
                        className="px-1.5 py-0 text-[10px]"
                      >
                        {unreadCount}
                      </Badge>
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <RefreshButton
                isRefreshing={query.isFetching && !query.isLoading}
                onClick={() => void query.refetch()}
                className="rounded-full"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-full"
                disabled={unreadCount === 0 || markAllMutation.isPending}
                isLoading={markAllMutation.isPending}
                loadingText="Marking…"
                leftIcon={<CheckCheck size={14} aria-hidden="true" />}
                onClick={() => markAllMutation.mutate()}
              >
                Mark all as read
              </Button>
            </div>
          </div>

          <div
            role="group"
            aria-label="Filter notifications by category"
            className="flex flex-wrap gap-1.5"
          >
            {NOTIFICATION_CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleCategoryChange(cat)}
                  className={cn(
                    'cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                    active
                      ? 'border-[#71AC1A] bg-[#e7f1e9] font-semibold text-[#093B18]'
                      : 'border-[rgb(9_59_24_/_12%)] bg-[#fffdf5] text-[#4a5d4e] hover:border-[#093B18]/30 hover:text-[#093B18]',
                  )}
                >
                  {notificationCategoryLabels[cat]}
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      <NotificationList
        items={items}
        isLoading={query.isLoading}
        error={query.error ? errorMessage(query.error) : null}
        activeRole={activeRole}
        emptyTitle={
          status === 'unread'
            ? 'No unread notifications'
            : category !== 'all'
              ? `No ${notificationCategoryLabels[category].toLowerCase()} notifications`
              : 'You are all caught up'
        }
        emptyDescription={
          status === 'unread'
            ? 'Everything has been read. New alerts will appear here automatically.'
            : 'Notifications about your orders, bids, listings, deliveries, and account will appear here.'
        }
        onMarkRead={(id) => markReadMutation.mutate(id)}
        onNavigate={(href) => router.push(href)}
      />

      {totalPages > 1 ? (
        <Pagination
          meta={{
            page,
            limit: PAGE_SIZE,
            totalItems: total,
            totalPages,
            hasPrev: page > 1,
            hasNext: page < totalPages,
          }}
          onPageChange={setPage}
          disabled={query.isFetching}
        />
      ) : null}
    </div>
  );
}
