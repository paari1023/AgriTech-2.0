import type { RoleCode } from '@/types/auth';

export const NOTIFICATION_CATEGORIES = [
  'all',
  'marketplace',
  'orders',
  'bidding',
  'logistics',
  'reviews',
  'disputes',
  'account',
  'general',
] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];
export type NotificationFilterStatus = 'all' | 'unread' | 'read';

export type NotificationItemData = {
  id: string;
  type: string;
  category: Exclude<NotificationCategory, 'all'>;
  title: string;
  subjectRef?: string;
  message: string;
  sentAt?: string;
  readStatus: boolean;
};

export type NotificationListResponse = {
  items: NotificationItemData[];
  total: number;
  unreadCount: number;
  limit: number;
  offset: number;
};

export type NotificationListParams = {
  status?: NotificationFilterStatus;
  category?: NotificationCategory;
  limit?: number;
  offset?: number;
};

export const notificationCategoryLabels: Record<NotificationCategory, string> = {
  all: 'All',
  marketplace: 'Marketplace',
  orders: 'Orders',
  bidding: 'Bidding',
  logistics: 'Logistics',
  reviews: 'Reviews',
  disputes: 'Disputes',
  account: 'Account',
  general: 'General',
};

export function resolveProfileHref(activeRole?: RoleCode | string): string {
  const role = activeRole?.trim();
  return role
    ? `/dashboard/logistics?workspace=${encodeURIComponent(role)}&view=profile`
    : '/dashboard/logistics?view=profile';
}

export function resolveNotificationsHref(activeRole?: RoleCode | string): string {
  const role = activeRole?.trim();
  return role
    ? `/dashboard/notifications?workspace=${encodeURIComponent(role)}`
    : '/dashboard/notifications';
}

export function resolveSettingsHref(activeRole?: RoleCode | string): string {
  const role = activeRole?.trim();
  return role ? `/dashboard/settings?workspace=${encodeURIComponent(role)}` : '/dashboard/settings';
}

/**
 * Resolves a real AgriTech destination URL for a notification using its
 * category, type, optional subject reference, and the user's active role.
 */
export function resolveNotificationHref(
  item: Pick<NotificationItemData, 'category' | 'type' | 'subjectRef'>,
  activeRole?: RoleCode | string,
): string | null {
  const ref = item.subjectRef?.trim();
  const isSeller = activeRole === 'seller';
  const isBuyer = activeRole === 'buyer';
  const query = ref ? `&ref=${encodeURIComponent(ref)}` : '';

  switch (item.category) {
    case 'orders':
      if (isSeller) return `/dashboard/market?workspace=seller${query}#seller-dispatch`;
      if (isBuyer) return `/dashboard/market?workspace=buyer${query}#buyer-orders`;
      return '/dashboard/market';
    case 'bidding':
      if (isSeller) return `/dashboard/market?workspace=seller${query}#seller-bids`;
      if (isBuyer) return `/dashboard/market?workspace=buyer${query}#buyer-bids`;
      return '/dashboard/market';
    case 'marketplace':
      if (isSeller) return `/dashboard/market?workspace=seller${query}#seller-listings`;
      if (isBuyer) return `/dashboard/market?workspace=buyer${query}#buyer-marketplace`;
      return '/dashboard/market';
    case 'logistics':
      if (isBuyer) return `/dashboard/market?workspace=buyer${query}#buyer-transport`;
      if (isSeller) return `/dashboard/market?workspace=seller${query}#seller-dispatch`;
      if (activeRole === 'driver') return '/dashboard/logistics?workspace=driver';
      if (activeRole === 'vehicle_owner') return '/dashboard/logistics?workspace=vehicle_owner';
      if (activeRole === 'warehouse_operator') {
        return '/dashboard/inventory?workspace=warehouse_operator';
      }
      return '/dashboard/logistics';
    case 'reviews':
      if (isSeller) return `/dashboard/market?workspace=seller${query}#seller-listings`;
      if (isBuyer) return `/dashboard/market?workspace=buyer${query}#buyer-orders`;
      return '/dashboard/market';
    case 'disputes':
      if (isBuyer) return `/dashboard/market?workspace=buyer${query}#buyer-orders`;
      if (isSeller) return `/dashboard/market?workspace=seller${query}#seller-dispatch`;
      return '/dashboard/governance';
    case 'account':
      return resolveProfileHref(activeRole);
    default:
      return null;
  }
}

export function formatRelativeTime(value?: string | null): string {
  if (!value) return 'Just now';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';

  const diffSeconds = Math.floor((Date.now() - parsed.getTime()) / 1000);
  if (diffSeconds < 45) return 'Just now';
  if (diffSeconds < 3600) return `${Math.floor(diffSeconds / 60)}m ago`;
  if (diffSeconds < 86400) return `${Math.floor(diffSeconds / 3600)}h ago`;
  if (diffSeconds < 7 * 86400) return `${Math.floor(diffSeconds / 86400)}d ago`;

  return new Intl.DateTimeFormat('en-LK', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}
