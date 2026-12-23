'use client';

import type { TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  hasError?: boolean;
};

export function Textarea({ className, hasError, ...props }: TextareaProps) {
  return (
    <textarea
      aria-invalid={hasError ? true : props['aria-invalid']}
      className={cn(
        'w-full rounded-md border bg-[#fffdf8] px-3 py-2 text-sm text-[#093b18] placeholder:text-[#6b776e] transition-colors focus:outline-none disabled:cursor-not-allowed disabled:bg-[#f3efe3] disabled:opacity-60',
        hasError
          ? 'border-[#9c3822] focus:border-[#9c3822]'
          : 'border-[#093b18]/20 hover:border-[#093b18]/40 focus:border-[#093b18]',
        className,
      )}
      {...props}
    />
  );
}
