'use client';

import { cn } from '@/lib/utils';

export type NotificationBadgeProps = {
  count: number;
  hasNew?: boolean;
  className?: string;
};

export function NotificationBadge({ count, hasNew = false, className }: NotificationBadgeProps) {
  if (count <= 0) return null;
  const label = count > 99 ? '99+' : String(count);

  return (
    <span
      aria-label={`${count} unread notification${count === 1 ? '' : 's'}`}
      className={cn(
        'inline-flex min-w-[18px] items-center justify-center rounded-full bg-[#71AC1A] px-1.5 text-[10px] font-bold leading-[18px] text-[#093B18] shadow-sm ring-2 ring-[#fffdf5]',
        hasNew && 'animate-pulse',
        className,
      )}
    >
      {label}
    </span>
  );
}
