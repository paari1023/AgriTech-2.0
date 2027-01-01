'use client';

import { Alert, Skeleton } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { NotificationItemData } from '../types';
import { NotificationEmptyState } from './notification-empty-state';
import { NotificationItem } from './notification-item';

export type NotificationListProps = {
  items: NotificationItemData[];
  isLoading?: boolean;
  error?: string | null;
  activeRole?: string;
  compact?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  onMarkRead?: (id: string) => void;
  onNavigate?: (href: string, item: NotificationItemData) => void;
  className?: string;
};

export function NotificationList({
  items,
  isLoading = false,
  error = null,
  activeRole,
  compact = false,
  emptyTitle,
  emptyDescription,
  onMarkRead,
  onNavigate,
  className,
}: NotificationListProps) {
  if (isLoading) {
    return (
      <div
        className={cn(
          compact ? 'divide-y divide-[rgb(9_59_24_/_8%)]' : 'flex flex-col gap-3',
          className,
        )}
      >
        {Array.from({ length: compact ? 3 : 4 }).map((_, idx) => (
          <div
            key={idx}
            className={cn(
              'flex items-start gap-3',
              compact
                ? 'px-4 py-3.5'
                : 'rounded-2xl border border-[rgb(9_59_24_/_8%)] bg-[#fffdf5] p-4',
            )}
          >
            <Skeleton className="h-9 w-9 shrink-0 rounded-xl" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-2/3" />
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className={cn(compact ? 'p-4' : '', className)}>
        <Alert variant="error">{error}</Alert>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <NotificationEmptyState
        compact={compact}
        title={emptyTitle}
        description={emptyDescription}
        className={className}
      />
    );
  }

  return (
    <div
      className={cn(
        compact ? 'divide-y divide-[rgb(9_59_24_/_8%)]' : 'flex flex-col gap-2.5',
        className,
      )}
    >
      {items.map((item) => (
        <NotificationItem
          key={item.id}
          item={item}
          activeRole={activeRole}
          compact={compact}
          onMarkRead={onMarkRead}
          onNavigate={onNavigate}
        />
      ))}
    </div>
  );
}
