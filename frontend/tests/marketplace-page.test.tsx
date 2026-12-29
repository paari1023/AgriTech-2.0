import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { MarketplacePage } from '@/components/marketplace/marketplace-page';

const { getCurrentUser } = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
vi.mock('@/features/identity/services/auth-api', () => ({ getCurrentUser }));

beforeEach(() => {
  vi.resetAllMocks();
  getCurrentUser.mockRejectedValue(new ApiError(401, 'Please log in.'));
});

describe('MarketplacePage', () => {
  it('is publicly browseable and shows a real empty state without listings', async () => {
    render(<MarketplacePage />);

    expect(await screen.findByText('The first harvest is still to come.')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /Log in to list produce/ })).toHaveAttribute(
      'href',
      '/login?next=%2Fmarketplace',
    );
    expect(screen.queryByRole('button', { name: /order/i })).not.toBeInTheDocument();
  });

  it('offers working search, category, location, and sale type filters without inventing results', async () => {
    const user = userEvent.setup();
    render(<MarketplacePage />);
    await user.type(await screen.findByRole('searchbox', { name: 'Search listings' }), 'carrots');
    await user.selectOptions(screen.getByLabelText('Category'), 'Produce');
    await user.selectOptions(screen.getByLabelText('Location'), 'Nuwara Eliya');
    await user.click(screen.getByRole('button', { name: 'Sale type' }));
    await user.click(
      within(screen.getByRole('listbox')).getByRole('button', { name: 'Direct Buy' }),
    );

    expect(screen.getByText('Nothing matches these filters yet.')).toBeInTheDocument();
    expect(screen.queryByText('carrots', { exact: true })).not.toBeInTheDocument();
  });

  it('does not present listing actions as available to an authenticated user', async () => {
    getCurrentUser.mockResolvedValue({
      user: {
        id: 'user-1',
        name: 'Farm User',
        mobile: '+94771234567',
        status: 'active',
        roles: ['farmer'],
        permissions: [],
      },
    });
    render(<MarketplacePage />);

    expect(
      await screen.findByText(/Listing and ordering are not available yet/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Log in to list produce/ })).not.toBeInTheDocument();
  });

  it('toggles mobile navigation with separated is-open class', async () => {
    const user = userEvent.setup();
    render(<MarketplacePage />);
    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    const toggle = screen.getByRole('button', { name: 'Open navigation' });

    expect(nav).toHaveClass('marketplace-nav');
    expect(nav).not.toHaveClass('is-open');

    await user.click(toggle);
    expect(nav).toHaveClass('marketplace-nav', 'is-open');
  });
});
