'use client';

import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2, RefreshCw } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  'inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#093B18] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        primary: 'bg-[#093B18] text-[#FBFAF4] hover:bg-[#0d5022]',
        secondary: 'bg-[#71AC1A] text-[#093B18] hover:bg-[#619616]',
        outline:
          'border border-[#093b18]/20 bg-[#fffdf8] text-[#093B18] hover:border-[#093b18] hover:bg-[#f3efe3]',
        ghost: 'bg-transparent text-[#093B18] hover:bg-[#eef4ee]',
        danger: 'bg-[#b42318] text-white hover:bg-[#912018]',
      },
      size: {
        sm: 'h-8 px-3 text-xs',
        md: 'h-10 px-4 text-sm',
        lg: 'h-11 px-5 text-sm',
        icon: 'h-9 w-9 p-0',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  },
);

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants> & {
    isLoading?: boolean;
    loadingText?: string;
    leftIcon?: ReactNode;
    rightIcon?: ReactNode;
    fullWidth?: boolean;
  };

export function Button({
  className,
  variant,
  size,
  type = 'button',
  isLoading = false,
  loadingText,
  leftIcon,
  rightIcon,
  fullWidth = false,
  disabled,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      className={cn(buttonVariants({ variant, size }), fullWidth && 'w-full', className)}
      {...props}
    >
      {isLoading ? (
        <Loader2 size={15} aria-hidden="true" className="shrink-0 animate-spin" />
      ) : (
        leftIcon
      )}
      {isLoading && loadingText ? <span>{loadingText}</span> : children}
      {!isLoading ? rightIcon : null}
    </button>
  );
}

export type RefreshButtonProps = Omit<ButtonProps, 'leftIcon' | 'isLoading'> & {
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
      type="button"
      variant={variant}
      size={size}
      disabled={disabled || isRefreshing}
      aria-busy={isRefreshing || undefined}
      aria-label={props['aria-label'] ?? label}
      className={cn('shrink-0', className)}
      {...props}
    >
      <RefreshCw
        size={14}
        aria-hidden="true"
        className={cn('shrink-0', isRefreshing && 'animate-spin')}
      />
      <span>{isRefreshing ? 'Refreshing...' : label}</span>
    </Button>
  );
}

export type SubmitButtonProps = Omit<ButtonProps, 'type' | 'isLoading' | 'loadingText'> & {
  isSubmitting?: boolean;
  submittingText?: string;
};

export function SubmitButton({
  isSubmitting = false,
  submittingText = 'Saving...',
  variant = 'primary',
  children = 'Submit',
  ...props
}: SubmitButtonProps) {
  return (
    <Button
      type="submit"
      variant={variant}
      isLoading={isSubmitting}
      loadingText={submittingText}
      {...props}
    >
      {children}
    </Button>
  );
}
