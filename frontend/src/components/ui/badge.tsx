import { cva, type VariantProps } from 'class-variance-authority';
import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
  {
    variants: {
      variant: {
        default: 'bg-[#e7f1e9] text-[#093B18]',
        success: 'bg-[#e6f6e6] text-[#15622a]',
        warning: 'bg-[#fff4e5] text-[#9a4d00]',
        danger: 'bg-[#fdecec] text-[#a32018]',
        neutral: 'bg-[#eef1ef] text-[#425046]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export type BadgeProps = HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>;

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
