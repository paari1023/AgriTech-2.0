'use client';

import Link from 'next/link';
import { ArrowRight, CheckCheck } from 'lucide-react';
import { Badge } from '@/components/ui';
import type { NotificationItemData } from '../types';
import { NotificationList } from './notification-list';

export type NotificationDropdownProps = {
  items: NotificationItemData[];
  unreadCount: number;
  isLoading?: boolean;
  isMarkingAll?: boolean;
  error?: string | null;
  activeRole?: string;
  viewAllHref?: string;
  onMarkRead?: (id: string) => void;
  onMarkAllRead?: () => void;
  onNavigate?: (href: string, item: NotificationItemData) => void;
  onClose?: () => void;
};

export function NotificationDropdown({
  items,
  unreadCount,
  isLoading = false,
  isMarkingAll = false,
  error = null,
  activeRole,
  viewAllHref = '/dashboard/notifications',
  onMarkRead,
  onMarkAllRead,
  onNavigate,
  onClose,
}: NotificationDropdownProps) {
  return (
    <div
      role="dialog"
      aria-label="Notifications"
      className="fixed inset-x-3 top-[68px] z-50 flex max-h-[min(520px,calc(100svh-88px))] flex-col overflow-hidden rounded-[22px] border border-[rgb(9_59_24_/_12%)] bg-[#fffdf5] shadow-[0_20px_48px_rgb(9_59_24_/_16%)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-[calc(100%+10px)] sm:w-[380px]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[rgb(9_59_24_/_8%)] bg-gradient-to-r from-[#f7f4ea] to-[#fffdf5] px-4 py-3.5">
        <div className="flex items-center gap-2">
          <h2 className="m-0 font-[var(--font-editorial),Fraunces,Georgia,serif] text-base font-semibold text-[#093B18]">
            Notifications
          </h2>
          {unreadCount > 0 ? (
            <Badge variant="success" className="px-2 py-0 text-[11px] font-semibold">
              {unreadCount} unread
            </Badge>
          ) : null}
        </div>

        {unreadCount > 0 && onMarkAllRead ? (
          <button
            type="button"
            disabled={isMarkingAll}
            onClick={onMarkAllRead}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full border-0 bg-transparent px-2 py-1 text-xs font-semibold text-[#093B18] transition-colors hover:bg-[#e7f1e9] disabled:opacity-50"
          >
            <CheckCheck size={14} aria-hidden="true" />
            {isMarkingAll ? 'Marking…' : 'Mark all read'}
          </button>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <NotificationList
          items={items}
          isLoading={isLoading}
          error={error}
          activeRole={activeRole}
          compact
          onMarkRead={onMarkRead}
          onNavigate={(href, item) => {
            onClose?.();
            onNavigate?.(href, item);
          }}
        />
      </div>

      <div className="border-t border-[rgb(9_59_24_/_8%)] bg-[#faf5eb] px-4 py-2.5">
        <Link
          href={viewAllHref}
          onClick={() => onClose?.()}
          className="flex w-full items-center justify-center gap-1.5 rounded-full py-1.5 text-xs font-semibold text-[#093B18] transition-colors hover:bg-[#e7f1e9]"
        >
          <span>View all notifications</span>
          <ArrowRight size={13} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
