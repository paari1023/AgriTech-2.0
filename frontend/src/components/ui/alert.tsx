import { cva, type VariantProps } from 'class-variance-authority';
import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

const alertVariants = cva('rounded-lg border px-4 py-3 text-sm', {
  variants: {
    variant: {
      info: 'border-[#c6d8cb] bg-[#f3f8f4] text-[#093B18]',
      success: 'border-[#a7d7b3] bg-[#edf8f0] text-[#115224]',
      warning: 'border-[#f1cfa1] bg-[#fff8ee] text-[#8a4500]',
      error: 'border-[#f2b8b5] bg-[#fef2f2] text-[#9c1d18]',
    },
  },
  defaultVariants: {
    variant: 'info',
  },
});

export type AlertProps = HTMLAttributes<HTMLDivElement> & VariantProps<typeof alertVariants>;

export function Alert({ className, variant, role, ...props }: AlertProps) {
  const computedRole = role ?? (variant === 'error' || variant === 'warning' ? 'alert' : 'status');
  return (
    <div role={computedRole} className={cn(alertVariants({ variant }), className)} {...props} />
  );
}
