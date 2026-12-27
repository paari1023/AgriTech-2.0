'use client';

import type { InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  hasError?: boolean;
};

export function Input({ className, hasError, ...props }: InputProps) {
  return (
    <input
      aria-invalid={hasError ? true : props['aria-invalid']}
      className={cn(
        'w-full rounded-md border bg-[#fffdf8] px-3 py-2 text-sm text-[#093b18] transition-colors placeholder:text-[#6b776e] focus:outline-none disabled:cursor-not-allowed disabled:bg-[#f3efe3] disabled:opacity-60',
        hasError
          ? 'border-[#9c3822] focus:border-[#9c3822]'
          : 'border-[#093b18]/20 hover:border-[#093b18]/40 focus:border-[#093b18]',
        className,
      )}
      {...props}
    />
  );
}
