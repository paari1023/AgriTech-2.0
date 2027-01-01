'use client';

import { BellOff } from 'lucide-react';
import { cn } from '@/lib/utils';

export type NotificationEmptyStateProps = {
  title?: string;
  description?: string;
  compact?: boolean;
  className?: string;
};

export function NotificationEmptyState({
  title = 'You are all caught up',
  description = 'New updates about your orders, bids, listings, deliveries, and account will appear here.',
  compact = false,
  className,
}: NotificationEmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center',
        compact
          ? 'px-4 py-8'
          : 'rounded-[22px] border border-[rgb(9_59_24_/_10%)] bg-[#fffdf5] px-6 py-12',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'flex items-center justify-center rounded-full bg-[#eef5de] text-[#093B18]',
          compact ? 'mb-3 h-10 w-10' : 'mb-4 h-12 w-12',
        )}
      >
        <BellOff size={compact ? 18 : 22} />
      </span>
      <p className={cn('m-0 font-semibold text-[#093B18]', compact ? 'text-sm' : 'text-base')}>
        {title}
      </p>
      <p className={cn('m-0 mt-1 max-w-xs text-[#556358]', compact ? 'text-xs' : 'text-sm')}>
        {description}
      </p>
    </div>
  );
}
