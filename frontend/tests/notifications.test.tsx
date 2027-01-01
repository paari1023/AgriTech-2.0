import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  NotificationBadge,
  NotificationDropdown,
  NotificationEmptyState,
  NotificationItem,
  NotificationList,
} from '@/features/notifications/components';
import {
  formatRelativeTime,
  resolveNotificationHref,
  resolveNotificationsHref,
  resolveProfileHref,
  type NotificationItemData,
} from '@/features/notifications/types';

const sampleOrderNotification: NotificationItemData = {
  id: 'notif-1',
  type: 'order_confirmed',
  category: 'orders',
  title: 'Order Confirmed',
  subjectRef: 'ORD-1042',
  message: 'Seller confirmed your order for 50 kg carrots.',
  sentAt: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
  readStatus: false,
};

const sampleBidNotification: NotificationItemData = {
  id: 'notif-2',
  type: 'bid_received',
  category: 'bidding',
  title: 'Bid Received',
  subjectRef: 'BID-2009',
  message: 'A buyer placed a new bid on your tomatoes listing.',
  sentAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
  readStatus: true,
};

describe('notification helpers', () => {
  it('resolves role-aware destination routes using subject references', () => {
    expect(resolveNotificationHref(sampleOrderNotification, 'buyer')).toBe(
      '/dashboard/market?workspace=buyer&ref=ORD-1042#buyer-orders',
    );
    expect(resolveNotificationHref(sampleBidNotification, 'seller')).toBe(
      '/dashboard/market?workspace=seller&ref=BID-2009#seller-bids',
    );
    expect(
      resolveNotificationHref(
        { category: 'account', type: 'profile_updated', subjectRef: undefined },
        'buyer',
      ),
    ).toBe('/dashboard/logistics?workspace=buyer&view=profile');
    expect(
      resolveNotificationHref({ category: 'general', type: 'notice', subjectRef: '' }, 'buyer'),
    ).toBeNull();

    expect(resolveProfileHref('driver')).toBe('/dashboard/logistics?workspace=driver&view=profile');
    expect(resolveProfileHref('vehicle_owner')).toBe(
      '/dashboard/logistics?workspace=vehicle_owner&view=profile',
    );
    expect(resolveProfileHref('seller')).toBe('/dashboard/logistics?workspace=seller&view=profile');
    expect(resolveProfileHref('warehouse_operator')).toBe(
      '/dashboard/logistics?workspace=warehouse_operator&view=profile',
    );
    expect(resolveNotificationsHref('warehouse_operator')).toBe(
      '/dashboard/notifications?workspace=warehouse_operator',
    );
    expect(
      resolveNotificationHref({ category: 'account', type: 'profile_updated' }, 'super_admin'),
    ).toBe('/dashboard/logistics?workspace=super_admin&view=profile');
    expect(resolveNotificationHref({ category: 'logistics', type: 'job_assigned' }, 'driver')).toBe(
      '/dashboard/logistics?workspace=driver',
    );
    expect(
      resolveNotificationHref({ category: 'logistics', type: 'rental_request' }, 'vehicle_owner'),
    ).toBe('/dashboard/logistics?workspace=vehicle_owner');
    expect(
      resolveNotificationHref({ category: 'logistics', type: 'stock_in' }, 'warehouse_operator'),
    ).toBe('/dashboard/inventory?workspace=warehouse_operator');
  });

  it('formats relative timestamps cleanly', () => {
    expect(formatRelativeTime(new Date().toISOString())).toBe('Just now');
    expect(formatRelativeTime(new Date(Date.now() - 10 * 60 * 1000).toISOString())).toBe('10m ago');
    expect(formatRelativeTime(new Date(Date.now() - 3 * 3600 * 1000).toISOString())).toBe('3h ago');
  });
});

describe('reusable notification components', () => {
  it('hides NotificationBadge when count is 0 and caps at 99+', () => {
    const { rerender } = render(<NotificationBadge count={0} />);
    expect(screen.queryByLabelText(/unread/i)).not.toBeInTheDocument();

    rerender(<NotificationBadge count={5} />);
    expect(screen.getByText('5')).toBeInTheDocument();

    rerender(<NotificationBadge count={128} />);
    expect(screen.getByText('99+')).toBeInTheDocument();
  });

  it('renders empty state cleanly', () => {
    render(<NotificationEmptyState />);
    expect(screen.getByText('You are all caught up')).toBeInTheDocument();
  });

  it('supports mark-as-read and click navigation on NotificationItem', async () => {
    const user = userEvent.setup();
    const onMarkRead = vi.fn();
    const onNavigate = vi.fn();

    render(
      <NotificationItem
        item={sampleOrderNotification}
        activeRole="buyer"
        onMarkRead={onMarkRead}
        onNavigate={onNavigate}
      />,
    );

    expect(screen.getByText('Order Confirmed')).toBeInTheDocument();
    expect(screen.getByText('ORD-1042')).toBeInTheDocument();
    expect(screen.getByLabelText('Unread')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Mark "Order Confirmed" as read/i }));
    expect(onMarkRead).toHaveBeenCalledWith('notif-1');

    await user.click(screen.getByRole('button', { name: /View/i }));
    expect(onNavigate).toHaveBeenCalledWith(
      '/dashboard/market?workspace=buyer&ref=ORD-1042#buyer-orders',
      sampleOrderNotification,
    );
  });

  it('renders NotificationList with read and unread items', () => {
    render(
      <NotificationList
        items={[sampleOrderNotification, sampleBidNotification]}
        activeRole="buyer"
      />,
    );
    expect(screen.getByText('Order Confirmed')).toBeInTheDocument();
    expect(screen.getByText('Bid Received')).toBeInTheDocument();
  });

  it('renders NotificationDropdown with Mark All as Read and View All link', async () => {
    const user = userEvent.setup();
    const onMarkAllRead = vi.fn();

    render(
      <NotificationDropdown
        items={[sampleOrderNotification, sampleBidNotification]}
        unreadCount={1}
        activeRole="buyer"
        viewAllHref="/dashboard/notifications?workspace=buyer"
        onMarkAllRead={onMarkAllRead}
      />,
    );

    expect(screen.getByText('1 unread')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Mark all read/i }));
    expect(onMarkAllRead).toHaveBeenCalledTimes(1);

    const viewAllLink = screen.getByRole('link', { name: /View all notifications/i });
    expect(viewAllLink).toHaveAttribute('href', '/dashboard/notifications?workspace=buyer');
  });
});
