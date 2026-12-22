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
        'w-full cursor-pointer rounded-md border bg-[#fffdf8] px-3 py-2 text-sm text-[#093b18] transition-colors hover:border-[#093b18] hover:bg-[#f3efe3] focus:outline-none focus:ring-2 focus:ring-[#71ac1a]/30 disabled:cursor-not-allowed disabled:bg-[#f3efe3] disabled:opacity-60',
        hasError
          ? 'border-[#9c3822] focus:border-[#9c3822] focus:ring-[#9c3822]/25'
          : 'border-[#093b18]/20 focus:border-[#71ac1a]',
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}
