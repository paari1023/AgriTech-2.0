import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AccountNavSection } from '@/features/dashboard/components/account-nav-section';

describe('AccountNavSection', () => {
  it('renders Profile, Notifications, Settings, and Log Out in exact order with no License items', async () => {
    const user = userEvent.setup();
    const onLogout = vi.fn();
    const onNavigate = vi.fn();

    render(
      <AccountNavSection
        profileHref="/dashboard/logistics?workspace=buyer&view=profile"
        notificationsHref="/dashboard/notifications?workspace=buyer"
        settingsHref="/dashboard/settings?workspace=buyer"
        isProfileActive
        isSettingsActive={false}
        onNavigate={onNavigate}
        onLogout={onLogout}
      />,
    );

    expect(screen.getByText('Account')).toBeInTheDocument();
    expect(screen.queryByText(/license/i)).not.toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'Account navigation' });
    const controls = Array.from(nav.querySelectorAll('a, button'));
    expect(controls.map((el) => el.textContent?.trim())).toEqual([
      'Profile',
      'Notifications',
      'Settings',
      'Log Out',
    ]);

    const profileLink = screen.getByRole('link', { name: 'Profile' });
    expect(profileLink).toHaveAttribute(
      'href',
      '/dashboard/logistics?workspace=buyer&view=profile',
    );
    expect(profileLink).toHaveAttribute('aria-current', 'page');

    const notificationsLink = screen.getByRole('link', { name: 'Notifications' });
    expect(notificationsLink).toHaveAttribute('href', '/dashboard/notifications?workspace=buyer');

    const settingsLink = screen.getByRole('link', { name: 'Settings' });
    expect(settingsLink).toHaveAttribute('href', '/dashboard/settings?workspace=buyer');
    expect(settingsLink).not.toHaveAttribute('aria-current');

    await user.click(screen.getByRole('button', { name: 'Log Out' }));
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it('marks Settings as active when on the settings page for Seller', () => {
    render(
      <AccountNavSection
        profileHref="/dashboard/logistics?workspace=seller&view=profile"
        notificationsHref="/dashboard/notifications?workspace=seller"
        settingsHref="/dashboard/settings?workspace=seller"
        isProfileActive={false}
        isSettingsActive
        onLogout={vi.fn()}
      />,
    );

    const settingsLink = screen.getByRole('link', { name: 'Settings' });
    expect(settingsLink).toHaveAttribute('href', '/dashboard/settings?workspace=seller');
    expect(settingsLink).toHaveAttribute('aria-current', 'page');
  });

  it('renders Notifications link with unread count badge when provided', () => {
    render(
      <AccountNavSection
        profileHref="/dashboard/logistics?workspace=driver&view=profile"
        notificationsHref="/dashboard/notifications?workspace=driver"
        settingsHref="/dashboard/settings?workspace=driver"
        isProfileActive={false}
        isNotificationsActive
        isSettingsActive={false}
        unreadCount={4}
        onLogout={vi.fn()}
      />,
    );

    const notifLink = screen.getByRole('link', { name: /Notifications/i });
    expect(notifLink).toHaveAttribute('href', '/dashboard/notifications?workspace=driver');
    expect(notifLink).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('4')).toBeInTheDocument();
  });

  it('supports button callbacks for Profile and Settings while keeping all four items in order', async () => {
    const user = userEvent.setup();
    const onProfileClick = vi.fn();
    const onSettingsClick = vi.fn();
    const onLogout = vi.fn();

    render(
      <AccountNavSection
        variant="driver"
        profileHref="/dashboard/logistics?workspace=driver&view=profile"
        notificationsHref="/dashboard/notifications?workspace=driver"
        settingsHref="/dashboard/settings?workspace=driver"
        isProfileActive={false}
        isSettingsActive
        onProfileClick={onProfileClick}
        onSettingsClick={onSettingsClick}
        onLogout={onLogout}
      />,
    );

    const nav = screen.getByRole('navigation', { name: 'Account navigation' });
    const controls = Array.from(nav.querySelectorAll('a, button'));
    expect(controls.map((el) => el.textContent?.trim())).toEqual([
      'Profile',
      'Notifications',
      'Settings',
      'Log Out',
    ]);

    await user.click(within(nav).getByRole('button', { name: 'Profile' }));
    await user.click(within(nav).getByRole('button', { name: 'Settings' }));
    await user.click(within(nav).getByRole('button', { name: 'Log Out' }));
    expect(onProfileClick).toHaveBeenCalledTimes(1);
    expect(onSettingsClick).toHaveBeenCalledTimes(1);
    expect(onLogout).toHaveBeenCalledTimes(1);
  });
});
