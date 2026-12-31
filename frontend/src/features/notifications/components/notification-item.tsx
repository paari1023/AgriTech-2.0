'use client';

import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Check,
  Gavel,
  PackageCheck,
  ShieldCheck,
  Star,
  Store,
  Truck,
  type LucideIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui';
import { cn } from '@/lib/utils';
import {
  formatRelativeTime,
  notificationCategoryLabels,
  resolveNotificationHref,
  type NotificationCategory,
  type NotificationItemData,
} from '../types';

const categoryIcons: Record<Exclude<NotificationCategory, 'all'>, LucideIcon> = {
  marketplace: Store,
  orders: PackageCheck,
  bidding: Gavel,
  logistics: Truck,
  reviews: Star,
  disputes: AlertTriangle,
  account: ShieldCheck,
  general: Bell,
};

export type NotificationItemProps = {
  item: NotificationItemData;
  activeRole?: string;
  compact?: boolean;
  onMarkRead?: (id: string) => void;
  onNavigate?: (href: string, item: NotificationItemData) => void;
};

export function NotificationItem({
  item,
  activeRole,
  compact = false,
  onMarkRead,
  onNavigate,
}: NotificationItemProps) {
  const Icon = categoryIcons[item.category] ?? Bell;
  const href = resolveNotificationHref(item, activeRole);
  const unread = !item.readStatus;

  function handleActivate() {
    if (unread && onMarkRead) {
      onMarkRead(item.id);
    }
    if (href && onNavigate) {
      onNavigate(href, item);
    }
  }

  return (
    <article
      className={cn(
        'group relative flex items-start gap-3 transition-colors',
        compact ? 'px-4 py-3' : 'rounded-2xl border px-4 py-4 sm:px-5',
        unread
          ? compact
            ? 'bg-[#f4f9ea] hover:bg-[#ebf4da]'
            : 'border-[#c8dfa8] bg-[#f4f9ea] hover:bg-[#ebf4da]'
          : compact
            ? 'bg-[#fffdf5] hover:bg-[#faf5eb]'
            : 'border-[rgb(9_59_24_/_10%)] bg-[#fffdf5] hover:bg-[#faf5eb]',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
          unread ? 'bg-[#d8e9b6] text-[#093B18]' : 'bg-[#f2ede0] text-[#4a5d4e]',
        )}
      >
        <Icon size={17} />
      </span>

      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={handleActivate}
            className="min-w-0 cursor-pointer border-0 bg-transparent p-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#71AC1A]"
          >
            <span className="flex items-center gap-1.5">
              {unread ? (
                <span
                  aria-label="Unread"
                  className="inline-block h-2 w-2 shrink-0 rounded-full bg-[#71AC1A]"
                />
              ) : null}
              <span
                className={cn(
                  'truncate text-sm text-[#093B18]',
                  unread ? 'font-semibold' : 'font-medium',
                )}
              >
                {item.title}
              </span>
            </span>
          </button>

          <time
            dateTime={item.sentAt}
            className="shrink-0 whitespace-nowrap text-[11px] font-medium text-[#6b776e]"
          >
            {formatRelativeTime(item.sentAt)}
          </time>
        </div>

        <p
          className={cn(
            'm-0 text-[#4a5d4e]',
            compact ? 'line-clamp-2 text-xs leading-relaxed' : 'text-sm leading-relaxed',
          )}
        >
          {item.message}
        </p>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={unread ? 'success' : 'neutral'} className="px-2 py-0 text-[11px]">
              {notificationCategoryLabels[item.category] ?? 'General'}
            </Badge>
            {item.subjectRef ? (
              <span className="font-mono text-[11px] text-[#6b776e]">{item.subjectRef}</span>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            {unread && onMarkRead ? (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onMarkRead(item.id);
                }}
                aria-label={`Mark "${item.title}" as read`}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[rgb(9_59_24_/_16%)] bg-[#fffdf5] px-2.5 py-0.5 text-[11px] font-medium text-[#093B18] transition-colors hover:border-[#093B18] hover:bg-[#e7f1e9]"
              >
                <Check size={11} aria-hidden="true" />
                Mark read
              </button>
            ) : null}

            {href && onNavigate ? (
              <button
                type="button"
                onClick={handleActivate}
                className="inline-flex cursor-pointer items-center gap-0.5 border-0 bg-transparent p-0 text-[11px] font-semibold text-[#093B18] hover:text-[#71AC1A]"
              >
                View
                <ArrowUpRight size={12} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </article>
  );
}
