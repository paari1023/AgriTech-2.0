'use client';

import type { SelectHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  hasError?: boolean;
};

export function Select({ className, hasError, children, ...props }: SelectProps) {
  return (
    <select
      aria-invalid={hasError ? true : props['aria-invalid']}
      className={cn(
        'w-full rounded-lg border bg-white px-3 py-2 text-sm text-[#1a241d] focus:outline-none focus:ring-2 focus:ring-[#093B18]/30 disabled:cursor-not-allowed disabled:bg-[#f4f6f4]',
        hasError
          ? 'border-[#b42318] focus:border-[#b42318]'
          : 'border-[#c7d3c8] focus:border-[#093B18]',
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}
