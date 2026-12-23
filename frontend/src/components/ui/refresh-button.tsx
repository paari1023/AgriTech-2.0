'use client';

import { RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button, type ButtonProps } from './button';

export type RefreshButtonProps = Omit<ButtonProps, 'children'> & {
  isRefreshing?: boolean;
  label?: string;
};

export function RefreshButton({
  isRefreshing = false,
  label = 'Refresh',
  variant = 'outline',
  size = 'sm',
  disabled,
  className,
  ...props
}: RefreshButtonProps) {
  return (
    <Button
      variant={variant}
      size={size}
      disabled={disabled || isRefreshing}
      className={cn('shrink-0', className)}
      {...props}
    >
      <RefreshCw className={cn('h-3.5 w-3.5', isRefreshing && 'animate-spin')} aria-hidden="true" />
      <span>{label}</span>
    </Button>
  );
}
