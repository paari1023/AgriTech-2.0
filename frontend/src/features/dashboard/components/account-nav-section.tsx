'use client';

import Link from 'next/link';
import { clsx } from 'clsx';
import { Bell, LogOut, Settings, UserRound } from 'lucide-react';
import { NotificationBadge } from '@/features/notifications/components/notification-badge';

export type AccountNavVariant = 'dashboard' | 'driver' | 'cropland' | 'sub-admin' | 'super-admin';

export type AccountNavSectionProps = {
  profileHref: string;
  notificationsHref?: string;
  settingsHref: string;
  isProfileActive: boolean;
  isNotificationsActive?: boolean;
  isSettingsActive: boolean;
  unreadCount?: number;
  variant?: AccountNavVariant;
  onProfileClick?: () => void;
  onSettingsClick?: () => void;
  onNavigate?: () => void;
  onLogout: () => void | Promise<void>;
};

const variantClasses: Record<
  AccountNavVariant,
  {
    wrapper: string;
    label: string;
    nav: string;
    item: string;
    active: string;
    button: string;
    separator: string;
  }
> = {
  dashboard: {
    wrapper: 'account-nav-section',
    label: 'nav-section-label',
    nav: '',
    item: 'nav-item',
    active: 'active',
    button: 'nav-item-button',
    separator: 'mt-2 border-t border-[rgb(9_59_24_/_10%)] pt-2',
  },
  driver: {
    wrapper: '',
    label: 'drv-nav-heading',
    nav: 'drv-nav',
    item: 'drv-nav-btn',
    active: 'active',
    button: '',
    separator: 'mt-2 border-t border-[rgb(9_59_24_/_10%)] pt-2',
  },
  cropland: {
    wrapper: '',
    label: 'cropland-nav-label',
    nav: 'cropland-nav',
    item: 'cropland-nav-btn',
    active: 'active',
    button: '',
    separator: 'mt-2 border-t border-[rgb(15_64_33_/_10%)] pt-2',
  },
  'sub-admin': {
    wrapper: 'mt-5',
    label: 'px-2.5 pb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-[#5b6656]',
    nav: 'space-y-1',
    item: 'flex w-full items-center gap-2.5 rounded-md border-0 bg-transparent px-3 py-2 text-left text-[13px] font-medium text-[#364538] transition-colors hover:bg-[#f3efe3] hover:text-[#093B18] cursor-pointer',
    active: 'bg-[#d8e9b6]/55 font-semibold text-[#093B18] hover:bg-[#d8e9b6]/70',
    button: '',
    separator: 'mt-2 border-t border-[#093B18]/10 pt-2',
  },
  'super-admin': {
    wrapper: 'mt-4',
    label: 'sa-nav-group-label',
    nav: 'sa-nav',
    item: 'sa-nav-link',
    active: 'active',
    button: '',
    separator: 'mt-2 border-t border-[rgb(9_59_24_/_10%)] pt-2',
  },
};

/**
 * Shared left-sidebar Account navigation section used across every AgriTech role
 * and workspace. Always renders the exact four items in consistent order:
 * Profile, Notifications, Settings, and a visually separated Log Out action.
 */
export function AccountNavSection({
  profileHref,
  notificationsHref = '/dashboard/notifications',
  settingsHref,
  isProfileActive,
  isNotificationsActive = false,
  isSettingsActive,
  unreadCount = 0,
  variant = 'dashboard',
  onProfileClick,
  onSettingsClick,
  onNavigate,
  onLogout,
}: AccountNavSectionProps) {
  const styles = variantClasses[variant];
  const itemClass = (active: boolean) => clsx(styles.item, active && styles.active, 'no-underline');

  return (
    <div className={styles.wrapper || undefined}>
      <p className={styles.label} aria-hidden="true">
        Account
      </p>
      <nav className={styles.nav || undefined} aria-label="Account navigation">
        {onProfileClick ? (
          <button
            type="button"
            className={clsx(itemClass(isProfileActive), styles.button)}
            aria-current={isProfileActive ? 'page' : undefined}
            onClick={() => {
              onNavigate?.();
              onProfileClick();
            }}
          >
            <UserRound aria-hidden="true" />
            <span>Profile</span>
          </button>
        ) : (
          <Link
            href={profileHref}
            prefetch={false}
            className={itemClass(isProfileActive)}
            aria-current={isProfileActive ? 'page' : undefined}
            onClick={onNavigate}
          >
            <UserRound aria-hidden="true" />
            <span>Profile</span>
          </Link>
        )}

        <Link
          href={notificationsHref}
          prefetch={false}
          className={itemClass(isNotificationsActive)}
          aria-current={isNotificationsActive ? 'page' : undefined}
          onClick={onNavigate}
        >
          <Bell aria-hidden="true" />
          <span className="flex-1">Notifications</span>
          {unreadCount > 0 ? <NotificationBadge count={unreadCount} /> : null}
        </Link>

        {onSettingsClick ? (
          <button
            type="button"
            className={clsx(itemClass(isSettingsActive), styles.button)}
            aria-current={isSettingsActive ? 'page' : undefined}
            onClick={() => {
              onNavigate?.();
              onSettingsClick();
            }}
          >
            <Settings aria-hidden="true" />
            <span>Settings</span>
          </button>
        ) : (
          <Link
            href={settingsHref}
            prefetch={false}
            className={itemClass(isSettingsActive)}
            aria-current={isSettingsActive ? 'page' : undefined}
            onClick={onNavigate}
          >
            <Settings aria-hidden="true" />
            <span>Settings</span>
          </Link>
        )}

        <div className={styles.separator}>
          <button
            type="button"
            className={clsx(
              styles.item,
              styles.button,
              'w-full cursor-pointer border-0 bg-transparent text-left',
            )}
            onClick={() => {
              onNavigate?.();
              void onLogout();
            }}
          >
            <LogOut aria-hidden="true" />
            <span>Log Out</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
