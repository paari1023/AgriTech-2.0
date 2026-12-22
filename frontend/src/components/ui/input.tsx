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
        'w-full rounded-lg border bg-white px-3 py-2 text-sm text-[#1a241d] placeholder:text-[#6b776e] focus:outline-none focus:ring-2 focus:ring-[#093B18]/30 disabled:cursor-not-allowed disabled:bg-[#f4f6f4]',
        hasError
          ? 'border-[#b42318] focus:border-[#b42318]'
          : 'border-[#c7d3c8] focus:border-[#093B18]',
        className,
      )}
      {...props}
    />
  );
}
