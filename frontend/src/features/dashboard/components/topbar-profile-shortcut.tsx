'use client';

import Link from 'next/link';
import type { MouseEvent } from 'react';
import { clsx } from 'clsx';
import { initialsOf } from '@/lib/format';
import type { AccountNavVariant } from './account-nav-section';

export type TopbarProfileShortcutProps = {
  name: string;
  subtitle?: string;
  href: string;
  variant?: AccountNavVariant;
  isActive?: boolean;
  ariaLabel?: string;
  className?: string;
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
};

const variantStyles: Record<
  AccountNavVariant,
  {
    root: string;
    active: string;
    avatar: string;
    text: string;
    nameTag: 'span' | 'strong';
  }
> = {
  dashboard: {
    root: 'topbar-user topbar-user-link',
    active: 'active',
    avatar: 'avatar avatar-small',
    text: 'topbar-user-text',
    nameTag: 'span',
  },
  driver: {
    root: 'drv-topbar-user no-underline text-inherit',
    active: 'active',
    avatar: 'drv-avatar drv-avatar-sm',
    text: 'drv-topbar-user-text',
    nameTag: 'span',
  },
  cropland: {
    root: 'cropland-topbar-user no-underline text-inherit',
    active: 'active',
    avatar: 'cropland-avatar cropland-avatar-sm',
    text: 'cropland-user-meta',
    nameTag: 'strong',
  },
  'sub-admin': {
    root: 'inline-flex items-center gap-2.5 rounded-full border border-[#093B18]/10 bg-[#fffdf5] py-1 pl-1 pr-3 text-[#093B18] no-underline transition-colors hover:border-[#093B18]/25 hover:bg-[#f3efe3]',
    active: 'border-[#093B18]/30 bg-[#eef5de]',
    avatar:
      'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#093B18] text-[11px] font-bold text-[#FBFAF4]',
    text: 'hidden min-w-0 flex-col leading-tight sm:flex',
    nameTag: 'strong',
  },
  'super-admin': {
    root: 'sa-identity no-underline text-inherit',
    active: 'active',
    avatar: 'sa-avatar',
    text: 'sa-identity-text',
    nameTag: 'strong',
  },
};

/**
 * Shared top-right user profile shortcut rendered across every AgriTech
 * dashboard shell. Always navigates to the unified profile route
 * (`/dashboard/logistics?workspace=<role>&view=profile`) via Next.js Link.
 */
export function TopbarProfileShortcut({
  name,
  subtitle,
  href,
  variant = 'dashboard',
  isActive = false,
  ariaLabel = 'Open your user profile',
  className,
  onClick,
}: TopbarProfileShortcutProps) {
  const styles = variantStyles[variant];
  const isSubAdmin = variant === 'sub-admin';

  return (
    <Link
      href={href}
      prefetch={false}
      className={clsx(styles.root, isActive && styles.active, className)}
      aria-label={ariaLabel}
      aria-current={isActive ? 'page' : undefined}
      onClick={onClick}
    >
      <span className={styles.avatar} aria-hidden="true">
        {initialsOf(name)}
      </span>
      <span className={styles.text}>
        {styles.nameTag === 'strong' ? (
          <strong
            className={isSubAdmin ? 'truncate text-xs font-semibold text-[#093B18]' : undefined}
          >
            {name}
          </strong>
        ) : (
          <span>{name}</span>
        )}
        {subtitle ? (
          <small className={isSubAdmin ? 'truncate text-[11px] text-[#5b6656]' : undefined}>
            {subtitle}
          </small>
        ) : null}
      </span>
    </Link>
  );
}
